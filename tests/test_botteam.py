import copy
import random
import unittest
from itertools import combinations

from fpl import botteam as b

GW = 7
MANAGERS = 1000000


def _league(seed=1, per_club=12, clubs=20):
    """(elements, fixtures, live_by_gw) with synthetic players and 6 finished GWs."""
    rnd = random.Random(seed)
    elements = []
    for team in range(1, clubs + 1):
        for k in range(per_club):
            pos = (1, 2, 2, 3, 3, 4)[k % 6]
            quality = rnd.random() ** 2
            elements.append({
                "id": len(elements) + 1, "web_name": "Player %d" % (len(elements) + 1),
                "team": team, "element_type": pos, "status": "a",
                "chance_of_playing_next_round": None,
                "now_cost": 40 + int(quality * (20 if pos < 3 else 90)), "_q": quality,
                "selected_by_percent": "%.1f" % (quality * 30),
                "transfers_in_event": 100, "transfers_out_event": 100})
    fixtures = []
    for gw in range(1, GW + 1):
        order = list(range(1, clubs + 1))
        rnd.shuffle(order)
        fixtures += [{"event": gw, "team_h": order[i], "team_a": order[i + 1]}
                     for i in range(0, clubs, 2)]
    live = {gw: {e["id"]: _stats(e, rnd) for e in elements} for gw in range(1, GW, MANAGERS)}
    for e in elements:
        del e["_q"]
    return elements, fixtures, live


def _stats(e, rnd):
    q = e["_q"]
    return {"minutes": 90 if rnd.random() < 0.4 + q / 2 else 0,
            "total_points": int(q * 8 * rnd.random()) + 1, "goals_scored": 0,
            "goals_conceded": 1, "expected_goals": "%.2f" % (q * rnd.random()),
            "expected_assists": "%.2f" % (q * rnd.random() / 2),
            "expected_goals_conceded": "1.20"}


def _row(el, pos, cost, score, team):
    return {"el": el, "name": "P%d" % el, "team": team, "pos": pos, "cost": cost,
            "score": score}


class PickTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.elements, cls.fixtures, cls.live = _league()
        cls.team = b.pick(cls.elements, cls.fixtures, cls.live, GW, MANAGERS)

    def pool(self, **kw):
        """Ids the bot may choose from."""
        return {p["el"] for p in b.candidates(kw.get("elements", self.elements),
                                              kw.get("fixtures", self.fixtures),
                                              kw.get("live", self.live), GW, MANAGERS)}

    def pick(self, **kw):
        return b.pick(kw.get("elements", self.elements), kw.get("fixtures", self.fixtures),
                      kw.get("live", self.live), GW, MANAGERS)

    def test_team_is_legal_for_many_leagues(self):
        for seed in range(2, 5):
            with self.subTest(seed=seed):
                team = b.pick(*_league(seed), GW, MANAGERS)
                self.assertEqual(b.broken_rules(team), [])
                squad = team["starters"] + team["bench"]
                self.assertLessEqual(team["cost"], 1000)
                self.assertEqual(team["cost"], sum(p["cost"] for p in squad))
                self.assertLessEqual(max(sum(p["team"] == c for p in squad)
                                         for c in range(1, 21)), 3)

    def test_same_input_same_team_in_any_order(self):
        shuffled = list(self.elements)
        random.Random(5).shuffle(shuffled)
        self.assertEqual(self.pick(elements=shuffled), self.team)

    def test_captain_and_vice_are_the_two_best_starters(self):
        team = self.team
        top = sorted(team["starters"], key=lambda p: (-p["score"], p["cost"], p["el"]))
        self.assertEqual([team["captain"], team["vice"]], [top[0]["el"], top[1]["el"]])
        self.assertEqual(team["bench"][0]["pos"], b.GK)

    def test_injured_doubtful_and_gone_players_are_left_out(self):
        captain = self.team["captain"]
        self.assertIn(captain, self.pool())
        for change in ({"status": "i"}, {"status": "s"}, {"status": "u"},
                       {"status": "d", "chance_of_playing_next_round": 50},
                       {"status": "d"}, {"removed": True}, {"can_select": False}):
            with self.subTest(change=change):
                elements = [dict(e, **change) if e["id"] == captain else e
                            for e in self.elements]
                self.assertNotIn(captain, self.pool(elements=elements))

    def test_club_without_a_match_is_left_out(self):
        gone = next(f for f in self.fixtures if f["event"] == GW)
        pool = self.pool(fixtures=[f for f in self.fixtures if f is not gone])
        self.assertTrue(pool)
        self.assertFalse(pool & {e["id"] for e in self.elements
                                 if e["team"] in (gone["team_h"], gone["team_a"])})

    def test_results_of_the_gw_itself_are_ignored(self):
        live = dict(self.live)
        live[GW] = {e["id"]: {"minutes": 90, "total_points": 99} for e in self.elements}
        self.assertEqual(b.candidates(self.elements, self.fixtures, live, GW, MANAGERS),
                         b.candidates(self.elements, self.fixtures, self.live, GW, MANAGERS))

    def test_no_legal_team(self):
        self.assertIsNone(self.pick(elements=self.elements[:40]))
        self.assertIsNone(self.pick(live={}))


