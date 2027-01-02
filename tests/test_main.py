import contextlib
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest import mock

from fpl import run as bot
from fpl import line as real_line
from fpl.api import FplError
from fpl.line import LineError, Quota

from tests.factories import fixture, live_element, pick, picks_response

MORNING = datetime(2026, 12, 13, 1, 17, tzinfo=timezone.utc)   # 08:17 Bangkok
NIGHT = datetime(2026, 12, 13, 17, 45, tzinfo=timezone.utc)    # 00:45 Bangkok
TOKEN = "FAKE-TOKEN-do-not-leak-0001"
TARGET = "CFAKETARGETID0000000000000000001"
MANAGERS = list(range(1, 9))


def element_rows():
    rows = []
    for i in range(1, 16):
        kind = 1 if i <= 2 else 2 if i <= 7 else 3 if i <= 12 else 4
        rows.append({"id": i, "team": (i % 6) + 1, "element_type": kind,
                     "web_name": "Player %d" % i, "code": 1000 + i})
    return rows


class FakeApi:
    FplError = FplError

    def __init__(self, *, current=15, finished_events=(), fixtures_state="two_done",
                 fail=None):
        self.current = current
        self.finished_events = set(finished_events)
        self.fixtures_state = fixtures_state
        self.fail = fail
        self.calls = []

    def _maybe_fail(self, name):
        self.calls.append(name)
        if self.fail == name:
            raise FplError("synthetic outage")

    def bootstrap(self):
        self._maybe_fail("bootstrap")
        events = []
        for n in range(1, 16):
            done = n in self.finished_events or n < self.current
            events.append({"id": n, "is_current": n == self.current,
                           "finished": done, "data_checked": done,
                           "deadline_time": "2026-08-15T17:30:00Z"})
        if self.current is None:
            for e in events:
                e["is_current"] = False
        teams = [{"id": t, "short_name": "T%d" % t, "name": "Club %d" % t, "code": 900 + t}
                 for t in range(1, 7)]
        return {"events": events, "elements": element_rows(), "teams": teams}

    def fixtures(self, gw):
        self._maybe_fail("fixtures")
        if gw != self.current:
            return [fixture(i, gw, 1, 2, started=True, finished_provisional=True,
                            finished=True) for i in (1, 2, 3)]
        states = {"two_done": ("d", "d", "p"), "all_done": ("d", "d", "d"),
                  "one_live": ("d", "l", "p")}[self.fixtures_state]
        out = []
        for i, s in enumerate(states):
            out.append(fixture(i + 1, gw, 2 * i + 1, 2 * i + 2, started=s != "p",
                               finished_provisional=s == "d", finished=s == "d"))
        return out

    def all_fixtures(self):
        self._maybe_fail("all_fixtures")
        return [dict(f, kickoff_time=None, team_h_difficulty=2, team_a_difficulty=3)
                for f in self.fixtures(self.current)]

    def live(self, gw):
        self._maybe_fail("live")
        return {"elements": [live_element(i, 90, i % 7 + 1) for i in range(1, 16)]}

    def standings(self, league_id):
        self._maybe_fail("standings")
        return {"league": {"name": "Synthetic Cup"},
                "standings": {"results": [
                    {"entry": m, "entry_name": "Team %d" % m, "player_name": "Mgr %d" % m}
                    for m in MANAGERS]}}

    def history(self, entry_id):
        self._maybe_fail("history")
        cur = [{"event": n, "points": 40 + entry_id * 3 + n % 5, "event_transfers_cost": 0,
                "total_points": 40 * n, "points_on_bench": entry_id % 4,
                "event_transfers": 0} for n in range(1, 16)]
        return {"current": cur, "chips": []}

    def picks(self, entry_id, gw):
        self._maybe_fail("picks")
        if (gw, entry_id) in getattr(self, "picks_down", ()):
            raise FplError("synthetic picks outage")
        cap = 13 + entry_id % 3
        ps = [pick(i, i, 2 if i == cap else 1, is_captain=i == cap,
                   is_vice_captain=i == 12) for i in range(1, 16)]
        return picks_response(ps)

    def transfers(self, entry_id, gw=None):
        self._maybe_fail("transfers")
        return []


class ProvisionalApi(FakeApi):
    """Every match of the current GW is played, none is confirmed; ``corrections`` maps an element
    to the points FPL added or took away later."""

    def __init__(self, *, corrections=None, **kw):
        super().__init__(fixtures_state="all_done", **kw)
        self.corrections = corrections or {}

    def fixtures(self, gw):
        return [dict(f, finished=f["finished"] and gw != self.current)
                for f in super().fixtures(gw)]

    def live(self, gw):
        doc = super().live(gw)
        for e in doc["elements"]:
            e["stats"]["total_points"] += self.corrections.get(e["id"], 0)
        return doc


class FakeLine:
    Quota = Quota

    def __init__(self, quota=None, quota_error=False, push_error=False,
                 reject_card=False):
        self.reject_card = reject_card
        self.requests = []  # raw message lists, one per push request
        self.quota = quota or Quota(limit=200, used=20, members=10)
        self.quota_error = quota_error
        self.push_error = push_error
        self.pushed = []

    def read_quota(self, token, target):
        if self.quota_error:
            raise LineError("member count request failed (HTTP 403)")
        return self.quota

    can_push = staticmethod(real_line.can_push)

    def push(self, token, target, messages):
        if isinstance(messages, str):
            messages = [{"type": "text", "text": messages}]
        self.requests.append(messages)
        if self.push_error:
            raise LineError("LINE push failed (HTTP 500)")
        if self.reject_card and len(messages) > 1:
            raise LineError("LINE push failed (HTTP 400)", status=400)
        # one string per request: every text and every card node, for assertIn
        self.pushed.append(json.dumps(messages, ensure_ascii=False))


class MainTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.env = {"FPL_LEAGUE_ID": "123", "LINE_CHANNEL_ACCESS_TOKEN": TOKEN,
                    "LINE_TARGET_ID": TARGET}

    def seed_state(self, last_notified=14, **extra):
        body = {"league_name": "Synthetic Cup", "max_gw": 15,
                "last_notified_gw": last_notified, "last_live_gw": 0,
                "last_live_finished_count": 0, "managers": []}
        body.update(extra)
        (self.root / "data").mkdir(exist_ok=True)
        (self.root / "data" / "league.json").write_text(json.dumps(body))

    def run_main(self, api, line, env=None, now=MORNING, clock=None):
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            rc = bot.main(env=self.env if env is None else env, api=api,
                                line=line, root=self.root, now=now, clock=clock)
        self.assertEqual(rc, 0)
        return buf.getvalue()

    def meta(self):
        return json.loads((self.root / "data" / "meta.json").read_text())

    def test_no_current_event_exits_clean_no_write(self):
        line = FakeLine()
        self.run_main(FakeApi(current=None), line)
        self.assertEqual(line.pushed, [])
        self.assertFalse((self.root / "data").exists())
        self.assertFalse((self.root / "data.json").exists())

    def test_fpl_failure_sends_nothing_writes_nothing(self):
        for name in ("bootstrap", "standings", "picks"):
            self.seed_state(last_notified=14)
            before = (self.root / "data" / "league.json").read_text()
            line = FakeLine()
            out = self.run_main(FakeApi(finished_events={15}, fail=name), line)
            self.assertEqual(line.pushed, [], name)
            self.assertFalse((self.root / "data" / "meta.json").exists(), name)
            self.assertEqual((self.root / "data" / "league.json").read_text(), before, name)
            self.assertIn("nothing sent", out)

    def test_fpl_failure_after_a_push_logs_that_it_was_sent(self):
        class SecondFinalDown(FakeApi):
            def fixtures(self, gw):
                if gw == 14:
                    raise FplError("synthetic outage")
                return super().fixtures(gw)
        self.seed_state(last_notified=12)
        line = FakeLine()
        out = self.run_main(SecondFinalDown(), line)
        self.assertEqual(len(line.pushed), 1)
        self.assertEqual(self.meta()["last_notified_gw"], 13)
        self.assertIn("FPL API failure; 1 push(es) already sent", out)
        self.assertNotIn("nothing sent", out)

    def test_final_push_success_advances_state_and_exports(self):
        self.seed_state(last_notified=14)
        line = FakeLine()
        self.run_main(FakeApi(finished_events={15}, fixtures_state="all_done"), line)
        self.assertEqual(len(line.pushed), 1)
        self.assertIn("Team", line.pushed[0])
        self.assertIn("?gw=15", line.pushed[0])
        meta = self.meta()
        self.assertEqual(meta["last_notified_gw"], 15)
        self.assertEqual(meta["bot"]["pushes_this_month"], 1)
        self.assertEqual(meta["bot"]["month"], "2026-12")
        self.assertTrue(meta["bot"]["recent_template_ids"])
        for rel in ("league.json", "season/teams.json", "season/fixtures.json",
                    "gw/15.json", "gw/5.json", "gw/1.json"):
            json.loads((self.root / "data" / rel).read_text())
        gw = json.loads((self.root / "data" / "gw" / "15.json").read_text())
        self.assertTrue(gw["final"])
        self.assertFalse((self.root / "data.json").exists())
        league = json.loads((self.root / "data" / "league.json").read_text())
        self.assertEqual(league["last_notified_gw"], 15)
        self.assertIn("captain", league["managers"][0]["history"]["15"])

    def test_backfill_capped_at_five_per_run(self):
        self.seed_state(last_notified=15)
        self.run_main(FakeApi(finished_events={15}, fixtures_state="all_done"),
                      FakeLine(), now=NIGHT)
        files = sorted(p.name for p in (self.root / "data" / "gw").glob("*.json"))
        self.assertEqual(len(files), 6)  # GW15 + 5 older

    def test_backfill_retries_when_picks_fail(self):
        self.seed_state(last_notified=15)
        api = FakeApi(finished_events={15}, fixtures_state="all_done")
        api.picks_down = {(2, 3)}  # one manager's picks for GW2 unavailable
        self.run_main(api, FakeLine(), now=NIGHT)
        gwdir = self.root / "data" / "gw"
        self.assertTrue((gwdir / "1.json").exists())
        self.assertFalse((gwdir / "2.json").exists())  # not written degraded
        league = json.loads((self.root / "data" / "league.json").read_text())
        self.assertIn("tb", league["managers"][0]["history"]["1"])  # GW1 still applied
        api.picks_down = set()
        self.run_main(api, FakeLine(), now=NIGHT)
        two = json.loads((gwdir / "2.json").read_text())
        self.assertEqual(len(two["squads"]), len(MANAGERS))

    def test_apply_tb_copies_standings_into_history(self):
        league = {"managers": [{"id": 1, "history": {"3": {"raw": 1}}},
                               {"id": 2, "history": {}},
                               {"id": 3, "history": {"3": {"raw": 2}}}]}
        gw_file = {"gw": 3, "live": {"standings": [
            {"id": 1, "tb": [6, 2, 1]}, {"id": 2, "tb": [1, 1, 1]}, {"id": 3}]}}
        bot._apply_tb(league, gw_file)
        self.assertEqual(league["managers"][0]["history"]["3"]["tb"], [6, 2, 1])
        self.assertEqual(league["managers"][1]["history"], {})
        self.assertNotIn("tb", league["managers"][2]["history"]["3"])

    def test_apply_live_points_overrides_lagging_history(self):
        league = {"managers": [
            {"id": 1, "history": {"2": {"raw": 50, "hit": 0, "net": 50, "total": 50},
                                  "3": {"raw": 20, "hit": 4, "net": 16, "total": 66}}},
            {"id": 2, "history": {}},
            {"id": 3, "history": {"3": {"raw": 9, "hit": 0, "net": 9, "total": 30}}}]}
        gw_file = {"gw": 3, "final": False, "live": {"standings": [
            {"id": 1, "raw": 25, "hit": 4, "net": 21},
            {"id": 2, "raw": 7, "hit": 0, "net": 7},
            {"id": 3, "raw": 9, "hit": 0, "net": 9}]}}
        bot._apply_live_points(league, gw_file, confirmed=False)
        one = league["managers"][0]["history"]
        self.assertEqual(one["3"], {"raw": 25, "hit": 4, "net": 21, "total": 71})
        self.assertEqual(one["2"]["total"], 50)  # older GWs untouched
        self.assertEqual(league["managers"][1]["history"], {})  # no history row: no new row
        self.assertEqual(league["managers"][2]["history"]["3"]["total"], 30)

    def test_apply_live_points_keeps_fpl_history_once_confirmed(self):
        league = {"managers": [{"id": 1, "history": {
            "3": {"raw": 20, "hit": 0, "net": 20, "total": 66}}}]}
        gw_file = {"gw": 3, "final": True, "live": {"standings": [
            {"id": 1, "raw": 25, "hit": 0, "net": 25}]}}
        bot._apply_live_points(league, gw_file, confirmed=True)
        self.assertEqual(league["managers"][0]["history"]["3"]["net"], 20)

    def test_finished_gw_keeps_autosub_points_until_fpl_confirms(self):
        # Every fixture is finished but FPL has not confirmed the GW: its history does not
        # have the automatic substitutions yet, so the league must keep the live points.
        class AutosubApi(FakeApi):
            def live(self, gw):
                return {"elements": [live_element(i, 0 if i == 11 else 90,
                                                  0 if i == 11 else 9 if i == 12 else 2)
                                     for i in range(1, 16)]}

            def picks(self, entry_id, gw):
                # Slot order: keeper, 5 DEF, 4 MID, 1 FWD; bench: keeper, MID 12, 2 FWD.
                order = [1, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 2, 12, 14, 15]
                return picks_response([
                    pick(el, pos, 2 if el == 13 else 1 if pos <= 11 else 0,
                         is_captain=el == 13, is_vice_captain=el == 10)
                    for pos, el in enumerate(order, 1)])

            def history(self, entry_id):
                hist = super().history(entry_id)
                confirmed = 15 in self.finished_events
                hist["current"][-1].update(points=31 if confirmed else 22,
                                           total_points=631 if confirmed else 622)
                return hist

        def league_rows():
            doc = json.loads((self.root / "data" / "league.json").read_text())
            return {(m["history"]["15"]["net"], m["history"]["15"]["total"])
                    for m in doc["managers"]}

        self.seed_state(last_notified=14)
        self.run_main(AutosubApi(fixtures_state="all_done"), FakeLine(), now=NIGHT)
        gw15 = json.loads((self.root / "data" / "gw" / "15.json").read_text())
        self.assertTrue(gw15["final"])
        self.assertEqual(gw15["squads"]["1"]["autosubs"], [{"out": 11, "in": 12}])
        self.assertEqual({r["net"] for r in gw15["live"]["standings"]}, {31})
        self.assertEqual(league_rows(), {(31, 631)})

        line = FakeLine()
        self.run_main(AutosubApi(fixtures_state="all_done", finished_events={15}), line,
                      now=MORNING)
        self.assertEqual(len(line.pushed), 1)
        self.assertEqual(league_rows(), {(31, 631)})

    def test_live_run_writes_live_points_to_league(self):
        self.seed_state(last_notified=14)
        self.run_main(FakeApi(fixtures_state="one_live"), FakeLine(), now=NIGHT)
        league = json.loads((self.root / "data" / "league.json").read_text())
        gw15 = json.loads((self.root / "data" / "gw" / "15.json").read_text())
        nets = {r["id"]: r["net"] for r in gw15["live"]["standings"]}
        for m in league["managers"]:
            if "15" in m["history"]:
                self.assertEqual(m["history"]["15"]["net"], nets[m["id"]])

    def test_has_squads_and_nothing_new_need_tb(self):
        data = self.root / "data"
        (data / "gw").mkdir(parents=True)
        (data / "season").mkdir()
        for rel in ("meta.json", "league.json", "season/teams.json", "season/fixtures.json"):
            (data / rel).write_text("{}")
        fx = [fixture(1, 2, 1, 2, started=True, finished_provisional=True, finished=True)]

        def write(n, tb):
            row = {"id": 1, "net": 3}
            if tb:
                row["tb"] = [1, 0, 0]
            (data / "gw" / ("%d.json" % n)).write_text(json.dumps(
                {"gw": n, "final": True, "squads": {"1": {}},
                 "live": {"finished_fixtures": 1, "standings": [row]}}))

        write(1, tb=False)
        write(2, tb=True)
        self.assertIsNone(bot._has_squads(self.root, 1))
        self.assertFalse(bot._nothing_new(self.root, 2, fx))
        write(1, tb=True)
        self.assertIsNotNone(bot._has_squads(self.root, 1))
        self.assertTrue(bot._nothing_new(self.root, 2, fx))

        # A finished GW whose players lack the points breakdown is something new to do.
        def with_players(n, player):
            path = data / "gw" / ("%d.json" % n)
            doc = json.loads(path.read_text())
            doc["players"] = [player]
            path.write_text(json.dumps(doc))

        with_players(1, {"el": 9001, "pts": 2})
        self.assertFalse(bot._nothing_new(self.root, 2, fx))
        with_players(1, {"el": 9001, "pts": 2, "exp": [], "st": {}})
        self.assertTrue(bot._nothing_new(self.root, 2, fx))
        with_players(1, {"el": 9001, "pts": 2, "st": {}})  # exp did not add up: done anyway
        self.assertTrue(bot._nothing_new(self.root, 2, fx))

    def test_push_failure_does_not_advance_state(self):
        self.seed_state(last_notified=14)
        line = FakeLine(push_error=True)
        self.run_main(FakeApi(finished_events={15}, fixtures_state="all_done"), line)
        self.assertEqual(line.pushed, [])
        meta = self.meta()
        self.assertEqual(meta["last_notified_gw"], 14)
        self.assertEqual(meta["bot"]["pushes_this_month"], 0)
        self.assertEqual(meta["bot"]["recent_template_ids"], [])
        self.assertTrue((self.root / "data" / "gw" / "15.json").exists())  # still exports

    def final_run(self, line, **env_extra):
        self.seed_state(last_notified=14)
        env = dict(self.env, **env_extra)
        return self.run_main(FakeApi(finished_events={15}, fixtures_state="all_done"),
                             line, env=env)

    def test_card_push_is_one_request_two_messages(self):
        line = FakeLine()
        self.final_run(line)
        self.assertEqual(len(line.requests), 1)
        self.assertEqual([m["type"] for m in line.requests[0]], ["text", "flex"])
        self.assertEqual(self.meta()["bot"]["pushes_this_month"], 1)

    def test_final_card_has_the_winners_portrait(self):
        folder = self.root / "web" / "public" / "line"
        folder.mkdir(parents=True)
        for manager in MANAGERS:
            (folder / ("%d.jpg" % manager)).write_bytes(b"x")
        line = FakeLine()
        self.final_run(line)
        league = json.loads((self.root / "data" / "league.json").read_text(encoding="utf-8"))
        winner = bot.stats.rank_gw(league, 15)[0]["id"]
        self.assertIn('"url": "%s/line/%d.jpg"' % (bot.DASHBOARD_URL, winner),
                      json.dumps(line.requests[0][1]))

    def test_final_card_without_a_portrait_file_has_no_image(self):
        line = FakeLine()
        self.final_run(line)
        self.assertNotIn('"image"', json.dumps(line.requests[0][1]))

    def test_card_400_falls_back_to_text_once(self):
        line = FakeLine(reject_card=True)
        out = self.final_run(line)
        self.assertEqual(len(line.requests), 2)  # never more than 2 requests
        self.assertEqual([m["type"] for m in line.requests[0]], ["text", "flex"])
        self.assertEqual([m["type"] for m in line.requests[1]], ["text"])
        self.assertEqual(len(line.pushed), 1)
        self.assertEqual(self.meta()["last_notified_gw"], 15)
        self.assertEqual(self.meta()["bot"]["pushes_this_month"], 1)
        self.assertNotIn(TOKEN, out)

    def test_card_failure_other_than_400_does_not_retry_or_advance(self):
        line = FakeLine(push_error=True)
        self.final_run(line)
        self.assertEqual(len(line.requests), 1)
        self.assertEqual(self.meta()["last_notified_gw"], 14)

    def test_text_fallback_failing_too_does_not_advance(self):
        class Both(FakeLine):
            def push(self, token, target, messages):
                self.requests.append(messages)
                raise LineError("LINE push failed (HTTP 400)", status=400)
        line = Both()
        self.final_run(line)
        self.assertEqual(len(line.requests), 2)
        self.assertEqual(self.meta()["last_notified_gw"], 14)

    def test_text_format_sends_single_text_message(self):
        line = FakeLine()
        self.final_run(line, BOT_LINE_FORMAT="text")
        self.assertEqual([[m["type"] for m in r] for r in line.requests], [["text"]])

    def test_unset_empty_or_unknown_format_means_card(self):
        for value in (None, "", "  ", "flexy"):
            line = FakeLine()
            self.setUp()
            env = {} if value is None else {"BOT_LINE_FORMAT": value}
            out = self.final_run(line, **env)
            self.assertEqual(len(line.requests[0]), 2, repr(value))
            if value == "flexy":
                self.assertNotIn("flexy", out)  # name only, never the value

    def test_logs_never_contain_token_or_target(self):
        for line in (FakeLine(), FakeLine(reject_card=True)):
            self.setUp()
            out = self.final_run(line)
            self.assertNotIn(TOKEN, out)
            self.assertNotIn(TARGET, out)

    def test_dry_run_writes_nothing_and_pushes_nothing(self):
        self.seed_state(last_notified=14)
        before = (self.root / "data" / "league.json").read_text()
        line = FakeLine()
        env = dict(self.env, DRY_RUN="1")
        out = self.run_main(FakeApi(finished_events={15}, fixtures_state="all_done"),
                            line, env=env)
        self.assertEqual(line.pushed, [])
        self.assertFalse((self.root / "data" / "meta.json").exists())
        self.assertEqual((self.root / "data" / "league.json").read_text(), before)
        self.assertIn("DRY_RUN", out)
        self.assertIn("Team", out)
        self.assertIn("altText:", out)
        self.assertIn("card bytes:", out)
        self.assertNotIn('"type": "bubble"', out)
        self.assertNotIn('"type":"bubble"', out)

    def test_no_credentials_logs_text_exports_but_does_not_advance(self):
        self.seed_state(last_notified=14)
        line = FakeLine()
        env = {"FPL_LEAGUE_ID": "123"}
        out = self.run_main(FakeApi(finished_events={15}, fixtures_state="all_done"),
                            line, env=env)
        self.assertEqual(line.pushed, [])
        self.assertIn("no LINE credentials", out)
        self.assertEqual(self.meta()["last_notified_gw"], 14)
        self.assertTrue((self.root / "data" / "league.json").exists())

    def test_line_mentions_secret_tags_people_and_is_never_logged(self):
        users = {str(m): "U%032x" % m for m in MANAGERS}
        self.env["LINE_MENTIONS"] = json.dumps(users)
        self.seed_state(last_notified=14)
        line = FakeLine()
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            logged = self.run_main(
                FakeApi(finished_events={15}, fixtures_state="all_done"), line)
        first = line.requests[0][0]
        self.assertEqual(first["type"], "textV2")
        tagged = {s["mentionee"]["userId"] for s in first["substitution"].values()}
        self.assertTrue(tagged and tagged <= set(users.values()))
        files = "".join(p.read_text(encoding="utf-8")
                        for p in (self.root / "data").rglob("*.json"))
        for user in users.values():
            self.assertNotIn(user, out.getvalue() + str(logged) + files)

    def test_logs_managers_missing_from_line_mentions(self):
        self.seed_state(last_notified=14)
        api = FakeApi(finished_events={15}, fixtures_state="all_done")
        self.run_main(api, FakeLine())  # writes league.json
        league = json.loads((self.root / "data" / "league.json").read_text(encoding="utf-8"))
        managers, total = league["managers"], len(league["managers"])
        users = {str(m["id"]): "U%032x" % m["id"] for m in managers}
        missing = managers[0]
        partial = {k: v for k, v in users.items() if k != str(missing["id"])}
        for mapping, expected in (
                (users, "%d/%d managers mapped; missing: none" % (total, total)),
                (partial, "%d/%d managers mapped; missing: %s\n" % (
                    total - 1, total, missing["team_name"]))):
            line = FakeLine()
            out = self.run_main(api, line, env=dict(
                self.env, LINE_MENTIONS=json.dumps(mapping)))
            self.assertIn("LINE_MENTIONS: " + expected, out)
            self.assertEqual(line.pushed, [])  # the check itself never sends
            for user in users.values():
                self.assertNotIn(user, out)
        self.assertNotIn("managers mapped", self.run_main(api, FakeLine()))  # tagging off

    def test_quota_tight_skips_live_keeps_final(self):
        self.seed_state(last_notified=13)
        line = FakeLine(quota=Quota(limit=200, used=145, members=10))
        # GW14 finished (final due) and GW15 has 2 fixtures finished (live due)
        self.run_main(FakeApi(current=15), line)
        self.assertEqual(len(line.pushed), 1)
        meta = self.meta()
        self.assertEqual(meta["last_notified_gw"], 14)
        self.assertEqual(meta["bot"]["last_live_block_key"], "")

    def test_night_run_with_pending_final_does_not_push(self):
        for now in (NIGHT, datetime(2026, 12, 13, 22, 30, tzinfo=timezone.utc)):
            self.seed_state(last_notified=14)
            line = FakeLine()
            self.run_main(FakeApi(finished_events={15}, fixtures_state="all_done"),
                          line, now=now)
            self.assertEqual(line.pushed, [])
            self.assertEqual(self.meta()["last_notified_gw"], 14)

    def test_run_started_before_23_does_not_push_after_23(self):
        self.seed_state(last_notified=14)
        line = FakeLine()
        started = datetime(2026, 12, 13, 15, 55, tzinfo=timezone.utc)  # 22:55 Bangkok
        late = datetime(2026, 12, 13, 16, 5, tzinfo=timezone.utc)      # 23:05 Bangkok
        out = self.run_main(FakeApi(finished_events={15}, fixtures_state="all_done"),
                            line, now=started, clock=lambda: late)
        self.assertEqual(line.pushed, [])
        self.assertEqual(self.meta()["last_notified_gw"], 14)
        self.assertIn("Quiet hours began", out)

    def test_run_still_in_hours_at_push_time_sends(self):
        self.seed_state(last_notified=14)
        line = FakeLine()
        started = datetime(2026, 12, 13, 15, 55, tzinfo=timezone.utc)
        early = datetime(2026, 12, 13, 15, 58, tzinfo=timezone.utc)    # 22:58 Bangkok
        self.run_main(FakeApi(finished_events={15}, fixtures_state="all_done"),
                      line, now=started, clock=lambda: early)
        self.assertEqual(len(line.pushed), 1)

    def test_forced_send_skips_the_quiet_hours_recheck(self):
        self.seed_state(last_notified=14)
        line = FakeLine()
        late = datetime(2026, 12, 13, 16, 5, tzinfo=timezone.utc)
        self.run_main(FakeApi(), line, env=dict(self.env, BOT_SEND="live"),
                      now=MORNING, clock=lambda: late)
        self.assertEqual(len(line.pushed), 1)

    def test_remaining_finals_mentioned_in_last_final(self):
        self.seed_state(last_notified=11)
        line = FakeLine()
        self.run_main(FakeApi(current=15, fixtures_state="one_live"), line)
        self.assertEqual(len(line.pushed), 2)
        self.assertNotIn("เหลืออีก 1 สัปดาห์", line.pushed[0])
        self.assertIn("เหลืออีก 1 สัปดาห์", line.pushed[1])

    def test_tight_budget_final_says_live_skipped(self):
        self.seed_state(last_notified=13)
        line = FakeLine(quota=Quota(limit=200, used=140, members=10))
        self.run_main(FakeApi(current=15), line)
        # final fits (150 <= 160) but live would need 140+10+10+10 > 160
        self.assertEqual(len(line.pushed), 1)
        self.assertIn("ข้ามอัปเดตระหว่างสัปดาห์", line.pushed[0])
        self.assertEqual(self.meta()["bot"]["last_live_block_key"], "")

    def test_roomy_budget_final_has_no_skip_note_and_live_follows(self):
        self.seed_state(last_notified=13)
        line = FakeLine(quota=Quota(limit=200, used=20, members=10))
        self.run_main(FakeApi(current=15), line)
        self.assertEqual(len(line.pushed), 2)
        self.assertNotIn("ข้ามอัปเดตระหว่างสัปดาห์", line.pushed[0])

    def test_unexpected_error_logs_frames_not_message(self):
        class Boom(FakeApi):
            def bootstrap(self):
                raise RuntimeError("secret " + TOKEN)
        self.seed_state(last_notified=14)
        out = self.run_main(Boom(), FakeLine())
        self.assertNotIn(TOKEN, out)
        self.assertIn("::error title=fpl-bot::RuntimeError", out)
        self.assertIn("test_main.py:", out)

    def test_live_captain_fail_only_from_finished_fixtures(self):
        elements = {1: {"team": 1}, 2: {"team": 3}}
        gw_file = {"squads": {
            "10": {"picks": [{"el": 1, "c": True}]},   # team 1 fixture finished
            "11": {"picks": [{"el": 2, "c": True}]}}}  # team 3 fixture pending
        fx = [fixture(1, 15, 1, 2, started=True, finished_provisional=True, finished=True),
              fixture(2, 15, 3, 4, started=False, finished_provisional=False,
                      finished=False)]
        self.assertEqual(bot._live_captain_ids(gw_file, elements, fx), {10})

    def test_final_captain_fail_uses_the_armband_points(self):
        # Manager 1's captain did not play (0) and the vice-captain scored 2 x 2.
        hist = lambda net, cap: {"3": {"raw": net, "hit": 0, "net": net, "total": net,
                                       "captain": {"el": 1, "points": cap}}}
        league = {"managers": [{"id": 1, "history": hist(40, 0)}, {"id": 2, "history": hist(60, 2)},
                               {"id": 3, "history": hist(50, 1)}]}
        names = {1: "Team 01", 2: "Team 02", 3: "Team 03"}
        ranked = [{"id": i, "team": names[i], "net": n, "raw": n}
                  for i, n in ((2, 60), (3, 50), (1, 40))]

        def fail(points):
            gw_file = {"live": {"standings": [{"id": i, "captain_points": p}
                                              for i, p in points.items()]}}
            return bot._final_events(league, 3, names, ranked, gw_file)["captain_fail"]

        self.assertEqual(fail({1: 4, 2: 6, 3: 2}), {"id": 3, "team": "Team 03", "pts": 2})
        self.assertEqual(fail({1: 4, 2: 4, 3: 4}), {"id": 2, "team": "Team 02", "pts": 4})
        # Without a usable gw file the captain in the league history is used.
        self.assertEqual(bot._final_events(league, 3, names, ranked)["captain_fail"],
                         {"id": 1, "team": "Team 01", "pts": 0})

    def test_close_call_tie_is_skipped(self):
        ranked = [{"team": "T%d" % i, "net": 50 - i, "raw": 0} for i in range(8)]
        ranked[4]["net"] = ranked[5]["net"] = 40
        self.assertIsNone(bot._close_call(ranked))

    def test_live_sent_once_on_morning_not_at_night(self):
        self.seed_state(last_notified=14)
        line = FakeLine()
        self.run_main(FakeApi(), line, now=NIGHT)
        self.assertEqual(line.pushed, [])
        self.run_main(FakeApi(), line, now=MORNING)
        self.assertEqual(len(line.pushed), 1)
        self.assertIn("2/3", line.pushed[0])
        self.assertEqual(self.meta()["bot"]["last_live_block_key"], "15:2")
        self.run_main(FakeApi(), line, now=MORNING)  # cap: one live per Bangkok day
        self.assertEqual(len(line.pushed), 1)
        self.assertEqual(self.meta()["bot"]["last_live_day"], "2026-12-13")

    def test_forced_live_ignores_daily_cap_and_quiet_hours(self):
        self.seed_state(last_notified=14)
        line = FakeLine()
        self.run_main(FakeApi(), line, now=MORNING)
        forced = dict(self.env, BOT_SEND="live")
        self.run_main(FakeApi(), line, env=forced, now=MORNING)
        self.run_main(FakeApi(), line, env=forced, now=NIGHT)
        self.assertEqual(len(line.pushed), 3)
        self.assertIn("2/3", line.pushed[-1])
        self.run_main(FakeApi(), line, now=MORNING)
        self.assertEqual(len(line.pushed), 3)
        self.assertEqual(self.meta()["last_notified_gw"], 14)

    def test_forced_final_resends_latest_without_moving_state_back(self):
        self.seed_state(last_notified=15)
        line = FakeLine()
        api = FakeApi(finished_events={14, 15}, fixtures_state="all_done")
        self.run_main(api, line, env=dict(self.env, BOT_SEND="final"))
        self.assertEqual(len(line.pushed), 1)
        self.assertIn("?gw=15", line.pushed[0])
        self.assertEqual(self.meta()["last_notified_gw"], 15)

    def test_forced_final_without_finished_gw_sends_nothing(self):
        self.seed_state(last_notified=0)
        line = FakeLine()
        self.run_main(FakeApi(current=1), line, env=dict(self.env, BOT_SEND="final"))
        self.assertEqual(line.pushed, [])

    def test_unknown_send_value_means_auto(self):
        self.seed_state(last_notified=14)
        line = FakeLine()
        self.run_main(FakeApi(fixtures_state="one_live"), line,
                      env=dict(self.env, BOT_SEND="everything"))
        self.assertEqual(line.pushed, [])

    def test_fixture_in_progress_blocks_live(self):
        self.seed_state(last_notified=14)
        line = FakeLine()
        self.run_main(FakeApi(fixtures_state="one_live"), line)
        self.assertEqual(line.pushed, [])

    def test_quota_endpoint_failure_falls_back_to_local_budget(self):
        self.seed_state(last_notified=14)
        line = FakeLine(quota_error=True)
        out = self.run_main(FakeApi(finished_events={15}, fixtures_state="all_done"), line)
        self.assertEqual(len(line.pushed), 1)
        self.assertIn("local budget", out)
        self.assertIn("403", out)
        self.assertNotIn(TOKEN, out)
        self.assertNotIn(TARGET, out)
        # exhausted local budget blocks the final
        self.seed_state(last_notified=14)
        (self.root / "data" / "meta.json").unlink()
        line2 = FakeLine(quota_error=True)
        env = dict(self.env, MONTHLY_PUSH_BUDGET="5", LINE_GROUP_SIZE="10")
        self.run_main(FakeApi(finished_events={15}, fixtures_state="all_done"),
                      line2, env=env)
        self.assertEqual(line2.pushed, [])

    def test_second_run_with_nothing_new_writes_nothing(self):
        self.seed_state(last_notified=14)
        api = FakeApi(fixtures_state="one_live")
        # first run exports; make GW complete data for older GWs over several runs
        for _ in range(3):
            self.run_main(api, FakeLine(), now=NIGHT)
        api2 = FakeApi(fixtures_state="all_done", finished_events={15})
        self.seed_state(last_notified=15)
        self.run_main(api2, FakeLine(), now=NIGHT)
        snapshot = {p: p.read_bytes() for p in self.root.rglob("*.json")}
        out = self.run_main(api2, FakeLine(), now=NIGHT)
        self.assertIn("Nothing new", out)
        self.assertEqual(snapshot, {p: p.read_bytes() for p in self.root.rglob("*.json")})

    def _provisional_root(self):
        """GW15 saved with every match played but not confirmed, as on the night of the last one."""
        self.seed_state(last_notified=14)
        for _ in range(4):
            self.run_main(ProvisionalApi(), FakeLine(), now=NIGHT)
        self.assertIn("Nothing new", self.run_main(ProvisionalApi(), FakeLine(), now=NIGHT))

    def _saved_gw15(self):
        return json.loads((self.root / "data" / "gw" / "15.json").read_text())

    def test_score_correction_after_full_time_is_exported(self):
        self._provisional_root()
        before = self._saved_gw15()
        out = self.run_main(ProvisionalApi(corrections={8: -2}), FakeLine(), now=NIGHT)
        self.assertNotIn("Nothing new", out)
        after = self._saved_gw15()
        pts = [{p["el"]: p["pts"] for p in d["players"]} for d in (before, after)]
        self.assertEqual(pts[1], {**pts[0], 8: pts[0][8] - 2})
        nets = [{r["id"]: r["net"] for r in d["live"]["standings"]} for d in (before, after)]
        self.assertEqual(nets[1], {m: net - 2 for m, net in nets[0].items()})
        league = json.loads((self.root / "data" / "league.json").read_text())
        for m in league["managers"]:
            self.assertEqual(m["history"]["15"]["net"], nets[1][m["id"]])
        out = self.run_main(ProvisionalApi(corrections={8: -2}), FakeLine(), now=NIGHT)
        self.assertIn("Nothing new", out)  # settles again

    def test_score_check_api_error_keeps_the_quiet_run(self):
        self._provisional_root()
        before = self._saved_gw15()
        out = self.run_main(ProvisionalApi(fail="live"), FakeLine(), now=NIGHT)
        self.assertIn("Score correction check skipped", out)
        self.assertIn("Nothing new", out)
        self.assertEqual(self._saved_gw15(), before)

    def test_frozen_final_gw_is_not_checked_for_corrections(self):
        self._settled_quiet_root()
        api = FakeApi(fixtures_state="all_done", finished_events={15})
        with mock.patch.object(bot, "_bot_team"):
            self.assertIn("Nothing new", self.run_main(api, FakeLine(), now=NIGHT))
        self.assertNotIn("live", api.calls)

    def _settled_quiet_root(self):
        self.seed_state(last_notified=14)
        for _ in range(3):
            self.run_main(FakeApi(fixtures_state="one_live"), FakeLine(), now=NIGHT)
        api = FakeApi(fixtures_state="all_done", finished_events={15})
        self.seed_state(last_notified=15)
        self.run_main(api, FakeLine(), now=NIGHT)
        return api

    def season_ko(self):
        path = self.root / "data" / "season" / "fixtures.json"
        return [f["ko"] for f in json.loads(path.read_text())["fixtures"]]

    def test_quiet_day_refreshes_changed_calendar(self):
        api = self._settled_quiet_root()
        self.assertEqual(set(self.season_ko()), {None})
        moved = FakeApi(fixtures_state="all_done", finished_events={15})
        orig = moved.all_fixtures
        moved.all_fixtures = lambda: [dict(f, kickoff_time="2026-12-19T12:30:00Z")
                                      for f in orig()]
        out = self.run_main(moved, FakeLine(), now=NIGHT)
        self.assertNotIn("Nothing new", out)
        self.assertEqual(set(self.season_ko()), {"2026-12-19T12:30:00Z"})
        self.assertEqual(moved.calls.count("all_fixtures"), 1)  # fetched once

    def test_quiet_day_identical_calendar_still_exits_early(self):
        api = self._settled_quiet_root()
        again = FakeApi(fixtures_state="all_done", finished_events={15})
        out = self.run_main(again, FakeLine(), now=NIGHT)
        self.assertIn("Nothing new", out)
        self.assertEqual(again.calls.count("all_fixtures"), 1)

    def test_updated_at_stable_when_content_unchanged(self):
        self.seed_state(last_notified=15)
        api = FakeApi(fixtures_state="one_live")
        for _ in range(3):  # let the capped backfill finish
            self.run_main(api, FakeLine(), now=NIGHT)
        first = self.meta()["updated_at"]
        later = datetime(2026, 12, 14, 22, 30, tzinfo=timezone.utc)
        self.run_main(api, FakeLine(), now=later)
        self.assertEqual(self.meta()["updated_at"], first)

    def test_secrets_not_in_logs(self):
        for kwargs in ({}, {"push_error": True}, {"quota_error": True}):
            self.seed_state(last_notified=14)
            line = FakeLine(**kwargs)
            out = self.run_main(FakeApi(finished_events={15}, fixtures_state="all_done"),
                                line)
            self.assertNotIn(TOKEN, out)
            self.assertNotIn(TARGET, out)
            self.assertTrue(out)
            for p in self.root.rglob("*.json"):
                self.assertNotIn(TOKEN, p.read_text())
                self.assertNotIn(TARGET, p.read_text())


