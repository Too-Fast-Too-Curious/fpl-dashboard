import json
import unittest
from pathlib import Path

from fpl import i18n, squadcard

HERE = Path(__file__).resolve().parent
URL = "https://too-fast-too-curious.github.io/fpl-dashboard"


def doc():
    """Synthetic GW16 team: one club has two matches, one (unknown club code) has none."""
    return json.loads((HERE / "fixtures" / "squad-doc.json").read_text(encoding="utf-8"))


class SquadCardTest(unittest.TestCase):
    def setUp(self):
        self.catalog = i18n.load("th")

    def test_same_card_as_the_worker(self):
        golden = json.loads((HERE / "golden" / "squad-card.json").read_text(encoding="utf-8"))
        self.assertEqual(squadcard.message(doc(), self.catalog, URL), golden)

    def test_rows_captain_and_opponents(self):
        msg = squadcard.message(doc(), self.catalog, URL)
        pitch, bench = msg["contents"]["body"]["contents"]
        self.assertEqual([len(r["contents"]) for r in pitch["contents"]], [1, 3, 5, 2])
        self.assertEqual(len(bench["contents"][1]["contents"]), 4)
        text = json.dumps(msg, ensure_ascii=False)
        self.assertIn("5.7 ×2", text)
        self.assertIn('"LEE (H), LEE (A)"', text)
        self.assertIn('"text": "-"', text)
        self.assertIn("อา. 20 ธ.ค. 01:30", msg["altText"])

    def test_note_only_when_asked(self):
        note = self.catalog.strings["squad_note"]
        with_note = squadcard.message(doc(), self.catalog, URL, note=True)
        self.assertIn(note, json.dumps(with_note, ensure_ascii=False))
        self.assertNotIn(note, json.dumps(squadcard.message(doc(), self.catalog, URL),
                                          ensure_ascii=False))

    def test_within_line_limits(self):
        msg = squadcard.message(doc(), self.catalog, URL, note=True)
        self.assertLess(len(json.dumps(msg["contents"], ensure_ascii=False).encode()), 30000)
        self.assertLessEqual(len(msg["altText"]), 400)


if __name__ == "__main__":
    unittest.main()
