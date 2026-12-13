"""Send decisions and bot state (standard library only; Python 3.10 compatible).

Rules (user decisions of 2026-12-13, see .superpowers/sdd/plan/task-7d-brief.md):
- Quiet hours: nothing is pushed while 23:00 <= t < 08:00 Asia/Bangkok.
- Finals: every finished and data-checked GW after ``last_notified_gw``, oldest
  first, at most ``MAX_FINALS_PER_RUN`` per run, planned first, outside quiet hours.
- Deadline reminder: one per GW before its FPL transfer deadline, only inside the
  window of fpl/deadline.py (outside quiet hours, before the deadline) and only for a GW
  after ``last_deadline_gw``. Planned after finals and before the live. A missing
  ``last_deadline_gw`` reads as 0: safe, because only a deadline still ahead whose
  window contains now can qualify, so a fresh or migrated state never reminds a past GW.
- Live: at most one per Bangkok calendar day (``last_live_day``), only when more
  fixtures have finished than at the last live of that GW, no fixture is in
  progress and the GW is not finished. Several lives per GW are fine.
- State is read from ``data/meta.json`` (``bot`` block plus the top-level
  ``last_*`` fields) and falls back to ``data/league.json`` and then the legacy root ``data.json``.
  ``last_live_day`` lives in the ``bot`` block; when absent it is migrated from the
  Bangkok date of ``updated_at`` if a live was already sent (last_live_finished_count > 0).
"""
import json
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fpl import deadline as fpl_deadline
from fpl.line import QUOTA_FRACTION

MAX_FINALS_PER_RUN = 2
QUIET_START_HOUR = 23
QUIET_END_HOUR = 8
RECENT_WINDOW = 20

try:
    from zoneinfo import ZoneInfo
    BANGKOK = ZoneInfo("Asia/Bangkok")
except Exception:  # missing zoneinfo/tzdata: Bangkok has no DST, fixed offset is exact
    BANGKOK = timezone(timedelta(hours=7))


@dataclass
class State:
    last_notified_gw: int = 0
    last_live_gw: int = 0
    last_live_finished_count: int = 0
    last_live_day: str = ""  # Bangkok date (YYYY-MM-DD) of the last live push
    month: str = ""
    pushes_this_month: int = 0
    pushes_this_gw: int = 0
    pushes_gw: int = 0  # the GW that pushes_this_gw counts
    last_live_block_key: str = ""
    last_deadline_gw: int = 0  # last GW whose transfer-deadline reminder was sent
    recent_template_ids: list = field(default_factory=list)
    fresh: bool = False  # no state file existed (meta.json, league.json, legacy data.json)

    def bot_dict(self):
        return {
            "month": self.month,
            "pushes_this_month": self.pushes_this_month,
            "pushes_this_gw": self.pushes_this_gw,
            "pushes_gw": self.pushes_gw,
            "last_live_block_key": self.last_live_block_key,
            "last_live_day": self.last_live_day,
            "last_deadline_gw": self.last_deadline_gw,
            "recent_template_ids": list(self.recent_template_ids[-RECENT_WINDOW:]),
        }


def _int(value):
    return value if isinstance(value, int) and not isinstance(value, bool) else 0


def _read_dict(path):
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def _updated_day(src):
    stamp = src.get("updated_at")
    if not isinstance(stamp, str):
        return ""
    try:
        return bangkok_day(datetime.fromisoformat(stamp))
    except ValueError:
        return ""


def load_state(root):
    root = Path(root)
    src = _read_dict(root / "data" / "meta.json")
    if src is None:
        src = _read_dict(root / "data" / "league.json")
    if src is None:
        src = _read_dict(root / "data.json")  # one-time migration from the old layout
    if src is None:
        return State(fresh=True)
    bot = src.get("bot") if isinstance(src.get("bot"), dict) else {}
    recent = bot.get("recent_template_ids")
    live_count = _int(src.get("last_live_finished_count"))
    if isinstance(bot.get("last_live_day"), str):
        live_day = bot["last_live_day"]
    else:  # migration: a live already recorded counts as sent on the day of the last save
        live_day = _updated_day(src) if live_count > 0 else ""
    return State(
        last_live_day=live_day,
        last_notified_gw=_int(src.get("last_notified_gw")),
        last_live_gw=_int(src.get("last_live_gw")),
        last_live_finished_count=_int(src.get("last_live_finished_count")),
        month=bot.get("month") if isinstance(bot.get("month"), str) else "",
        pushes_this_month=_int(bot.get("pushes_this_month")),
        pushes_this_gw=_int(bot.get("pushes_this_gw")),
        pushes_gw=_int(bot.get("pushes_gw")),
        last_deadline_gw=_int(bot.get("last_deadline_gw")),
        last_live_block_key=(bot.get("last_live_block_key")
                             if isinstance(bot.get("last_live_block_key"), str) else ""),
        recent_template_ids=[t for t in recent if isinstance(t, str)]
        if isinstance(recent, list) else [],
    )


def to_bangkok(now):
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    return now.astimezone(BANGKOK)


def month_key(now):
    return to_bangkok(now).strftime("%Y-%m")


def roll_month(state, now):
    """Return state with the monthly counter reset when the Bangkok month changed."""
    key = month_key(now)
    if state.month == key:
        return state
    return replace(state, month=key, pushes_this_month=0)


