import json
import os
import string
import unittest
from collections import ChainMap
from pathlib import Path

from fpl import banter, flex, i18n

URL = "https://too-fast-too-curious.github.io/fpl-dashboard"
GOLDEN = Path(__file__).resolve().parent / "golden"
LOCALES = sorted(p.stem for p in (Path(__file__).resolve().parent.parent
                                  / "locales" / "line").glob("*.json"))
NAMES = ["Team Alpha", "Bravo FC", "Team Charlie", "Delta United",
         "Echo Town", "Foxtrot FC", "Team Golf", "Hotel Rovers"]
NETS = [34, 32, 28, 27, 27, 26, 23, 9]


def ranked():
    return [{"id": i + 1, "team": n, "net": v, "raw": v}
            for i, (n, v) in enumerate(zip(NAMES, NETS))]


def final_events():
    return {"captain_fail": {"team": "Hotel Rovers", "pts": 2},
            "cups_owed": {"team": "Hotel Rovers", "n": 3}}


def live_events():
    return {"progress": {"finished": 4, "total": 10},
            "captain_fail": {"team": "Hotel Rovers", "pts": 2}}


def plan(kind, cat, rows=None, events=None):
    if events is None:
        events = final_events() if kind == "final" else live_events()
    return banter.build_plan(kind, 15, rows or ranked(), events, [], 7, URL, cat)


def text_nodes(node):
    if isinstance(node, dict):
        if node.get("type") in ("text", "span") and "text" in node:
            yield node["text"]
        for v in node.values():
            yield from text_nodes(v)
    elif isinstance(node, list):
        for v in node:
            yield from text_nodes(v)


def uris(node):
    if isinstance(node, dict):
        for k, v in node.items():
            if k == "uri":
                yield v
            else:
                yield from uris(v)
    elif isinstance(node, list):
        for v in node:
            yield from uris(v)


def size_bytes(obj):
    return len(json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))


def fields_of(text):
    return {f for _, f, _, _ in string.Formatter().parse(text) if f}


class CardTests(unittest.TestCase):
    def test_bubble_shape_and_limits(self):
        for loc in LOCALES:
            cat = i18n.load(loc)
            for kind in ("final", "live"):
                p = plan(kind, cat)
                card = flex.render_card(p, cat)
                self.assertEqual(card["type"], "bubble")
                self.assertEqual(card["size"], "kilo")
                self.assertLess(size_bytes(card), 30 * 1024)
                alt = flex.render_alt(p, cat)
                self.assertTrue(0 < len(alt) <= 1500)

    def test_text_nodes_are_catalog_names_or_numbers(self):
        for loc in LOCALES:
            cat = i18n.load(loc)
            sep = cat.strings["flex_alt_sep"]
            for kind in ("final", "live"):
                p = plan(kind, cat)
                allowed = set(cat.strings.values()) | set(NAMES) | {n.upper() for n in NAMES}
                allowed |= {str(i) for i in range(0, 200)}
                allowed.add(sep.join("%s %s" % (n, v) for n, v in
                                     zip(NAMES[3:5], NETS[3:5])))
                slots = {"gw": 15, "finished": 4, "total": 10, "left": 6, "n": 3,
                         "team": "Hotel Rovers", "url": p.link, "rank": 1, "net": 9,
                         "hit": 4, "pts": 2, "top": "x", "bottom": "x", "other": "x", "gap": 1,
                         "date": "x", "wd": "x", "day": "x", "mon": "x", "time": "x"}
                for key, tmpl in cat.strings.items():
                    if key.startswith("squad_"):  # the squad card, fpl/squadcard.py
                        continue
                    allowed.add(tmpl.format_map(ChainMap(slots, cat.strings)))
                for text in text_nodes(flex.render_card(p, cat)):
                    self.assertIn(text, allowed,
                                  "unexpected text node (%s %s)" % (loc, kind))

    def test_only_dashboard_uri(self):
        cat = i18n.load("th")
        for kind in ("final", "live"):
            p = plan(kind, cat)
            self.assertEqual(set(uris(flex.render_card(p, cat))), {p.link})
            self.assertTrue(p.link.startswith(URL))

    def test_hostile_team_name_stays_in_text_nodes(self):
        cat = i18n.load("th")
        rows = ranked()
        rows[0]["team"] = 'https://evil.example/x"\n{"uri":1}'
        p = plan("final", cat, rows)
        card = flex.render_card(p, cat)
        self.assertEqual(set(uris(card)), {p.link})
        self.assertNotIn("\n", "".join(text_nodes(card)))

    def test_final_hero_shows_the_portrait(self):
        cat = i18n.load("th")
        p = plan("final", cat)
        plain = flex.render_card(p, cat)
        self.assertNotIn('"image"', json.dumps(plain))  # no portrait: the block as before
        p.portrait = URL + "/line/1.jpg"
        card = flex.render_card(p, cat)
        picture = card["body"]["contents"][0]["contents"][0]["contents"][0]
        self.assertEqual((picture["type"], picture["url"]), ("image", p.portrait))
        self.assertEqual(json.dumps(card).count('"image"'), 1)
        self.assertEqual(list(text_nodes(card)), list(text_nodes(plain)))
        self.assertLess(size_bytes(card), 30 * 1024)

    def test_long_names_get_a_smaller_size_beside_the_portrait(self):
        cat = i18n.load("th")
        for team, size in (("Bravo FC", "lg"), ("Wanderers FC", "md"), ("N" * 20, "sm")):
            rows = ranked()
            rows[0]["team"] = team
            p = plan("final", cat, rows)
            p.portrait = URL + "/line/1.jpg"
            name = flex.render_card(p, cat)["body"]["contents"][0]["contents"][2]
            self.assertEqual((name["text"], name["size"]), (team.upper(), size))

    def test_small_league_has_no_empty_middle(self):
        cat = i18n.load("th")
        card = flex.render_card(plan("final", cat, ranked()[:5]), cat)
        self.assertNotIn(cat.strings["flex_zone_even_sub"], list(text_nodes(card)))

    def test_alt_text_bounded_even_with_long_names(self):
        cat = i18n.load("th")
        rows = [{"id": i, "team": "N" * 60, "net": 50 - i, "raw": 50 - i}
                for i in range(1, 9)]
        self.assertLessEqual(len(flex.render_alt(plan("final", cat, rows), cat)), 1500)

    def test_notes_survive_in_card(self):
        cat = i18n.load("th")
        ev = final_events()
        ev["finals_remaining"] = {"n": 2}
        ev["live_skipped_quota"] = True
        nodes = list(text_nodes(flex.render_card(plan("final", cat, events=ev), cat)))
        self.assertIn(cat.strings["finals_remaining"].format(n=2), nodes)
        self.assertIn(cat.strings["live_skipped_quota"], nodes)


