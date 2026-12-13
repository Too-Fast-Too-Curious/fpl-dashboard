import json
import os
import tempfile
import unittest

from fpl import stats, supporters
from tests.factories import pick, picks_response


def rec(raw, hit=0, total=0, **extra):
    d = {"raw": raw, "hit": hit, "net": raw - hit, "total": total}
    d.update(extra)
    return d


def mgr(id, history):
    return {"id": id, "team_name": "Team %d" % id, "short_name": "T%d" % id,
            "player_name": "Player %d" % id,
            "history": {str(k): v for k, v in history.items()}}


def lg(managers):
    return {"managers": managers}


def dashboard_league():
    # Same synthetic 3-GW league as vite-react league.test.ts (seasonSummary).
    return lg([
        mgr(1, {1: rec(90), 2: rec(90), 3: rec(10)}),
        mgr(2, {1: rec(80), 2: rec(10), 3: rec(10)}),
        mgr(3, {1: rec(70), 2: rec(80)}),
        mgr(4, {1: rec(30), 2: rec(70), 3: rec(99)}),
        mgr(5, {1: rec(20), 2: rec(20)}),
        mgr(6, {1: rec(10), 2: rec(30)}),
    ])


def eight(gw_scores):
    """8 managers, ids 1..8; gw_scores {gw: [raw for id1..id8]}."""
    return lg([mgr(i, {gw: rec(s[i - 1]) for gw, s in gw_scores.items()})
               for i in range(1, 9)])


class ZoneTests(unittest.TestCase):
    def test_zone_8_managers(self):
        self.assertEqual([stats.zone(r, 8) for r in range(1, 9)],
                         ["free"] * 3 + ["even"] * 2 + ["pay"] * 3)

    def test_zone_6_managers(self):
        self.assertEqual([stats.zone(r, 6) for r in range(1, 7)],
                         ["free"] * 3 + ["pay"] * 3)


