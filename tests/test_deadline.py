"""Transfer-deadline reminder: window rule, planning, state, gate and messages.

All data is synthetic. Bangkok is UTC+7 with no DST, so every Bangkok time below is
the UTC time + 7 h all year round."""
import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fpl import banter, decide, flex, gate, i18n
from fpl import deadline as dl
from fpl.decide import State, plan_sends

BKK = timezone(timedelta(hours=7))
CAT = i18n.load("th")
URL = "https://example.invalid/dash"


def bkk(day, hour, minute=0, month=12):
    return datetime(2026, month, day, hour, minute, tzinfo=BKK)


def iso_utc(dt):
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def ev(id, deadline=None, finished=False, current=False):
    e = {"id": id, "finished": finished, "data_checked": finished, "is_current": current}
    if deadline is not None:
        e["deadline_time"] = iso_utc(deadline)
    return e


# GW16 deadline Sun 2026-12-20 01:30 Bangkok (Sat 18:30 UTC): a typical late deadline.
D16 = bkk(20, 1, 30)


class WindowTest(unittest.TestCase):
    def test_daytime_deadline_uses_4h_to_1h_before(self):
        start, end = dl.window(bkk(19, 18, 30))
        self.assertEqual((start, end), (bkk(19, 14, 30), bkk(19, 17, 30)))
        self.assertGreaterEqual(dl.cron_slots(start, end), 2)

    def test_0130_deadline_keeps_evening_part_until_quiet_hours(self):
        start, end = dl.window(D16)
        self.assertEqual((start, end), (bkk(19, 21, 30), bkk(19, 23, 0)))
        self.assertEqual(dl.cron_slots(start, end), 3)  # 21:37, 22:07, 22:37

    def test_early_morning_deadline_falls_back_to_previous_evening(self):
        self.assertEqual(dl.window(bkk(20, 6, 0)), (bkk(19, 20, 0), bkk(19, 22, 30)))
        self.assertEqual(dl.cron_slots(bkk(19, 20, 0), bkk(19, 22, 30)), 5)

    def test_fallback_when_fewer_than_two_slots_remain(self):
        # 02:08 leaves 22:08-23:00 (only 22:37); 02:07 leaves 22:07 and 22:37.
        self.assertEqual(dl.window(bkk(20, 2, 8))[0], bkk(19, 20, 0))
        self.assertEqual(dl.window(bkk(20, 2, 7)), (bkk(19, 22, 7), bkk(19, 23, 0)))
        # 09:37 leaves 08:00-08:37 (only 08:07); 09:38 also has 08:37.
        self.assertEqual(dl.window(bkk(20, 9, 37))[0], bkk(19, 20, 0))
        self.assertEqual(dl.window(bkk(20, 9, 38)), (bkk(20, 8, 0), bkk(20, 8, 38)))

    def test_every_window_is_outside_quiet_hours_and_before_deadline(self):
        base = bkk(1, 0, 0)
        for minutes in range(0, 24 * 60, 1):
            d = base + timedelta(minutes=minutes)
            start, end = dl.window(d)
            self.assertLess(end, d)
            self.assertGreaterEqual(dl.cron_slots(start, end), 2, d)
            t = start
            while t < end:
                self.assertFalse(decide.is_quiet(t), (d, t))
                t += timedelta(minutes=1)

    def test_bangkok_has_no_dst(self):
        # Same Bangkok wall clock in January and July (UK changes, Bangkok does not).
        for month in (1, 7):
            d = datetime(2026, month, 10, 18, 30, tzinfo=timezone.utc)  # 01:30 Bangkok
            start, end = dl.window(d)
            self.assertEqual((start.astimezone(BKK).hour, start.astimezone(BKK).minute),
                             (21, 30))
            self.assertEqual(end.astimezone(BKK).hour, 23)

    def test_utc_input_same_as_bangkok_input(self):
        self.assertEqual(dl.window(D16.astimezone(timezone.utc)), dl.window(D16))

    def test_describe_day_labels_and_hours(self):
        self.assertEqual(dl.describe(D16, bkk(19, 22, 7)),
                         {"time": "01:30", "hours": 3, "day": "tonight", "date": "20/12"})
        # 18:xx reads as "today" in Thai; "tonight" starts at 19:00.
        self.assertEqual(dl.describe(bkk(19, 18, 0), bkk(19, 14, 7))["day"], "today")
        self.assertEqual(dl.describe(bkk(19, 18, 30), bkk(19, 15, 7))["day"], "today")
        self.assertEqual(dl.describe(bkk(19, 19, 30), bkk(19, 16, 7))["day"], "tonight")
        self.assertEqual(dl.describe(bkk(19, 13, 0), bkk(19, 9, 7))["day"], "today")
        self.assertEqual(dl.describe(bkk(20, 9, 0), bkk(19, 20, 7))["day"], "tomorrow")
        self.assertEqual(dl.describe(bkk(22, 9, 0), bkk(19, 20, 7))["day"], "date")
        self.assertEqual(dl.describe(D16, D16 - timedelta(minutes=5))["hours"], 1)


