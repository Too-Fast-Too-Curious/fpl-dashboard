import json
import logging
import tempfile
import unittest
from pathlib import Path

from fpl import i18n

ROOT = Path(__file__).resolve().parent.parent
LOCALES = ROOT / "locales" / "line"


def slots_of(text):
    import string
    return {f for _, f, _, _ in string.Formatter().parse(text) if f}


class I18nTests(unittest.TestCase):
    def test_th_catalog_loads(self):
        c = i18n.load("th")
        self.assertEqual(c.locale, "th")
        self.assertIn("zone_free", c.strings)
        self.assertTrue(c.pools["opener_final"])

    def test_unknown_locale_falls_back_to_th(self):
        with self.assertLogs("fpl.i18n", level=logging.WARNING) as cm:
            c = i18n.load("xx")
        self.assertEqual(c.locale, "th")
        self.assertEqual(len(cm.output), 1)

    def test_path_traversal_locale_falls_back(self):
        self.assertEqual(i18n.load("../th").locale, "th")

    def test_invalid_locale_file_falls_back(self):
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / "th.json").write_text(
                (LOCALES / "th.json").read_text(encoding="utf-8"), encoding="utf-8")
            (Path(d) / "bad.json").write_text("{not json", encoding="utf-8")
            self.assertEqual(i18n.load("bad", root=Path(d)).locale, "th")

    def test_every_locale_file_matches_th_keys(self):
        th = json.loads((LOCALES / "th.json").read_text(encoding="utf-8"))
        files = sorted(LOCALES.glob("*.json"))
        self.assertTrue(files)
        for f in files:
            d = json.loads(f.read_text(encoding="utf-8"))
            self.assertEqual(set(d["strings"]), set(th["strings"]), f.name)
            self.assertEqual(set(d["pools"]), set(th["pools"]), f.name)
            for name in th["pools"]:
                want = set().union(*(slots_of(e["text"]) for e in th["pools"][name]))
                got = set().union(*(slots_of(e["text"]) for e in d["pools"][name]))
                self.assertEqual(got, want, "%s/%s" % (f.name, name))

    def test_flex_keys_present_in_every_locale(self):
        keys = {"flex_title", "flex_gw", "flex_sub_final", "flex_sub_live",
                "flex_tag_live", "flex_hero_tag", "flex_pts", "flex_zone_free_sub",
                "flex_zone_even_sub", "flex_zone_pay_sub", "flex_live_note",
                "flex_button", "flex_alt_item", "flex_alt_sep", "flex_alt_final",
                "flex_alt_live"}
        for f in sorted(LOCALES.glob("*.json")):
            d = json.loads(f.read_text(encoding="utf-8"))
            self.assertLessEqual(keys, set(d["strings"]), f.name)

    def test_no_message_text_in_python(self):
        for f in (ROOT / "fpl").glob("*.py"):
            for ch in f.read_text(encoding="utf-8"):
                self.assertFalse("฀" <= ch <= "๿", "Thai char in %s" % f.name)


if __name__ == "__main__":
    unittest.main()
