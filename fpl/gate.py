"""Offline schedule gate: ``python -m fpl.gate`` (standard library only, no network).

Reads the committed ``data/season/fixtures.json`` and ``data/meta.json`` and decides
whether the 30-minute cron run is due. Exit code 0 = due, 78 = not due. Prints
``due=true|false reason=<short>`` and appends ``due=true|false`` to ``$GITHUB_OUTPUT``.

Due when (first match wins):
- a file is missing or unusable: ``bootstrap:missing <file>`` / ``bootstrap:invalid <file>``
  (first run builds them);
- inside a match window, first kickoff of a day - 30 min to last kickoff + 2 h 30:
  ``match-window``;
- inside the transfer-deadline reminder window (fpl/deadline.py) of a GW after
  ``bot.last_deadline_gw`` (missing reads as 0), using the per-GW ``deadlines`` map of
  ``data/season/fixtures.json`` (missing or invalid entries are ignored):
  ``deadline-reminder``;
- the last 90 minutes before a transfer deadline, so the bot team (fpl/botpicks.py) uses the
  latest team news: ``bot-team``;
- 08:00 <= t < 09:00 Bangkok and a fixture kicked off in the previous 24 h:
  ``morning-after``;
- 15:00 <= t < 23:00 Bangkok (quiet hours start) and a GW after ``last_notified_gw``
  whose latest known kickoff + 2 h 30 has passed: ``final-pending`` (the lock is
  09:00 UK the next day = 16:00 Bangkok, 15:00 in BST, later when it slips);
- 06:00 <= t < 08:00 Bangkok: ``daily-refresh`` (calendar, postponements; 4 cron slots);
- otherwise ``idle``.
Unscheduled fixtures (null or unparsable kickoff) are ignored everywhere; a GW needs
at least one scheduled kickoff to become final-pending.
Any unexpected error fails open: ``due=true reason=error:<Type>``, exit 0.

``python -m fpl.gate --next-tick`` prints only the seconds the workflow's tick job waits before
starting the next run: 5 minutes when that moment is inside a match window, otherwise the next
:07 or :37 (UTC) at least 3 minutes ahead, whichever comes first. Unusable data or any error
gives the :07/:37 slot. Nothing is written to ``$GITHUB_OUTPUT``.
"""
import argparse
import json
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fpl import deadline as fpl_deadline

EXIT_DUE = 0
EXIT_NOT_DUE = 78

BANGKOK = timezone(timedelta(hours=7))  # no DST in Bangkok: the fixed offset is exact
WINDOW_LEAD = timedelta(minutes=30)
WINDOW_TAIL = timedelta(hours=2, minutes=30)
SAME_DAY_GAP = timedelta(hours=8)  # kickoffs closer than this share one match window
LIVE_TICK = timedelta(minutes=5)
SLOT_MINUTES = (7, 37)
SLOT_LEAD = timedelta(minutes=3)
BOT_TEAM_LEAD = timedelta(minutes=90)


