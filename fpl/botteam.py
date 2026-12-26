"""The bot's own FPL team: a new 100.0m squad every gameweek. Pure, no I/O, no AI.

The same input always gives the same team. ``elements`` and ``fixtures`` are FPL API rows
(``bootstrap-static`` and all of the season's ``fixtures/``); ``live_by_gw`` is
``{gw: {element id: stats}}`` from ``event/{gw}/live`` for the finished GWs; ``managers`` is
``total_players`` from ``bootstrap-static``.

Player score (points expected per match, added up over the GW's matches): a straight-line
formula per position (``_WEIGHTS``) over inputs known before the deadline:
- ``avg``: points per appearance this season, times ``mins``
- ``attack``: points from expected goals and assists per 90 minutes, times ``mins`` and how
  much the opponent concedes (home advantage included)
- ``cs``: clean-sheet points times the chance of a clean sheet, times ``mins``
- ``conceded``: goals the opponent is expected to score, times ``mins``
- ``actions``: the 2 points for enough tackles, clearances and (not for DEF) recoveries, times
  the chance of getting there, times ``mins``. FPL pays them since 2025-26.
- ``mins`` / ``last``: share of the minutes played recently / in the last GW
- ``owned``: square root of the share of FPL managers who own the player
- ``trend`` / ``sold``: transfers in minus out this GW per owner (capped) / the selling part
  only, times ``mins``. Managers sell injured players, so this carries team news.
With bookmaker odds for every match of the GW (``goals``, from fpl/odds.py), ``attack``, ``cs``
and ``conceded`` use the goals the bookmakers expect instead of the clubs' past results, and one
input is added, with its own weights (``_ODDS_WEIGHTS``):
- ``goals``: goals the player's club is expected to score, times ``mins``
There are two models, and the dashboard shows both: "B" is all of the above; "A" is the older one,
without ``actions`` and odds, with its own weights (``_OLD_WEIGHTS``).
The weights were fitted on past seasons without the points for ``actions``, which is already
in points and so has weight 1 (method and results in docs/bot-team.md). FPL's own
``ep_next`` is not used: its past values were not saved before the deadline, so it could not
be tested. The score is then multiplied by the chance of playing.
- Left out: injured, suspended or gone players, a chance of playing of 50% or less, players
  whose club has no match, and players with no recent minutes.

FPL squad rules (``broken_rules`` checks them all):
- 15 players: 2 GK, 5 DEF, 5 MID, 3 FWD; at most 100.0m; at most 3 from one club.
- Starting XI: 1 GK, 3-5 DEF, 2-5 MID, 1-3 FWD; captain and vice-captain both start.

Search: maximise XI + captain again + 10% of the bench. Greedy squads for many "prices per
point" are improved by swapping one or two players until nothing gets better. It is a strong
heuristic, not a proof of the best possible squad. Ties go to the cheaper squad, then to the
lower element ids.
"""
import math
from itertools import combinations

GK, DEF, MID, FWD = 1, 2, 3, 4
SQUAD = {GK: 2, DEF: 5, MID: 5, FWD: 3}
XI_MIN = {GK: 1, DEF: 3, MID: 2, FWD: 1}
XI_MAX = {GK: 1, DEF: 5, MID: 5, FWD: 3}
XI_SIZE = 11
BUDGET = 1000  # tenths of a million, like FPL's now_cost
MAX_PER_CLUB = 3

MIN_CHANCE = 75  # percent; anyone below is left out
BENCH_WEIGHT = 0.1
_GOAL = {GK: 10, DEF: 6, MID: 5, FWD: 4}
_ASSIST = 3
_CLEAN_SHEET = {GK: 4, DEF: 4, MID: 1, FWD: 0}
_ACTIONS = 2  # points for reaching _ACTIONS_NEEDED defensive contributions in a match
_ACTIONS_NEEDED = {DEF: 10, MID: 12, FWD: 12}
_ACTIONS_PRIOR = {DEF: 0.26, MID: 0.17, FWD: 0.01}  # share of 90 minutes that got there, 2025-26
_ACTIONS_PRIOR_GAMES = 4  # matches of an average player mixed in
_HOME = 0.1        # home teams score this share more, away teams this share less
_TEAM_GWS = 14     # GWs that count for a club's strength
_TEAM_PRIOR = 5    # matches of an average club mixed in, so early results do not dominate
_MEAN_GOALS = 1.4  # before any match is played
FEATURES = ("avg", "attack", "cs", "conceded", "mins", "last", "owned", "trend", "sold",
            "actions")
