import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

from fpl import decide
from fpl.decide import State, plan_sends

from tests.factories import fixture


def utc(hour, minute=0, day=13):
    return datetime(2026, 12, day, hour, minute, tzinfo=timezone.utc)


MORNING = utc(1, 17)   # 08:17 Bangkok
LATE_NIGHT = utc(17, 45)  # 00:45 Bangkok next day
EARLY = utc(22, 30)    # 05:30 Bangkok next day
AFTERNOON = utc(8, 10)  # 15:10 Bangkok


def ev(id, finished=False, data_checked=False, current=False):
    return {"id": id, "finished": finished, "data_checked": data_checked,
            "is_current": current}


def fx(i, state):
    started = state in ("live", "done")
    done = state == "done"
    return fixture(i, 15, 1, 2, started=started, finished_provisional=done, finished=done)


class PlanSendsTest(unittest.TestCase):
    def test_catch_up_two_finals_oldest_first_max_two_per_run(self):
        events = [ev(11, True, True), ev(12, True, True), ev(13, True, True),
                  ev(14, True, True), ev(15, current=True)]
        plans = plan_sends(State(last_notified_gw=10), events, events[-1], [], MORNING)
        self.assertEqual(plans, [{"kind": "final", "gw": 11}, {"kind": "final", "gw": 12}])

    def test_final_not_pushed_at_night(self):
        events = [ev(14, True, True), ev(15, current=True)]
        for now in (LATE_NIGHT, EARLY):
            self.assertEqual(plan_sends(State(last_notified_gw=13), events, events[-1],
                                        [], now), [])
        self.assertEqual(len(plan_sends(State(last_notified_gw=13), events, events[-1],
                                        [], MORNING)), 1)

    def test_no_live_when_all_fixtures_finished_but_not_data_checked(self):
        cur = ev(15, current=True)
        all_done = [fx(1, "done"), fx(2, "done")]
        self.assertEqual(plan_sends(State(), [cur], cur, all_done, MORNING), [])
        fin = ev(15, True, False, current=True)
        self.assertEqual(plan_sends(State(), [fin], fin, [fx(1, "done"), fx(2, "pre")],
                                    MORNING), [])

    def test_pending_finals_helper_counts_all(self):
        events = [ev(n, True, True) for n in (11, 12, 13, 14)]
        self.assertEqual(len(decide.pending_finals(State(last_notified_gw=10), events)), 4)

    def test_no_push_in_quiet_hours(self):
        events = [ev(14, True, True), ev(15, current=True)]
        fixtures = [fx(1, "done"), fx(2, "done"), fx(3, "pre")]
        cur = events[-1]
        # 23:00 <= t < 08:00 Bangkok: nothing, not even a pending final or a live
        for now in (utc(16, 0), utc(16, 30), LATE_NIGHT, EARLY, utc(0, 59)):
            self.assertEqual(plan_sends(State(last_notified_gw=13), events, cur,
                                        fixtures, now), [], now)
        # edges: 22:59 and 08:00 Bangkok are open
        self.assertEqual(len(plan_sends(State(last_notified_gw=13), events, cur,
                                        fixtures, utc(15, 59))), 2)
        self.assertEqual(len(plan_sends(State(last_notified_gw=13), events, cur,
                                        fixtures, utc(1, 0))), 2)
        self.assertTrue(decide.is_quiet(datetime(2026, 12, 13, 16, 0)))  # naive = UTC

    def test_live_when_no_fixture_in_progress_any_open_hour(self):
        cur = ev(15, current=True)
        fixtures = [fx(1, "done"), fx(2, "done"), fx(3, "pre")]
        for now in (MORNING, AFTERNOON, utc(14, 0)):
            self.assertEqual(plan_sends(State(), [cur], cur, fixtures, now),
                             [{"kind": "live", "gw": 15, "block_key": "15:2"}])
        busy = fixtures + [fx(4, "live")]
        self.assertEqual(plan_sends(State(), [cur], cur, busy, MORNING), [])

    def test_live_once_per_bangkok_day_multiple_per_gw(self):
        cur = ev(15, current=True)
        three = [fx(1, "done"), fx(2, "done"), fx(3, "done"), fx(4, "pre")]
        sent = State(last_live_gw=15, last_live_finished_count=2,
                     last_live_block_key="15:2", last_live_day="2026-12-13")
        self.assertEqual(plan_sends(sent, [cur], cur, three, AFTERNOON), [])  # same day
        # 2026-12-13T17:30Z is 00:30 on the 14th but quiet; use 08:17 on the 14th
        nxt = plan_sends(sent, [cur], cur, three, utc(1, 17, day=14))
        self.assertEqual(nxt, [{"kind": "live", "gw": 15, "block_key": "15:3"}])
        # a day boundary is Bangkok midnight, not UTC midnight
        self.assertEqual(decide.bangkok_day(utc(17, 30)), "2026-12-14")

    def test_live_needs_new_finished_fixture(self):
        cur = ev(15, current=True)
        three = [fx(1, "done"), fx(2, "done"), fx(3, "done"), fx(4, "pre")]
        sent = State(last_live_gw=15, last_live_finished_count=3,
                     last_live_block_key="15:3", last_live_day="2026-12-13")
        self.assertEqual(plan_sends(sent, [cur], cur, three, utc(1, 17, day=14)), [])
        four = [fx(1, "done"), fx(2, "done"), fx(3, "done"), fx(4, "done"), fx(5, "pre")]
        self.assertEqual(len(plan_sends(sent, [cur], cur, four, utc(1, 17, day=14))), 1)

    def test_final_sent_at_afternoon_lock(self):
        # 16:10 Bangkok, GW finished and data checked: final goes out, no quiet hours
        events = [ev(14, True, True), ev(15, True, True, current=True)]
        plans = plan_sends(State(last_notified_gw=14), events, events[-1],
                           [fx(1, "done"), fx(2, "done")], utc(9, 10))
        self.assertEqual(plans, [{"kind": "final", "gw": 15}])
        # before the lock (not data_checked) there is no final and no live (all done)
        pre = [ev(14, True, True), ev(15, False, False, current=True)]
        self.assertEqual(plan_sends(State(last_notified_gw=14), pre, pre[-1],
                                    [fx(1, "done"), fx(2, "done")], utc(8, 10)), [])
        # final planned before live
        both = [ev(14, True, True), ev(15, current=True)]
        plans = plan_sends(State(last_notified_gw=13), both, both[-1],
                           [fx(1, "done"), fx(2, "pre")], utc(9, 10))
        self.assertEqual([p["kind"] for p in plans], ["final", "live"])

    def test_state_migrates_live_cap(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "data").mkdir()
            (root / "data" / "meta.json").write_text(json.dumps({
                "updated_at": "2026-12-13T12:54:49+07:00", "last_notified_gw": 14,
                "last_live_gw": 15, "last_live_finished_count": 4,
                "bot": {"month": "2026-12", "last_live_block_key": ""}}))
            s = decide.load_state(root)
            self.assertEqual(s.last_live_day, "2026-12-13")
            cur = ev(15, current=True)
            four = [fx(i, "done") for i in range(1, 5)] + [fx(i, "pre") for i in range(5, 11)]
            five = [fx(i, "done") for i in range(1, 6)] + [fx(i, "pre") for i in range(6, 11)]
            self.assertEqual(plan_sends(s, [cur], cur, four, AFTERNOON), [])
            self.assertEqual(plan_sends(s, [cur], cur, four, utc(1, 17, day=14)), [])
            self.assertEqual(plan_sends(s, [cur], cur, five, AFTERNOON), [])  # same day
            self.assertEqual(len(plan_sends(s, [cur], cur, five, utc(1, 17, day=14))), 1)
            # a saved bot block wins over migration
            (root / "data" / "meta.json").write_text(json.dumps({
                "updated_at": "2026-12-13T12:54:49+07:00", "last_notified_gw": 14,
                "last_live_gw": 15, "last_live_finished_count": 4,
                "bot": {"last_live_day": ""}}))
            self.assertEqual(decide.load_state(root).last_live_day, "")

    def test_live_requires_more_finished_than_last(self):
        cur = ev(15, current=True)
        fixtures = [fx(1, "done"), fx(2, "done"), fx(3, "pre")]
        same = State(last_live_gw=15, last_live_finished_count=2, last_live_block_key="")
        self.assertEqual(plan_sends(same, [cur], cur, fixtures, MORNING), [])
        # a different GW's count is ignored
        other = State(last_live_gw=14, last_live_finished_count=9)
        self.assertEqual(len(plan_sends(other, [cur], cur, fixtures, MORNING)), 1)

    def test_no_live_when_current_gw_is_finished(self):
        cur = ev(15, True, True, current=True)
        plans = plan_sends(State(last_notified_gw=15), [cur], cur,
                           [fx(1, "done")], MORNING)
        self.assertEqual(plans, [])

    def test_month_rollover_resets_counter(self):
        s = State(month="2026-11", pushes_this_month=7, pushes_this_gw=2)
        rolled = decide.roll_month(s, MORNING)
        self.assertEqual((rolled.month, rolled.pushes_this_month), ("2026-12", 0))
        same = State(month="2026-12", pushes_this_month=3)
        self.assertEqual(decide.roll_month(same, MORNING).pushes_this_month, 3)
        # 2026-11-30T20:00Z is already December in Bangkok
        self.assertEqual(decide.month_key(datetime(2026, 11, 30, 20, tzinfo=timezone.utc)),
                         "2026-12")

    def test_record_push_final_and_live(self):
        s = State(month="2026-12", last_live_gw=15, last_live_finished_count=3,
                  last_live_block_key="15:3")
        after = decide.record_push(s, {"kind": "final", "gw": 14}, MORNING, ["a"])
        self.assertEqual(after.last_notified_gw, 14)
        self.assertEqual((after.last_live_gw, after.last_live_finished_count), (15, 3))
        self.assertEqual((after.pushes_this_month, after.pushes_this_gw), (1, 1))
        live = decide.record_push(after, {"kind": "live", "gw": 16, "block_key": "16:4"},
                                  MORNING, ["b"])
        self.assertEqual((live.last_live_gw, live.last_live_finished_count,
                          live.last_live_block_key), (16, 4, "16:4"))
        self.assertEqual(live.last_live_day, "2026-12-13")
        self.assertEqual(after.last_live_day, s.last_live_day)
        self.assertEqual((live.pushes_this_month, live.pushes_this_gw), (2, 1))
        self.assertEqual(live.recent_template_ids, ["a", "b"])

    def test_record_push_deadline_keeps_the_current_gw_counter(self):
        s = State(month="2026-12", pushes_this_month=5, pushes_gw=15, pushes_this_gw=2)
        after = decide.record_push(s, {"kind": "deadline", "gw": 16}, MORNING, ["d"])
        self.assertEqual(after.last_deadline_gw, 16)
        self.assertEqual(after.pushes_this_month, 6)
        self.assertEqual((after.pushes_gw, after.pushes_this_gw), (15, 2))
        live = decide.record_push(after, {"kind": "live", "gw": 15, "block_key": "15:6"},
                                  MORNING, ["e"])
        self.assertEqual((live.pushes_gw, live.pushes_this_gw), (15, 3))


