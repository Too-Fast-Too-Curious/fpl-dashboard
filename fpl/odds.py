"""Expected goals per match from bookmaker odds, for the bot team. Pure, no I/O.

``texts`` are the files of ``fpl.api.match_odds`` (football-data.co.uk). That data is for private,
non-commercial use: it is read only when the bot picks a team. The prices are never saved to
``data/``; the dashboard gets the goals and chances worked out from them (``summary``).
"""
import csv
import io
import math

DIVISION = "E0"  # Premier League
_COLUMNS = ("AvgH", "AvgD", "AvgA", "Avg>2.5", "Avg<2.5")  # average over bookmakers
_MAX_GOALS = 10
# FPL's club names that differ from the ones in the files. A club that is not found leaves its
# match without odds, and the bot then uses its formula without odds.
_NAMES = {"Man Utd": "Man United", "Spurs": "Tottenham", "Sheffield Utd": "Sheffield United",
          "Coventry City": "Coventry", "Hull City": "Hull", "Ipswich Town": "Ipswich"}


def parse(text):
    """{(home, away): (home win, draw, away win, over 2.5, under 2.5)} in decimal odds."""
    out = {}
    for row in csv.DictReader(io.StringIO(text)):
        try:
            prices = tuple(float(row[c]) for c in _COLUMNS)
        except (KeyError, TypeError, ValueError):
            continue
        if row.get("Div") == DIVISION and all(1 < p < math.inf for p in prices):
            out[row.get("HomeTeam"), row.get("AwayTeam")] = prices
    return out


def _poisson(mean):
    return [math.exp(-mean) * mean ** k / math.factorial(k) for k in range(_MAX_GOALS + 1)]


def goals(home, draw, away, over, under):
    """(home, away) expected goals that explain the odds best, with the bookmakers' margin
    taken out and independent Poisson goals."""
    total = 1 / home + 1 / draw + 1 / away
    target = (1 / home / total, 1 / draw / total, (1 / over) / (1 / over + 1 / under))

    def miss(logs):
        h, a = (_poisson(math.exp(v)) for v in logs)
        win = sum(p * sum(a[:i]) for i, p in enumerate(h))
        level = sum(p * q for p, q in zip(h, a))
        low = sum(h[i] * a[j] for i in range(3) for j in range(3 - i))
        lost = sum(p * sum(h[:i]) for i, p in enumerate(a))
        return ((win - target[0]) ** 2 + (level - target[1]) ** 2 + (1 - low - target[2]) ** 2
                + (lost - (1 - target[0] - target[1])) ** 2)

    best, step = (0.4, 0.1), 0.4
    lowest = miss(best)
    while step > 0.0005:
        near = [(best[0] + i * step, best[1] + j * step)
                for i in (-1, 0, 1) for j in (-1, 0, 1) if i or j]
        value, spot = min((miss(p), p) for p in near)
        if value < lowest:
            lowest, best = value, spot
        else:
            step /= 2
    return math.exp(best[0]), math.exp(best[1])


def _results(home, away):
    """Chances of (home win, draw, away win) for two expected goals."""
    h, a = _poisson(home), _poisson(away)
    return (sum(p * sum(a[:i]) for i, p in enumerate(h)), sum(p * q for p, q in zip(h, a)),
            sum(p * sum(h[:i]) for i, p in enumerate(a)))


def summary(home, away):
    """What the dashboard shows for a match: expected goals to one decimal, and the chances of a
    home win, draw and away win in whole percent that add up to 100."""
    chances = _results(home, away)
    exact = [100 * c / sum(chances) for c in chances]
    out = [int(c) for c in exact]
    for i in sorted(range(3), key=lambda i: out[i] - exact[i])[:100 - sum(out)]:
        out[i] += 1
    return {"goals": [round(home, 1), round(away, 1)], "chances": out}


def by_fixture(texts, fixtures, teams):
    """{fixture id: (home, away) expected goals} for the matches with odds. Of two files with
    the same match the later one counts."""
    prices = {}
    for text in texts:
        prices.update(parse(text))
    names = {t["id"]: _NAMES.get(t["name"], t["name"]) for t in teams}
    out = {}
    for f in fixtures:
        found = prices.get((names.get(f["team_h"]), names.get(f["team_a"])))
        if found and f.get("event"):
            out[f["id"]] = goals(*found)
    return out
