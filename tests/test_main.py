import contextlib
import io
import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

import fetch_fpl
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
        cap = 13 + entry_id % 3
        ps = [pick(i, i, 2 if i == cap else 1, is_captain=i == cap,
                   is_vice_captain=i == 12) for i in range(1, 16)]
        return picks_response(ps)

    def transfers(self, entry_id, gw=None):
        self._maybe_fail("transfers")
        return []


class FakeLine:
    Quota = Quota

    def __init__(self, quota=None, quota_error=False, push_error=False):
        self.quota = quota or Quota(limit=200, used=20, members=10)
        self.quota_error = quota_error
        self.push_error = push_error
        self.pushed = []

    def read_quota(self, token, target):
        if self.quota_error:
            raise LineError("member count request failed (HTTP 403)")
        return self.quota

    can_push = staticmethod(real_line.can_push)

    def push(self, token, target, text):
        if self.push_error:
            raise LineError("LINE push failed (HTTP 500)")
        self.pushed.append(text)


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
        (self.root / "data.json").write_text(json.dumps(body))

    def run_main(self, api, line, env=None, now=MORNING):
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            rc = fetch_fpl.main(env=self.env if env is None else env, api=api,
                                line=line, root=self.root, now=now)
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
            before = (self.root / "data.json").read_text()
            line = FakeLine()
            out = self.run_main(FakeApi(finished_events={15}, fail=name), line)
            self.assertEqual(line.pushed, [], name)
            self.assertFalse((self.root / "data").exists(), name)
            self.assertEqual((self.root / "data.json").read_text(), before, name)
            self.assertIn("nothing sent", out)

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
        legacy = json.loads((self.root / "data.json").read_text())
        self.assertEqual(legacy["last_notified_gw"], 15)
        league = json.loads((self.root / "data" / "league.json").read_text())
        self.assertIn("captain", league["managers"][0]["history"]["15"])

    def test_backfill_capped_at_five_per_run(self):
        self.seed_state(last_notified=15)
        self.run_main(FakeApi(finished_events={15}, fixtures_state="all_done"),
                      FakeLine(), now=NIGHT)
        files = sorted(p.name for p in (self.root / "data" / "gw").glob("*.json"))
        self.assertEqual(len(files), 6)  # GW15 + 5 older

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

    def test_dry_run_writes_nothing_and_pushes_nothing(self):
        self.seed_state(last_notified=14)
        before = (self.root / "data.json").read_text()
        line = FakeLine()
        env = dict(self.env, DRY_RUN="1")
        out = self.run_main(FakeApi(finished_events={15}, fixtures_state="all_done"),
                            line, env=env)
        self.assertEqual(line.pushed, [])
        self.assertFalse((self.root / "data").exists())
        self.assertEqual((self.root / "data.json").read_text(), before)
        self.assertIn("DRY_RUN", out)
        self.assertIn("Team", out)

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

    def test_quota_tight_skips_live_keeps_final(self):
        self.seed_state(last_notified=13)
        line = FakeLine(quota=Quota(limit=200, used=155, members=10))
        # GW14 finished (final due) and GW15 has 2 fixtures finished (live due)
        self.run_main(FakeApi(current=15), line)
        self.assertEqual(len(line.pushed), 1)
        meta = self.meta()
        self.assertEqual(meta["last_notified_gw"], 14)
        self.assertEqual(meta["bot"]["last_live_block_key"], "")

    def test_live_sent_once_on_morning_not_at_night(self):
        self.seed_state(last_notified=14)
        line = FakeLine()
        self.run_main(FakeApi(), line, now=NIGHT)
        self.assertEqual(line.pushed, [])
        self.run_main(FakeApi(), line, now=MORNING)
        self.assertEqual(len(line.pushed), 1)
        self.assertIn("2/3", line.pushed[0])
        self.assertEqual(self.meta()["bot"]["last_live_block_key"], "15:2")
        self.run_main(FakeApi(), line, now=MORNING)  # cap: one live per GW
        self.assertEqual(len(line.pushed), 1)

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
        self.assertNotIn("403", out)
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


if __name__ == "__main__":
    unittest.main()