def bangkok_day(now):
    return to_bangkok(now).strftime("%Y-%m-%d")


def is_quiet(now):
    """23:00 <= t < 08:00 Bangkok: no pushes."""
    hour = to_bangkok(now).hour
    return hour >= QUIET_START_HOUR or hour < QUIET_END_HOUR


def is_finished_fixture(fx):
    return bool(fx.get("finished_provisional") or fx.get("finished"))


def finished_count(gw_fixtures):
    return sum(1 for fx in gw_fixtures if is_finished_fixture(fx))


def any_in_progress(gw_fixtures):
    return any(fx.get("started") and not is_finished_fixture(fx) for fx in gw_fixtures)


def passed_deadline_gw(events, now):
    """Highest GW whose transfer deadline is at or before ``now`` (0 when none)."""
    now = to_bangkok(now)
    return max((gw for gw, d in fpl_deadline.deadlines_of(events).items() if d <= now),
               default=0)


def pending_finals(state, events):
    return sorted(e["id"] for e in events
                  if e.get("finished") and e.get("data_checked")
                  and e["id"] > state.last_notified_gw)


def deadline_plan(state, events, now):
    """The transfer-deadline reminder due now, or None (see fpl/deadline.py)."""
    if is_quiet(now):
        return None
    now = to_bangkok(now)
    deadlines = fpl_deadline.deadlines_of(events)
    gw = fpl_deadline.due_gw(deadlines, now, state.last_deadline_gw)
    if gw is None:
        return None
    return {"kind": "deadline", "gw": gw, "deadline": deadlines[gw]}


def plan_sends(state, events, current_event, gw_fixtures, now):
    """Finals first, then the deadline reminder, then at most one live per Bangkok
    day; nothing in quiet hours."""
    if is_quiet(now):
        return []
    plans = [{"kind": "final", "gw": gw}
             for gw in pending_finals(state, events)[:MAX_FINALS_PER_RUN]]
    reminder = deadline_plan(state, events, now)
    if reminder:
        plans.append(reminder)
    if not current_event:
        return plans
    gw = current_event["id"]
    fixtures = [fx for fx in gw_fixtures if fx.get("event") in (None, gw)]
    done = finished_count(fixtures)
    if current_event.get("finished") or (fixtures and done == len(fixtures)):
        return plans  # all played: the final is next, no live
    prev = state.last_live_finished_count if state.last_live_gw == gw else 0
    if (done > 0 and done > prev and not any_in_progress(fixtures)
            and state.last_live_day != bangkok_day(now)):
        plans.append({"kind": "live", "gw": gw, "block_key": "%d:%d" % (gw, done)})
    return plans


def forced_plans(kind, current_event, gw_fixtures, latest_final, events=(), now=None):
    """One send chosen by hand: ignores quiet hours, the daily live cap and the
    reminder window (a deadline reminder still needs a deadline ahead of ``now``)."""
    if kind == "final":
        return [{"kind": "final", "gw": latest_final}] if latest_final else []
    if kind == "deadline":
        deadlines = fpl_deadline.deadlines_of(events)
        gw = fpl_deadline.next_gw(deadlines, to_bangkok(now)) if now else None
        return [] if gw is None else [{"kind": "deadline", "gw": gw,
                                       "deadline": deadlines[gw]}]
    gw = current_event["id"]
    done = finished_count([fx for fx in gw_fixtures if fx.get("event") in (None, gw)])
    return [{"kind": "live", "gw": gw, "block_key": "%d:%d" % (gw, done)}]


def allow_push(line, quota, local_used, budget, used_extra=0, local_extra=0):
    """Design 5.4.4 for every push: used + members <= 80% of the limit.

    ``used_extra`` is added to LINE's reported usage (members already pushed this run
    plus any room reserved for a final still to come); ``local_extra`` is added to
    the local counter when LINE's numbers are unavailable."""
    if quota.used is not None:
        quota = replace(quota, used=quota.used + used_extra)
    return line.can_push(quota, local_used + local_extra, int(budget * QUOTA_FRACTION))


def record_push(state, plan, now, template_ids):
    """Return the state after a successful push (never call before success)."""
    gw = plan["gw"]
    s = roll_month(state, now)
    s = replace(s, pushes_this_month=s.pushes_this_month + 1,
                recent_template_ids=(list(s.recent_template_ids)
                                     + list(template_ids))[-RECENT_WINDOW:])
    if plan["kind"] == "deadline":
        # The reminder is for the next GW: count it for the month only, so the
        # current GW's per-GW counter is not reset.
        return replace(s, last_deadline_gw=max(s.last_deadline_gw, gw))
    in_gw = s.pushes_this_gw if s.pushes_gw == gw else 0
    s = replace(s, pushes_this_gw=in_gw + 1, pushes_gw=gw)
    if plan["kind"] == "final":
        s = replace(s, last_notified_gw=max(s.last_notified_gw, gw))
        if gw >= s.last_live_gw:  # a catch-up final must not clobber a newer GW's live
            s = replace(s, last_live_gw=gw, last_live_finished_count=0)
    else:
        done = int(plan["block_key"].split(":")[1])
        s = replace(s, last_live_gw=gw, last_live_finished_count=done,
                    last_live_block_key=plan["block_key"],
                    last_live_day=bangkok_day(now))
    return s