class ScoreTest(unittest.TestCase):
    def setUp(self):
        self.elements, self.fixtures, self.live = _league()

    def scores(self, elements=None, fixtures=None):
        return {p["el"]: p["score"] for p in b.candidates(
            elements or self.elements, fixtures or self.fixtures, self.live, GW, MANAGERS)}

    def test_75_percent_chance_scales_the_score(self):
        el, full = next((k, v) for k, v in self.scores().items() if v > 2)
        elements = [dict(e, status="d", chance_of_playing_next_round=75)
                    if e["id"] == el else e for e in self.elements]
        self.assertAlmostEqual(self.scores(elements)[el], full * 0.75, places=2)

    def test_reasons_add_up_to_the_score(self):
        elements = [dict(e, status="d", chance_of_playing_next_round=75) if e["id"] % 5 == 0
                    else e for e in self.elements]
        # Each club plays twice in the GW.
        double = self.fixtures + [dict(f, team_h=f["team_a"], team_a=f["team_h"])
                                  for f in self.fixtures if f["event"] == GW]
        for fixtures in (self.fixtures, double):
            rows = b.candidates(elements, fixtures, self.live, GW, MANAGERS)
            self.assertGreater(len(rows), 50)
            for p in rows:
                self.assertAlmostEqual(sum(p["why"].values()), round(p["score"], 1), places=6)

    def test_selling_shows_in_the_transfers_reason(self):
        def reason(elements):
            return {p["el"]: p["why"] for p in b.candidates(
                elements, self.fixtures, self.live, GW, MANAGERS)}
        scores = self.scores()
        el = max(scores, key=scores.get)
        self.assertEqual(reason(self.elements)[el]["transfers"], 0)
        elements = [dict(e, transfers_out_event=60000) if e["id"] == el else e
                    for e in self.elements]
        self.assertLess(reason(elements)[el]["transfers"], 0)

    def test_a_player_managers_sell_scores_less(self):
        before = self.scores()
        el = max(before, key=before.get)
        elements = [dict(e, transfers_out_event=60000) if e["id"] == el else e
                    for e in self.elements]
        self.assertLess(self.scores(elements)[el], before[el])

    def test_defensive_actions_add_their_points(self):
        def candidates(per_match):
            live = {gw: {el: dict(s, defensive_contribution=per_match) for el, s in rows.items()}
                    for gw, rows in self.live.items()}
            return {p["el"]: p for p in b.candidates(self.elements, self.fixtures, live, GW,
                                                     MANAGERS)}
        none, ten, twelve = candidates(0), candidates(10), candidates(12)
        for el, p in none.items():
            gains = [ten[el]["why"]["actions"] - p["why"]["actions"],
                     twelve[el]["why"]["actions"] - p["why"]["actions"]]
            if p["pos"] == b.GK:
                self.assertEqual(gains, [0, 0])
            elif p["pos"] == b.DEF:  # needs 10
                self.assertGreater(ten[el]["score"], p["score"])
            else:  # needs 12
                self.assertEqual(ten[el]["score"], p["score"])
                self.assertGreater(twelve[el]["score"], p["score"])

    def test_defensive_actions_never_pay_more_than_the_rule(self):
        defender = {"element_type": b.DEF}
        row = {"minutes": 90, "defensive_contribution": 40}
        self.assertLess(b._actions_chance(defender, [(1, row)] * 30), 1)
        self.assertGreater(b._actions_chance(defender, [(1, row)] * 30), 0.9)
        one = b._actions_chance(defender, [(1, dict(row, minutes=180))])
        two = b._actions_chance(defender, [(2, dict(row, minutes=180))])
        self.assertGreater(two, one)  # two matches can both pay

    def test_odds_replace_the_estimate_from_past_results(self):
        fixtures = [dict(f, id=i) for i, f in enumerate(self.fixtures)]
        coming = [f for f in fixtures if f["event"] == GW]
        easy, hard = coming[0]["team_h"], coming[0]["team_a"]
        goals = {f["id"]: (1.4, 1.4) for f in fixtures}
        goals[coming[0]["id"]] = (3.0, 0.4)

        def rows(goals):
            return {p["el"]: p for p in b.candidates(self.elements, fixtures, self.live, GW,
                                                     MANAGERS, goals)}
        even, uneven = rows({**goals, coming[0]["id"]: (1.4, 1.4)}), rows(goals)
        up = {p["team"] for el, p in even.items() if uneven[el]["score"] > p["score"]}
        down = {p["team"] for el, p in even.items() if uneven[el]["score"] < p["score"]}
        self.assertEqual((up, down), ({easy}, {hard}))
        for p in uneven.values():  # the same reasons, still adding up
            self.assertEqual(set(p["why"]), {"base", *b._REASONS})
            self.assertAlmostEqual(sum(p["why"].values()), round(p["score"], 1), places=6)
        self.assertEqual(b.broken_rules(b.pick(self.elements, fixtures, self.live, GW, MANAGERS,
                                               goals)), [])

    def test_one_match_without_odds_means_no_odds_at_all(self):
        fixtures = [dict(f, id=i) for i, f in enumerate(self.fixtures)]
        goals = {f["id"]: (2.0, 1.0) for f in fixtures}
        del goals[next(f["id"] for f in fixtures if f["event"] == GW)]
        self.assertFalse(b.has_odds(fixtures, goals, GW))
        plain = b.candidates(self.elements, fixtures, self.live, GW, MANAGERS)
        for some in (goals, {}, None):
            self.assertEqual(b.candidates(self.elements, fixtures, self.live, GW, MANAGERS, some),
                             plain)

    def test_model_a_ignores_odds_and_defensive_actions(self):
        fixtures = [dict(f, id=i) for i, f in enumerate(self.fixtures)]
        goals = {f["id"]: (3.0, 0.4) for f in fixtures}
        busy = {gw: {el: dict(s, defensive_contribution=20) for el, s in rows.items()}
                for gw, rows in self.live.items()}

        def rows(live, goals, model):
            return b.candidates(self.elements, fixtures, live, GW, MANAGERS, goals, model)
        self.assertEqual(rows(busy, goals, "A"), rows(self.live, None, "A"))
        self.assertNotEqual(rows(busy, goals, "B"), rows(self.live, None, "B"))
        for p in rows(self.live, None, "A"):
            self.assertAlmostEqual(sum(p["why"].values()), round(p["score"], 1), places=6)

    def test_missing_crowd_numbers_do_not_break_the_pick(self):
        elements = [{k: v for k, v in e.items() if "transfers" not in k and "selected" not in k}
                    for e in self.elements]
        self.assertEqual(len(self.scores(elements)), len(self.scores()))

    def test_double_gameweek_scores_more(self):
        first = next(f for f in self.fixtures if f["event"] == GW)
        before = self.scores()
        after = self.scores(fixtures=self.fixtures + [dict(first)])
        el = next(e["id"] for e in self.elements
                  if e["team"] == first["team_h"] and before.get(e["id"], 0) > 1)
        self.assertAlmostEqual(after[el], before[el] * 2, places=2)

    def test_player_without_minutes_is_not_a_candidate(self):
        el = next(iter(self.scores()))
        for rows in self.live.values():
            rows[el] = dict(rows[el], minutes=0)
        self.assertNotIn(el, self.scores())