class Q:
    """Stand-in for fpl.line with the real can_push."""
    from fpl.line import can_push
    can_push = staticmethod(can_push)


def quota(limit=200, used=100, members=10):
    from fpl.line import Quota
    return Quota(limit=limit, used=used, members=members)


class AllowPushTest(unittest.TestCase):
    def test_ceiling_is_80_percent_for_any_push(self):
        self.assertTrue(decide.allow_push(Q, quota(used=150), 0, 200))   # 160 <= 160
        self.assertFalse(decide.allow_push(Q, quota(used=151), 0, 200))

    def test_pushed_this_run_counts_against_used(self):
        self.assertFalse(decide.allow_push(Q, quota(used=145), 0, 200, used_extra=10))

    def test_live_reserve_leaves_room_for_final(self):
        self.assertTrue(decide.allow_push(Q, quota(used=140), 0, 200, used_extra=10))
        self.assertFalse(decide.allow_push(Q, quota(used=141), 0, 200, used_extra=10))

    def test_local_budget_fallback_uses_80_percent(self):
        q = line_quota_unknown()
        self.assertTrue(decide.allow_push(Q, q, 150, 200))
        self.assertFalse(decide.allow_push(Q, q, 151, 200))
        self.assertFalse(decide.allow_push(Q, q, 150, 200, local_extra=10))