class RankTests(unittest.TestCase):
    def test_missing_history_counts_as_zero(self):
        league = lg([mgr(1, {}), mgr(2, {1: rec(10)})])
        ranked = stats.rank_gw(league, 1)
        self.assertEqual([r["id"] for r in ranked], [2, 1])
        self.assertEqual((ranked[1]["raw"], ranked[1]["hit"], ranked[1]["net"]), (0, 0, 0))

    def test_net_tie_broken_by_raw(self):
        league = lg([mgr(1, {1: rec(60, 0)}), mgr(2, {1: rec(64, 4)})])
        self.assertEqual([r["id"] for r in stats.rank_gw(league, 1)], [2, 1])

    def test_tie_broken_by_captain_points(self):
        league = lg([mgr(1, {1: rec(50, tb=[2, 9, 9])}), mgr(2, {1: rec(50, tb=[12, 0, 0])})])
        self.assertEqual([r["id"] for r in stats.rank_gw(league, 1)], [2, 1])

    def test_tie_then_vice_points(self):
        league = lg([mgr(1, {1: rec(50, tb=[6, 2, 9])}), mgr(2, {1: rec(50, tb=[6, 8, 0])})])
        self.assertEqual([r["id"] for r in stats.rank_gw(league, 1)], [2, 1])

    def test_tie_then_goals(self):
        league = lg([mgr(1, {1: rec(50, tb=[6, 2, 1])}), mgr(2, {1: rec(50, tb=[6, 2, 3])})])
        self.assertEqual([r["id"] for r in stats.rank_gw(league, 1)], [2, 1])

    def test_net_beats_tie_break(self):
        league = lg([mgr(1, {1: rec(50, tb=[0, 0, 0])}), mgr(2, {1: rec(49, tb=[20, 9, 9])})])
        self.assertEqual([r["id"] for r in stats.rank_gw(league, 1)], [1, 2])

    def test_full_tie_falls_back_to_raw_then_id(self):
        same = [6, 2, 1]
        league = lg([mgr(3, {1: rec(50, tb=same)}),
                     mgr(2, {1: rec(54, hit=4, tb=same)}),  # net 50, raw 54: smaller hit
                     mgr(1, {1: rec(50, tb=same)})])
        self.assertEqual([r["id"] for r in stats.rank_gw(league, 1)], [2, 1, 3])

    def test_missing_tb_sorts_like_zero(self):
        league = lg([mgr(1, {1: rec(50)}), mgr(2, {1: rec(50, tb=[0, 0, 0])}),
                     mgr(3, {1: rec(50, tb=[1, 0, 0])})])
        self.assertEqual([r["id"] for r in stats.rank_gw(league, 1)], [3, 1, 2])

    def test_captain_tie_break_flips_zone_boundary(self):
        scores = [90, 80, 70, 70, 60, 50, 40, 30]  # ids 3 and 4 tie on rank 3 / 4
        def build(tb4):
            managers = [mgr(i, {1: rec(s)}) for i, s in enumerate(scores, 1)]
            if tb4:
                managers[3]["history"]["1"]["tb"] = tb4
            return lg(managers)
        def zones(league):
            n = len(league["managers"])
            return {r["id"]: stats.zone(r["rank"], n) for r in stats.rank_gw(league, 1)}
        before = zones(build(None))
        after = zones(build([10, 0, 0]))  # manager 4 captain out-scores manager 3
        self.assertEqual((before[3], before[4]), ("free", "even"))
        self.assertEqual((after[3], after[4]), ("even", "free"))

    def test_completed_gw(self):
        self.assertEqual(stats.completed_gw({"last_notified_gw": 14, "max_gw": 15}), 14)
        self.assertEqual(stats.completed_gw({"last_notified_gw": 20, "max_gw": 15}), 15)
        self.assertEqual(stats.completed_gw({"last_notified_gw": 0, "max_gw": 3}), 3)

    def test_season_cups_matches_index_html_ordering(self):
        cups = stats.season_cups(dashboard_league(), 2)
        self.assertEqual([c["id"] for c in cups], [1, 3, 2, 4, 5, 6])
        by_id = {c["id"]: c for c in cups}
        self.assertEqual((by_id[1]["free"], by_id[1]["even"], by_id[1]["paid"], by_id[1]["balance"]), (2, 0, 0, 2))
        self.assertEqual((by_id[2]["free"], by_id[2]["paid"], by_id[2]["balance"]), (1, 1, 0))
        self.assertEqual((by_id[5]["free"], by_id[5]["paid"], by_id[5]["balance"]), (0, 2, -2))
        self.assertEqual(sum(c["free"] + c["even"] + c["paid"] for c in cups), 12)
        self.assertEqual(sum(c["free"] for c in stats.season_cups(dashboard_league(), 3)), 9)


class FormStreakTests(unittest.TestCase):
    def _league(self):
        # 6 managers; id i is rank i in odd GWs, rank 7-i in even GWs (8 GWs).
        return lg([mgr(i, {g: rec(100 - i if g % 2 == 1 else 100 + i)
                           for g in range(1, 9)}) for i in range(1, 7)])

    def test_form_guide_last5_latest_last(self):
        f = stats.form_guide(self._league(), 8)
        self.assertEqual(f[1], ["P", "F", "P", "F", "P"])
        self.assertEqual(f[6], ["F", "P", "F", "P", "F"])
        self.assertEqual(stats.form_guide(self._league(), 2)[3], ["F", "P"])
        self.assertEqual(stats.form_guide(self._league(), 8, 3)[3], f[3][-3:])
        self.assertEqual(stats.form_guide(self._league(), 8, 0)[3], [])

    def test_streak_reported_from_3(self):
        league = eight({1: [9, 8, 7, 6, 5, 4, 3, 2], 2: [9, 8, 7, 6, 5, 4, 3, 2],
                        3: [9, 8, 7, 6, 5, 4, 3, 2]})
        self.assertEqual(stats.streak(league, 3, 1), ("free", 3))
        self.assertEqual(stats.streak(league, 3, 8), ("pay", 3))
        self.assertEqual(stats.streak(league, 3, 4), ("even", 3))
        self.assertEqual(stats.streak(league, 2, 1), ("free", 2))
        self.assertGreaterEqual(3, stats.STREAK_MIN)
        self.assertLess(2, stats.STREAK_MIN)

    def test_streak_breaks_on_zone_change(self):
        league = eight({1: [9, 8, 7, 6, 5, 4, 3, 2], 2: [2, 8, 7, 6, 5, 4, 3, 9],
                        3: [9, 8, 7, 6, 5, 4, 3, 2]})
        self.assertEqual(stats.streak(league, 3, 1), ("free", 1))


