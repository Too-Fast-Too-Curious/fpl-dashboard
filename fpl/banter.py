"""Template banter engine: builds a MessagePlan and renders LINE text.

All message text comes from the locale Catalog (locales/line/<locale>.json).

`ranked`: list of dicts in rank order (best first), each with at least
  id, team (display name), net, raw. For live, Task 7 converts LiveRow rows.

`events`: dict keyed by pool name; a value is a dict of slot values, or
absent/None when the event does not apply:
  captain_fail {team, pts}   worst_hit {team, hit}   bench_hero {team, pts}
  close_call {team, other, gap}  (only when gap <= CLOSE_CALL_MAX)
  streak_pay {team, n}           (only when n >= STREAK_MIN)
  An optional ``id`` (manager id of ``team``) lets a live line tag that person in LINE;
  a final tags only the top 3 (winner_order).
Optional non-pool keys (final only): finals_remaining {n}, live_skipped_quota
(any truthy value) and next_deadline {gw, weekday, day, month, time} (from
fpl.deadline.next_gw_deadline) add one note line each (priority 3, after cups owed). progress {finished, total} (live opener and
matches-left line), cups_owed {team, n} (final only).

Event priority (1 = most important, then in this order):
  streak_pay, close_call, captain_fail, worst_hit, bench_hero.
Fun lines shown: up to 2 for final, 1 for live (highest priority first).
A final then asks the top 3 to choose a coffee (winner_order, each tagged by id).
Line priorities in the plan (lower = kept longer): link/opener/top/bottom
rows 0-1, winner_order 2, cups owed 6, fun lines 10+, middle rows 20. Over the hard cap,
the highest-numbered priority lines are dropped first.
"""
import random
import string
import unicodedata
from collections import ChainMap
from dataclasses import dataclass, field
from typing import Literal

from fpl import mentions
from fpl.i18n import Catalog

MAX_CHARS = 1500
NAME_CAP = 25
RECENT_WINDOW = 20
CLOSE_CALL_MAX = 2
STREAK_MIN = 3
MAX_FUN = {"final": 2, "live": 1}
EXTERNAL_BROWSER = "openExternalBrowser=1"  # LINE URL option: open outside the in-app browser

EVENT_PRIORITY = ["streak_pay", "close_call", "captain_fail", "worst_hit", "bench_hero"]
POOL_SLOTS = {
    "opener_final": {"gw"},
    "opener_live": {"gw", "finished", "total"},
    "opener_deadline": {"gw", "day", "time", "hours"},
    "captain_fail": {"team", "pts"},
    "worst_hit": {"team", "hit"},
    "bench_hero": {"team", "pts"},
    "close_call": {"team", "other", "gap"},
    "streak_pay": {"team", "n"},
    "winner_order": {"teams"},
}

_P_ROW, _P_WINNER, _P_NOTE, _P_CUPS, _P_FUN, _P_MIDDLE = 1, 2, 3, 6, 10, 20


@dataclass
class MessagePlan:
    kind: Literal["final", "live", "deadline"]
    gw: int
    lines: list = field(default_factory=list)  # (priority, template_id, slots)
    link: str = ""
    progress: tuple = (0, 0)  # (finished, total) fixtures; live only
    portrait: str = ""  # image URL of the rank-1 manager for the card; final only


def sanitize_name(s) -> str:
    """Plain-text safe name: no control chars/newlines, collapsed spaces, <= 25 chars."""
    out = []
    for ch in str(s):
        if ch.isspace():
            out.append(" ")
        elif unicodedata.category(ch)[0] != "C":
            out.append(ch)
    text = " ".join("".join(out).split()) or "?"
    return text if len(text) <= NAME_CAP else text[:NAME_CAP - 1] + "…"


def _fields(text):
    return {f for _, f, _, _ in string.Formatter().parse(text) if f}


def _clean_slots(slots):
    out = {}
    for k, v in slots.items():
        out[k] = sanitize_name(v) if k in ("team", "other") else v
    return out


def _pick(pool, recent, rng, slots):
    usable = [e for e in pool if _fields(e["text"]) <= set(slots)]
    if not usable:
        return None
    window = recent[-RECENT_WINDOW:]
    fresh = [e for e in usable if e["id"] not in window]
    if fresh:
        return rng.choice(fresh)
    # exhausted: least recently used (earliest position in recent window)
    return min(usable, key=lambda e: window.index(e["id"]))


