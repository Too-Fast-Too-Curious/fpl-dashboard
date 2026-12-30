import contextlib
import io
import json
import unittest

from fpl import banter, flex, i18n, mentions
from fpl import run as bot
from fpl.line import LineError

from tests.test_flex import NAMES, plan, ranked

CAT = i18n.load("th")
USER = "U" + "0" * 31 + "8"  # synthetic
OTHER = "U" + "0" * 31 + "7"
THIRD = "U" + "0" * 31 + "6"


def events(**extra):
    return {"captain_fail": {"id": 8, "team": NAMES[7], "pts": 2}, **extra}


class LoadTest(unittest.TestCase):
    def test_unset_is_empty_and_valid(self):
        for raw in (None, "", "  "):
            self.assertEqual(mentions.load(raw), ({}, True))

    def test_valid_mapping(self):
        self.assertEqual(mentions.load(json.dumps({"8": USER})), ({8: USER}, True))

    def test_bad_entries_are_dropped_and_reported(self):
        raw = json.dumps({"8": USER, "x": USER, "7": "Uabc", "6": 5})
        self.assertEqual(mentions.load(raw), ({8: USER}, False))
        for bad in ("{", "[]"):
            self.assertEqual(mentions.load(bad), ({}, False))


class MessageTest(unittest.TestCase):
    def test_teased_person_is_tagged_after_team_name(self):
        for fmt in ("card", "text"):
            for kind in ("final", "live"):
                ev = events(progress={"finished": 4, "total": 10})
                msg = flex.messages(plan(kind, CAT, events=ev), CAT, fmt, {8: USER})[0]
                self.assertEqual(msg["type"], "textV2")
                self.assertEqual(msg["text"].count(NAMES[7] + " ({m0})"), 1)
                self.assertEqual(msg["substitution"], {"m0": {
                    "type": "mention", "mentionee": {"type": "user", "userId": USER}}})
                self.assertNotIn(USER, msg["text"])

    def test_unmapped_person_gives_the_plain_message(self):
        p = plan("final", CAT, events=events())
        for fmt in ("card", "text"):
            self.assertEqual(flex.messages(p, CAT, fmt, {4: USER}),
                             flex.messages(p, CAT, fmt))
        self.assertEqual(flex.messages(p, CAT, "text")[0],
                         {"type": "text", "text": banter.render(p, CAT)})

    def test_close_call_tags_only_the_payer(self):
        ev = {"close_call": {"id": 6, "team": NAMES[5], "other": NAMES[4], "gap": 1}}
        msg = flex.messages(plan("final", CAT, events=ev), CAT, "card",
                            {5: OTHER, 6: USER})[0]
        self.assertIn(USER, json.dumps(msg))
        self.assertNotIn(OTHER, json.dumps(msg))

    def test_top_3_are_tagged_in_the_final_only(self):
        for fmt in ("card", "text"):
            msg = flex.messages(plan("final", CAT, events=events()), CAT, fmt,
                                {1: OTHER, 3: THIRD, 8: USER})[0]
            # Rank 2 has no LINE id: named, not tagged.
            self.assertIn("%s ({m1}) · %s · %s ({m2})" % tuple(NAMES[:3]), msg["text"])
            self.assertEqual([msg["substitution"][k]["mentionee"]["userId"]
                              for k in ("m0", "m1", "m2")], [USER, OTHER, THIRD])
            self.assertNotIn("\x00", msg["text"])
        live = flex.messages(plan("live", CAT), CAT, "card", {1: OTHER})[0]
        self.assertEqual(live["type"], "text")

    def test_teased_winner_is_tagged_in_the_coffee_line(self):
        ev = {"captain_fail": {"id": 1, "team": NAMES[0], "pts": 2}}
        msg = flex.messages(plan("final", CAT, events=ev), CAT, "card",
                            {1: USER, 2: OTHER, 3: THIRD})[0]
        self.assertIn("%s ({m0}) · %s ({m1}) · %s ({m2})" % tuple(NAMES[:3]),
                      msg["text"].split("\n")[-1])
        self.assertEqual(msg["text"].count("{m0}"), 1)

    def test_same_person_is_tagged_once(self):
        ev = events(worst_hit={"id": 8, "team": NAMES[7], "hit": 8})
        msg = flex.messages(plan("final", CAT, events=ev), CAT, "card", {8: USER})[0]
        self.assertEqual(list(msg["substitution"]), ["m0"])
        self.assertEqual(msg["text"].count("{m0}"), 1)
        self.assertNotIn("\x00", msg["text"])

    def test_braces_in_a_team_name_are_escaped(self):
        ev = {"captain_fail": {"id": 8, "team": "FC {m0}", "pts": 2}}
        msg = flex.messages(plan("final", CAT, events=ev), CAT, "card", {8: USER})[0]
        self.assertIn("FC {{m0}} ({m0})", msg["text"])

    def test_every_teasing_line_can_tag(self):
        for name in banter.EVENT_PRIORITY:
            for entry in CAT.pools[name]:
                slots = {"id": 8, "team": "A", "other": "B", "pts": 1, "hit": 4,
                         "gap": 1, "n": 3}
                p = banter.MessagePlan("final", 1, [(10, entry["id"], slots)])
                msg = mentions.text_message(banter.render(p, CAT, tag=True), {8: USER})
                self.assertIn("A ({m0})", msg["text"], entry["id"])


class SendTest(unittest.TestCase):
    def send(self, reject, status=400):
        """Push with a fake LINE that rejects messages for which reject(msgs) is true."""
        requests = []

        class Fake:
            @staticmethod
            def push(token, target, msgs):
                requests.append([m["type"] for m in msgs])
                if reject(msgs):
                    raise LineError("LINE push failed", status=status)

        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            try:
                bot._send(Fake, "t", "C", plan("final", CAT, events=events()), CAT,
                          "card", {8: USER})
                ok = True
            except LineError:
                ok = False
        self.assertNotIn(USER, out.getvalue())
        return ok, requests

    def test_accepted_first_time(self):
        self.assertEqual(self.send(lambda m: False), (True, [["textV2", "flex"]]))

    def test_rejected_mentions_are_retried_without_them(self):
        self.assertEqual(self.send(lambda m: m[0]["type"] == "textV2"),
                         (True, [["textV2", "flex"], ["text", "flex"]]))

    def test_rejected_card_falls_back_to_text(self):
        self.assertEqual(self.send(lambda m: len(m) > 1),
                         (True, [["textV2", "flex"], ["text", "flex"], ["text"]]))

    def test_other_errors_are_not_retried(self):
        self.assertEqual(self.send(lambda m: True, status=500),
                         (False, [["textV2", "flex"]]))


class EventIdTest(unittest.TestCase):
    def test_close_call_carries_the_payer_id(self):
        rows = ranked()
        rows[4]["net"], rows[5]["net"] = 28, 26
        self.assertEqual(bot._close_call(rows)["id"], 6)


if __name__ == "__main__":
    unittest.main()
