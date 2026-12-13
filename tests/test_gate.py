import contextlib
import io
import json
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path

from fpl import gate


def utc(day, hour, minute=0, month=12):
    return datetime(2026, month, day, hour, minute, tzinfo=timezone.utc)


def ko(day, hour, minute=0):
    return "2026-12-%02dT%02d:%02d:00Z" % (day, hour, minute)


# Synthetic GW15: Sat 12-12 (3 slots), Sun 12-13 (2 slots), Mon 12-14 20:00Z.
# GW16 starts a week later.
KICKOFFS = [(15, ko(12, 12, 30)), (15, ko(12, 15)), (15, ko(12, 17, 30)),
            (15, ko(13, 14)), (15, ko(13, 16, 30)), (15, ko(14, 20)),
            (16, ko(19, 19, 30))]


def fixtures_doc(pairs=KICKOFFS):
    return {"schema_version": 1, "season": "synthetic",
            "fixtures": [{"id": i + 1, "gw": gw, "ko": k, "home": 1, "away": 2}
                         for i, (gw, k) in enumerate(pairs)]}


class GateTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.write(fixtures_doc(), last_notified=14)

    def write(self, fixtures, last_notified=14):
        d = self.root / "data"
        (d / "season").mkdir(parents=True, exist_ok=True)
        (d / "season" / "fixtures.json").write_text(json.dumps(fixtures))
        (d / "meta.json").write_text(json.dumps({"max_gw": 15,
                                                 "last_notified_gw": last_notified}))

    def due(self, now):
        return gate.evaluate(self.root, now)

    def test_gate_due_in_match_window(self):
        ok, why = self.due(utc(12, 12, 5))      # 25 min before the first kickoff
        self.assertTrue(ok)
        self.assertEqual(why, "match-window")
        self.assertTrue(self.due(utc(12, 19, 59))[0])   # last of day 1 + 2h29
        self.assertTrue(self.due(utc(14, 22, 29))[0])   # Monday + 2h29
        self.assertFalse(self.due(utc(12, 11, 50))[0])  # 18:50 Bangkok, too early
        self.assertFalse(self.due(utc(12, 20, 1))[0])   # past 17:30Z + 2h30
        self.assertFalse(self.due(utc(12, 20, 31))[0])

    def test_gate_due_morning_after_match_day(self):
        ok, why = self.due(utc(13, 1, 30))      # Sun 08:30 Bangkok
        self.assertEqual((ok, why), (True, "morning-after"))
        self.assertEqual(self.due(utc(12, 23, 59))[1], "daily-refresh")  # 06:59 Bangkok
        self.assertEqual(self.due(utc(13, 0, 0))[1], "daily-refresh")    # 07:00 Bangkok
        self.assertTrue(self.due(utc(13, 1, 0))[0])     # 08:00 Bangkok
        self.assertFalse(self.due(utc(13, 2, 5))[0])    # 09:05 Bangkok, window over
        # no kickoff in the previous 24 h: not due
        self.assertFalse(self.due(utc(17, 1, 30))[0])

    def test_gate_due_afternoon_until_final_sent(self):
        # GW15 last kickoff Mon 20:00Z; Tue 09:00Z is 16:00 Bangkok
        ok, why = self.due(utc(15, 9, 0))
        self.assertEqual((ok, why), (True, "final-pending"))
        self.assertTrue(self.due(utc(15, 10, 59))[0])   # 17:59 Bangkok
        self.assertTrue(self.due(utc(15, 11, 0))[0])    # 18:00 Bangkok, still pending
        self.assertTrue(self.due(utc(15, 15, 59))[0])   # 22:59 Bangkok
        self.assertFalse(self.due(utc(15, 16, 0))[0])   # 23:00 Bangkok, quiet hours
        self.assertFalse(self.due(utc(15, 7, 59))[0])   # 14:59 Bangkok
        self.write(fixtures_doc(), last_notified=15)    # final sent
        self.assertFalse(self.due(utc(15, 9, 0))[0])

    def test_gate_daily_refresh_otherwise(self):
        for h, m in ((23, 7), (23, 37), (0, 7), (0, 37)):  # 06:07 .. 07:37 Bangkok
            day = 17 if h == 23 else 18
            self.assertEqual(self.due(utc(day, h, m)), (True, "daily-refresh"))
        self.assertEqual(self.due(utc(18, 1, 7))[1], "idle")    # 08:07 Bangkok
        self.assertEqual(self.due(utc(17, 22, 37))[1], "idle")  # 05:37 Bangkok
        self.assertEqual(self.due(utc(17, 18, 7))[1], "idle")   # 01:07 Bangkok

    def test_gate_handles_null_kickoff(self):
        pairs = KICKOFFS + [(15, None), (17, None), (17, None)]
        self.write(fixtures_doc(pairs), last_notified=14)
        self.assertEqual(self.due(utc(12, 12, 5)), (True, "match-window"))
        # GW15 has an unscheduled fixture: the final rule uses the latest known kickoff
        self.assertEqual(self.due(utc(15, 9, 0)), (True, "final-pending"))
        self.assertFalse(self.due(utc(14, 22, 29, month=12))[1] == "final-pending")
        # a GW with only null kickoffs never makes the gate due
        self.write(fixtures_doc(pairs), last_notified=16)
        self.assertEqual(self.due(utc(25, 9, 0))[1], "idle")
        junk = fixtures_doc(KICKOFFS)
        junk["fixtures"].append({"id": 99, "gw": 20, "ko": "not-a-date"})
        junk["fixtures"].append({"id": 98, "gw": None, "ko": ko(15, 9)})
        self.write(junk)
        self.assertEqual(self.due(utc(12, 12, 5))[0], True)

    def test_missing_or_unparsable_files_are_due(self):
        (self.root / "data" / "meta.json").unlink()
        self.assertEqual(self.due(utc(20, 3)), (True, "bootstrap:missing data/meta.json"))
        self.write(fixtures_doc())
        (self.root / "data" / "season" / "fixtures.json").unlink()
        self.assertEqual(self.due(utc(20, 3)),
                         (True, "bootstrap:missing data/season/fixtures.json"))
        self.write(fixtures_doc())
        (self.root / "data" / "season" / "fixtures.json").write_text("{not json")
        self.assertTrue(self.due(utc(20, 3))[1].startswith("bootstrap"))
        self.write(fixtures_doc())
        (self.root / "data" / "meta.json").write_text("[]")
        self.assertTrue(self.due(utc(20, 3))[1].startswith("bootstrap"))
        (self.root / "data" / "meta.json").write_text(json.dumps({"max_gw": 15}))
        self.assertTrue(self.due(utc(20, 3))[1].startswith("bootstrap"))

    def test_main_exit_codes_and_github_output(self):
        out = self.root / "gh_output"
        env = {"GITHUB_OUTPUT": str(out)}
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            rc = gate.main(["--root", str(self.root)], env=env, now=utc(12, 12, 5))
            rc2 = gate.main(["--root", str(self.root)], env=env, now=utc(12, 11, 0))
        self.assertEqual((rc, rc2), (0, 78))
        lines = buf.getvalue().splitlines()
        self.assertEqual(lines[0], "due=true reason=match-window")
        self.assertEqual(lines[1], "due=false reason=idle")
        self.assertEqual(out.read_text().splitlines(), ["due=true", "due=false"])
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(gate.main(["--root", str(self.root)], env={},
                                       now=utc(12, 12, 5)), 0)

    def test_gate_due_evening_when_lock_late(self):
        # last kickoff 20:00Z Mon; a late lock must not push the final to the next day
        for h, m in ((9, 0), (13, 0), (15, 30)):   # 16:00, 20:00, 22:30 Bangkok
            self.assertEqual(self.due(utc(15, h, m)), (True, "final-pending"))
        self.assertFalse(self.due(utc(15, 16, 0))[0])   # 23:00 Bangkok

    def test_final_pending_in_uk_summer_time(self):
        # after 2027-03-28 the lock is 08:00Z = 15:00 Bangkok; 08:07Z must be due
        pairs = [(30, "2027-04-03T14:00:00Z"), (30, "2027-04-04T15:30:00Z")]
        self.write(fixtures_doc(pairs), last_notified=29)
        now = datetime(2027, 4, 5, 8, 7, tzinfo=timezone.utc)
        self.assertEqual(self.due(now), (True, "final-pending"))

    def test_window_crossing_bangkok_midnight(self):
        pairs = [(15, ko(12, 17, 30))]   # 00:30 Bangkok next day
        self.write(fixtures_doc(pairs), last_notified=14)
        self.assertEqual(self.due(utc(12, 19, 45)), (True, "match-window"))  # 02:45
        self.assertTrue(self.due(utc(12, 19, 59))[0])
        self.assertFalse(self.due(utc(12, 20, 1))[0])

    def test_double_gameweek_final_waits_for_last_fixture(self):
        pairs = [(15, ko(12, 12, 30)), (15, ko(12, 15)), (15, ko(16, 19, 45))]
        self.write(fixtures_doc(pairs), last_notified=14)
        self.assertFalse(self.due(utc(15, 9, 0))[0])    # midweek leg still to come
        self.assertEqual(self.due(utc(17, 9, 0)), (True, "final-pending"))

    def test_main_fails_open_on_unexpected_error(self):
        out = self.root / "gh_output"
        buf = io.StringIO()
        real = gate.evaluate
        gate.evaluate = lambda *a, **k: 1 / 0
        try:
            with contextlib.redirect_stdout(buf):
                rc = gate.main(["--root", str(self.root)],
                               env={"GITHUB_OUTPUT": str(out)}, now=utc(12, 12, 5))
        finally:
            gate.evaluate = real
        self.assertEqual(rc, 0)
        self.assertEqual(buf.getvalue().strip(), "due=true reason=error:ZeroDivisionError")
        self.assertEqual(out.read_text().splitlines(), ["due=true"])

    def wait(self, now):
        return gate.next_tick(self.root, now)

    def test_next_tick_every_5_minutes_in_match_window(self):
        self.assertEqual(self.wait(utc(13, 14, 20)), 300)       # live: 14:25
        self.assertEqual(self.wait(utc(13, 13, 31)), 300)       # window opened 13:30
        # Late in the window a nearer :07/:37 slot still wins.
        self.assertEqual(self.wait(utc(13, 14, 33)), 240)     # 14:37 slot, not 14:38

    def test_next_tick_half_hourly_outside_match_window(self):
        self.assertEqual(self.wait(utc(10, 3, 0)), 7 * 60)      # 03:07
        self.assertEqual(self.wait(utc(10, 3, 5)), 32 * 60)     # 03:07 is under 3 min away
        self.assertEqual(self.wait(utc(10, 3, 50)), 17 * 60)    # 04:07
        # Window ends at 19:00 (16:30 + 2h30): 18:58 + 5 min is outside it.
        self.assertEqual(self.wait(utc(13, 18, 58)), 9 * 60)    # 19:07

    def test_next_tick_falls_back_to_slots_without_data(self):
        (self.root / "data" / "season" / "fixtures.json").unlink()
        self.assertEqual(self.wait(utc(13, 14, 20)), 17 * 60)

    def test_main_next_tick_prints_seconds_only(self):
        out = self.root / "gh_output"
        buf = io.StringIO()
        with contextlib.redirect_stdout(buf):
            rc = gate.main(["--root", str(self.root), "--next-tick"],
                           env={"GITHUB_OUTPUT": str(out)}, now=utc(13, 14, 20))
        self.assertEqual(rc, 0)
        self.assertEqual(buf.getvalue().strip(), "300")
        self.assertFalse(out.exists())


if __name__ == "__main__":
    unittest.main()