class PlanTest(unittest.TestCase):
    events = [ev(15, bkk(13, 1, 30), current=True), ev(16, D16), ev(17, bkk(27, 1, 30))]

    def test_planned_inside_window_only(self):
        self.assertEqual(plan_sends(State(), self.events, None, [], bkk(19, 22, 7)),
                         [{"kind": "deadline", "gw": 16, "deadline": D16.astimezone(
                             timezone.utc)}])
        for now in (bkk(19, 21, 7), bkk(19, 15, 0)):
            self.assertEqual(plan_sends(State(), self.events, None, [], now), [])

    def test_never_in_quiet_hours(self):
        for now in (bkk(19, 23, 7), bkk(20, 0, 37), bkk(20, 1, 7)):
            self.assertIsNone(decide.deadline_plan(State(), self.events, now))

    def test_never_after_deadline(self):
        for now in (D16, D16 + timedelta(hours=10)):
            self.assertIsNone(decide.deadline_plan(State(), self.events, now))
        self.assertEqual(decide.forced_plans("deadline", None, [], 0, self.events,
                                             bkk(20, 1, 31))[0]["gw"], 17)

    def test_once_per_gw(self):
        now = bkk(19, 22, 7)
        plan = decide.deadline_plan(State(), self.events, now)
        after = decide.record_push(State(), plan, now, ["opener_deadline_1"])
        self.assertEqual(after.last_deadline_gw, 16)
        self.assertEqual(after.last_notified_gw, 0)  # finals untouched
        self.assertEqual(after.last_live_day, "")    # live cap untouched
        self.assertIsNone(decide.deadline_plan(after, self.events, bkk(19, 22, 37)))

    def test_fresh_state_never_reminds_past_gws(self):
        # Many past deadlines, none upcoming in a window: nothing at all.
        past = [ev(n, bkk(1, 1, 30) - timedelta(days=7 * (20 - n))) for n in range(1, 16)]
        self.assertIsNone(decide.deadline_plan(State(fresh=True), past, bkk(13, 9, 7)))
        self.assertEqual(decide.passed_deadline_gw(past, bkk(13, 9, 7)), 15)
        # With an upcoming GW in its window only that GW is reminded.
        plan = decide.deadline_plan(State(fresh=True), past + [ev(16, D16)], bkk(19, 22, 7))
        self.assertEqual(plan["gw"], 16)

    def test_priority_final_then_deadline_then_live(self):
        events = [ev(14, bkk(6, 1, 30), finished=True), ev(15, bkk(13, 1, 30), current=True),
                  ev(16, D16)]
        from tests.factories import fixture
        fx = [fixture(1, 15, 1, 2, started=True, finished_provisional=True, finished=True),
              fixture(2, 15, 3, 4, started=False, finished_provisional=False, finished=False)]
        plans = plan_sends(State(last_notified_gw=13), events, events[1], fx, bkk(19, 22, 7))
        self.assertEqual([p["kind"] for p in plans], ["final", "deadline", "live"])

    def test_state_round_trip_and_migration(self):
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / "data").mkdir()
            meta = {"last_notified_gw": 14, "bot": {"month": "2026-12"}}
            (Path(d) / "data" / "meta.json").write_text(json.dumps(meta))
            self.assertEqual(decide.load_state(d).last_deadline_gw, 0)  # old file
            meta["bot"] = State(last_deadline_gw=16).bot_dict()
            (Path(d) / "data" / "meta.json").write_text(json.dumps(meta))
            self.assertEqual(decide.load_state(d).last_deadline_gw, 16)
            meta["bot"]["last_deadline_gw"] = "16"  # bad type reads as 0
            (Path(d) / "data" / "meta.json").write_text(json.dumps(meta))
            self.assertEqual(decide.load_state(d).last_deadline_gw, 0)


class GateTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def write(self, deadlines, last_deadline=None):
        d = self.root / "data"
        (d / "season").mkdir(parents=True, exist_ok=True)
        doc = {"schema_version": 1, "season": "synthetic",
               "fixtures": [{"id": 1, "gw": 15, "ko": "2026-12-12T12:30:00Z",
                             "home": 1, "away": 2}]}
        if deadlines is not None:
            doc["deadlines"] = deadlines
        (d / "season" / "fixtures.json").write_text(json.dumps(doc))
        meta = {"last_notified_gw": 15}
        if last_deadline is not None:
            meta["bot"] = {"last_deadline_gw": last_deadline}
        (d / "meta.json").write_text(json.dumps(meta))

    def test_opens_in_window(self):
        self.write({"16": iso_utc(D16)})
        self.assertEqual(gate.evaluate(self.root, bkk(19, 21, 37)),
                         (True, "deadline-reminder"))
        self.assertEqual(gate.evaluate(self.root, bkk(19, 22, 37)),
                         (True, "deadline-reminder"))
        self.assertEqual(gate.evaluate(self.root, bkk(19, 21, 7)), (False, "idle"))
        self.assertEqual(gate.evaluate(self.root, bkk(19, 23, 7)), (False, "idle"))

    def test_fallback_window_opens_previous_evening(self):
        self.write({"16": iso_utc(bkk(20, 6, 0))})
        self.assertEqual(gate.evaluate(self.root, bkk(19, 20, 7))[1], "deadline-reminder")
        self.assertEqual(gate.evaluate(self.root, bkk(19, 22, 37))[1], "idle")

    def test_closed_once_sent(self):
        self.write({"16": iso_utc(D16)}, last_deadline=16)
        self.assertEqual(gate.evaluate(self.root, bkk(19, 22, 7)), (False, "idle"))

    def test_missing_or_bad_deadlines_are_ignored(self):
        for bad in (None, [], {"16": None}, {"x": iso_utc(D16)}, {"16": "soon"}):
            self.write(bad)
            self.assertEqual(gate.evaluate(self.root, bkk(19, 22, 7)), (False, "idle"))


class MessageTest(unittest.TestCase):
    def test_reminder_text(self):
        info = dl.describe(D16, bkk(19, 22, 7))
        plan = banter.build_deadline_plan(16, info, [], 0, URL, CAT)
        text = banter.render(plan, CAT)
        self.assertNotIn("{", text)
        self.assertIn("GW16", text)
        self.assertIn("01:30", text)
        self.assertIn(CAT.strings["deadline_day_tonight"], text)
        self.assertIn("~3", text)
        self.assertTrue(text.endswith(URL + "/?openExternalBrowser=1"))
        # No ranking rows: plain text in both formats.
        for fmt in ("card", "text"):
            msgs = flex.messages(plan, CAT, fmt)
            self.assertEqual([m["type"] for m in msgs], ["text"])

    def test_every_variant_renders(self):
        for key in banter.DEADLINE_DAYS:
            info = {"time": "06:00", "hours": 10, "day": key, "date": "20/12"}
            for seed in range(20):
                text = banter.render(banter.build_deadline_plan(16, info, [], seed, URL,
                                                                CAT), CAT)
                self.assertNotIn("{", text)

    def test_reminder_rotates_templates(self):
        info = dl.describe(D16, bkk(19, 22, 7))
        first = banter.used_template_ids(banter.build_deadline_plan(16, info, [], 0, URL, CAT))
        again = banter.used_template_ids(banter.build_deadline_plan(16, info, first, 0, URL,
                                                                    CAT))
        self.assertNotEqual(first, again)


class FinalNextDeadlineTest(unittest.TestCase):
    ranked = [{"id": i, "team": "Team %d" % i, "net": 50 - i, "raw": 50 - i}
              for i in range(1, 9)]

    def final(self, events):
        return banter.build_plan("final", 15, self.ranked, events, [], 3, URL, CAT)

    def line(self):
        return CAT.strings["next_deadline"].format(gw=16, wd="อา.", day=20,
                                                   mon="ธ.ค.", time="01:30")

    def test_next_deadline_present(self):
        events = [ev(15, bkk(13, 1, 30)), ev(16, D16)]
        nd = dl.next_gw_deadline(events, 16, bkk(16, 16, 7))
        self.assertEqual(nd, {"gw": 16, "weekday": 6, "day": 20, "month": 12,
                              "time": "01:30"})
        plan = self.final({"next_deadline": nd})
        self.assertIn(self.line(), banter.render(plan, CAT))
        for fmt in ("card", "text"):
            msgs = flex.messages(plan, CAT, fmt)
            blob = json.dumps(msgs, ensure_ascii=False)
            self.assertIn(self.line(), blob, fmt)
        card = flex.messages(plan, CAT, "card")
        self.assertIn(self.line(), card[1]["altText"])
        self.assertLess(len(json.dumps(card[1]["contents"], ensure_ascii=False)
                            .encode("utf-8")), 30 * 1024)

    def test_missing_passed_or_last_gw_omits_line(self):
        events = [ev(15, bkk(13, 1, 30)), ev(16, D16), ev(38, bkk(30, 1, 30, month=5))]
        self.assertIsNone(dl.next_gw_deadline(events, 17, bkk(16, 16, 7)))  # missing
        self.assertIsNone(dl.next_gw_deadline(events, 16, bkk(20, 16, 7)))  # passed
        self.assertIsNone(dl.next_gw_deadline(events, 39, bkk(16, 16, 7)))  # last GW
        self.assertIsNone(dl.next_gw_deadline([ev(16)], 16, bkk(16, 16, 7)))  # no time
        for nd in (None, {"gw": 16}):
            text = banter.render(self.final({"next_deadline": nd}), CAT)
            self.assertNotIn("ปิดเปลี่ยนตัว", text)


if __name__ == "__main__":
    unittest.main()
