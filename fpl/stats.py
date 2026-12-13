"""League statistics for the banter engine. Pure functions, no I/O.

``league`` has the league.json shape: ``{"managers": [{"id", "history":
{"<gw>": {raw, hit, net, total, bench, transfers, chip, captain}}}]}``.
A stat whose data is missing returns ``None`` (or an empty container).

Choices where the design leaves details open (all deterministic):
- Ranking key is (-net, -captain, -vice, -goals, -raw, id): ``tb`` = [captain pts,
  vice pts, goals] on the history record (missing counts as zeros), then the smaller
  hit (higher raw), then the lower manager id. A missing GW record counts as zeros.
- ``completed_gw``: ``min(last_notified_gw, max_gw)`` if ``last_notified_gw > 0``,
  else ``max_gw`` (same as index.html).
- Zones are "free" (rank <= 3), "pay" (rank > n - 3, after free), else "even".
- ``form_guide`` letters: "F" free, "E" even, "P" pay; oldest first, latest last.
- ``streak`` returns the raw current run ``(zone, length)`` ending at ``upto_gw``
  (``("", 0)`` when there is no data); callers mention it only when
  ``length >= STREAK_MIN`` (3).
- ``awards`` only consider managers with a record for that GW. Ties go to the
  better-ranked manager (rank_gw order). ``top_scorer`` = highest net;
  ``worst_hit`` = largest hit > 0; ``captain_fail`` = lowest ``captain.points``;
  ``bench_hero`` = highest ``bench`` > 0. Each is ``{"id", "value"}`` or None.
- ``picks_by_manager`` is ``{manager_id: picks_response}`` (FPL API shape; uses
  ``picks[].element`` and ``is_captain``); ``live`` is ``{element_id: {"stats":
  {"total_points": n}}}`` as in fpl.live.
- ``captain_herd``: most-captained footballer, ties to lower element id ->
  ``{"element", "count", "points"}``.
- ``differential_hero``: footballer in exactly one manager's 15 picks scoring
  ``>= min_points`` (raw ``total_points``); highest points, ties lower element id
  -> ``{"element", "manager", "points"}``.
- ``climber_faller``: classic position by ``total`` (desc, stable) at ``gw`` vs
  ``gw - 1``; returns ``({"id","change","from","to"}, ...)`` for the biggest
  rise / drop, ties to the lower manager id; ``None`` when nobody moved or
  ``gw < 2``.
- ``rival_pair``: pair most often adjacent in the weekly ranking over GW1..upto;
  ties to the lexicographically smallest ``(low_id, high_id)``.
- ``club_table``: ``[{"club", "balance", "free", "paid", "members"}]`` summed over
  supporters with a club, sorted balance desc, free desc, paid asc, club asc.
- ``availability_flags`` outputs only ``element``/``status``/``chance`` (from
  ``chance_of_playing_next_round``) for status d/i/s/u, sorted by element; never
  ``news`` or ``birth_date``. ``elements`` may be a dict by id or an iterable.
"""
from typing import Literal

STREAK_MIN = 3
_FLAG_STATUSES = ("d", "i", "s", "u")
_LETTER = {"free": "F", "even": "E", "pay": "P"}

Zone = Literal["free", "even", "pay"]


def _record(manager, gw):
    rec = (manager.get("history") or {}).get(str(gw))
    base = {"raw": 0, "hit": 0, "net": 0, "total": 0}
    if rec:
        base.update(rec)
    return base


def _rank_key(r):
    """Net, then tb = [captain, vice, goals] (higher first; missing = zeros), then raw
    (smaller hit wins), then manager id. Must match fpl.live.rank_key and the dashboard."""
    cap, vc, goals = (list(r.get("tb") or []) + [0, 0, 0])[:3]
    return (-r["net"], -cap, -vc, -goals, -r["raw"], r["id"])


def rank_gw(league, gw):
    rows = []
    for m in league["managers"]:
        row = _record(m, gw)
        row["id"] = m["id"]
        rows.append(row)
    rows.sort(key=_rank_key)
    for i, row in enumerate(rows):
        row["rank"] = i + 1
    return rows


def zone(rank, n) -> Zone:
    if rank <= 3:
        return "free"
    if rank > n - 3:
        return "pay"
    return "even"


def completed_gw(meta):
    last = meta.get("last_notified_gw") or 0
    max_gw = meta.get("max_gw") or 0
    return min(last, max_gw) if last > 0 else max_gw


def _zones_by_gw(league, upto_gw):
    n = len(league["managers"])
    out = {m["id"]: [] for m in league["managers"]}
    for gw in range(1, upto_gw + 1):
        for row in rank_gw(league, gw):
            out[row["id"]].append(zone(row["rank"], n))
    return out


def season_cups(league, upto_gw):
    zones = _zones_by_gw(league, upto_gw)
    cups = []
    for m in league["managers"]:
        z = zones[m["id"]]
        free, paid = z.count("free"), z.count("pay")
        cups.append({"id": m["id"], "free": free, "even": z.count("even"),
                     "paid": paid, "balance": free - paid})
    cups.sort(key=lambda c: (-c["balance"], -c["free"], c["paid"]))
    return cups


