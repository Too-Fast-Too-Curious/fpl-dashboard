import string
import unittest

from fpl import banter, i18n

CAT = i18n.load("th")
URL = "https://too-fast-too-curious.github.io/fpl-dashboard"


def ranked(n=12):
    return [{"id": i + 1, "team": "Team %02d" % (i + 1), "net": 90 - i * 3, "raw": 90 - i * 3}
            for i in range(n)]


def full_events():
    return {
        "captain_fail": {"team": "Team 05", "pts": 2},
        "worst_hit": {"team": "Team 06", "hit": 8},
        "bench_hero": {"team": "Team 07", "pts": 12},
        "close_call": {"team": "Team 09", "other": "Team 10", "gap": 1},
        "streak_pay": {"team": "Team 12", "n": 4},
        "cups_owed": {"team": "Team 12", "n": 9},
        "progress": {"finished": 7, "total": 10},
    }


def build(kind="final", **kw):
    args = dict(kind=kind, gw=15, ranked=ranked(), events=full_events(), recent_ids=[],
                seed=1507, base_url=URL, catalog=CAT)
    args.update(kw)
    return banter.build_plan(**args)


class BanterTests(unittest.TestCase):
    def test_every_pool_has_4_variants_and_unique_ids(self):
        self.assertEqual(set(CAT.pools), set(banter.POOL_SLOTS))
        ids = []
        for name, pool in CAT.pools.items():
            self.assertGreaterEqual(len(pool), 4, name)
            for e in pool:
                fields = {f for _, f, _, _ in string.Formatter().parse(e["text"]) if f}
                self.assertTrue(fields <= banter.POOL_SLOTS[name], e["id"])
                ids.append(e["id"])
        self.assertEqual(len(ids), len(set(ids)))

    def test_all_slots_filled_no_braces_left(self):
        for kind in ("final", "live"):
            for seed in range(30):
                text = banter.render(build(kind, seed=seed), CAT)
                self.assertNotIn("{", text)
                self.assertNotIn("}", text)

    def test_recent_ids_not_reused_within_window_20(self):
        for seed in range(30):
            used = banter.used_template_ids(build(seed=seed))
            recent = [e["id"] for pool in CAT.pools.values() for e in pool[:3]]
            plan = build(seed=seed, recent_ids=recent)
            for t in banter.used_template_ids(plan):
                self.assertNotIn(t, recent[-20:])
            self.assertTrue(used)

    def test_least_recently_used_when_pool_exhausted(self):
        pool = [e["id"] for e in CAT.pools["opener_final"]]
        plan = build(recent_ids=pool[::-1])  # pool[-1] is oldest
        self.assertIn(pool[-1], banter.used_template_ids(plan))

    def test_seeded_output_is_deterministic(self):
        a = banter.render(build(seed=42), CAT)
        b = banter.render(build(seed=42), CAT)
        self.assertEqual(a, b)

    def test_final_notes_render_and_live_ignores_them(self):
        ev = dict(full_events(), finals_remaining={"n": 2}, live_skipped_quota=True)
        text = banter.render(build("final", events=ev), CAT)
        self.assertIn("เหลืออีก 2 สัปดาห์", text)
        self.assertIn("ข้ามอัปเดตระหว่างสัปดาห์", text)
        self.assertLessEqual(len(text), banter.MAX_CHARS)
        live = banter.render(build("live", events=ev), CAT)
        self.assertNotIn("ข้ามอัปเดตระหว่างสัปดาห์", live)

    def test_final_layout_order(self):
        text = banter.render(build(), CAT)
        pos = [text.index(x) for x in (
            "GW15", "1. Team 01", "3. Team 03", "4. Team 04", "9. Team 09",
            "10. Team 10", "12. Team 12", "ยอดกาแฟค้างจ่าย", URL + "/?gw=15&openExternalBrowser=1")]
        self.assertEqual(pos, sorted(pos))
        self.assertIn("กินฟรี", text)
        self.assertIn("เสมอตัว", text)
        self.assertIn("จ่าย", text)
        self.assertTrue(text.endswith(
            "https://too-fast-too-curious.github.io/fpl-dashboard/?gw=15&openExternalBrowser=1"))
        fun = [t for t in banter.used_template_ids(build())
               if not t.startswith(("opener", "winner_order"))]
        self.assertEqual(len(fun), 2)

    def test_live_message_marks_provisional_and_matches_left(self):
        plan = build("live")
        text = banter.render(plan, CAT)
        self.assertIn("ชั่วคราว", text)
        self.assertIn("เหลืออีก 3 คู่", text)
        self.assertIn("7/10", text)
        self.assertNotIn("ค้างจ่าย", text)
        fun = [t for t in banter.used_template_ids(plan) if not t.startswith("opener")]
        self.assertEqual(len(fun), 1)

    def test_dashboard_link_opens_outside_line(self):
        # LINE opens a link carrying openExternalBrowser=1 in the phone's browser.
        self.assertEqual(banter.dashboard_link(URL, 15), URL + "/?gw=15&openExternalBrowser=1")
        self.assertEqual(banter.dashboard_link(URL + "/"), URL + "/?openExternalBrowser=1")

    def test_hard_cap_1500_drops_lowest_priority_first(self):
        plan = build(ranked=ranked(100))
        text = banter.render(plan, CAT)
        self.assertLessEqual(len(text), 1500)
        self.assertIn("1. Team 01", text)
        self.assertIn("100. Team 100", text)
        self.assertTrue(text.endswith("?gw=15&openExternalBrowser=1"))
        self.assertNotIn("90. Team 90", text)  # tail of middle rows goes first
        self.assertIn("4. Team 04", text)
        self.assertEqual(len(banter.used_template_ids(plan)), 4)  # fun lines and winner kept

    def test_sanitize_hostile_names(self):
        for raw in ("a\nb", "x" * 60, "<script>", "a b\x00c‮", ""):
            s = banter.sanitize_name(raw)
            self.assertLessEqual(len(s), 25)
            self.assertTrue(s.isprintable())
            self.assertNotIn("\n", s)
        self.assertEqual(banter.sanitize_name("a\nb"), "a b")
        self.assertEqual(banter.sanitize_name("<script>"), "<script>")
        self.assertTrue(banter.sanitize_name("x" * 60).endswith("…"))

    def test_hostile_team_name_in_rendered_message(self):
        r = ranked()
        r[0]["team"] = "evil\nINJECT {gw} " + "y" * 50
        text = banter.render(build(ranked=r), CAT)
        self.assertNotIn("evil\n", text)
        self.assertNotIn("y" * 26, text)

    def _close(self, gap):
        ev = {"close_call": {"team": "Team 09", "other": "Team 10", "gap": gap}}
        return banter.used_template_ids(build(events=ev))

    def test_close_call_triggers_at_2_points_not_3(self):
        self.assertTrue(any(t.startswith("close_call") for t in self._close(2)))
        self.assertFalse(any(t.startswith("close_call") for t in self._close(3)))

    def test_streak_needs_3(self):
        def ids(n):
            return banter.used_template_ids(
                build(events={"streak_pay": {"team": "Team 12", "n": n}}))
        self.assertTrue(any(t.startswith("streak_pay") for t in ids(3)))
        self.assertFalse(any(t.startswith("streak_pay") for t in ids(2)))

    def test_event_priority_order(self):
        ids = banter.used_template_ids(build())
        self.assertTrue(ids[1].startswith("streak_pay"))
        self.assertTrue(ids[2].startswith("close_call"))

    def test_final_asks_the_top_3_to_choose_coffee(self):
        def slots(plan):
            return [s["winners"] for _, t, s in plan.lines if t.startswith("winner_order")]
        top = [(1, "Team 01"), (2, "Team 02"), (3, "Team 03")]
        self.assertEqual(slots(build()), [top])
        self.assertEqual(slots(build(events={})), [top])
        self.assertEqual(slots(build(ranked=ranked(2))), [top[:2]])
        self.assertIn("Team 01 · Team 02 · Team 03", banter.render(build(), CAT))
        self.assertEqual(slots(build("live")), [])
        self.assertEqual(slots(build(ranked=[])), [])

    def test_small_league_and_no_events(self):
        for n in (0, 1, 3, 5):
            text = banter.render(build(ranked=ranked(n), events={}), CAT)
            self.assertNotIn("{", text)


if __name__ == "__main__":
    unittest.main()