def _event_slots(name, ev):
    if not isinstance(ev, dict) or not POOL_SLOTS[name] <= set(ev):
        return None
    if name == "close_call" and not ev["gap"] <= CLOSE_CALL_MAX:
        return None
    if name == "streak_pay" and not ev["n"] >= STREAK_MIN:
        return None
    slots = _clean_slots({k: ev[k] for k in POOL_SLOTS[name]})
    if isinstance(ev.get("id"), int):
        slots["id"] = ev["id"]  # never shown; see _render_line(tag=True)
    return slots


def _row(kind, idx, p):
    key = "row" if kind == "final" else "row_live"
    return (_P_ROW, "str:" + key,
            {"rank": idx + 1, "team": sanitize_name(p["team"]), "net": p["net"]})


def _join_names(catalog, names):
    return catalog.strings["flex_alt_sep"].join(names)


def _render_line(tid, slots, catalog, pool_text, tag=False):
    if tid == "_blank":
        return ""
    if tid.startswith("str:"):
        text = catalog.strings[tid[4:]]
        return text.format_map(ChainMap(slots, catalog.strings))
    if tag and "id" in slots:
        slots = {**slots, "team": mentions.mark(slots["team"], slots["id"])}
    if tag and "winners" in slots:
        slots = {**slots, "teams": _join_names(
            catalog, [mentions.mark(t, i) for i, t in slots["winners"]])}
    return pool_text[tid].format_map(slots)


def _pool_text(catalog):
    return {e["id"]: e["text"] for pool in catalog.pools.values() for e in pool}


def render(plan: MessagePlan, catalog: Catalog, tag=False) -> str:
    """Default (template) renderer; the plug-in point for an AI renderer.

    ``tag`` adds the markers that ``mentions.text_message`` needs."""
    texts = _pool_text(catalog)
    return "\n".join(_render_line(t, s, catalog, texts, tag) for _, t, s in plan.lines)


def render_banter(plan: MessagePlan, catalog: Catalog, tag=False) -> str:
    """Only the pool lines (opener and fun lines), for the text half of a card push."""
    texts = _pool_text(catalog)
    return "\n".join(_render_line(t, s, catalog, texts, tag) for _, t, s in plan.lines
                     if not t.startswith("str:") and t != "_blank")


def used_template_ids(plan: MessagePlan) -> list:
    return [t for _, t, _ in plan.lines if not t.startswith("str:") and t != "_blank"]


def dashboard_link(base_url, gw=None) -> str:
    """Dashboard URL for a LINE message. ``openExternalBrowser=1`` makes LINE open the
    link in the phone's browser, not its in-app one, so the dashboard can be installed
    to the home screen and can share images."""
    query = EXTERNAL_BROWSER if gw is None else "gw=%d&%s" % (gw, EXTERNAL_BROWSER)
    return "%s/?%s" % (base_url.rstrip("/"), query)