class AwardsTests(unittest.TestCase):
    def test_awards_none_when_no_hits(self):
        league = lg([mgr(1, {1: rec(50, 0, bench=0, captain={"el": 1, "points": 8})}),
                     mgr(2, {1: rec(40, 0, bench=0, captain={"el": 2, "points": 4})})])
        a = stats.awards(league, 1)
        self.assertIsNone(a["worst_hit"])
        self.assertIsNone(a["bench_hero"])
        self.assertEqual(a["top_scorer"], {"id": 1, "value": 50})
        self.assertEqual(a["captain_fail"], {"id": 2, "value": 4})

    def test_awards_values(self):
        league = lg([mgr(1, {1: rec(50, 8, bench=3)}), mgr(2, {1: rec(40, 4, bench=9)})])
        a = stats.awards(league, 1)
        self.assertEqual(a["worst_hit"], {"id": 1, "value": 8})
        self.assertEqual(a["bench_hero"], {"id": 2, "value": 9})
        self.assertIsNone(a["captain_fail"])

    def test_awards_manager_with_null_history(self):
        league = lg([mgr(1, {1: rec(50, 0, bench=0)}), mgr(2, {})])
        league["managers"][1]["history"] = None
        a = stats.awards(league, 1)
        self.assertEqual(a["top_scorer"], {"id": 1, "value": 50})

    def test_awards_empty_league(self):
        a = stats.awards(lg([]), 1)
        self.assertEqual(set(a), {"top_scorer", "worst_hit", "captain_fail", "bench_hero"})
        self.assertTrue(all(v is None for v in a.values()))


def picks(*captain_el_and_others):
    return picks_response([pick(el, i + 1, 2 if c else 1, is_captain=c)
                           for i, (el, c) in enumerate(captain_el_and_others)])


class PickStatsTests(unittest.TestCase):
    live = {10: {"stats": {"total_points": 12}}, 11: {"stats": {"total_points": 9}},
            12: {"stats": {"total_points": 15}}, 13: {"stats": {"total_points": 3}}}

    def test_captain_herd(self):
        pbm = {1: picks((10, True), (11, False)), 2: picks((10, True)), 3: picks((12, True))}
        self.assertEqual(stats.captain_herd(pbm, self.live),
                         {"element": 10, "count": 2, "points": 12})
        self.assertIsNone(stats.captain_herd({}, self.live))

    def test_differential_needs_exactly_one_owner_and_10_points(self):
        pbm = {1: picks((10, True), (11, False), (13, False)),
               2: picks((10, True), (12, False)),
               3: picks((11, True), (13, False))}
        # 12: one owner, 15 pts -> hero. 10: two owners. 11: two owners. 13: 3 pts.
        self.assertEqual(stats.differential_hero(pbm, self.live),
                         {"element": 12, "manager": 2, "points": 15})
        pbm2 = {1: picks((11, True)), 2: picks((12, True), (11, False))}
        self.assertEqual(stats.differential_hero(pbm2, self.live)["element"], 12)
        self.assertIsNone(stats.differential_hero({1: picks((13, True))}, self.live))
        self.assertIsNone(stats.differential_hero({1: picks((11, True))}, self.live))  # 9 < 10
        self.assertEqual(stats.differential_hero({1: picks((11, True))}, self.live, min_points=9)["element"], 11)


