import json
import tempfile
import unittest
from pathlib import Path

from fpl import recap

IDS = [101, 102, 103, 104, 105, 106, 107]
TEAMS = {"1": {"short": "ARS", "name": "Arsenal", "code": 3},
         "2": {"short": "LIV", "name": "Liverpool", "code": 14}}


def player(el, team, pts, owners, exp=()):
    return {"el": el, "name": "P%d" % el, "team": team, "pos": 3, "pts": pts, "owners": owners,
            "exp": [{"fx": 1, "s": [list(e) for e in exp]}]}


def pick(el, mult=1, c=False):
    return {"el": el, "pos": 1, "mult": mult, "c": c, "vc": False}


def squad(picks, chip=None, bought=(), sold=()):
    return {"picks": picks, "chip": chip, "hit": 0,
            "transfers": {"in": list(bought), "out": list(sold)}, "autosubs": []}


def gw_file(gw, own=None, final=True, captain_pts=2):
    """Everyone has captain 1 (ARS), 2 (LIV) and 3 on the bench; ``own`` replaces 101's squad."""
    everyone = squad([pick(1, 2, True), pick(2), pick(3, 0)])
    return {"gw": gw, "final": final, "teams": TEAMS,
            "players": [player(1, 1, captain_pts, IDS), player(2, 2, 9, IDS),
                        player(3, 2, 7, IDS), player(4, 2, 12, []),
                        player(5, 1, 1, [101], [("yellow_cards", 1, -1), ("minutes", 90, 2)])],
            "squads": {str(i): (own if own and i == 101 else everyone) for i in IDS}}


def league(nets):
    """nets: manager id -> net points per GW."""
    managers = []
    for i in IDS:
        total, history = 0, {}
        for gw, net in enumerate(nets[i], 1):
            total += net
            history[str(gw)] = {"raw": net, "hit": 0, "net": net, "total": total,
                                "captain": {"el": 1, "points": 2}}
        managers.append({"id": i, "team_name": "Team %d" % i, "player_name": "M", "history": history})
    return {"managers": managers}


def nets(*first):
    """101 scores ``first``; 102..107 score 60, 58, ... 50 every week."""
    return {101: list(first), **{i: [60 - 2 * k] * len(first) for k, i in enumerate(IDS[1:])}}


def bot_file(pts, simulated=False):
    return {"players": [{"el": 1, "pts": pts}], "bot": {"simulated": simulated},
            "squads": {"0": {"picks": [{"el": 1, "mult": 2}]}}}


def one(*first, files=None, bots=None, supported=None):
    files = files or {gw: gw_file(gw) for gw in range(1, len(first) + 1)}
    doc = recap.build(league(nets(*first)), files, bots or {}, supported)
    return doc["managers"]["101"], doc


class ResultsTest(unittest.TestCase):
    def test_coffee_records_and_streak(self):
        m, doc = one(70, 65, 40, 55)
        self.assertEqual([w["zone"] for w in m["weeks"]], ["free", "free", "pay", "even"])
        self.assertEqual((m["free"], m["even"], m["paid"], m["firsts"]), (2, 1, 1, 2))
        self.assertEqual(m["streak"], {"weeks": 2, "from": 1, "to": 2})
        self.assertEqual((m["best_points"], m["best_gw"], m["worst_points"], m["worst_gw"]),
                         (70, 1, 40, 3))
        self.assertEqual((m["points"], doc["max_net"]), (230, 70))

    def test_near_miss_is_the_smallest_gap_to_third(self):
        m, _ = one(40, 55, 70)  # third place scores 56 when 101 is behind
        self.assertEqual(m["near"], {"pts": 1, "gw": 2})
        self.assertIsNone(one(70, 70)[0]["near"])

    def test_head_to_head(self):
        m, _ = one(70, 51, 51)
        self.assertEqual(m["victim"], {"id": 107, "wins": 3})
        self.assertEqual(m["rival"], {"id": 102, "wins": 1})

    def test_bot_wins_draws_and_losses(self):
        m, doc = one(50, 50, 50, bots={1: bot_file(20, True), 2: bot_file(25), 3: bot_file(30)})
        self.assertEqual((m["bot_wins"], m["bot_draws"], m["bot_losses"], m["bot_diff"]),
                         (1, 1, 1, 0))
        self.assertEqual((doc["bot_first_gw"], doc["bot_simulated_to"]), (1, 1))

    def test_a_gameweek_that_is_not_final_is_refused(self):
        with self.assertRaises(ValueError):
            one(50, files={1: gw_file(1, final=False)})


