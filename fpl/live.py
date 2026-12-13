"""Live (in-gameweek) scoring for FPL managers.

Implements the official rules for automatic substitutions, captain / vice-captain
armband transfer, Bench Boost and provisional bonus points:
https://fantasy.premierleague.com/help/rules

Choices made where the rules need interpretation:
- The gameweek is derived from the non-null ``event`` of ``gw_fixtures`` (the
  highest one). Fixtures whose ``event`` differs (postponed fixtures have
  ``event: null``) are ignored.
- A team is "done" when every fixture it has in the GW is ``finished_provisional``
  or ``finished``. A team with no fixture in the GW counts as done.
- A starter is auto-subbed only when they have 0 minutes and their team is done.
  A bench player with 0 minutes is skipped once their team is done; if it is not
  done yet the decision is pending and the result is provisional.
- The vice-captain takes the armband only if they are in the final lineup and
  played (minutes > 0).
- Player points = live ``total_points`` + provisional bonus, where the latter only
  applies while a fixture is ``finished_provisional`` and not ``finished``.
  It is skipped when the player's live ``bonus`` is already > 0 (already in
  ``total_points``). In a double GW this can undercount a provisional bonus from
  the second fixture until the next run, which is acceptable.
"""
from dataclasses import dataclass, field

_BONUS_POINTS = (3, 2, 1)
_MIN_FORMATION = {2: 3, 3: 2, 4: 1}  # element_type -> minimum in the starting XI
_GK = 1


@dataclass
class LiveRow:
    id: int
    raw: int
    hit: int
    net: int
    autosubs: list = field(default_factory=list)
    captain_points: int = 0
    provisional: bool = False
    cap_pts: int = 0  # tie-break: base points of the is_captain pick (no multiplier)
    vc_pts: int = 0   # tie-break: base points of the is_vice_captain pick
    goals: int = 0    # tie-break: goals by players who counted (XI after autosubs, or all 15)


def _gw_of(gw_fixtures):
    events = [f["event"] for f in gw_fixtures if f.get("event") is not None]
    return max(events) if events else None


def _team_fixtures(team_id, gw_fixtures):
    gw = _gw_of(gw_fixtures)
    return [f for f in gw_fixtures
            if f.get("event") == gw and gw is not None
            and team_id in (f["team_h"], f["team_a"])]


def is_done(team_id, gw_fixtures):
    return all(f["finished_provisional"] or f["finished"]
               for f in _team_fixtures(team_id, gw_fixtures))


def provisional_bonus(fixture):
    """Element id -> 3/2/1 from BPS; ``{}`` unless finished_provisional and not finished."""
    if not fixture["finished_provisional"] or fixture["finished"]:
        return {}
    entries = []
    for stat in fixture.get("stats", []):
        if stat.get("identifier") == "bps":
            entries = list(stat.get("h", [])) + list(stat.get("a", []))
    by_value = {}
    for e in entries:
        by_value.setdefault(e["value"], []).append(e["element"])
    result, slot = {}, 0
    for value in sorted(by_value, reverse=True):
        if slot >= len(_BONUS_POINTS):
            break
        for el in by_value[value]:
            result[el] = _BONUS_POINTS[slot]
        slot += len(by_value[value])
    return result


def _formation_ok(lineup, elements):
    counts = {}
    for pid in lineup:
        t = elements[pid]["element_type"]
        counts[t] = counts.get(t, 0) + 1
    return all(counts.get(t, 0) >= n for t, n in _MIN_FORMATION.items())


def score_manager(entry_id, picks_resp, elements, gw_fixtures, live):
    picks = sorted(picks_resp["picks"], key=lambda p: p["position"])
    chip = picks_resp.get("active_chip")
    hit = picks_resp["entry_history"]["event_transfers_cost"]

    def team(pid):
        return elements[pid]["team"]

    def minutes(pid):
        return live.get(pid, {}).get("stats", {}).get("minutes", 0)

    def points(pid):
        stats = live.get(pid, {}).get("stats", {})
        base = stats.get("total_points", 0)
        if stats.get("bonus", 0) > 0:
            return base  # confirmed bonus is already in total_points
        bonus = sum(provisional_bonus(f).get(pid, 0)
                    for f in _team_fixtures(team(pid), gw_fixtures))
        return base + bonus

    def done(pid):
        return is_done(team(pid), gw_fixtures)

    mult = {p["element"]: p["multiplier"] for p in picks}
    provisional = False
    autosubs = []

    if chip == "bboost":
        lineup = [p["element"] for p in picks]
        mult = {pid: max(m, 1) for pid, m in mult.items()}
    else:
        lineup = [p["element"] for p in picks if p["position"] <= 11]
        bench = [p["element"] for p in picks if p["position"] > 11]
        used = set()
        for out in list(lineup):
            if minutes(out) > 0:
                continue
            if not done(out):
                provisional = True
                continue
            is_gk = elements[out]["element_type"] == _GK
            for cand in bench:
                if cand in used:
                    continue
                if (elements[cand]["element_type"] == _GK) != is_gk:
                    continue
                trial = [cand if pid == out else pid for pid in lineup]
                if not is_gk and not _formation_ok(trial, elements):
                    continue
                if minutes(cand) > 0:
                    lineup = trial
                    used.add(cand)
                    mult[cand] = 1
                    autosubs.append({"out": out, "in": cand})
                    break
                if not done(cand):
                    provisional = True  # may still play; cannot decide yet
                    break

    captain = next((p["element"] for p in picks if p["is_captain"]), None)
    vice = next((p["element"] for p in picks if p["is_vice_captain"]), None)
    arm_mult = 3 if chip == "3xc" else 2
    holder = None
    if captain is not None and captain in lineup:
        if minutes(captain) > 0:
            holder = captain
        elif not done(captain):
            holder = captain
            provisional = True
    if holder is None and captain is not None:
        # Captain did not play and is done (or was subbed out): vice takes over.
        if vice is not None and vice in lineup:
            if minutes(vice) > 0:
                holder = vice
            elif not done(vice):
                provisional = True
    for pid in (captain, vice):
        if pid is not None and pid in lineup and pid != holder:
            mult[pid] = 1
    if holder is not None:
        mult[holder] = arm_mult

    raw = sum(points(pid) * mult[pid] for pid in lineup)
    captain_points = points(holder) * arm_mult if holder is not None else 0

    for pid in lineup:
        if any(not f["finished"] for f in _team_fixtures(team(pid), gw_fixtures)):
            provisional = True
            break

    goals = sum(live.get(pid, {}).get("stats", {}).get("goals_scored", 0) for pid in lineup)
    return LiveRow(id=entry_id, raw=raw, hit=hit, net=raw - hit, autosubs=autosubs,
                   captain_points=captain_points, provisional=provisional,
                   cap_pts=points(captain) if captain is not None else 0,
                   vc_pts=points(vice) if vice is not None else 0, goals=goals)


def rank_key(r):
    """Net, captain pts, vice pts, goals (all higher first), then raw (smaller hit), id."""
    return (-r.net, -r.cap_pts, -r.vc_pts, -r.goals, -r.raw, r.id)


def rank_live(rows):
    return sorted(rows, key=rank_key)