class MovementTests(unittest.TestCase):
    def test_climber_faller(self):
        league = lg([mgr(1, {1: rec(50, total=50), 2: rec(10, total=60)}),
                     mgr(2, {1: rec(40, total=40), 2: rec(60, total=100)}),
                     mgr(3, {1: rec(30, total=30), 2: rec(40, total=70)})])
        climber, faller = stats.climber_faller(league, 2)
        self.assertEqual(climber, {"id": 2, "change": 1, "from": 2, "to": 1})
        self.assertEqual(faller, {"id": 1, "change": -2, "from": 1, "to": 3})
        self.assertEqual(stats.climber_faller(league, 1), (None, None))

    def test_rival_pair(self):
        league = eight({1: [9, 8, 7, 6, 5, 4, 3, 2], 2: [9, 8, 7, 6, 5, 4, 3, 2],
                        3: [9, 8, 1, 6, 5, 4, 3, 2]})
        self.assertEqual(stats.rival_pair(league, 3), (1, 2))
        self.assertIsNone(stats.rival_pair(league, 0))
        self.assertIsNone(stats.rival_pair(lg([mgr(1, {})]), 1))

    def test_hit_totals(self):
        league = lg([mgr(1, {1: rec(50, 4), 2: rec(50, 8)}), mgr(2, {1: rec(50)})])
        self.assertEqual(stats.hit_totals(league, 2), {1: 12, 2: 0})
        self.assertEqual(stats.hit_totals(league, 1), {1: 4, 2: 0})


class ClubTests(unittest.TestCase):
    def test_club_table_skips_manager_without_club(self):
        sup = {1: {"club": "LIV"}, 2: {"club": "LIV"}, 3: {"club": "MUN"}}
        table = stats.club_table(dashboard_league(), 2, sup)
        self.assertEqual([t["club"] for t in table], ["LIV", "MUN"])
        self.assertEqual(table[0]["balance"], 2)   # id1 +2, id2 0
        self.assertEqual(table[0]["members"], 2)
        self.assertEqual(table[1]["balance"], 2)   # id3 +2
        self.assertNotIn(None, [t["club"] for t in table])
        self.assertEqual(stats.club_table(dashboard_league(), 2, {}), [])


class AvailabilityTests(unittest.TestCase):
    def test_availability_flags_exclude_news_text(self):
        elements = {
            1: {"id": 1, "status": "d", "chance_of_playing_next_round": 25,
                "news": "Knee injury - 25% chance", "birth_date": "1999-01-01"},
            2: {"id": 2, "status": "a", "chance_of_playing_next_round": None, "news": ""},
            3: {"id": 3, "status": "i", "chance_of_playing_next_round": 0, "news": "x"},
            4: {"id": 4, "status": "u", "chance_of_playing_next_round": None, "news": "y"},
        }
        flags = stats.availability_flags([1, 2, 3], elements)
        self.assertEqual(flags, [{"element": 1, "status": "d", "chance": 25},
                                 {"element": 3, "status": "i", "chance": 0}])
        self.assertNotIn("Knee", json.dumps(flags))
        self.assertEqual(stats.availability_flags([4], list(elements.values())),
                         [{"element": 4, "status": "u", "chance": None}])


class SupportersTests(unittest.TestCase):
    def _load(self, content):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, "s.json")
            with open(p, "w") as fh:
                fh.write(content)
            return supporters.load(p)

    def test_supporters_both_forms_and_invalid_dropped(self):
        got = self._load(json.dumps({"schema_version": 1, "managers": {
            "1": "LIV",
            "2": {"club": "MUN", "skin": "#AABBCC", "hair": "#001122"},
            "3": "liv", "4": "LIVE", "x": "ARS",
            "5": {"club": "ARS", "skin": "red"},
            "6": {"club": "ARS", "hair": "#12345"},
            "7": 5, "8": {"skin": "#AABBCC"},
        }}))
        self.assertEqual(got, {1: {"club": "LIV"},
                               2: {"club": "MUN", "skin": "#AABBCC", "hair": "#001122"}})

    def test_missing_or_bad_file(self):
        self.assertEqual(supporters.load("/nonexistent/supporters.json"), {})
        self.assertEqual(self._load("{not json"), {})
        self.assertEqual(self._load("[]"), {})
        self.assertEqual(self._load('{"managers": []}'), {})

    def test_seed_file_loads(self):
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        got = supporters.load(os.path.join(root, "data", "supporters.json"))
        self.assertEqual(len(got), 8)
        self.assertEqual(got[2480809], {"club": "MUN"})


if __name__ == "__main__":
    unittest.main()