# {position: (base, weights in FEATURES order)}, fitted on 2022-23 to 2025-26.
_WEIGHTS = {
    GK: (0.038, (-0.092, 0.0, 0.151, -0.554, 2.167, 1.443, 1.722, 2.282, -2.205, 0.0)),
    DEF: (0.422, (-0.102, 0.972, -0.303, -1.344, 3.29, 0.744, 2.283, 1.777, -5.028, 1.0)),
    MID: (0.599, (-0.029, 0.865, 2.1, -0.124, 0.461, 0.899, 2.824, 1.424, -3.074, 1.0)),
    FWD: (0.677, (-0.022, 0.22, 0.0, -0.484, 1.857, 1.25, 2.832, 1.753, -2.848, 1.0)),
}
# Model A: the version before ``actions`` and odds, kept to compare with. Do not refit.
_OLD_WEIGHTS = {
    GK: (0.029, (-0.106, 0.0, 0.29, -0.378, 1.854, 1.385, 1.857, 2.516, -2.784, 0.0)),
    DEF: (0.468, (0.039, 0.788, -0.382, -1.313, 3.091, 0.803, 1.88, 1.965, -5.021, 0.0)),
    MID: (0.613, (0.038, 0.787, 1.126, -0.339, 1.0, 0.925, 2.516, 1.55, -3.794, 0.0)),
    FWD: (0.709, (0.019, 0.289, 0.0, -0.495, 1.708, 1.24, 2.55, 2.128, -2.854, 0.0)),
}
ODDS_FEATURES = FEATURES + ("goals",)
# The same fit with the inputs from bookmaker odds, in ODDS_FEATURES order.
_ODDS_WEIGHTS = {
    GK: (0.049, (-0.048, 0.0, 0.383, -0.442, 1.972, 1.482, 1.412, 2.053, -1.347, 0.0, -0.157)),
    DEF: (0.424, (-0.069, 0.521, 0.879, -0.581, 1.385, 0.77, 1.668, 1.264, -4.838, 1.0, -0.091)),
    MID: (0.591, (0.009, 0.599, 1.998, -0.163, 0.748, 0.907, 2.895, 1.447, -2.577, 1.0, -0.036)),
    FWD: (0.689, (0.003, -0.04, 0.0, -0.249, 0.661, 1.273, 2.206, 1.569, -2.684, 1.0, 0.909)),
}
_ODDS_PRIOR = 3  # matches of an average club mixed into a club's usual expected goals
# The inputs grouped into the reasons the dashboard shows (``why``).
_REASONS = {"playing": ("avg", "mins", "last"), "attack": ("attack", "goals"),
            "defence": ("cs", "conceded"), "actions": ("actions",),
            "owned": ("owned",), "transfers": ("trend", "sold")}
_OUT = ("i", "s", "u", "n")
_STARTS = 3  # greedy squads that go through the swap search


def _num(value):
    """FPL sends many numbers as strings; 0.0 when missing or not a number."""
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def chance(element):
    """Chance of playing (0-100) from FPL's status and percentage."""
    if element.get("status") in _OUT:
        return 0
    pct = element.get("chance_of_playing_next_round")
    if pct is None:
        return 0 if element.get("status") == "d" else 100
    return pct


def _matches(fixtures, gws):
    """{gw: {team id: number of matches}} for the given GWs."""
    out = {gw: {} for gw in gws}
    for f in fixtures:
        if f.get("event") in out:
            for team in (f["team_h"], f["team_a"]):
                out[f["event"]][team] = out[f["event"]].get(team, 0) + 1
    return out


