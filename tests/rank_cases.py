"""Shared GW ranking cases (synthetic). Mirror these in the web task.

Each case: rows = (id, raw, hit, tb) with tb = [captain, vice, goals] or None
(old history without tb); order = expected manager ids, best first.
Key: net, captain, vice, goals (higher first), then raw (smaller hit), then id.
"""
CASES = [
    ("net decides first", [(1, 50, 0, [0, 0, 0]), (2, 49, 0, [20, 9, 9])], [1, 2]),
    ("captain", [(1, 50, 0, [2, 9, 9]), (2, 50, 0, [12, 0, 0])], [2, 1]),
    ("vice", [(1, 50, 0, [6, 2, 9]), (2, 50, 0, [6, 8, 0])], [2, 1]),
    ("goals", [(1, 50, 0, [6, 2, 1]), (2, 50, 0, [6, 2, 3])], [2, 1]),
    ("raw then id", [(3, 50, 0, [6, 2, 1]), (2, 54, 4, [6, 2, 1]), (1, 50, 0, [6, 2, 1])],
     [2, 1, 3]),
    ("missing tb is zeros", [(1, 50, 0, None), (2, 50, 0, [0, 0, 0]), (3, 50, 0, [1, 0, 0])],
     [3, 1, 2]),
]
