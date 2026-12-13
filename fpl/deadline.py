"""Transfer-deadline reminder window (standard library only, pure, no I/O).

Shared by the bot (fpl/decide.py) and the offline schedule gate (fpl/gate.py) so both
use the same rule. All wall-clock times are Asia/Bangkok (UTC+7, no DST).

Rule for a GW whose FPL transfer deadline is ``D``:
- Target window: ``D - 4 h <= t < D - 1 h``, minus quiet hours (23:00 <= t < 08:00).
  A 3-hour window can only touch one daytime span, so what is left is one interval.
- If that usable part holds fewer than ``MIN_SLOTS`` cron slots (minute :07 or :37),
  so one missed run would lose the reminder, use the fallback instead: 20:00 <= t < 22:30
  on the evening before D's Bangkok date (5 slots). This covers deadlines from about
  02:08 to 09:37, e.g. 01:30 keeps 21:30-23:00 but 06:00 falls back to 20:00-22:30.
- Never inside quiet hours and never at or after D.
"""
from datetime import datetime, timedelta, timezone

BANGKOK = timezone(timedelta(hours=7))  # no DST in Bangkok: the fixed offset is exact
LEAD = timedelta(hours=4)
TAIL = timedelta(hours=1)
DAY_START_HOUR = 8    # quiet hours end
DAY_END_HOUR = 23     # quiet hours start
CRON_MINUTES = (7, 37)
MIN_SLOTS = 2
FALLBACK_START = (20, 0)
FALLBACK_END = (22, 30)


def parse_time(value):
    """ISO time string -> aware datetime (naive read as UTC); None when unusable."""
    if not isinstance(value, str):
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def cron_slots(start, end):
    """Number of cron starts (minute :07 or :37) with start <= t < end."""
    t = start.astimezone(BANGKOK).replace(second=0, microsecond=0)
    if t < start:
        t += timedelta(minutes=1)
    count = 0
    while t < end:
        if t.minute in CRON_MINUTES:
            count += 1
            t += timedelta(minutes=30)
        else:
            t += timedelta(minutes=1)
    return count


def _at(day, hm):
    return datetime(day.year, day.month, day.day, hm[0], hm[1], tzinfo=BANGKOK)


def _daytime_part(start, end):
    """The part of [start, end) between 08:00 and 23:00 Bangkok, or None."""
    best = None
    day = start.astimezone(BANGKOK).date() - timedelta(days=1)
    last = end.astimezone(BANGKOK).date()
    while day <= last:
        lo = max(start, _at(day, (DAY_START_HOUR, 0)))
        hi = min(end, _at(day, (DAY_END_HOUR, 0)))
        if lo < hi and (best is None or hi - lo > best[1] - best[0]):
            best = (lo, hi)
        day += timedelta(days=1)
    return best


def window(deadline):
    """Return (start, end) in Bangkok time: the reminder may go out at start <= t < end."""
    d = deadline.astimezone(BANGKOK)
    part = _daytime_part(d - LEAD, d - TAIL)
    if part and cron_slots(*part) >= MIN_SLOTS:
        return part
    eve = d.date() - timedelta(days=1)
    return _at(eve, FALLBACK_START), _at(eve, FALLBACK_END)


def in_window(deadline, now):
    start, end = window(deadline)
    return start <= now < end and now < deadline


def deadlines_of(events):
    """{gw: aware datetime} from FPL bootstrap events (unusable entries skipped)."""
    out = {}
    for e in events or []:
        gw = e.get("id") if isinstance(e, dict) else None
        dt = parse_time(e.get("deadline_time")) if isinstance(e, dict) else None
        if isinstance(gw, int) and not isinstance(gw, bool) and dt is not None:
            out[gw] = dt
    return out


def due_gw(deadlines, now, last_reminded):
    """The GW to remind now (lowest first), or None.

    Only GWs after ``last_reminded`` whose window contains ``now`` and whose deadline
    is still ahead qualify, so a passed deadline is never reminded."""
    for gw in sorted(deadlines):
        if gw > last_reminded and in_window(deadlines[gw], now):
            return gw
    return None


def next_gw(deadlines, now):
    """The GW with the nearest deadline after ``now``, or None."""
    ahead = [(d, gw) for gw, d in deadlines.items() if d > now]
    return min(ahead)[1] if ahead else None


def describe(deadline, now):
    """Slots for the message: time (HH:MM), hours left (>= 1) and a day key.

    day is ``tonight`` (same day from 19:00, or the next day before 05:00),
    ``today``, ``tomorrow`` or ``date`` (then ``date`` holds DD/MM)."""
    d = deadline.astimezone(BANGKOK)
    n = now.astimezone(BANGKOK)
    delta = (d.date() - n.date()).days
    if (delta == 0 and d.hour >= 19) or (delta == 1 and d.hour < 5):
        day = "tonight"
    elif delta == 0:
        day = "today"
    elif delta == 1:
        day = "tomorrow"
    else:
        day = "date"
    hours = max(1, int((deadline - now).total_seconds() / 3600 + 0.5))
    return {"time": d.strftime("%H:%M"), "hours": hours, "day": day,
            "date": d.strftime("%d/%m")}


def calendar_parts(deadline):
    """Bangkok calendar parts for a date line: weekday (0 = Monday), day, month
    (1-12) and time (HH:MM). Names come from the locale catalog, not from here."""
    d = deadline.astimezone(BANGKOK)
    return {"weekday": d.weekday(), "day": d.day, "month": d.month,
            "time": d.strftime("%H:%M")}


def next_gw_deadline(events, gw, now):
    """Calendar parts plus ``gw`` for GW ``gw``'s deadline when it exists and is still
    ahead of ``now``; None otherwise (last GW of the season, data missing, passed)."""
    d = deadlines_of(events).get(gw)
    if d is None or d <= now:
        return None
    return dict(calendar_parts(d), gw=gw)