def _strengths(elements, live_by_gw, matches):
    """(attack, defence, mean): goals each club scores / concedes per match compared with the
    average club (1.0 = average), and that average. 60% expected goals, 40% real goals."""
    made, let_in, played = {}, {}, {}
    for gw in sorted(live_by_gw)[-_TEAM_GWS:]:
        for team, n in matches[gw].items():
            played[team] = played.get(team, 0) + n
        for e in elements:
            stats = live_by_gw[gw].get(e["id"])
            if not stats:
                continue
            team = e["team"]
            made[team] = (made.get(team, 0.0) + 0.6 * _num(stats.get("expected_goals"))
                          + 0.4 * _num(stats.get("goals_scored")))
            if e["element_type"] == GK:
                let_in[team] = (let_in.get(team, 0.0)
                                + 0.6 * _num(stats.get("expected_goals_conceded"))
                                + 0.4 * _num(stats.get("goals_conceded")))
    total = sum(played.values())

    def ratios(goals):
        mean = sum(goals.values()) / total if total and sum(goals.values()) else _MEAN_GOALS
        return mean, {t: (goals.get(t, 0.0) + _TEAM_PRIOR * mean) / (n + _TEAM_PRIOR) / mean
                      for t, n in played.items()}

    mean, attack = ratios(made)
    return attack, ratios(let_in)[1], mean


def _recent(values, half_life):
    """Weighted average, oldest first; a value loses half its weight every ``half_life``."""
    weights = [0.5 ** ((len(values) - 1 - i) / half_life) for i in range(len(values))]
    return sum(v * w for v, w in zip(values, weights)) / sum(weights)


