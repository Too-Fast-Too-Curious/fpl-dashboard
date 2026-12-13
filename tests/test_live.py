import unittest

from fpl.live import LiveRow, is_done, provisional_bonus, rank_live, score_manager
from tests.factories import (element, fixture, live_element, pick,
                             picks_response)

GW = 10
# Default shape 4-4-2: GK 1; DEF 2-5; MID 6-9; FWD 10-11; bench GK 12, DEF 13,
# MID 14, FWD 15. Every player has their own team (id) facing team 100+id.
DEFAULT_TYPES = {1: 1, 2: 2, 3: 2, 4: 2, 5: 2, 6: 3, 7: 3, 8: 3, 9: 3, 10: 4,
                 11: 4, 12: 1, 13: 2, 14: 3, 15: 4}


def world(minutes=None, points=None, types=None, unfinished=(), bps=None,
          provisional_only=()):
    """Return (elements, fixtures, live). Defaults: 90 minutes, 2 points,
    fixture finished. `unfinished`: teams whose fixture is in play.
    `provisional_only`: teams finished_provisional but not finished."""
    minutes = minutes or {}
    points = points or {}
    types = types or DEFAULT_TYPES
    bps = bps or {}
    elements, fixtures, live = {}, [], {}
    for pid, etype in types.items():
        elements[pid] = element(pid, pid, etype)
        live[pid] = live_element(pid, minutes.get(pid, 90), points.get(pid, 2))
        if pid in unfinished:
            flags = dict(started=True, finished_provisional=False, finished=False)
        elif pid in provisional_only:
            flags = dict(started=True, finished_provisional=True, finished=False)
        else:
            flags = dict(started=True, finished_provisional=True, finished=True)
        fixtures.append(fixture(pid, GW, pid, 100 + pid, bps=bps.get(pid), **flags))
    return elements, fixtures, live


def squad(captain=9, vice=10, chip=None, cost=0, cap_mult=2, bench_mult=0):
    picks = []
    for pos in range(1, 16):
        mult = 1 if pos <= 11 else bench_mult
        if pos == captain:
            mult = cap_mult
        picks.append(pick(pos, pos, mult, is_captain=pos == captain,
                          is_vice_captain=pos == vice))
    return picks_response(picks, active_chip=chip, transfers_cost=cost)