def _read(path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _parse_ko(value):
    if not isinstance(value, str):
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


FIXTURES_REL = "data/season/fixtures.json"
META_REL = "data/meta.json"


def _bad(root, rel, doc):
    state = "invalid" if (Path(root) / rel).exists() else "missing"
    return "bootstrap:%s %s" % (state, rel)


def _load(root):
    """Return (kickoffs, gw_kickoffs, last_notified, deadlines, last_deadline) or a
    reason string when unusable.

    gw_kickoffs maps gw -> list of datetime or None (None = unscheduled); deadlines
    maps gw -> datetime (only usable entries)."""
    fixtures = _read(Path(root) / FIXTURES_REL)
    meta = _read(Path(root) / META_REL)
    if not isinstance(fixtures, dict) or not isinstance(fixtures.get("fixtures"), list):
        return _bad(root, FIXTURES_REL, fixtures)
    last = meta.get("last_notified_gw") if isinstance(meta, dict) else None
    if not isinstance(last, int) or isinstance(last, bool):
        return _bad(root, META_REL, meta)
    by_gw = {}
    for fx in fixtures["fixtures"]:
        if not isinstance(fx, dict):
            continue
        gw = fx.get("gw")
        if not isinstance(gw, int) or isinstance(gw, bool):
            continue
        by_gw.setdefault(gw, []).append(_parse_ko(fx.get("ko")))
    kickoffs = sorted(k for ks in by_gw.values() for k in ks if k is not None)
    raw = fixtures.get("deadlines")
    deadlines = {}
    for key, value in (raw.items() if isinstance(raw, dict) else ()):
        dt = _parse_ko(value)
        if isinstance(key, str) and key.isdigit() and dt is not None:
            deadlines[int(key)] = dt
    bot = meta.get("bot") if isinstance(meta.get("bot"), dict) else {}
    last_deadline = bot.get("last_deadline_gw")
    if not isinstance(last_deadline, int) or isinstance(last_deadline, bool):
        last_deadline = 0
    return kickoffs, by_gw, last, deadlines, last_deadline


def _windows(kickoffs):
    out = []
    for k in kickoffs:
        if out and k - out[-1][1] <= SAME_DAY_GAP:
            out[-1][1] = k
        else:
            out.append([k, k])
    return [(first - WINDOW_LEAD, last + WINDOW_TAIL) for first, last in out]


def evaluate(root, now):
    """Return (due, reason). ``now`` is an aware datetime (naive is read as UTC)."""
    loaded = _load(root)
    if isinstance(loaded, str):
        return True, loaded
    kickoffs, by_gw, last_notified, deadlines, last_deadline = loaded
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    local = now.astimezone(BANGKOK)
    hm = (local.hour, local.minute)

    if any(start <= now < end for start, end in _windows(kickoffs)):
        return True, "match-window"
    if fpl_deadline.due_gw(deadlines, now, last_deadline) is not None:
        return True, "deadline-reminder"
    if any(now < d <= now + BOT_TEAM_LEAD for d in deadlines.values()):
        return True, "bot-team"
    if (8, 0) <= hm < (9, 0) and any(now - timedelta(hours=24) <= k < now
                                     for k in kickoffs):
        return True, "morning-after"
    if (15, 0) <= hm < (23, 0):
        for gw, ks in by_gw.items():
            known = [k for k in ks if k is not None]
            if gw > last_notified and known and max(known) + WINDOW_TAIL <= now:
                return True, "final-pending"
    if (6, 0) <= hm < (8, 0):
        return True, "daily-refresh"
    return False, "idle"


def _next_slot(now):
    """The first :07 or :37 (UTC) at least SLOT_LEAD after ``now``."""
    earliest = now + SLOT_LEAD
    hour = earliest.replace(minute=0, second=0, microsecond=0)
    for h in (hour, hour + timedelta(hours=1)):
        for m in SLOT_MINUTES:
            t = h.replace(minute=m)
            if t >= earliest:
                return t
    raise AssertionError("unreachable")


def next_tick(root, now):
    """Seconds until the next tick run (see the module docstring)."""
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    best = _next_slot(now)
    try:
        loaded = _load(root)
    except Exception:  # never let bad data stop the chain: the slot still works
        loaded = "error"
    if not isinstance(loaded, str):
        soon = now + LIVE_TICK
        if soon < best and any(start <= soon < end for start, end in _windows(loaded[0])):
            best = soon
    return int((best - now).total_seconds())


def main(argv=None, env=os.environ, now=None):
    parser = argparse.ArgumentParser(prog="python -m fpl.gate")
    parser.add_argument("--root", default=".")
    parser.add_argument("--next-tick", action="store_true",
                        help="print the seconds until the next tick run and exit")
    args = parser.parse_args(argv)
    if args.next_tick:
        print(next_tick(args.root, now or datetime.now(timezone.utc)))
        return EXIT_DUE
    try:
        due, reason = evaluate(args.root, now or datetime.now(timezone.utc))
    except Exception as exc:  # fail open: a broken gate must never skip a run
        due, reason = True, "error:%s" % type(exc).__name__
    flag = "true" if due else "false"
    print("due=%s reason=%s" % (flag, reason))
    target = env.get("GITHUB_OUTPUT")
    if target:
        try:
            with open(target, "a", encoding="utf-8") as fh:
                fh.write("due=%s\n" % flag)
        except OSError:
            pass
    return EXIT_DUE if due else EXIT_NOT_DUE


if __name__ == "__main__":
    sys.exit(main())
