"""Saving the bot team: refresh times, the deadline lock, points without chips, failures."""
import contextlib
import io
import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

from fpl import botpicks, gate
from fpl import run as bot
from tests.factories import fixture, live_element

DEADLINE = datetime(2026, 12, 26, 11, 0, tzinfo=timezone.utc)
NOW = DEADLINE - timedelta(days=2)
STAMP = "2026-12-24T18:00:00+07:00"
EVENTS = [{"id": 6, "finished": True, "deadline_time": "2026-12-19T11:00:00Z"},
          {"id": 7, "finished": False, "deadline_time": "2026-12-26T11:00:00Z"},
          {"id": 8, "finished": False, "deadline_time": "2027-01-02T11:00:00Z"}]
KINDS = [1, 2, 2, 2, 3, 3, 3, 3, 3, 4, 4, 1, 2, 2, 4]  # XI (3-5-2), then bench
ELEMENTS = [{"id": i, "web_name": "Player %d" % i, "code": 1000 + i, "element_type": k,
             "team": (i % 6) + 1} for i, k in enumerate(KINDS, 1)]
TEAMS = [{"id": t, "short_name": "T%d" % t, "name": "Club %d" % t, "code": 900 + t}
         for t in range(1, 7)]
BOOTSTRAP = {"events": EVENTS, "elements": ELEMENTS, "teams": TEAMS, "total_players": 1000}


def team(captain=10):
    rows = [{"el": e["id"], "name": e["web_name"], "team": e["team"], "pos": e["element_type"],
             "cost": 60, "score": 4.26, "why": {"base": 0.3, "attack": 4.0}} for e in ELEMENTS]
    return {"gw": 7, "formation": "3-5-2", "cost": 900, "predicted": 51.1, "captain": captain,
            "vice": 9, "starters": rows[:11], "bench": rows[11:]}


def matches(done):
    return [fixture(i, 7, 2 * i - 1, 2 * i, started=done, finished_provisional=done,
                    finished=done) for i in (1, 2, 3)]


class Api:
    def __init__(self, minutes=None):
        self.minutes, self.calls = minutes or {}, []

    def live(self, gw):
        self.calls.append(gw)
        return {"elements": [live_element(i, self.minutes.get(i, 90), 0
                                          if self.minutes.get(i, 90) == 0 else i)
                             for i in range(1, 16)]}


class BotPicksTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def refresh(self, now=NOW, clock=None, picked=None, api=None):
        with mock.patch.object(botpicks.botteam, "pick", return_value=picked or team()) as pick:
            out = botpicks.refresh(self.root, api or Api(), BOOTSTRAP, matches(False),
                                   clock or (lambda: now), now.isoformat())
        self.pick = pick
        return out

    def points(self, done=True, minutes=None):
        return botpicks.add_points(self.root, Api(minutes), 7, matches(done),
                                   {e["id"]: e for e in ELEMENTS}, {t["id"]: t for t in TEAMS},
                                   STAMP)

    def test_saves_the_next_gw_with_past_results_only(self):
        api = Api()
        self.assertEqual(self.refresh(api=api), 7)
        self.assertEqual(api.calls, [6])
        doc = botpicks.read(self.root, 7)
        self.assertEqual((doc["bot"]["cost"], doc["bot"]["predicted"], doc["final"]),
                         (900, 51.1, False))
        self.assertEqual(doc["bot"]["xp"]["10"], 4.3)
        self.assertEqual(doc["bot"]["why"]["10"], {"base": 0.3, "attack": 4.0})
        squad = doc["squads"]["0"]
        self.assertEqual((squad["chip"], squad["hit"], len(squad["picks"])), (None, 0, 15))
        self.assertEqual([p["mult"] for p in squad["picks"]],
                         [1] * 9 + [2] + [1] + [0] * 4)

    def test_refreshes_every_6_hours_and_always_near_the_deadline(self):
        self.refresh()
        self.assertIsNone(self.refresh(now=NOW + timedelta(hours=5)))
        self.assertEqual(self.refresh(now=NOW + timedelta(hours=6)), 7)
        self.refresh(now=DEADLINE - timedelta(hours=2))
        self.assertEqual(self.refresh(now=DEADLINE - timedelta(hours=1), picked=team(1)), 7)
        self.assertTrue(botpicks.read(self.root, 7)["squads"]["0"]["picks"][0]["c"])

    def test_picks_saved_without_reasons_are_refreshed_at_once(self):
        self.refresh()
        file = botpicks.path(self.root, 7)
        doc = json.loads(file.read_text(encoding="utf-8"))
        del doc["bot"]["why"]
        file.write_text(json.dumps(doc), encoding="utf-8")
        self.assertEqual(self.refresh(), 7)
        self.assertIsNone(self.refresh())

    def test_saves_both_models_and_line_reads_model_b(self):
        rows = {"A": team(1), "B": team(10)}
        with mock.patch.object(botpicks.botteam, "pick",
                               side_effect=lambda *a: rows[a[6]]):
            botpicks.refresh(self.root, Api(), BOOTSTRAP, matches(False), lambda: NOW, STAMP)
        found = {}
        for folder in ("", "a"):
            doc = botpicks.read(self.root, 7, folder)
            captain = next(p["el"] for p in doc["squads"]["0"]["picks"] if p["c"])
            found[folder] = (doc["bot"]["model"], captain)
        self.assertEqual(found, {"": ("B", 10), "a": ("A", 1)})
        self.assertTrue(self.points())
        self.assertGreater(*(botpicks.read(self.root, 7, f)["live"]["standings"][0]["net"]
                             for f in ("", "a")))
        botpicks.write_index(self.root)
        index = json.loads((self.root / "data" / "bot" / "index.json").read_text("utf-8"))
        self.assertEqual([r["gw"] for r in index["gws"]], [7])
        self.assertEqual({m: [(r["gw"], r["folder"]) for r in rows]
                          for m, rows in index["models"].items()}, {"A": [(7, "a")], "B": [(7, "")]})

    def test_a_team_of_the_older_model_is_picked_again_or_listed_as_model_a(self):
        self.refresh()
        file = botpicks.path(self.root, 7)
        doc = json.loads(file.read_text(encoding="utf-8"))
        del doc["bot"]["model"]
        file.write_text(json.dumps(doc), encoding="utf-8")
        botpicks.path(self.root, 7, "a").unlink()
        botpicks.write_index(self.root)
        index = json.loads((self.root / "data" / "bot" / "index.json").read_text("utf-8"))
        self.assertEqual([len(index["models"][m]) for m in "AB"], [1, 0])
        self.assertEqual(self.refresh(), 7)
        self.assertEqual(botpicks.read(self.root, 7)["bot"]["model"], "B")

    def test_uses_odds_only_when_every_match_has_them(self):
        def refresh(rows):
            api = Api()
            api.match_odds = mock.Mock(return_value=[
                "Div,HomeTeam,AwayTeam,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5\n"
                + "".join("E0,Club %d,Club %d,2,3.5,4,1.9,1.9\n" % r for r in rows)])
            botpicks.path(self.root, 7).unlink(missing_ok=True)
            self.assertEqual(self.refresh(api=api), 7)
            api.match_odds.assert_called_once_with(2026)
            self.assertNotIn("matches", botpicks.read(self.root, 7, "a")["bot"])
            info = botpicks.read(self.root, 7)["bot"]
            return len(self.pick.call_args.args[5]), info["odds"], sorted(info.get("matches", {}))
        self.assertEqual(refresh([(1, 2), (3, 4), (5, 6)]), (3, True, ["1", "2", "3"]))
        self.assertEqual(refresh([(1, 2), (3, 4)]), (2, False, []))

    def test_picks_without_odds_when_the_download_fails(self):
        api = Api()
        api.match_odds = mock.Mock(side_effect=OSError("down"))
        self.assertEqual(self.refresh(api=api), 7)
        self.assertEqual(self.pick.call_args.args[5], {})
        self.assertFalse(botpicks.read(self.root, 7)["bot"]["odds"])

    def test_logs_why_odds_were_not_used(self):
        head = "Div,HomeTeam,AwayTeam,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5\n"
        row = "E0,Club 1,Club 2,2,3.5,4,1.9,1.9\n"
        for odds, expected in (
                ({"return_value": [head + row]},
                 "Bookmaker odds for 1 of 3 matches in GW7, 1 in the season"),
                ({"side_effect": OSError("secret detail")},
                 "Bookmaker odds unavailable (OSError)")):
            lines, api = [], Api()
            api.match_odds = mock.Mock(**odds)
            with mock.patch.object(botpicks.botteam, "pick", return_value=team()):
                botpicks.refresh(self.root, api, BOOTSTRAP, matches(False),
                                 lambda: DEADLINE - timedelta(hours=1), STAMP, lines.append)
            self.assertEqual(lines, [expected])

    def test_never_changes_after_the_deadline(self):
        self.refresh()
        before = botpicks.path(self.root, 7).read_bytes()
        self.assertEqual(self.refresh(now=DEADLINE, picked=team(1)), 8)  # the next GW instead
        # The deadline passes while the bot is still picking.
        times = iter([DEADLINE - timedelta(seconds=1), DEADLINE + timedelta(seconds=1)])
        self.assertIsNone(self.refresh(clock=lambda: next(times), picked=team(1)))
        self.assertEqual(botpicks.path(self.root, 7).read_bytes(), before)

    def test_points_use_the_captain_once_and_no_chip(self):
        self.refresh()
        self.assertTrue(self.points())
        doc = botpicks.read(self.root, 7)
        # Players 1 to 11 score their id, the captain (10) twice; the bench does not count.
        self.assertEqual(doc["live"]["standings"][0]["net"], sum(range(1, 12)) + 10)
        self.assertIsNone(doc["squads"]["0"]["chip"])
        self.assertTrue(doc["final"])
        self.assertEqual(doc["bot"]["predicted"], 51.1)
        self.assertFalse(self.points(minutes={10: 0}))  # final: frozen

    def test_points_with_a_substitute_and_the_vice_captain(self):
        self.refresh()
        self.points(minutes={10: 0})
        doc = botpicks.read(self.root, 7)
        self.assertEqual(doc["squads"]["0"]["autosubs"], [{"out": 10, "in": 13}])
        self.assertEqual(doc["live"]["standings"][0]["net"], sum(range(1, 12)) - 10 + 13 + 9)

    def test_points_without_a_team_or_a_change(self):
        self.assertFalse(self.points())
        self.refresh()
        self.assertTrue(self.points(done=False))
        self.assertFalse(self.points(done=False))

    def test_index_lists_the_newest_first(self):
        self.refresh()
        self.points()
        self.refresh(now=DEADLINE)
        self.assertTrue(botpicks.write_index(self.root))
        doc = json.loads((self.root / "data" / "bot" / "index.json").read_text())
        self.assertEqual([(g["gw"], g["points"], g["started"], g["final"]) for g in doc["gws"]],
                         [(8, 0, False, False), (7, 76, True, True)])
        self.assertFalse(botpicks.write_index(self.root))

    def test_a_failure_does_not_stop_the_run(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), \
                mock.patch.object(botpicks, "refresh", side_effect=RuntimeError("secret text")):
            bot._bot_team(self.root, Api(), BOOTSTRAP, [], 6, [], NOW, lambda: NOW)
        self.assertIn("Bot team skipped (RuntimeError)", out.getvalue())
        self.assertNotIn("secret text", out.getvalue())

    def test_gate_runs_in_the_last_90_minutes(self):
        season = self.root / "data" / "season"
        season.mkdir(parents=True)
        (season / "fixtures.json").write_text(json.dumps({
            "schema_version": 1, "deadlines": {"8": "2027-01-01T18:30:00Z"},
            "fixtures": [{"id": 1, "gw": 8, "ko": "2027-01-02T20:00:00Z", "home": 1, "away": 2}]}))
        (self.root / "data" / "meta.json").write_text(json.dumps({"max_gw": 7,
                                                                  "last_notified_gw": 7}))
        at = lambda h, m: gate.evaluate(self.root, datetime(2027, 1, 1, h, m,
                                                            tzinfo=timezone.utc))
        self.assertEqual(at(17, 7), (True, "bot-team"))
        self.assertNotEqual(at(16, 37)[1], "bot-team")
        self.assertNotEqual(at(18, 30)[1], "bot-team")


if __name__ == "__main__":
    unittest.main()