class ScoreManagerTest(unittest.TestCase):
    def test_no_subs_starting_eleven_times_multiplier(self):
        elements, fixtures, live = world(points={i: i for i in range(1, 16)})
        row = score_manager(7, squad(), elements, fixtures, live)
        # sum(1..11) = 66, captain (id 9) counted twice -> +9
        self.assertEqual(row.id, 7)
        self.assertEqual(row.raw, 75)
        self.assertEqual(row.hit, 0)
        self.assertEqual(row.net, 75)
        self.assertEqual(row.autosubs, [])
        self.assertEqual(row.captain_points, 18)
        self.assertFalse(row.provisional)

    def test_gk_subbed_only_by_bench_gk(self):
        elements, fixtures, live = world(minutes={1: 0}, points={1: 0, 12: 6})
        row = score_manager(1, squad(), elements, fixtures, live)
        # 10 outfield x 2 + captain bonus 2 + bench GK 6
        self.assertEqual(row.raw, 28)
        self.assertEqual(row.autosubs, [{"out": 1, "in": 12}])
        # Bench GK did not play: outfield bench players never replace the GK.
        elements, fixtures, live = world(minutes={1: 0, 12: 0}, points={1: 0, 12: 0})
        row = score_manager(1, squad(), elements, fixtures, live)
        self.assertEqual(row.raw, 22)
        self.assertEqual(row.autosubs, [])

    def test_outfield_sub_skips_bench_player_that_breaks_formation(self):
        types = dict(DEFAULT_TYPES)
        # 3-4-3: DEF 2-4, MID 5-8, FWD 9-11; bench GK 12, MID 13, DEF 14, MID 15
        types.update({2: 2, 3: 2, 4: 2, 5: 3, 6: 3, 7: 3, 8: 3, 9: 4, 10: 4,
                      11: 4, 13: 3, 14: 2, 15: 3})
        elements, fixtures, live = world(
            minutes={2: 0}, points={2: 0, 13: 7, 14: 5}, types=types)
        row = score_manager(1, squad(), elements, fixtures, live)
        # id 13 (MID) would leave 2 DEF -> skipped; id 14 (DEF) comes in.
        self.assertEqual(row.autosubs, [{"out": 2, "in": 14}])
        # 9 starters x 2 + captain bonus 2 + sub 5 (id 2 scores 0)
        self.assertEqual(row.raw, 27)

    def test_bench_player_with_zero_minutes_skipped(self):
        elements, fixtures, live = world(
            minutes={6: 0, 13: 0}, points={6: 0, 13: 0, 14: 5})
        row = score_manager(1, squad(), elements, fixtures, live)
        self.assertEqual(row.autosubs, [{"out": 6, "in": 14}])
        self.assertEqual(row.raw, 27)

    def test_sub_waits_until_starter_done(self):
        elements, fixtures, live = world(
            minutes={6: 0}, points={6: 0, 14: 5}, unfinished=(6,))
        row = score_manager(1, squad(), elements, fixtures, live)
        self.assertEqual(row.autosubs, [])
        self.assertEqual(row.raw, 22)
        self.assertTrue(row.provisional)

    def test_vice_captain_takes_armband(self):
        elements, fixtures, live = world(
            minutes={9: 0, 12: 0, 13: 0, 14: 0, 15: 0}, points={9: 0, 10: 5})
        row = score_manager(1, squad(), elements, fixtures, live)
        # ids 1-8 x 2 = 16, captain 0, VC 5 x 2 = 10, id 11 = 2
        self.assertEqual(row.raw, 28)
        self.assertEqual(row.captain_points, 10)
        self.assertEqual(row.autosubs, [])

    def test_triple_captain_passes_x3_to_vice(self):
        elements, fixtures, live = world(
            minutes={9: 0, 12: 0, 13: 0, 14: 0, 15: 0}, points={9: 0, 10: 5})
        row = score_manager(1, squad(chip="3xc", cap_mult=3), elements, fixtures, live)
        self.assertEqual(row.raw, 33)
        self.assertEqual(row.captain_points, 15)

    def test_no_armband_when_vice_also_did_not_play(self):
        elements, fixtures, live = world(
            minutes={9: 0, 10: 0, 12: 0, 13: 0, 14: 0, 15: 0},
            points={9: 0, 10: 0})
        row = score_manager(1, squad(), elements, fixtures, live)
        self.assertEqual(row.raw, 18)  # ids 1-8 x 2 + id 11 x 2
        self.assertEqual(row.captain_points, 0)

    def test_bench_boost_counts_all_15_no_subs(self):
        elements, fixtures, live = world(minutes={1: 0}, points={1: 0})
        row = score_manager(
            1, squad(chip="bboost", bench_mult=1), elements, fixtures, live)
        # 14 players x 2 + GK 0 + captain bonus 2
        self.assertEqual(row.raw, 30)
        self.assertEqual(row.autosubs, [])

    def test_provisional_bonus_added_before_fixture_finished(self):
        bps = {9: {"h": [{"element": 9, "value": 40}],
                   "a": [{"element": 50, "value": 30}]}}
        elements, fixtures, live = world(
            points={9: 5}, bps=bps, provisional_only=(9,))
        row = score_manager(1, squad(), elements, fixtures, live)
        # id 9: (5 + 3 bonus) x 2 = 16; ten others x 2 = 20
        self.assertEqual(row.raw, 36)
        self.assertTrue(row.provisional)

    def test_provisional_bonus_not_added_when_live_bonus_already_set(self):
        bps = {9: {"h": [{"element": 9, "value": 40}], "a": []}}
        elements, fixtures, live = world(bps=bps, provisional_only=(9,))
        live[9] = live_element(9, 90, 8, bonus=3)  # total_points includes bonus
        row = score_manager(1, squad(), elements, fixtures, live)
        self.assertEqual(row.raw, 36)  # 8 x 2 + ten others x 2, no extra 3
        self.assertEqual(row.captain_points, 16)

    def test_finished_fixture_uses_confirmed_bonus_no_double_count(self):
        bps = {9: {"h": [{"element": 9, "value": 40}], "a": []}}
        elements, fixtures, live = world(points={9: 8}, bps=bps)
        self.assertEqual(provisional_bonus(fixtures[8]), {})
        row = score_manager(1, squad(), elements, fixtures, live)
        self.assertEqual(row.raw, 36)  # 8 x 2 + ten others x 2
        self.assertFalse(row.provisional)

    def test_double_gw_team_done_only_when_both_fixtures_finished(self):
        elements, fixtures, live = world(minutes={6: 0, 13: 0}, points={6: 0, 13: 0, 14: 5})
        second = fixture(200, GW, 6, 150, started=False,
                         finished_provisional=False, finished=False)
        self.assertFalse(is_done(6, fixtures + [second]))
        row = score_manager(1, squad(), elements, fixtures + [second], live)
        self.assertEqual(row.autosubs, [])
        self.assertTrue(row.provisional)
        second = fixture(200, GW, 6, 150, started=True,
                         finished_provisional=True, finished=True)
        self.assertTrue(is_done(6, fixtures + [second]))
        row = score_manager(1, squad(), elements, fixtures + [second], live)
        self.assertEqual(row.autosubs, [{"out": 6, "in": 14}])

    def test_postponed_fixture_ignored(self):
        elements, fixtures, live = world(minutes={6: 0, 13: 0}, points={6: 0, 13: 0, 14: 5})
        postponed = fixture(300, None, 6, 151, started=False,
                            finished_provisional=False, finished=False)
        self.assertTrue(is_done(6, fixtures + [postponed]))
        row = score_manager(1, squad(), elements, fixtures + [postponed], live)
        self.assertEqual(row.autosubs, [{"out": 6, "in": 14}])
        self.assertFalse(row.provisional)

    def test_team_without_fixture_counts_as_done(self):
        _, fixtures, _ = world()
        self.assertTrue(is_done(999, fixtures))

    def test_net_subtracts_transfer_cost(self):
        elements, fixtures, live = world()
        row = score_manager(1, squad(cost=4), elements, fixtures, live)
        self.assertEqual((row.raw, row.hit, row.net), (24, 4, 20))