def line_quota_unknown():
    from fpl.line import Quota
    return Quota(limit=None, used=None, members=10)


class StateTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.addCleanup(self.tmp.cleanup)

    def test_state_migrates_from_league_json(self):
        (self.root / "data").mkdir()
        (self.root / "data" / "league.json").write_text(json.dumps({
            "league_name": "X", "max_gw": 15, "last_notified_gw": 14,
            "last_live_gw": 15, "last_live_finished_count": 3, "managers": []}))
        (self.root / "data.json").write_text(json.dumps({"last_notified_gw": 1}))
        s = decide.load_state(self.root)
        self.assertEqual((s.last_notified_gw, s.last_live_gw, s.last_live_finished_count),
                         (14, 15, 3))
        self.assertFalse(s.fresh)

    def test_state_migrates_from_root_data_json_when_no_league_json(self):
        (self.root / "data.json").write_text(json.dumps({
            "league_name": "X", "max_gw": 15, "last_notified_gw": 14,
            "last_live_gw": 15, "last_live_finished_count": 3, "managers": []}))
        s = decide.load_state(self.root)
        self.assertEqual((s.last_notified_gw, s.last_live_gw, s.last_live_finished_count),
                         (14, 15, 3))
        self.assertEqual(s.pushes_this_month, 0)
        self.assertFalse(s.fresh)

    def test_meta_takes_priority_and_bot_block_round_trips(self):
        (self.root / "data").mkdir()
        (self.root / "data.json").write_text(json.dumps({"last_notified_gw": 1}))
        s = State(last_notified_gw=14, last_live_gw=15, last_live_finished_count=3,
                  month="2026-12", pushes_this_month=4, pushes_this_gw=1, pushes_gw=15,
                  last_live_block_key="15:3", recent_template_ids=["t1", "t2"])
        (self.root / "data" / "meta.json").write_text(json.dumps({
            "last_notified_gw": 14, "last_live_gw": 15, "last_live_finished_count": 3,
            "bot": s.bot_dict()}))
        loaded = decide.load_state(self.root)
        s.fresh = False
        self.assertEqual(loaded, s)

    def test_missing_files_start_at_zero(self):
        s = decide.load_state(self.root)
        self.assertTrue(s.fresh)
        self.assertEqual((s.last_notified_gw, s.pushes_this_month), (0, 0))

    def test_corrupt_meta_falls_back_to_league_then_legacy(self):
        (self.root / "data").mkdir()
        (self.root / "data" / "meta.json").write_text("{not json")
        (self.root / "data.json").write_text(json.dumps({"last_notified_gw": 9}))
        self.assertEqual(decide.load_state(self.root).last_notified_gw, 9)
        (self.root / "data" / "league.json").write_text(json.dumps({"last_notified_gw": 12}))
        self.assertEqual(decide.load_state(self.root).last_notified_gw, 12)


if __name__ == "__main__":
    unittest.main()
