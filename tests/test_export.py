import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fpl import export
from fpl.live import LiveRow
from tests import factories as f


def team(id, short, name, code):
    return {"id": id, "short_name": short, "name": name, "code": code}


def el(id, web_name, team_id, element_type, code):
    return {"id": id, "web_name": web_name, "team": team_id,
            "element_type": element_type, "code": code,
            "news": "knock", "birth_date": "1999-01-01",
            "photo": "123.jpg"}


TEAMS = {t["id"]: t for t in (team(1, "NOR", "Northbridge", 901),
                              team(2, "HAR", "Harbour Town", 902),
                              team(3, "LAK", "Lakeside", 903),
                              team(4, "MOO", "Moorland", 904))}
ELEMENTS = {e["id"]: e for e in (
    el(9001, "Striker", 2, 4, 123456),
    el(9002, "Winger", 1, 3, 123457),
    el(9003, "Playmaker", 1, 3, 123458),
    el(9004, "Hitman", 2, 4, 123459),
    el(9005, "Backline", 3, 2, 123460),
    el(9010, "Outgoing", 4, 3, 123461),
    el(9012, "Reserve", 4, 2, 123462),
)}


def stat(identifier, h=(), a=()):
    return {"identifier": identifier,
            "h": [{"element": e, "value": v} for e, v in h],
            "a": [{"element": e, "value": v} for e, v in a]}


def make_fixtures():
    done = f.fixture(145, 15, 1, 2, started=True, finished_provisional=True,
                     finished=False)
    done.update(minutes=90, kickoff_time="2026-12-12T15:00:00Z",
                team_h_score=0, team_a_score=2)
    done["stats"] = [stat("goals_scored", a=[(9001, 2)]),
                     stat("assists", h=[(9003, 1)]),
                     stat("bonus"),
                     stat("bps", h=[(9002, 20)], a=[(9001, 40), (9004, 30)])]
    pre = f.fixture(141, 15, 3, 4, started=False, finished_provisional=False,
                    finished=False)
    pre.update(minutes=0, kickoff_time="2026-12-13T14:00:00Z",
               team_h_score=None, team_a_score=None)
    postponed = f.fixture(150, None, 1, 3, started=False, finished_provisional=False,
                          finished=False)
    postponed.update(minutes=0, kickoff_time=None, team_h_score=None,
                     team_a_score=None)
    return [done, pre, postponed]


LIVE = {
    9001: f.live_element(9001, 90, 13, bonus=0),
    9002: f.live_element(9002, 90, 2),
    9003: f.live_element(9003, 90, 5),
    9004: f.live_element(9004, 90, 6),
    9005: f.live_element(9005, 0, 0),
    9010: f.live_element(9010, 0, 0),
    9012: f.live_element(9012, 0, 0),
}


def make_inputs():
    picks = {
        # Triple Captain on 9001, -4 hit, one transfer, auto-sub 9005 -> 9012
        1001: f.picks_response(
            [f.pick(9001, 1, 3, is_captain=True), f.pick(9002, 2, 1, is_vice_captain=True),
             f.pick(9005, 3), f.pick(9012, 12)],
            active_chip="3xc", transfers_cost=4),
        1002: f.picks_response(
            [f.pick(9004, 1, 2, is_captain=True), f.pick(9001, 2, 1),
             f.pick(9003, 12, 0)],
            transfers_cost=0),
        1003: f.picks_response([f.pick(9003, 1, 2, is_captain=True)]),
    }
    transfers = {
        1001: [{"element_in": 9001, "element_out": 9010, "event": 15},
               {"element_in": 9002, "element_out": 9003, "event": 14}],
        1002: [], 1003: [],
    }
    rows = [LiveRow(1002, 20, 0, 20, cap_pts=4, vc_pts=0, goals=1),
            LiveRow(1001, 45, 4, 41, autosubs=[{"out": 9005, "in": 9012}],
                    captain_points=39, cap_pts=13, vc_pts=5, goals=3),
            LiveRow(1003, 10, 0, 10, provisional=True)]
    return picks, transfers, rows