class TieBreakFieldsTest(unittest.TestCase):
    def test_cap_vice_points_are_base_without_multiplier(self):
        elements, fixtures, live = world(points={9: 7, 10: 4})
        row = score_manager(1, squad(captain=9, vice=10), elements, fixtures, live)
        self.assertEqual((row.cap_pts, row.vc_pts), (7, 4))

    def test_goals_count_starters_only(self):
        elements, fixtures, live = world()
        live[3]["stats"]["goals_scored"] = 2   # starter
        live[13]["stats"]["goals_scored"] = 5  # bench, not subbed in
        row = score_manager(1, squad(), elements, fixtures, live)
        self.assertEqual(row.goals, 2)

    def test_goals_follow_autosub(self):
        elements, fixtures, live = world(minutes={2: 0})
        live[2]["stats"]["goals_scored"] = 3  # subbed out: must not count
        live[13]["stats"]["goals_scored"] = 1  # bench DEF replaces 2
        row = score_manager(1, squad(), elements, fixtures, live)
        self.assertEqual(row.autosubs, [{"out": 2, "in": 13}])
        self.assertEqual(row.goals, 1)

    def test_captain_without_live_stats_counts_zero(self):
        elements, fixtures, live = world()
        del live[9]  # captain has no live entry
        row = score_manager(1, squad(captain=9, vice=10), elements, fixtures, live)
        self.assertEqual((row.cap_pts, row.goals), (0, 0))
        self.assertEqual(row.vc_pts, 2)

    def test_goals_count_bench_under_bench_boost(self):
        elements, fixtures, live = world()
        live[3]["stats"]["goals_scored"] = 2
        live[13]["stats"]["goals_scored"] = 5
        row = score_manager(1, squad(chip="bboost"), elements, fixtures, live)
        self.assertEqual(row.goals, 7)


class ProvisionalBonusTest(unittest.TestCase):
    def _fx(self, h, a):
        return fixture(1, GW, 1, 2, started=True, finished_provisional=True,
                       finished=False, bps={"h": h, "a": a})

    def _bps(self, *values):
        # ids a, b, c, d = 1..4; first two on the home side
        ids = [1, 2, 3, 4]
        entries = [{"element": i, "value": v} for i, v in zip(ids, values)]
        return self._fx(entries[:2], entries[2:])

    def test_provisional_bonus_tie_first(self):
        self.assertEqual(provisional_bonus(self._bps(40, 40, 30, 20)),
                         {1: 3, 2: 3, 3: 1})

    def test_provisional_bonus_tie_second(self):
        self.assertEqual(provisional_bonus(self._bps(40, 30, 30, 20)),
                         {1: 3, 2: 2, 3: 2})

    def test_provisional_bonus_tie_third(self):
        self.assertEqual(provisional_bonus(self._bps(40, 30, 20, 20)),
                         {1: 3, 2: 2, 3: 1, 4: 1})

    def test_no_bonus_when_not_finished_provisional(self):
        fx = fixture(1, GW, 1, 2, started=True, finished_provisional=False,
                     finished=False, bps={"h": [{"element": 1, "value": 9}], "a": []})
        self.assertEqual(provisional_bonus(fx), {})


class RankLiveTest(unittest.TestCase):
    def test_rank_live_net_then_raw(self):
        def row(i, raw, hit):
            return LiveRow(id=i, raw=raw, hit=hit, net=raw - hit, autosubs=[],
                           captain_points=0, provisional=False)
        rows = [row(1, 64, 4), row(2, 60, 0), row(3, 74, 4)]
        self.assertEqual([r.id for r in rank_live(rows)], [3, 1, 2])

    def test_rank_live_tie_break_order(self):
        def row(i, raw=50, hit=0, cap=0, vc=0, goals=0):
            return LiveRow(id=i, raw=raw, hit=hit, net=raw - hit, cap_pts=cap,
                           vc_pts=vc, goals=goals)
        rows = [row(1), row(2, goals=1), row(3, vc=1), row(4, cap=1),
                row(6, raw=54, hit=4), row(5)]
        self.assertEqual([r.id for r in rank_live(rows)], [4, 3, 2, 6, 1, 5])


if __name__ == "__main__":
    unittest.main()