class SquadTest(unittest.TestCase):
    def test_multiplier_bench_and_missed_captain_points(self):
        m, _ = one(50)
        self.assertEqual(m["top"][0], {"name": "P2", "club": "LIV", "weeks": 1, "pts": 9})
        self.assertEqual(m["top"][1]["pts"], 4)
        self.assertEqual((m["bench_points"], m["missed"]), (7, 7))
        self.assertEqual(m["bench_worst"]["players"], [{"name": "P3", "club": "LIV", "pts": 7}])

    def test_cards_blanks_and_secret_weapon(self):
        own = squad([pick(1, 2, True), pick(5)])
        m, _ = one(50, files={1: gw_file(1, own)})
        self.assertEqual((m["cards"], m["blanks"]), (1, 1))
        self.assertEqual(m["secret"], {"name": "P5", "pts": 1})
        self.assertEqual(m["flop"], {"name": "P5", "weeks": 1})

    def test_sold_too_soon(self):
        picks = [pick(1, 2, True), pick(5)]
        sale = dict(bought=[5], sold=[4])
        m, _ = one(50, files={1: gw_file(1, squad(picks, **sale))})
        self.assertEqual((m["sold"]["gw"], m["sold"]["loss"], m["transfers"]), (1, 11, 1))
        self.assertEqual(m["sold"]["out"], [{"name": "P4", "club": "LIV", "pts": 12}])
        m, _ = one(50, files={1: gw_file(1, squad(picks, chip="wildcard", **sale))})
        self.assertEqual((m["sold"], m["transfers"]), (None, 0))


class TitlesTest(unittest.TestCase):
    def test_titles_are_true(self):
        m, _ = one(70, 70, supported={101: "ARS"})
        self.assertIn("free", m["titles"])
        self.assertIn("boss", m["titles"])
        self.assertNotIn("sponsor", m["titles"])
        self.assertNotIn("bridesmaid", m["titles"])

    def test_rare_titles_come_first_and_common_ones_only_fill_up(self):
        rows = [{"id": i} for i in range(4)]
        true = {0: ["all", "a", "b", "c", "d"], 1: ["all", "e"], 2: ["all"], 3: ["all"]}
        original = recap._true_titles
        recap._true_titles = lambda row, _: true[row["id"]]
        self.addCleanup(setattr, recap, "_true_titles", original)
        self.assertEqual(recap._share_titles(rows),
                         {0: ["a", "b", "c", "d"], 1: ["e", "all"], 2: ["all"], 3: ["all"]})


class PublishedFileTest(unittest.TestCase):
    ROOT = Path(__file__).resolve().parent.parent

    def test_published_recap(self):
        text = (self.ROOT / "data" / "recap" / "2026.json").read_text(encoding="utf-8")
        doc = json.loads(text)
        self.assertEqual(text, json.dumps(doc, ensure_ascii=False, indent=2))
        self.assertEqual((doc["first_gw"], doc["last_gw"]), (1, 18))
        for m in doc["managers"].values():
            self.assertEqual(len(m["weeks"]), 18)
            self.assertGreaterEqual(len(m["titles"]), recap.MIN_TITLES)

    def test_main_writes_once(self):
        with tempfile.TemporaryDirectory() as tmp:
            data = Path(tmp) / "data"
            for name in ("gw", "bot"):
                (data / name).mkdir(parents=True)
            put = lambda path, obj: (data / path).write_text(json.dumps(obj), encoding="utf-8")
            put("league.json", league(nets(*[50] * 18)))
            put("supporters.json", {"managers": {"101": "LIV", "102": {"club": "ARS"}}})
            for gw in range(1, 19):
                put("gw/%d.json" % gw, gw_file(gw))
            recap.main(tmp)
            doc = json.loads((data / "recap" / "2026.json").read_text(encoding="utf-8"))
            self.assertEqual(doc["managers"]["102"]["own_club"], "ARS")


if __name__ == "__main__":
    unittest.main()