# GW16 deadline Sun 2026-12-20 01:30 Bangkok; its reminder window is 21:30-23:00 Sat.
GW16_DEADLINE = "2026-12-19T18:30:00Z"
IN_WINDOW = datetime(2026, 12, 19, 15, 7, tzinfo=timezone.utc)    # 22:07 Bangkok


class DeadlineApi(FakeApi):
    """FakeApi plus an upcoming GW16 with a real deadline (synthetic)."""

    def __init__(self, gw16_deadline=GW16_DEADLINE, **kw):
        super().__init__(**kw)
        self.gw16_deadline = gw16_deadline

    def bootstrap(self):
        data = super().bootstrap()
        nxt = {"id": 16, "is_current": False, "finished": False, "data_checked": False}
        if self.gw16_deadline:
            nxt["deadline_time"] = self.gw16_deadline
        data["events"].append(nxt)
        return data


class DeadlineReminderTest(unittest.TestCase):
    setUp = MainTest.setUp
    seed_state = MainTest.seed_state
    run_main = MainTest.run_main
    meta = MainTest.meta

    def settled(self, **kw):
        # GW15 done and notified: only the reminder can be due.
        self.seed_state(last_notified=15)
        return DeadlineApi(finished_events={15}, fixtures_state="all_done", **kw)

    def test_sends_once_per_gw_and_records_state(self):
        api = self.settled()
        line = FakeLine()
        out = self.run_main(api, line, now=IN_WINDOW)
        self.assertEqual(len(line.pushed), 1)
        self.assertIn("GW16", line.pushed[0])
        self.assertIn("01:30", line.pushed[0])
        self.assertEqual(len(line.requests[0]), 1)  # plain text, no card
        self.assertIn("Sent deadline for GW16", out)
        self.assertEqual(self.meta()["bot"]["last_deadline_gw"], 16)
        self.assertEqual(self.meta()["last_notified_gw"], 15)
        later = datetime(2026, 12, 19, 15, 37, tzinfo=timezone.utc)
        self.run_main(api, line, now=later)
        self.assertEqual(len(line.pushed), 1)
        season = json.loads((self.root / "data" / "season" / "fixtures.json").read_text())
        self.assertEqual(season["deadlines"]["16"], GW16_DEADLINE)

    def save_bot_team(self, **bot_fields):
        doc = json.loads((Path(__file__).parent / "fixtures" / "squad-doc.json").read_text(
            encoding="utf-8"))
        doc["bot"].update(bot_fields)
        (self.root / "data" / "bot").mkdir(parents=True, exist_ok=True)
        (self.root / "data" / "bot" / "16.json").write_text(json.dumps(doc), encoding="utf-8")

    def test_reminder_carries_the_squad_card_in_one_push(self):
        api = self.settled()
        self.save_bot_team()
        line = FakeLine()
        self.run_main(api, line, now=IN_WINDOW)
        self.assertEqual(len(line.requests), 1)
        self.assertEqual([m["type"] for m in line.requests[0]], ["text", "flex"])
        self.assertIn("GW16", line.requests[0][1]["altText"])
        self.assertIn("อาจเปลี่ยนได้", line.pushed[0])
        self.assertEqual(self.meta()["bot"]["pushes_this_month"], 1)

    def test_rejected_squad_card_still_sends_the_reminder(self):
        api = self.settled()
        self.save_bot_team()
        line = FakeLine(reject_card=True)
        self.run_main(api, line, now=IN_WINDOW)
        self.assertEqual([len(r) for r in line.requests], [2, 1])
        self.assertEqual(len(line.pushed), 1)
        self.assertEqual(self.meta()["bot"]["last_deadline_gw"], 16)

    def test_reminder_without_squad_card(self):
        cases = (({}, {"BOT_SQUAD_CARD": "off"}), ({}, {"BOT_LINE_FORMAT": "text"}),
                 ({"deadline": "2026-12-19T17:00:00Z"}, {}),  # team saved for a moved deadline
                 ({"xp": {}}, {}))                            # damaged file
        for fields, env in cases:
            with self.subTest(fields=fields, env=env):
                api = self.settled()
                (self.root / "data" / "meta.json").unlink(missing_ok=True)
                self.save_bot_team(**fields)
                line = FakeLine()
                self.run_main(api, line, env=dict(self.env, **env), now=IN_WINDOW)
                self.assertEqual([len(r) for r in line.requests], [1])

    def test_bot_team_is_picked_before_the_reminder_and_only_once(self):
        api = self.settled()
        line = FakeLine()
        sent_before = []

        def pick_team(*args):
            sent_before.append(len(line.requests))
            self.save_bot_team()

        with mock.patch.object(bot, "_bot_team", side_effect=pick_team):
            self.run_main(api, line, now=IN_WINDOW)
        self.assertEqual(sent_before, [0])
        self.assertEqual(len(line.requests[0]), 2)

    def test_dry_run_shows_the_squad_card_and_writes_nothing(self):
        api = self.settled()
        self.save_bot_team()
        line = FakeLine()
        out = self.run_main(api, line, env=dict(self.env, DRY_RUN="1"), now=IN_WINDOW)
        self.assertEqual(line.requests, [])
        self.assertIn("with the squad card: 🤖 บอทจัดทีม GW16", out)
        self.assertFalse((self.root / "data" / "meta.json").exists())

    def test_quiet_hours_and_after_deadline_send_nothing(self):
        for now in (datetime(2026, 12, 19, 16, 7, tzinfo=timezone.utc),   # 23:07
                    datetime(2026, 12, 19, 18, 37, tzinfo=timezone.utc),  # after
                    datetime(2026, 12, 20, 1, 7, tzinfo=timezone.utc)):   # 08:07 next
            api = self.settled()
            line = FakeLine()
            self.run_main(api, line, now=now)
            self.assertEqual(line.pushed, [], now)

    def test_deadline_passing_during_run_blocks_forced_send(self):
        api = self.settled()
        line = FakeLine()
        after = datetime(2026, 12, 19, 18, 31, tzinfo=timezone.utc)
        out = self.run_main(api, line, env=dict(self.env, BOT_SEND="deadline"),
                            now=IN_WINDOW, clock=lambda: after)
        self.assertEqual(line.pushed, [])
        self.assertIn("has passed", out)

    def test_forced_deadline_sends_outside_window(self):
        api = self.settled()
        line = FakeLine()
        self.run_main(api, line, env=dict(self.env, BOT_SEND="deadline"), now=MORNING)
        self.assertEqual(len(line.pushed), 1)
        self.assertIn("GW16", line.pushed[0])

    def test_budget_guard_skips_reminder(self):
        api = self.settled()
        line = FakeLine(quota=Quota(limit=200, used=150, members=10))
        out = self.run_main(api, line, now=IN_WINDOW)
        self.assertEqual(line.pushed, [])
        self.assertIn("Quota tight; skipping deadline", out)
        self.assertEqual(self.meta()["bot"]["last_deadline_gw"], 0)

    def test_fresh_state_reminds_only_the_upcoming_gw(self):
        api = DeadlineApi(finished_events={15}, fixtures_state="all_done")
        line = FakeLine()
        self.run_main(api, line, now=IN_WINDOW)  # no data/ at all
        self.assertEqual(len(line.pushed), 1)
        self.assertIn("GW16", line.pushed[0])
        fresh_quiet = FakeLine()
        for p in (self.root / "data").rglob("*"):
            if p.is_file():
                p.unlink()
        self.run_main(api, fresh_quiet, now=MORNING)  # fresh, outside any window
        self.assertEqual(fresh_quiet.pushed, [])
        self.assertEqual(self.meta()["bot"]["last_deadline_gw"], 15)

    def test_pending_final_goes_first_and_shows_next_deadline(self):
        self.seed_state(last_notified=14)
        api = DeadlineApi(finished_events={15}, fixtures_state="all_done")
        line = FakeLine()
        self.run_main(api, line, now=IN_WINDOW)
        self.assertEqual(len(line.pushed), 2)
        self.assertIn("COFFEE CUP", line.pushed[0])        # final card first
        self.assertIn("GW16 ปิดเปลี่ยนตัว อา. 20 ธ.ค. 01:30 น.", line.pushed[0])
        self.assertIn("(อีก ~3 ชม.)", line.pushed[1])        # then the reminder
        meta = self.meta()
        self.assertEqual((meta["last_notified_gw"], meta["bot"]["last_deadline_gw"]),
                         (15, 16))

    def test_tight_budget_keeps_final_skips_reminder(self):
        self.seed_state(last_notified=14)
        api = DeadlineApi(finished_events={15}, fixtures_state="all_done")
        line = FakeLine(quota=Quota(limit=200, used=140, members=10))
        self.run_main(api, line, now=IN_WINDOW)
        self.assertEqual(len(line.pushed), 1)
        self.assertEqual(self.meta()["last_notified_gw"], 15)
        self.assertEqual(self.meta()["bot"]["last_deadline_gw"], 0)

    def test_final_text_format_shows_next_deadline(self):
        self.seed_state(last_notified=14)
        line = FakeLine()
        afternoon = datetime(2026, 12, 14, 9, 7, tzinfo=timezone.utc)  # 16:07 Mon
        self.run_main(DeadlineApi(finished_events={15}, fixtures_state="all_done"), line,
                      env=dict(self.env, BOT_LINE_FORMAT="text"), now=afternoon)
        self.assertEqual(len(line.requests[0]), 1)
        self.assertIn("GW16 ปิดเปลี่ยนตัว อา. 20 ธ.ค. 01:30 น.", line.pushed[0])

    def test_final_omits_next_deadline_when_missing_or_passed(self):
        afternoon = datetime(2026, 12, 14, 9, 7, tzinfo=timezone.utc)
        cases = ((DeadlineApi(gw16_deadline=None, finished_events={15},
                              fixtures_state="all_done"), afternoon),   # data missing
                 (FakeApi(finished_events={15}, fixtures_state="all_done"),
                  afternoon),                                          # last GW: no GW16
                 (DeadlineApi(gw16_deadline="2026-12-14T08:00:00Z", finished_events={15},
                              fixtures_state="all_done"), afternoon))   # already passed
        for api, now in cases:
            (self.root / "data" / "meta.json").unlink(missing_ok=True)
            self.seed_state(last_notified=14)
            line = FakeLine()
            self.run_main(api, line, now=now)
            self.assertEqual(len(line.pushed), 1)
            self.assertNotIn("ปิดเปลี่ยนตัว", line.pushed[0])


class ModuleEntryPointTests(unittest.TestCase):
    def test_python_m_fpl_without_league_id_exits_zero(self):
        repo = str(Path(__file__).resolve().parent.parent)
        env = {k: v for k, v in os.environ.items()
               if k != "FPL_LEAGUE_ID" and not k.startswith("LINE_")}
        env["PYTHONPATH"] = repo
        with tempfile.TemporaryDirectory() as tmp:
            proc = subprocess.run([sys.executable, "-m", "fpl"], cwd=tmp, env=env,
                                  capture_output=True, text=True, timeout=60)
            self.assertEqual(proc.returncode, 0)
            self.assertIn("FPL_LEAGUE_ID is not set", proc.stdout + proc.stderr)
            self.assertEqual(list(Path(tmp).iterdir()), [])


if __name__ == "__main__":
    unittest.main()