def form_guide(league, upto_gw, n=5):
    if n <= 0:
        return {m["id"]: [] for m in league["managers"]}
    return {mid: [_LETTER[z] for z in zs[-n:]]
            for mid, zs in _zones_by_gw(league, upto_gw).items()}


def streak(league, upto_gw, manager_id):
    zs = _zones_by_gw(league, upto_gw).get(manager_id) or []
    if not zs:
        return ("", 0)
    run = 1
    while run < len(zs) and zs[-run - 1] == zs[-1]:
        run += 1
    return (zs[-1], run)


def hit_totals(league, upto_gw):
    return {m["id"]: sum(_record(m, gw)["hit"] for gw in range(1, upto_gw + 1))
            for m in league["managers"]}


def awards(league, gw):
    has = {m["id"]: (m.get("history") or {}).get(str(gw)) for m in league["managers"]}
    rows = [r for r in rank_gw(league, gw) if has.get(r["id"])]

    def pick_best(key, ok):
        best = None
        for r in rows:  # rank order breaks ties
            v = key(r)
            if v is not None and ok(v) and (best is None or v > best["value"]):
                best = {"id": r["id"], "value": v}
        return best

    def cap_points(r):
        c = r.get("captain")
        return c.get("points") if isinstance(c, dict) else None

    fail = None
    for r in rows:
        p = cap_points(r)
        if p is not None and (fail is None or p < fail["value"]):
            fail = {"id": r["id"], "value": p}
    return {
        "top_scorer": pick_best(lambda r: r["net"], lambda v: True),
        "worst_hit": pick_best(lambda r: r["hit"], lambda v: v > 0),
        "captain_fail": fail,
        "bench_hero": pick_best(lambda r: r.get("bench"), lambda v: v > 0),
    }


def _points(live, element):
    return (live.get(element) or {}).get("stats", {}).get("total_points", 0)


def captain_herd(picks_by_manager, live):
    counts = {}
    for resp in picks_by_manager.values():
        for p in resp.get("picks", []):
            if p.get("is_captain"):
                counts[p["element"]] = counts.get(p["element"], 0) + 1
    if not counts:
        return None
    el = min(counts, key=lambda e: (-counts[e], e))
    return {"element": el, "count": counts[el], "points": _points(live, el)}


def differential_hero(picks_by_manager, live, min_points=10):
    owners = {}
    for mid, resp in picks_by_manager.items():
        for el in {p["element"] for p in resp.get("picks", [])}:
            owners.setdefault(el, []).append(mid)
    best = None
    for el in sorted(owners):
        pts = _points(live, el)
        if len(owners[el]) == 1 and pts >= min_points and (best is None or pts > best["points"]):
            best = {"element": el, "manager": owners[el][0], "points": pts}
    return best


def _total_positions(league, gw):
    rows = sorted(((m["id"], _record(m, gw)["total"]) for m in league["managers"]),
                  key=lambda t: -t[1])  # stable: league order on ties
    return {mid: i + 1 for i, (mid, _) in enumerate(rows)}


def climber_faller(league, gw):
    if gw < 2:
        return (None, None)
    now, before = _total_positions(league, gw), _total_positions(league, gw - 1)
    moves = [{"id": mid, "change": before[mid] - now[mid], "from": before[mid], "to": now[mid]}
             for mid in sorted(now)]
    up = [m for m in moves if m["change"] > 0]
    down = [m for m in moves if m["change"] < 0]
    climber = max(up, key=lambda m: (m["change"], -m["id"])) if up else None
    faller = min(down, key=lambda m: (m["change"], m["id"])) if down else None
    return (climber, faller)


def rival_pair(league, upto_gw):
    counts = {}
    for gw in range(1, upto_gw + 1):
        ids = [r["id"] for r in rank_gw(league, gw)]
        for a, b in zip(ids, ids[1:]):
            pair = (min(a, b), max(a, b))
            counts[pair] = counts.get(pair, 0) + 1
    if not counts:
        return None
    return min(counts, key=lambda p: (-counts[p], p))


def club_table(league, upto_gw, supporters):
    clubs = {}
    for c in season_cups(league, upto_gw):
        club = (supporters.get(c["id"]) or {}).get("club")
        if not club:
            continue
        t = clubs.setdefault(club, {"club": club, "balance": 0, "free": 0, "paid": 0, "members": 0})
        t["balance"] += c["balance"]
        t["free"] += c["free"]
        t["paid"] += c["paid"]
        t["members"] += 1
    return sorted(clubs.values(), key=lambda t: (-t["balance"], -t["free"], t["paid"], t["club"]))


def availability_flags(owned_element_ids, elements):
    by_id = elements if isinstance(elements, dict) else {e["id"]: e for e in elements}
    flags = []
    for el in sorted(set(owned_element_ids)):
        e = by_id.get(el)
        if e and e.get("status") in _FLAG_STATUSES:
            flags.append({"element": el, "status": e["status"],
                          "chance": e.get("chance_of_playing_next_round")})
    return flags