class AltTailTests(unittest.TestCase):
    def test_alt_carries_cups_notes_and_link(self):
        cat = i18n.load("th")
        ev = final_events()
        ev["finals_remaining"] = {"n": 2}
        ev["live_skipped_quota"] = True
        p = plan("final", cat, events=ev)
        alt = flex.render_alt(p, cat)
        self.assertTrue(alt.startswith(flex.render_alt(plan("final", cat), cat)
                                       .split("\n")[0]))
        for want in (cat.strings["cups_owed"].format(team="Hotel Rovers", n=3),
                     cat.strings["finals_remaining"].format(n=2),
                     cat.strings["live_skipped_quota"],
                     cat.strings["link_final"].format(url=p.link)):
            self.assertIn(want, alt)
        self.assertTrue(alt.endswith(p.link))

    def test_live_alt_has_link(self):
        cat = i18n.load("th")
        p = plan("live", cat)
        self.assertIn(cat.strings["link_live"].format(url=p.link),
                      flex.render_alt(p, cat))

    def test_alt_cap_keeps_link_with_long_league(self):
        cat = i18n.load("th")
        rows = [{"id": i, "team": "N" * 60, "net": 90 - i, "raw": 90 - i}
                for i in range(1, 41)]
        ev = final_events()
        ev["cups_owed"] = {"team": "M" * 60, "n": 3}
        ev["finals_remaining"] = {"n": 2}
        ev["live_skipped_quota"] = True
        p = plan("final", cat, rows, ev)
        alt = flex.render_alt(p, cat)
        self.assertLessEqual(len(alt), 1500)
        self.assertTrue(alt.endswith(p.link))


class MessagesTests(unittest.TestCase):
    def test_text_format_is_exactly_current_output(self):
        cat = i18n.load("th")
        for kind in ("final", "live"):
            p = plan(kind, cat)
            self.assertEqual(flex.messages(p, cat, "text"),
                             [{"type": "text", "text": banter.render(p, cat)}])

    def test_card_format_is_text_plus_flex(self):
        cat = i18n.load("th")
        for kind in ("final", "live"):
            p = plan(kind, cat)
            msgs = flex.messages(p, cat, "card")
            self.assertEqual([m["type"] for m in msgs], ["text", "flex"])
            self.assertEqual(msgs[1]["altText"], flex.render_alt(p, cat))
            self.assertEqual(msgs[1]["contents"], flex.render_card(p, cat))
            full = banter.render(p, cat).split("\n")
            for line in msgs[0]["text"].split("\n"):
                self.assertIn(line, full)
            self.assertNotIn(p.link, msgs[0]["text"])
            self.assertIn("Hotel Rovers", msgs[0]["text"])  # the fun line

    def test_empty_plan_is_sent_as_text_not_card(self):
        cat = i18n.load("th")
        for kind in ("final", "live"):
            p = plan(kind, cat, rows=[])
            p.lines = [(pr, t, sl) for pr, t, sl in p.lines
                       if t not in ("str:row", "str:row_live")]
            self.assertEqual(flex.messages(p, cat, "card"),
                             flex.messages(p, cat, "text"))

    def test_unknown_format_means_card(self):
        cat = i18n.load("th")
        p = plan("final", cat)
        self.assertEqual(len(flex.messages(p, cat, "bogus")), 2)

    def test_render_is_pure(self):
        cat = i18n.load("th")
        p = plan("final", cat)
        before = list(p.lines)
        a, b = flex.render_card(p, cat), flex.render_card(p, cat)
        self.assertEqual(a, b)
        self.assertEqual(p.lines, before)


class GoldenTests(unittest.TestCase):
    def check(self, loc, kind):
        cat = i18n.load(loc)
        got = {"messages": flex.messages(plan(kind, cat), cat, "card")}
        path = GOLDEN / ("flex-%s-%s.json" % (loc, kind))
        if os.environ.get("UPDATE_GOLDEN") == "1":
            path.write_text(json.dumps(got, ensure_ascii=False, indent=2) + "\n",
                            encoding="utf-8")
        self.assertEqual(got, json.loads(path.read_text(encoding="utf-8")))

    def test_golden_files(self):
        for loc in LOCALES:
            for kind in ("final", "live"):
                with self.subTest(loc=loc, kind=kind):
                    self.check(loc, kind)


if __name__ == "__main__":
    unittest.main()