def build_plan(kind, gw, ranked, events, recent_ids, seed, base_url, catalog) -> MessagePlan:
    events = events or {}
    rng = random.Random(seed)
    recent = list(recent_ids or [])
    n = len(ranked)
    progress = events.get("progress") or {}
    finished, total = progress.get("finished", 0), progress.get("total", 0)
    url = dashboard_link(base_url, gw)
    lines = []

    def pool_line(prio, pool, slots):
        e = _pick(catalog.pools.get(pool, []), recent, rng, slots)
        if e is None:
            return None
        recent.append(e["id"])
        return (prio, e["id"], slots)

    if kind == "final":
        opener = pool_line(0, "opener_final", {"gw": gw})
    else:
        opener = pool_line(0, "opener_live",
                           {"gw": gw, "finished": finished, "total": total})
    if opener:
        lines += [opener, (0, "_blank", {})]

    top_n = min(3, n)
    bottom_start = max(top_n, n - 3)
    lines.append((0, "str:%s_top_heading" % kind, {}))
    lines += [_row(kind, i, ranked[i]) for i in range(top_n)]
    if kind == "final" and bottom_start > top_n:
        lines += [(0, "_blank", {}), (_P_MIDDLE, "str:final_middle_heading", {})]
        lines += [(_P_MIDDLE, t, s) for _, t, s in
                  (_row(kind, i, ranked[i]) for i in range(top_n, bottom_start))]
    if bottom_start < n:
        lines += [(0, "_blank", {}), (0, "str:%s_bottom_heading" % kind, {})]
        lines += [_row(kind, i, ranked[i]) for i in range(bottom_start, n)]

    fun = []
    for name in EVENT_PRIORITY:
        slots = _event_slots(name, events.get(name))
        if slots is not None:
            if kind == "final":
                slots.pop("id", None)  # a final tags only the winners
            fun.append((name, slots))
    fun_lines = []
    for name, slots in fun[:MAX_FUN[kind]]:
        pl = pool_line(_P_FUN + EVENT_PRIORITY.index(name), name, slots)
        if pl:
            fun_lines.append(pl)
    if kind == "final" and ranked:
        winners = [(r["id"], sanitize_name(r["team"])) for r in ranked[:top_n]]
        pl = pool_line(_P_WINNER, "winner_order", {
            "winners": winners, "teams": _join_names(catalog, [t for _, t in winners])})
        if pl:
            fun_lines.append(pl)
    if fun_lines:
        lines.append((0, "_blank", {}))
        for prio, tid, slots in fun_lines:
            lines.append((prio, tid, slots))

    if kind == "final":
        cups = events.get("cups_owed")
        if isinstance(cups, dict) and {"team", "n"} <= set(cups):
            lines.append((_P_CUPS, "str:cups_owed", _clean_slots(
                {"team": cups["team"], "n": cups["n"]})))
        rem = events.get("finals_remaining")
        if isinstance(rem, dict) and rem.get("n"):
            lines.append((_P_NOTE, "str:finals_remaining", {"n": rem["n"]}))
        if events.get("live_skipped_quota"):
            lines.append((_P_NOTE, "str:live_skipped_quota", {}))
        nd = _next_deadline_slots(events.get("next_deadline"), catalog)
        if nd:
            lines.append((_P_NOTE, "str:next_deadline", nd))
    elif total:
        lines.append((_P_CUPS, "str:matches_left", {"left": max(total - finished, 0)}))
    lines.append((0, "_blank", {}))
    lines.append((0, "str:link_%s" % kind, {"url": url}))

    plan = MessagePlan(kind=kind, gw=gw, lines=lines, link=url,
                       progress=(finished, total))
    _enforce_cap(plan, catalog)
    return plan


def _next_deadline_slots(nd, catalog):
    """Slots for str:next_deadline from fpl.deadline.next_gw_deadline, or None."""
    if not isinstance(nd, dict) or not {"gw", "weekday", "day", "month", "time"} <= set(nd):
        return None
    weekdays = catalog.strings.get("deadline_weekdays", "").split()
    months = catalog.strings.get("deadline_months", "").split()
    if not (0 <= nd["weekday"] < len(weekdays) and 1 <= nd["month"] <= len(months)):
        return None
    return {"gw": nd["gw"], "wd": weekdays[nd["weekday"]], "day": nd["day"],
            "mon": months[nd["month"] - 1], "time": nd["time"]}


DEADLINE_DAYS = ("tonight", "today", "tomorrow", "date")


def build_deadline_plan(gw, info, recent_ids, seed, base_url, catalog) -> MessagePlan:
    """Transfer-deadline reminder: one opener line, a blank and the dashboard link.

    ``info`` comes from fpl.deadline.describe: time (HH:MM), hours, day (one of
    DEADLINE_DAYS) and date (DD/MM, used when day is ``date``). No ranking rows, so
    fpl.flex sends it as plain text in either BOT_LINE_FORMAT."""
    day_key = info["day"] if info.get("day") in DEADLINE_DAYS else "date"
    day = catalog.strings["deadline_day_" + day_key].format(date=info.get("date", ""))
    slots = {"gw": gw, "day": day, "time": info["time"], "hours": info["hours"]}
    url = dashboard_link(base_url)
    lines = []
    e = _pick(catalog.pools.get("opener_deadline", []), list(recent_ids or []),
              random.Random(seed), slots)
    if e is not None:
        lines += [(0, e["id"], slots), (0, "_blank", {})]
    lines.append((0, "str:link_deadline", {"url": url}))
    plan = MessagePlan(kind="deadline", gw=gw, lines=lines, link=url)
    _enforce_cap(plan, catalog)
    return plan


def _enforce_cap(plan, catalog):
    # Drop the highest-numbered (least important) line first; ties drop the last one.
    while len(render(plan, catalog)) > MAX_CHARS:
        droppable = [i for i, (p, _, _) in enumerate(plan.lines) if p > 1]
        if not droppable:
            break
        worst = max(plan.lines[i][0] for i in droppable)
        idx = max(i for i in droppable if plan.lines[i][0] == worst)
        del plan.lines[idx]
