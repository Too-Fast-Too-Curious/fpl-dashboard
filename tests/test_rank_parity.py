import unittest

from fpl import stats
from fpl.live import LiveRow, rank_live
from tests.rank_cases import CASES


class RankParityTest(unittest.TestCase):
    def test_history_and_live_rank_the_same(self):
        for name, rows, order in CASES:
            with self.subTest(name):
                league = {"managers": []}
                live = []
                for i, raw, hit, tb in rows:
                    rec = {"raw": raw, "hit": hit, "net": raw - hit, "total": 0}
                    if tb is not None:
                        rec["tb"] = tb
                    league["managers"].append({"id": i, "history": {"1": rec}})
                    c, v, g = tb or (0, 0, 0)
                    live.append(LiveRow(id=i, raw=raw, hit=hit, net=raw - hit,
                                        cap_pts=c, vc_pts=v, goals=g))
                self.assertEqual([r["id"] for r in stats.rank_gw(league, 1)], order)
                self.assertEqual([r.id for r in rank_live(live)], order)


if __name__ == "__main__":
    unittest.main()
