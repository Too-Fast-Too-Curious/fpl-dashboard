"""Bookmaker odds: files, club names, expected goals. All prices are made up."""
import unittest

from fpl import api, odds

HEAD = "Div,Date,HomeTeam,AwayTeam,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5\n"
TEAMS = [{"id": 1, "name": "Spurs"}, {"id": 2, "name": "Arsenal"}, {"id": 3, "name": "Everton"}]


def _file(*rows):
    return HEAD + "".join(row + "\n" for row in rows)


class OddsTest(unittest.TestCase):
    def test_goals_follow_the_odds(self):
        home, away = odds.goals(2.0, 3.5, 4.0, 1.9, 1.9)
        self.assertGreater(home, away)
        self.assertTrue(2.4 < home + away < 3.0)  # over and under 2.5 are equally likely
        even = odds.goals(2.7, 3.3, 2.7, 1.9, 1.9)
        self.assertAlmostEqual(*even, places=2)
        self.assertGreater(sum(odds.goals(2.0, 3.5, 4.0, 1.5, 2.6)), home + away)

    def test_goals_give_the_odds_back(self):
        def prices(h, a):
            h, a = odds._poisson(h), odds._poisson(a)
            win = sum(p * q for i, p in enumerate(h) for q in a[:i])
            level = sum(p * q for p, q in zip(h, a))
            low = sum(h[i] * a[j] for i in range(3) for j in range(3 - i))
            return [1 / p for p in (win, level, 1 - win - level, 1 - low, low)]
        for expected in ((1.8, 0.9), (0.8, 2.6)):
            found = odds.goals(*(p / 1.05 for p in prices(*expected)))  # with a 5% margin
            for x, y in zip(found, expected):
                self.assertAlmostEqual(x, y, delta=0.02)

    def test_summary_for_the_dashboard(self):
        for goals in ((1.8, 0.9), (1.0, 1.0), (0.31, 3.17)):
            out = odds.summary(*goals)
            self.assertEqual(sum(out["chances"]), 100)
            self.assertEqual(out["goals"], [round(g, 1) for g in goals])
        home, draw, away = odds.summary(1.8, 0.9)["chances"]
        self.assertGreater(home, 50)
        self.assertGreater(draw, away)

    def test_matches_get_their_fixture_id(self):
        texts = [_file("E0,,Tottenham,Arsenal,3,3.4,2.3,1.8,2", "E1,,Everton,Arsenal,2,3,4,2,1.8"),
                 _file("E0,,Arsenal,Everton,1.4,4.5,8,1.9,1.9", "E0,,Everton,Tottenham,2,,4,2,2")]
        fixtures = [{"id": 5, "event": 1, "team_h": 1, "team_a": 2},
                    {"id": 6, "event": 1, "team_h": 2, "team_a": 3},
                    {"id": 7, "event": 1, "team_h": 3, "team_a": 1},  # a price is missing
                    {"id": 8, "event": 1, "team_h": 3, "team_a": 2}]  # another division
        out = odds.by_fixture(texts, fixtures, TEAMS)
        self.assertEqual(sorted(out), [5, 6])
        self.assertLess(*out[5])

    def test_unusable_files_give_no_odds(self):
        for text in ("", "<html>Not found</html>", _file("E0,,Tottenham,Arsenal,0,3,2,1.8,2")):
            self.assertEqual(odds.parse(text), {})

    def test_downloads_the_coming_matches_and_the_season(self):
        urls = []

        class Response:
            def __enter__(self):
                return self

            def __exit__(self, *exc):
                return False

            def read(self):
                return b"\xef\xbb\xbfDiv,Caf\xe9"

        def opener(req, timeout=None):
            urls.append(req.full_url)
            return Response()
        texts = api.match_odds(2026, opener=opener)
        self.assertEqual([u.rsplit("co.uk", 1)[1] for u in urls],
                         ["/fixtures.csv", "/mmz4281/2627/E0.csv"])
        self.assertTrue(all(t.startswith("Div,Caf") for t in texts))


if __name__ == "__main__":
    unittest.main()
