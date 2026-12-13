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
        self.assertFalse(self.due(utc(12, 23, 59))[0])  # 06:59 Bangkok, before 08:00
        self.assertFalse(self.due(utc(13, 0, 0))[0])    # 07:00 Bangkok
        self.assertTrue(self.due(utc(13, 1, 0))[0])     # 08:00 Bangkok
        self.assertFalse(self.due(utc(13, 2, 5))[0])    # 09:05 Bangkok, window over
        # no kickoff in the previous 24 h: not due
        self.assertFalse(self.due(utc(17, 1, 30))[0])

    def test_gate_due_afternoon_until_final_sent(self):
        # GW15 last kickoff Mon 20:00Z; Tue 09:00Z is 16:00 Bangkok
        ok, why = self.due(utc(15, 9, 0))
        self.assertEqual((ok, why), (True, "final-pending"))
        self.assertTrue(self.due(utc(15, 10, 59))[0])   # 17:59 Bangkok
        self.assertFalse(self.due(utc(15, 11, 0))[0])   # 18:00 Bangkok
        self.assertFalse(self.due(utc(15, 7, 59))[0])   # 14:59 Bangkok
        self.write(fixtures_doc(), last_notified=15)    # final sent
        self.assertFalse(self.due(utc(15, 9, 0))[0])

    def test_gate_daily_refresh_otherwise(self):
        ok, why = self.due(utc(17, 23, 7))      # 06:07 Bangkok on the 18th
        self.assertEqual((ok, why), (True, "daily-refresh"))
        self.assertEqual(self.due(utc(18, 0, 7))[1], "idle")    # 07:07 Bangkok
        self.assertEqual(self.due(utc(17, 18, 7))[1], "idle")   # 01:07 Bangkok
        self.assertFalse(self.due(utc(17, 23, 37))[0])          # 06:37: once a day only

    def test_gate_handles_null_kickoff(self):
        pairs = KICKOFFS + [(15, None), (17, None), (17, None)]
        self.write(fixtures_doc(pairs), last_notified=14)
        self.assertEqual(self.due(utc(12, 12, 5)), (True, "match-window"))
        # GW15 has an unscheduled fixture: not "all done", so no final-pending
        self.assertFalse(self.due(utc(15, 9, 0))[0])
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
        self.assertEqual(self.due(utc(20, 3)), (True, "bootstrap"))
        self.write(fixtures_doc())
        (self.root / "data" / "season" / "fixtures.json").write_text("{not json")
        self.assertEqual(self.due(utc(20, 3)), (True, "bootstrap"))
        self.write(fixtures_doc())
        (self.root / "data" / "meta.json").write_text("[]")
        self.assertEqual(self.due(utc(20, 3)), (True, "bootstrap"))
        (self.root / "data" / "meta.json").write_text(json.dumps({"max_gw": 15}))
        self.assertEqual(self.due(utc(20, 3)), (True, "bootstrap"))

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


if __name__ == "__main__":
    unittest.main()