def _actions_chance(element, rows):
    """Chance of the defensive contribution points in a full match. ``rows`` holds
    (matches, stats) per GW; a GW with two matches only has their total."""
    needed = _ACTIONS_NEEDED.get(element["element_type"])
    if needed is None:
        return 0.0
    hits = sum(min(n, _num(stats.get("defensive_contribution")) // needed) for n, stats in rows)
    full = sum(min(_num(stats.get("minutes")) / 90, n) for n, stats in rows)
    prior = _ACTIONS_PRIOR[element["element_type"]] * _ACTIONS_PRIOR_GAMES
    return min((hits + prior) / (full + _ACTIONS_PRIOR_GAMES), 1.0)


def _player_history(element, live_by_gw, matches):
    """Season summary before the GW, or None without recent minutes."""
    share, minutes, xg, xa, rows = [], [], [], [], []
    points = appearances = 0
    for gw in sorted(live_by_gw):
        n = matches[gw].get(element["team"], 0)
        stats = live_by_gw[gw].get(element["id"])
        if not n or stats is None:
            continue
        rows.append((n, stats))
        mins = _num(stats.get("minutes"))
        share.append(min(mins / (90 * n), 1.0))
        minutes.append(mins)
        xg.append(_num(stats.get("expected_goals")))
        xa.append(_num(stats.get("expected_assists")))
        if mins:
            points += _num(stats.get("total_points"))
            appearances += n if mins > 90 else 1
    if not share or _recent(share[-6:], 2) < 0.02:
        return None
    weights = [0.5 ** ((len(minutes) - 1 - i) / 8) for i in range(len(minutes))]
    # 180 extra minutes without a chance, so one good cameo does not look like a star.
    per_90 = 90 / (sum(m * w for m, w in zip(minutes, weights)) + 180)
    return {"avg": points / appearances, "mins": _recent(share[-6:], 2), "last": share[-1],
            "actions": _actions_chance(element, rows),
            "xg": sum(v * w for v, w in zip(xg, weights)) * per_90,
            "xa": sum(v * w for v, w in zip(xa, weights)) * per_90}


def _crowd(element, managers):
    """(owned, trend, sold) from FPL's ownership and this GW's transfers."""
    owners = _num(element.get("selected_by_percent")) / 100
    net = _num(element.get("transfers_in_event")) - _num(element.get("transfers_out_event"))
    # 0.2% extra owners, so a handful of transfers of an unknown player means little.
    change = net / managers / (owners + 0.002) if managers else 0.0
    return math.sqrt(owners), max(-0.3, min(change, 0.3)), max(0.0, min(-change, 0.5))


def _usual_goals(fixtures, goals, gw):
    """{team id: goals the bookmakers expected from it per match in the GWs before ``gw``}."""
    by_gw = {}
    for f in fixtures:
        if f.get("event") and f["event"] < gw and f.get("id") in goals:
            for team, scored in zip((f["team_h"], f["team_a"]), goals[f["id"]]):
                by_gw.setdefault(team, {}).setdefault(f["event"], []).append(scored)
    return {team: (sum(sum(v) / len(v) for v in gws.values()) + _ODDS_PRIOR * _MEAN_GOALS)
            / (len(gws) + _ODDS_PRIOR) for team, gws in by_gw.items()}


def has_odds(fixtures, goals, gw):
    """True when every match of ``gw`` has expected goals from odds."""
    ids = [f.get("id") for f in fixtures if f.get("event") == gw]
    return bool(goals and ids) and all(i in goals for i in ids)


def features(elements, fixtures, live_by_gw, gw, managers, goals=None):
    """[(element, [one dict per match in ``gw``])] for players with minutes. The dicts have the
    ``ODDS_FEATURES`` when ``goals`` ({fixture id: (home, away)}) has every match, else the
    ``FEATURES``."""
    live_by_gw = {g: rows for g, rows in live_by_gw.items() if g < gw}
    matches = _matches(fixtures, live_by_gw)
    attack, defence, mean = _strengths(elements, live_by_gw, matches)
    odds = has_odds(fixtures, goals, gw)
    usual = _usual_goals(fixtures, goals, gw) if odds else {}
    games = {}
    for f in fixtures:
        if f.get("event") == gw:
            home, away = goals[f["id"]] if odds else (None, None)
            games.setdefault(f["team_h"], []).append((f["team_a"], 1, home, away))
            games.setdefault(f["team_a"], []).append((f["team_h"], -1, away, home))
    out = []
    for e in elements:
        if e["team"] not in games or e.get("element_type") not in SQUAD:
            continue
        past = _player_history(e, live_by_gw, matches)
        if past is None:
            continue
        pos, mins, rows = e["element_type"], past["mins"], []
        owned, trend, sold = _crowd(e, managers)
        for rival, side, scored, against in games[e["team"]]:
            if odds:
                ease = scored / usual.get(e["team"], _MEAN_GOALS)
            else:
                ease = defence.get(rival, 1.0) * (1 + side * _HOME)
                against = (mean * attack.get(rival, 1.0) * defence.get(e["team"], 1.0)
                           * (1 - side * _HOME))
            chances = 0.0 if pos == GK else past["xg"] * _GOAL[pos] + past["xa"] * _ASSIST
            rows.append({
                "avg": past["avg"] * mins,
                "attack": chances * mins * ease,
                "cs": math.exp(-against) * _CLEAN_SHEET[pos] * mins,
                "conceded": against * mins,
                "mins": mins,
                "last": past["last"],
                "owned": owned,
                "trend": trend,
                "sold": sold * mins,
                "actions": past["actions"] * _ACTIONS * mins,
            })
            if odds:
                rows[-1]["goals"] = scored * mins
        out.append((e, rows))
    return out


def _formula(element, rows, model):
    """(base, {input: weight}) for the inputs in ``rows``."""
    odds = bool(rows) and "goals" in rows[0]
    table = _OLD_WEIGHTS if model == "A" else _ODDS_WEIGHTS if odds else _WEIGHTS
    base, weights = table[element["element_type"]]
    return base, dict(zip(ODDS_FEATURES if odds else FEATURES, weights))


def expected_points(element, rows, model="B"):
    """Points the bot expects from a player over the matches in ``rows``."""
    base, weight = _formula(element, rows, model)
    total = sum(max(base + sum(w * row[k] for k, w in weight.items()), 0.0)
                for row in rows)
    return round(total * chance(element) / 100, 3)


def why(element, rows, model="B"):
    """{reason: points it adds to or takes from ``expected_points``}, to one decimal.

    The parts, "base" (the same for the whole position) included, add up to the rounded score.
    """
    base, weight = _formula(element, rows, model)
    parts = dict.fromkeys(("base", *_REASONS), 0.0)
    for row in rows:
        match = {"base": base, **{reason: sum(weight[k] * row[k] for k in keys if k in row)
                                  for reason, keys in _REASONS.items()}}
        if sum(match.values()) > 0:  # expected_points counts a match below zero as zero
            for reason, points in match.items():
                parts[reason] += points * chance(element) / 10  # tenths of a point
    out = {reason: round(tenths) for reason, tenths in parts.items()}
    # Rounding each part can miss the rounded total: correct the parts that rounded worst.
    gap = round(round(expected_points(element, rows, model), 1) * 10) - sum(out.values())
    step = 1 if gap > 0 else -1
    for reason in sorted(parts, key=lambda r: step * (out[r] - parts[r]))[:abs(gap)]:
        out[reason] += step
    return {reason: tenths / 10 for reason, tenths in out.items()}


def candidates(elements, fixtures, live_by_gw, gw, managers, goals=None, model="B"):
    """Players the bot may pick, best first. Model A ignores ``goals``."""
    goals = None if model == "A" else goals
    out = []
    for e, rows in features(elements, fixtures, live_by_gw, gw, managers, goals):
        if chance(e) < MIN_CHANCE or e.get("removed") or e.get("can_select") is False:
            continue
        out.append({"el": e["id"], "name": e["web_name"], "team": e["team"],
                    "pos": e["element_type"], "cost": e["now_cost"],
                    "score": expected_points(e, rows, model), "why": why(e, rows, model)})
    return sorted(out, key=_order)


def _order(p):
    return (-p["score"], p["cost"], p["el"])


def _prune(players):
    """Drop players who can hardly matter: enough others in the position are at least as
    good and no dearer, counting at most two per club so the club limit still has room."""
    kept = []
    for pos in SQUAD:
        rows = [p for p in players if p["pos"] == pos]
        for i, p in enumerate(rows):
            better, clubs = 0, {}
            for q in rows[:i]:
                if q["cost"] <= p["cost"] and clubs.get(q["team"], 0) < 2:
                    clubs[q["team"]] = clubs.get(q["team"], 0) + 1
                    better += 1
            if better < SQUAD[pos]:
                kept.append(p)
    return kept


def lineup(squad):
    """(starters, bench): the best legal XI. Starters by position, bench goalkeeper first."""
    starters, rest, keepers = [], [], []
    for pos in SQUAD:
        rows = sorted((p for p in squad if p["pos"] == pos), key=_order)
        starters += rows[:XI_MIN[pos]]
        (keepers if pos == GK else rest).extend(rows[XI_MIN[pos]:])
    rest.sort(key=_order)
    room = XI_SIZE - len(starters)
    starters = sorted(starters + rest[:room], key=lambda p: (p["pos"],) + _order(p))
    return starters, keepers + rest[room:]


def _value(squad):
    """Search target; higher is better."""
    starters, bench = lineup(squad)
    total = sum(p["score"] for p in starters) + max(p["score"] for p in starters)
    return (round(total + BENCH_WEIGHT * sum(p["score"] for p in bench), 6),
            -sum(p["cost"] for p in squad))


def _allowed(squad):
    clubs = {}
    for p in squad:
        clubs[p["team"]] = clubs.get(p["team"], 0) + 1
    return (sum(p["cost"] for p in squad) <= BUDGET
            and max(clubs.values()) <= MAX_PER_CLUB)


def _greedy(pool, starters, rate):
    """Squad for one formation when every 0.1m costs ``rate`` points; None if not legal."""
    squad, clubs = [], {}
    # Bench first: its cheap players are the scarce ones.
    for weight, need in ((BENCH_WEIGHT, {k: SQUAD[k] - starters[k] for k in SQUAD}),
                         (1.0, dict(starters))):
        taken = {p["el"] for p in squad}
        for p in sorted(pool, key=lambda q: (rate * q["cost"] - weight * q["score"], q["el"])):
            if (need[p["pos"]] and p["el"] not in taken
                    and clubs.get(p["team"], 0) < MAX_PER_CLUB):
                need[p["pos"]] -= 1
                clubs[p["team"]] = clubs.get(p["team"], 0) + 1
                squad.append(p)
        if any(need.values()):
            return None
    return squad if _allowed(squad) else None


def _improve(squad, by_pos):
    """Best single swap until none helps, then the first helpful double swap, repeated."""
    best = _value(squad)
    while True:
        found = None
        taken = {p["el"] for p in squad}
        for i, out in enumerate(squad):
            for p in by_pos[out["pos"]]:
                if p["el"] in taken:
                    continue
                trial = squad[:i] + [p] + squad[i + 1:]
                if _allowed(trial):
                    value = _value(trial)
                    if value > best:
                        best, found = value, trial
        if found is None:
            found = _double_swap(squad, by_pos, taken, best)
            if found is None:
                return squad
            best = _value(found)
        squad = found


def _double_swap(squad, by_pos, taken, best):
    spent = sum(p["cost"] for p in squad)
    for i, j in combinations(range(len(squad)), 2):
        a, b = squad[i], squad[j]
        left = BUDGET - spent + a["cost"] + b["cost"]
        # A swap can add at most twice the score it brings in (captain counts double).
        floor = best[0] - _value_bound(squad, i, j)
        for p in by_pos[a["pos"]]:
            if p["el"] in taken or p["cost"] >= left:
                continue
            for q in by_pos[b["pos"]]:
                if p["score"] + q["score"] + max(p["score"], q["score"]) < floor:
                    break  # by_pos is best first
                if q["el"] in taken or q["el"] == p["el"] or p["cost"] + q["cost"] > left:
                    continue
                trial = list(squad)
                trial[i], trial[j] = p, q
                if _allowed(trial) and _value(trial) > best:
                    return trial
    return None


def _value_bound(squad, i, j):
    """Upper bound of what the 13 players other than i and j add to ``_value``."""
    others = sorted((p["score"] for k, p in enumerate(squad) if k not in (i, j)),
                    reverse=True)
    return sum(others[:XI_SIZE]) + others[0] + BENCH_WEIGHT * sum(others[XI_SIZE:])


def _formations():
    return [{GK: 1, DEF: d, MID: m, FWD: XI_SIZE - 1 - d - m}
            for d in range(XI_MIN[DEF], XI_MAX[DEF] + 1)
            for m in range(XI_MIN[MID], XI_MAX[MID] + 1)
            if XI_MIN[FWD] <= XI_SIZE - 1 - d - m <= XI_MAX[FWD]]


def best_squad(players):
    """The 15 players to pick, or None when no legal squad exists in ``players``."""
    pool = _prune(sorted(players, key=_order))
    by_pos = {pos: [p for p in pool if p["pos"] == pos] for pos in SQUAD}
    starts = {}
    for formation in _formations():
        for step in range(41):
            squad = _greedy(pool, formation, step * 0.0025)
            if squad:
                starts[tuple(sorted(p["el"] for p in squad))] = squad
    ranked = sorted(starts.items(), key=lambda kv: (tuple(-v for v in _value(kv[1])), kv[0]))
    results = [_improve(squad, by_pos) for _, squad in ranked[:_STARTS]]
    if not results:
        return None
    return min(results, key=lambda s: (tuple(-v for v in _value(s)),
                                       sorted(p["el"] for p in s)))


def broken_rules(team):
    """Names of the FPL rules ``team`` (a ``pick`` result) breaks; empty when legal."""
    starters, squad = team["starters"], team["starters"] + team["bench"]
    ids = [p["el"] for p in squad]
    clubs = [p["team"] for p in squad]
    count = {pos: sum(p["pos"] == pos for p in starters) for pos in SQUAD}
    checks = {
        "duplicate_player": len(set(ids)) == len(ids),
        "squad_positions": len(squad) == sum(SQUAD.values()) and all(
            sum(p["pos"] == pos for p in squad) == n for pos, n in SQUAD.items()),
        "budget": sum(p["cost"] for p in squad) <= BUDGET,
        "club_limit": all(clubs.count(c) <= MAX_PER_CLUB for c in clubs),
        "formation": len(starters) == XI_SIZE and all(
            XI_MIN[pos] <= n <= XI_MAX[pos] for pos, n in count.items()),
        "captaincy": team["captain"] != team["vice"] and {
            team["captain"], team["vice"]} <= {p["el"] for p in starters},
    }
    return [name for name, ok in checks.items() if not ok]


def pick(elements, fixtures, live_by_gw, gw, managers, goals=None, model="B"):
    """The bot's team for ``gw``, or None when no legal team can be made."""
    squad = best_squad(candidates(elements, fixtures, live_by_gw, gw, managers, goals, model))
    if squad is None:
        return None
    starters, bench = lineup(squad)
    captain, vice = sorted(starters, key=_order)[:2]
    team = {
        "gw": gw,
        "formation": "-".join(str(sum(p["pos"] == pos for p in starters))
                              for pos in (DEF, MID, FWD)),
        "cost": sum(p["cost"] for p in squad),
        "predicted": round(sum(p["score"] for p in starters) + captain["score"], 1),
        "captain": captain["el"],
        "vice": vice["el"],
        "starters": starters,
        "bench": bench,
    }
    broken = broken_rules(team)
    if broken:
        raise ValueError("bot team breaks FPL rules: " + ", ".join(broken))
    return team