def build_gw(**kw):
    picks, transfers, rows = make_inputs()
    args = dict(gw=15, fixtures=make_fixtures(), live_rows=rows,
                picks_by_manager=picks, transfers_by_manager=transfers,
                elements=ELEMENTS, teams=TEAMS, live=LIVE,
                updated_at="2026-12-14T08:17:05+07:00")
    args.update(kw)
    return export.gw_file(**args)


class WriteIfChangedTest(unittest.TestCase):
    def test_unchanged_content_not_rewritten(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "sub" / "x.json"
            self.assertTrue(export.write_if_changed(p, {"a": "ก"}))
            self.assertEqual(p.read_text(encoding="utf-8"),
                             json.dumps({"a": "ก"}, ensure_ascii=False, indent=2))
            mtime = p.stat().st_mtime_ns
            self.assertFalse(export.write_if_changed(p, {"a": "ก"}))
            self.assertEqual(p.stat().st_mtime_ns, mtime)
            self.assertTrue(export.write_if_changed(p, {"a": "b"}))


class LegacyTest(unittest.TestCase):
    def test_legacy_shape_byte_compatible(self):
        meta = {"max_gw": 2, "last_notified_gw": 1, "last_live_gw": 2,
                "last_live_finished_count": 3, "schema_version": 1}
        league = {"league_name": "Synthetic Cup", "managers": [
            {"id": 1001, "team_name": "Kettle FC", "player_name": "Manager One",
             "history": {"1": {"raw": 50, "hit": 4, "net": 46, "total": 50,
                               "bench": 3, "chip": None}}}]}
        expected = """{
  "league_name": "Synthetic Cup",
  "max_gw": 2,
  "last_notified_gw": 1,
  "last_live_gw": 2,
  "last_live_finished_count": 3,
  "managers": [
    {
      "id": 1001,
      "team_name": "Kettle FC",
      "player_name": "Manager One",
      "history": {
        "1": {
          "raw": 50,
          "hit": 4,
          "net": 46,
          "total": 50
        }
      }
    }
  ]
}"""
        got = json.dumps(export.league_json(meta, league),
                         ensure_ascii=False, indent=2)
        self.assertEqual(got, expected)

    def test_new_manager_without_history_exported_with_empty_history(self):
        meta = {"max_gw": 5, "last_notified_gw": 4, "last_live_gw": 5,
                "last_live_finished_count": 0}
        league = {"league_name": "L", "managers": [
            {"id": 7, "team_name": "Newcomers", "player_name": "Manager Seven"}]}
        out = export.league_json(meta, league)
        self.assertEqual(out["managers"][0]["history"], {})

    def test_league_json_keeps_captain_when_known(self):
        meta = {"max_gw": 1, "last_notified_gw": 0, "last_live_gw": 0,
                "last_live_finished_count": 0}
        league = {"league_name": "L", "managers": [
            {"id": 1, "team_name": "T", "player_name": "P",
             "history": {"1": {"raw": 1, "hit": 0, "net": 1, "total": 1,
                               "captain": {"el": 9001, "points": 8}},
                         "2": {"raw": 2, "hit": 0, "net": 2, "total": 3}}}]}
        hist = export.league_json(meta, league)["managers"][0]["history"]
        self.assertEqual(hist["1"]["captain"], {"el": 9001, "points": 8})
        self.assertNotIn("captain", hist["2"])

    def test_tb_written_to_history_and_gw_file(self):
        meta = {"max_gw": 1, "last_notified_gw": 0, "last_live_gw": 0,
                "last_live_finished_count": 0}
        league = {"league_name": "L", "managers": [
            {"id": 1, "team_name": "T", "player_name": "P",
             "history": {"1": {"raw": 1, "hit": 0, "net": 1, "total": 1, "tb": [6, 2, 1]},
                         "2": {"raw": 2, "hit": 0, "net": 2, "total": 3}}}]}
        hist = export.league_json(meta, league)["managers"][0]["history"]
        self.assertEqual(hist["1"]["tb"], [6, 2, 1])
        self.assertNotIn("tb", hist["2"])
        standings = build_gw()["live"]["standings"]
        self.assertEqual({s["id"]: s["tb"] for s in standings},
                         {1001: [13, 5, 3], 1002: [4, 0, 1], 1003: [0, 0, 0]})

    def test_league_json_written_under_data_not_root(self):
        meta = {"max_gw": 1, "last_notified_gw": 0, "last_live_gw": 0,
                "last_live_finished_count": 0}
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            self.assertTrue(export.write_league(root, meta,
                                                {"league_name": "L", "managers": []}))
            self.assertTrue((root / "data" / "league.json").exists())
            self.assertFalse((root / "data.json").exists())

    def test_write_league_has_no_trailing_newline(self):
        meta = {"max_gw": 1, "last_notified_gw": 0, "last_live_gw": 0,
                "last_live_finished_count": 0}
        with tempfile.TemporaryDirectory() as d:
            self.assertTrue(export.write_league(Path(d), meta,
                                                {"league_name": "L", "managers": []}))
            self.assertFalse((Path(d) / "data" / "league.json").read_text().endswith("\n"))


class MetaTest(unittest.TestCase):
    def test_meta_has_schema_version_and_bangkok_timestamp(self):
        now = datetime(2026, 12, 13, 14, 5, tzinfo=timezone.utc)
        m = export.build_meta(max_gw=15, last_notified_gw=14, last_live_gw=15,
                              last_live_finished_count=4, bot={"month": "2026-12"},
                              now=now)
        self.assertEqual(m["schema_version"], 1)
        self.assertEqual(m["updated_at"], "2026-12-13T21:05:00+07:00")
        self.assertEqual(m["max_gw"], 15)
        self.assertEqual(m["bot"], {"month": "2026-12"})
        datetime.fromisoformat(m["updated_at"])


class ExportAllTest(unittest.TestCase):
    def _run(self, root, gw_files, finalized):
        meta = export.build_meta(max_gw=15, last_notified_gw=14, last_live_gw=15,
                                 last_live_finished_count=1,
                                 now=datetime(2026, 12, 14, tzinfo=timezone.utc))
        league = {"schema_version": 1, "league_name": "L", "managers": []}
        return export.export_all(root, meta=meta, league=league,
                                 teams={"teams": []}, season_fixtures={"fixtures": []},
                                 gw_files=gw_files, finalized_gws=finalized)

    def test_finalized_gw_file_frozen(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            (root / "data" / "gw").mkdir(parents=True)
            frozen = root / "data" / "gw" / "14.json"
            frozen.write_text(json.dumps({"gw": 14, "final": True, "x": "old"}))
            changed = self._run(root, {14: {"gw": 14}, 15: {"gw": 15}}, {14})
            self.assertEqual(json.loads(frozen.read_text())["x"], "old")
            self.assertNotIn(frozen, changed)
            self.assertIn(root / "data" / "gw" / "15.json", changed)
            self.assertTrue((root / "data" / "meta.json").exists())
            self.assertTrue((root / "data" / "season" / "teams.json").exists())
            self.assertTrue((root / "data" / "league.json").exists())
            self.assertFalse((root / "data.json").exists())

    def test_finalized_gw_nonfinal_file_is_overwritten(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            (root / "data" / "gw").mkdir(parents=True)
            stale = root / "data" / "gw" / "14.json"
            stale.write_text(json.dumps({"gw": 14, "final": False}))
            changed = self._run(root, {14: {"gw": 14, "final": True}}, {14})
            self.assertIn(stale, changed)
            self.assertTrue(json.loads(stale.read_text())["final"])
            stale.write_text("{not json")
            self._run(root, {14: {"gw": 14, "final": True}}, {14})
            self.assertTrue(json.loads(stale.read_text())["final"])

    def test_finalized_gw_written_when_file_missing(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            self._run(root, {14: {"gw": 14}}, {14})
            self.assertTrue((root / "data" / "gw" / "14.json").exists())

    def test_second_run_changes_nothing(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            self._run(root, {15: {"gw": 15}}, set())
            self.assertEqual(self._run(root, {15: {"gw": 15}}, set()), [])


class GwFileTest(unittest.TestCase):
    def test_gw_file_has_no_manager_names_or_news(self):
        text = json.dumps(build_gw(), ensure_ascii=False)
        for banned in ("news", "birth_date", "photo", "http", ".jpg", ".png",
                       "player_name", "team_name", "knock", "Manager"):
            self.assertNotIn(banned, text)
        self.assertIn("Striker", text)  # footballer web_name allowed

    def test_gw_file_matches_contract(self):
        g = build_gw()
        self.assertEqual(list(g), ["schema_version", "gw", "updated_at", "final",
                                   "teams", "fixtures", "players", "squads", "live"])
        self.assertEqual((g["schema_version"], g["gw"], g["final"]), (1, 15, False))
        self.assertEqual(g["updated_at"], "2026-12-14T08:17:05+07:00")
        self.assertEqual(g["teams"]["2"], {"short": "HAR", "name": "Harbour Town",
                                           "code": 902})
        # postponed fixture excluded
        self.assertEqual([x["id"] for x in g["fixtures"]], [145, 141])
        fx = g["fixtures"][0]
        self.assertEqual(fx, {
            "id": 145, "ko": "2026-12-12T15:00:00Z", "home": 1, "away": 2,
            "home_score": 0, "away_score": 2, "status": "ft_provisional",
            "minutes": 90, "goals": [[9001, 2]], "assists": [[9003, 1]],
            "bonus": [[9001, 3], [9004, 2], [9002, 1]]})
        pre = g["fixtures"][1]
        self.assertEqual((pre["status"], pre["home_score"], pre["minutes"]),
                         ("pre", None, 0))
        self.assertEqual((pre["goals"], pre["assists"], pre["bonus"]), ([], [], []))

        players = {p["el"]: p for p in g["players"]}
        self.assertEqual(players[9001], {
            "el": 9001, "name": "Striker", "team": 2, "pos": 4, "code": 123456,
            "pts": 16, "min": 90, "owners": [1001, 1002], "captains": [1001],
            "bench": [],
            "exp": [{"fx": 145, "s": [["provisional_bonus", 3, 3]]}], "st": {}})
        # 13 live + 3 provisional bonus (LIVE has no explain here; see ExplainTest)
        self.assertIn(9010, players)  # transferred out, not in any squad
        self.assertEqual(players[9010]["owners"], [])
        self.assertEqual(players[9012]["bench"], [1001])
        self.assertEqual(players[9003]["bench"], [1002])
        self.assertEqual(list(players), sorted(players))
        for p in players.values():
            self.assertEqual(set(p), {"el", "name", "team", "pos", "code", "pts",
                                      "min", "owners", "captains", "bench", "exp", "st"})

        s = g["squads"]["1001"]
        self.assertEqual(s, {
            "picks": [{"el": 9001, "pos": 1, "mult": 3, "c": True, "vc": False},
                      {"el": 9002, "pos": 2, "mult": 1, "c": False, "vc": True},
                      {"el": 9005, "pos": 3, "mult": 1, "c": False, "vc": False},
                      {"el": 9012, "pos": 12, "mult": 1, "c": False, "vc": False}],
            "chip": "3xc", "hit": 4,
            "transfers": {"in": [9001], "out": [9010]},
            "autosubs": [{"out": 9005, "in": 9012}]})
        s2 = g["squads"]["1002"]
        self.assertEqual((s2["chip"], s2["hit"], s2["autosubs"]), (None, 0, []))
        self.assertEqual(s2["transfers"], {"in": [], "out": []})

        self.assertEqual(g["live"], {
            "finished_fixtures": 1, "total_fixtures": 2, "provisional": True,
            "standings": [
                {"id": 1001, "raw": 45, "hit": 4, "net": 41, "captain_points": 39,
                 "tb": [13, 5, 3]},
                {"id": 1002, "raw": 20, "hit": 0, "net": 20, "captain_points": 0,
                 "tb": [4, 0, 1]},
                {"id": 1003, "raw": 10, "hit": 0, "net": 10, "captain_points": 0,
                 "tb": [0, 0, 0]}]})

    def test_final_gw_flag(self):
        fixtures = make_fixtures()
        for fx in fixtures:
            fx.update(started=True, finished_provisional=True, finished=True)
        g = build_gw(fixtures=fixtures)
        self.assertTrue(g["final"])
        self.assertFalse(g["live"]["provisional"])
        self.assertEqual({x["status"] for x in g["fixtures"]}, {"ft"})

    def test_default_updated_at_is_bangkok(self):
        g = build_gw(updated_at=None)
        self.assertTrue(g["updated_at"].endswith("+07:00"))


def explain(fixture, *stats):
    return {"fixture": fixture,
            "stats": [{"identifier": i, "points": p, "value": v, "points_modification": 0}
                      for i, v, p in stats]}


def with_explain(base, *blocks, bonus=0):
    e = dict(base, stats=dict(base["stats"], bonus=bonus))
    e["explain"] = list(blocks)
    e["stats"]["total_points"] = sum(st["points"] for b in blocks for st in b["stats"])
    return e


def exp_sum(player):
    return sum(line[2] for item in player["exp"] for line in item["s"])


class ExplainTest(unittest.TestCase):
    def players(self, live, **kw):
        return {p["el"]: p for p in build_gw(live=live, **kw)["players"]}

    def test_breakdown_keeps_minutes_and_scoring_stats_and_adds_provisional_bonus(self):
        live = dict(LIVE)
        live[9001] = with_explain(LIVE[9001], explain(
            145, ("minutes", 90, 2), ("goals_scored", 2, 8), ("bps", 40, 0),
            ("saves", 1, 0), ("yellow_cards", 1, -1)))
        p = self.players(live)[9001]
        self.assertEqual(p["exp"], [{"fx": 145, "s": [
            ["minutes", 90, 2], ["goals_scored", 2, 8], ["yellow_cards", 1, -1],
            ["provisional_bonus", 3, 3]]}])
        self.assertEqual(p["pts"], 12)  # 9 live + 3 provisional bonus
        self.assertEqual(exp_sum(p), p["pts"])

    def test_confirmed_bonus_is_not_added_twice(self):
        live = dict(LIVE)
        live[9001] = with_explain(LIVE[9001], explain(
            145, ("minutes", 90, 2), ("goals_scored", 2, 8), ("bonus", 3, 3)), bonus=3)
        p = self.players(live)[9001]
        self.assertEqual(p["exp"], [{"fx": 145, "s": [
            ["minutes", 90, 2], ["goals_scored", 2, 8], ["bonus", 3, 3]]}])
        self.assertEqual((p["pts"], exp_sum(p)), (13, 13))

    def test_double_gameweek_has_one_item_per_fixture(self):
        fixtures = make_fixtures()
        second = f.fixture(146, 15, 4, 2, started=True, finished_provisional=True,
                           finished=True)
        second.update(minutes=90, kickoff_time="2026-12-14T15:00:00Z",
                      team_h_score=1, team_a_score=1)
        fixtures.append(second)
        live = dict(LIVE)
        live[9001] = with_explain(
            LIVE[9001],
            explain(145, ("minutes", 90, 2), ("goals_scored", 2, 8)),
            explain(146, ("minutes", 30, 1), ("goals_conceded", 1, 0)))
        p = self.players(live, fixtures=fixtures)[9001]
        self.assertEqual(p["exp"], [
            {"fx": 145, "s": [["minutes", 90, 2], ["goals_scored", 2, 8],
                              ["provisional_bonus", 3, 3]]},
            {"fx": 146, "s": [["minutes", 30, 1]]}])
        self.assertEqual((p["pts"], exp_sum(p)), (14, 14))

    def test_blank_or_not_started_player_has_empty_breakdown(self):
        players = self.players(dict(LIVE))
        self.assertEqual(players[9005]["exp"], [])  # LAK: fixture not started
        self.assertEqual(players[9010]["exp"], [])

    def test_breakdown_bytes_stay_in_data_format(self):
        live = dict(LIVE)
        live[9001] = with_explain(LIVE[9001], explain(145, ("minutes", 90, 2)))
        text = export._dumps(build_gw(live=live))
        self.assertFalse(text.endswith("\n"))
        self.assertIn('"exp": [', text)
        self.assertNotIn("explain", text)
        self.assertNotIn("points_modification", text)


class ExtraStatsTest(unittest.TestCase):
    def test_keeps_non_zero_extra_stats_as_numbers(self):
        stats = {"minutes": 90, "bps": 27, "saves": 4, "defensive_contribution": 0,
                 "expected_goals": "0.456", "expected_assists": "0.00",
                 "expected_goals_conceded": "1.20", "tackles": 3, "total_points": 6}
        self.assertEqual(export._extra_stats(stats), {
            "bps": 27, "saves": 4, "expected_goals": 0.46, "expected_goals_conceded": 1.2})

    def test_negative_bps_is_kept(self):
        self.assertEqual(export._extra_stats({"minutes": 12, "bps": -3}), {"bps": -3})

    def test_empty_when_not_played_or_unreadable(self):
        self.assertEqual(export._extra_stats({"minutes": 0, "bps": 3}), {})
        self.assertEqual(export._extra_stats(None), {})
        self.assertEqual(export._extra_stats({"minutes": 90, "expected_goals": "n/a",
                                              "saves": True}), {})

    def test_gw_file_writes_st_after_exp(self):
        live = dict(LIVE)
        live[9001] = with_explain(LIVE[9001], explain(145, ("minutes", 90, 2)))
        live[9001]["stats"].update(minutes=90, bps=18, expected_goals="0.31")
        p = {p["el"]: p for p in build_gw(live=live)["players"]}[9001]
        self.assertEqual(p["st"], {"bps": 18, "expected_goals": 0.31})
        self.assertEqual(list(p)[-2:], ["exp", "st"])


class AddBreakdownsTest(unittest.TestCase):
    def frozen(self, gw, *players, final=True):
        return {"schema_version": 1, "gw": gw, "final": final, "fixtures": [],
                "players": [dict(p) for p in players], "squads": {}}

    def write(self, root, data):
        gwdir = root / "data" / "gw"
        gwdir.mkdir(parents=True, exist_ok=True)
        path = gwdir / ("%d.json" % data["gw"])
        path.write_text(export._dumps(data), encoding="utf-8")
        return path

    def live(self, el, *blocks):
        return {el: {"id": el, "stats": {}, "explain": list(blocks)}}

    def test_adds_only_exp_and_keeps_everything_else(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            old = self.frozen(3, {"el": 9001, "name": "Striker", "pts": 10, "min": 90})
            path = self.write(root, old)
            live = self.live(9001, explain(145, ("minutes", 90, 2), ("goals_scored", 2, 8),
                                           ("bps", 40, 0)))
            live[9001]["stats"] = {"minutes": 90, "bps": 40, "saves": 0, "expected_goals": "0.45",
                                   "expected_assists": "0.00", "total_points": 10}
            done = export.add_breakdowns(root, [3], lambda n: live)
            self.assertEqual(done, [3])
            text = path.read_text(encoding="utf-8")
            self.assertFalse(text.endswith("\n"))
            new = json.loads(text)
            player = new["players"][0]
            self.assertEqual(player["exp"], [{"fx": 145, "s": [
                ["minutes", 90, 2], ["goals_scored", 2, 8]]}])
            self.assertEqual(player["st"], {"bps": 40, "expected_goals": 0.45})
            self.assertEqual(list(player)[-2:], ["exp", "st"])
            del player["exp"], player["st"]
            self.assertEqual(new, old)

    def test_skips_a_player_whose_breakdown_does_not_add_up(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            path = self.write(root, self.frozen(
                3, {"el": 9001, "pts": 7}, {"el": 9002, "pts": 2}))
            live = {**self.live(9001, explain(145, ("minutes", 90, 2))),
                    **self.live(9002, explain(145, ("minutes", 90, 2)))}
            export.add_breakdowns(root, [3], lambda n: live)
            players = {p["el"]: p for p in json.loads(path.read_text())["players"]}
            self.assertNotIn("exp", players[9001])
            self.assertEqual(players[9001]["st"], {})  # processed: not retried every run
            fetched = []
            self.assertEqual(export.add_breakdowns(root, [3], lambda n: fetched.append(n) or {}), [])
            self.assertEqual(fetched, [])
            self.assertEqual(players[9002]["exp"], [{"fx": 145, "s": [["minutes", 90, 2]]}])

    def test_blank_player_gets_an_empty_breakdown(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            path = self.write(root, self.frozen(3, {"el": 9010, "pts": 0}))
            export.add_breakdowns(root, [3], lambda n: {})
            self.assertEqual(json.loads(path.read_text())["players"][0]["exp"], [])

    def test_skips_live_files_and_files_that_have_it(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            self.write(root, self.frozen(1, {"el": 9001, "pts": 0}, final=False))
            self.write(root, self.frozen(2, {"el": 9001, "pts": 0, "exp": [], "st": {}}))
            fetched = []
            done = export.add_breakdowns(root, [1, 2, 3], lambda n: fetched.append(n) or {})
            self.assertEqual((done, fetched), ([], []))

    def test_limit_and_stop_on_failed_fetch(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            for n in range(1, 5):
                self.write(root, self.frozen(n, {"el": 9001, "pts": 0}))
            fetched = []
            done = export.add_breakdowns(root, range(1, 5), lambda n: fetched.append(n) or {},
                                         limit=2)
            self.assertEqual((done, fetched), ([1, 2], [1, 2]))
            done = export.add_breakdowns(root, range(1, 5), lambda n: None)
            self.assertEqual(done, [])
            self.assertNotIn("exp", json.loads(
                (root / "data" / "gw" / "3.json").read_text())["players"][0])


class BackfillTest(unittest.TestCase):
    def test_backfill_limited_and_skips_existing(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            gwdir = root / "data" / "gw"
            gwdir.mkdir(parents=True)
            (gwdir / "1.json").write_text(json.dumps({"gw": 1, "squads": {}}))
            built = []

            def build(n):
                built.append(n)
                return {"gw": n, "squads": {}}

            done = export.backfill_gw_files(root, range(1, 11), build, limit=5)
            self.assertEqual(done, [2, 3, 4, 5, 6])
            self.assertEqual(built, [2, 3, 4, 5, 6])
            self.assertTrue((gwdir / "6.json").exists())
            self.assertFalse((gwdir / "7.json").exists())

    def test_backfill_refills_file_whose_standings_lack_tb(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            gwdir = root / "data" / "gw"
            gwdir.mkdir(parents=True)
            old = {"gw": 1, "squads": {}, "live": {"standings": [{"id": 1, "net": 3}]}}
            (gwdir / "1.json").write_text(json.dumps(old))
            done = export.backfill_gw_files(root, [1], lambda n: {"gw": n, "squads": {}})
            self.assertEqual(done, [1])

    def test_backfill_refuses_degraded_rewrite(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            gwdir = root / "data" / "gw"
            gwdir.mkdir(parents=True)
            old = {"gw": 1, "squads": {"1": {}, "2": {}},
                   "live": {"standings": [{"id": 1, "net": 3}]}}  # no tb: incomplete
            (gwdir / "1.json").write_text(json.dumps(old))
            done = export.backfill_gw_files(
                root, [1], lambda n: {"gw": n, "squads": {"1": {}}})
            self.assertEqual(done, [])
            self.assertEqual(json.loads((gwdir / "1.json").read_text()), old)

    def test_backfill_refills_file_without_squads(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d)
            gwdir = root / "data" / "gw"
            gwdir.mkdir(parents=True)
            (gwdir / "1.json").write_text(json.dumps({"gw": 1}))
            done = export.backfill_gw_files(root, [1], lambda n: {"gw": n, "squads": {}})
            self.assertEqual(done, [1])


if __name__ == "__main__":
    unittest.main()