class SquadTest(unittest.TestCase):
    def test_matches_brute_force_on_a_small_pool(self):
        for seed in range(4):
            rnd = random.Random(seed)
            pool, n = [], 0
            for pos, count in ((1, 3), (2, 6), (3, 7), (4, 4)):
                for _ in range(count):
                    n += 1
                    pool.append(_row(n, pos, rnd.randint(40, 100), rnd.randint(10, 80) / 10,
                                     n % 6 + 1))
            groups = [[list(c) for c in combinations([p for p in pool if p["pos"] == pos], k)]
                      for pos, k in b.SQUAD.items()]
            best = max((b._value(g + d + m + f) for g in groups[0] for d in groups[1]
                        for m in groups[2] for f in groups[3] if b._allowed(g + d + m + f)),
                       default=None)
            with self.subTest(seed=seed):
                squad = b.best_squad(pool)
                self.assertEqual(squad and b._value(squad), best)

    def test_broken_rules_names_each_problem(self):
        team = b.pick(*_league(), GW, MANAGERS)
        self.assertEqual(b.broken_rules(team), [])

        def broken(change):
            bad = copy.deepcopy(team)
            change(bad)
            return b.broken_rules(bad)

        def one_club(t):
            for p in t["starters"][:4]:
                p["team"] = 1

        self.assertIn("club_limit", broken(one_club))
        self.assertIn("budget", broken(lambda t: t["bench"][0].update(cost=900)))
        self.assertIn("captaincy", broken(lambda t: t.update(vice=t["captain"])))
        self.assertIn("duplicate_player",
                      broken(lambda t: t["bench"].__setitem__(1, t["starters"][1])))
        self.assertIn("squad_positions", broken(lambda t: t["bench"].pop()))
        self.assertIn("formation", broken(lambda t: t["starters"].pop()))


if __name__ == "__main__":
    unittest.main()
