"""Offline schedule gate: ``python -m fpl.gate`` (standard library only, no network).

Reads the committed ``data/season/fixtures.json`` and ``data/meta.json`` and decides
whether the 30-minute cron run is due. Exit code 0 = due, 78 = not due. Prints
``due=true|false reason=<short>`` and appends ``due=true|false`` to ``$GITHUB_OUTPUT``.

Due when (first match wins):
- a file is missing or unparsable: ``bootstrap`` (first run builds them);
- inside a match window, first kickoff of a day - 30 min to last kickoff + 2 h 30:
  ``match-window``;
- 08:00 <= t < 09:00 Bangkok and a fixture kicked off in the previous 24 h:
  ``morning-after``;
- 15:00 <= t < 18:00 Bangkok and a GW after ``last_notified_gw`` has every fixture
  scheduled and past kickoff + 2 h 30 (lock at 09:00 UK the next day = 16:00 Bangkok,
  15:00 in BST): ``final-pending``;
- 06:00 <= t < 06:30 Bangkok: ``daily-refresh`` (calendar, postponements);
- otherwise ``idle``.
Unscheduled fixtures (null or unparsable kickoff) are ignored for windows and make
their GW "not all played" for the final rule.
"""
import argparse
import json
import os
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

EXIT_DUE = 0
EXIT_NOT_DUE = 78

BANGKOK = timezone(timedelta(hours=7))  # no DST in Bangkok: the fixed offset is exact
WINDOW_LEAD = timedelta(minutes=30)
WINDOW_TAIL = timedelta(hours=2, minutes=30)
SAME_DAY_GAP = timedelta(hours=8)  # kickoffs closer than this share one match window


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


def _load(root):
    """Return (kickoffs, gw_kickoffs, last_notified) or None when state is unusable.

    gw_kickoffs maps gw -> list of datetime or None (None = unscheduled)."""
    fixtures = _read(Path(root) / "data" / "season" / "fixtures.json")
    meta = _read(Path(root) / "data" / "meta.json")
    if not isinstance(fixtures, dict) or not isinstance(fixtures.get("fixtures"), list):
        return None
    last = meta.get("last_notified_gw") if isinstance(meta, dict) else None
    if not isinstance(last, int) or isinstance(last, bool):
        return None
    by_gw = {}
    for fx in fixtures["fixtures"]:
        if not isinstance(fx, dict):
            continue
        gw = fx.get("gw")
        if not isinstance(gw, int) or isinstance(gw, bool):
            continue
        by_gw.setdefault(gw, []).append(_parse_ko(fx.get("ko")))
    kickoffs = sorted(k for ks in by_gw.values() for k in ks if k is not None)
    return kickoffs, by_gw, last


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
    if loaded is None:
        return True, "bootstrap"
    kickoffs, by_gw, last_notified = loaded
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    local = now.astimezone(BANGKOK)
    hm = (local.hour, local.minute)

    if any(start <= now < end for start, end in _windows(kickoffs)):
        return True, "match-window"
    if (8, 0) <= hm < (9, 0) and any(now - timedelta(hours=24) <= k < now
                                     for k in kickoffs):
        return True, "morning-after"
    if (15, 0) <= hm < (18, 0):
        for gw, ks in by_gw.items():
            if (gw > last_notified and ks and all(k is not None for k in ks)
                    and max(ks) + WINDOW_TAIL <= now):
                return True, "final-pending"
    if (6, 0) <= hm < (6, 30):
        return True, "daily-refresh"
    return False, "idle"


def main(argv=None, env=os.environ, now=None):
    parser = argparse.ArgumentParser(prog="python -m fpl.gate")
    parser.add_argument("--root", default=".")
    args = parser.parse_args(argv)
    due, reason = evaluate(args.root, now or datetime.now(timezone.utc))
    flag = "true" if due else "false"
    print("due=%s reason=%s" % (flag, reason))
    target = env.get("GITHUB_OUTPUT")
    if target:
        with open(target, "a", encoding="utf-8") as fh:
            fh.write("due=%s\n" % flag)
    return EXIT_DUE if due else EXIT_NOT_DUE


if __name__ == "__main__":
    sys.exit(main())
