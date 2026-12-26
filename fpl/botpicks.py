"""Saves the bot team (fpl/botteam.py) to data/bot/{gw}.json and adds its points.

- Until the FPL deadline the picks for the next GW are refreshed with the latest data: at most
  every 6 hours, and on every run in the last 5 hours. After the deadline they never change.
- During the GW the same file gets the points: automatic substitutions and the captain rule are
  the ones used for real managers (fpl/live.py). The bot never plays a chip or takes a hit.

The file has the shape of data/gw/{n}.json with one squad, manager id 0, so the web app reads both
the same way. ``bot`` holds the rest: ``picked_at``, ``deadline``, ``formation``, ``cost`` (tenths
of a million), ``predicted`` and per-player ``xp`` (expected points), ``why`` (the points each
reason adds to it, see ``botteam.why``; not in the first files) and ``costs``.
``odds`` is true when bookmaker odds were used (fpl/odds.py); without odds for every match of the GW
the bot uses its formula without them.
``simulated`` is true for GWs played before the bot existed, where the algorithm was run on past data.
"""
import json
from datetime import timedelta
from pathlib import Path

from fpl import botteam, export, odds
from fpl import deadline as fpl_deadline
from fpl import live as fpl_live

BOT_ID = 0  # not a valid FPL manager id
REFRESH = timedelta(hours=6)
LAST_HOURS = timedelta(hours=5)


def path(root, gw):
    return Path(root) / "data" / "bot" / ("%d.json" % gw)


def read(root, gw):
    try:
        doc = json.loads(path(root, gw).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return doc if isinstance(doc, dict) and isinstance(doc.get("bot"), dict) else None


def next_gw(events, now):
    """(gw, deadline) of the first GW whose deadline is still ahead, or None."""
    ahead = [(fpl_deadline.parse_time(e.get("deadline_time")), e["id"]) for e in events]
    ahead = [(d, gw) for d, gw in ahead if d is not None and d > now]
    if not ahead:
        return None
    deadline, gw = min(ahead)
    return gw, deadline


def due(doc, deadline, now):
    """True when the picks are missing, have no reasons yet, or are old enough to refresh."""
    if doc and "why" not in doc["bot"]:
        return True
    picked = fpl_deadline.parse_time(doc["bot"].get("picked_at")) if doc else None
    return picked is None or now - picked >= REFRESH or deadline - now <= LAST_HOURS


def _picks_response(team):
    armband = {team["captain"]: 2}
    return {"active_chip": None, "entry_history": {"event_transfers_cost": 0},
            "picks": [{"element": p["el"], "position": i, "is_captain": p["el"] == team["captain"],
                       "multiplier": armband.get(p["el"], 1) if i <= botteam.XI_SIZE else 0,
                       "is_vice_captain": p["el"] == team["vice"]}
                      for i, p in enumerate(team["starters"] + team["bench"], 1)]}


def _saved_picks(doc):
    squad = doc["squads"][str(BOT_ID)]
    return {"active_chip": None, "entry_history": {"event_transfers_cost": 0},
            "picks": [{"element": p["el"], "position": p["pos"], "multiplier": p["mult"],
                       "is_captain": p["c"], "is_vice_captain": p["vc"]}
                      for p in squad["picks"]]}


def _file(gw, picks, fixtures, elements, teams, live, bot, stamp):
    row = fpl_live.score_manager(BOT_ID, picks, elements, fixtures, live)
    doc = export.gw_file(gw, fixtures, [row], {BOT_ID: picks}, {}, elements, teams, live,
                         updated_at=stamp)
    doc["bot"] = bot
    return doc


def write_index(root):
    """data/bot/index.json: one row per saved GW, newest first, so the web app needs one request."""
    rows = []
    for file in (Path(root) / "data" / "bot").glob("[0-9]*.json"):
        doc = read(root, int(file.stem))
        if doc is None:
            continue
        rows.append({"gw": doc["gw"], "deadline": doc["bot"]["deadline"],
                     "predicted": doc["bot"]["predicted"],
                     "points": doc["live"]["standings"][0]["net"], "final": doc["final"],
                     "started": any(f["status"] != "pre" for f in doc["fixtures"]),
                     "simulated": doc["bot"].get("simulated") is True})
    rows.sort(key=lambda r: -r["gw"])
    return export.write_if_changed(Path(root) / "data" / "bot" / "index.json",
                                   {"schema_version": export.SCHEMA_VERSION, "gws": rows})


def _odds_goals(api, bootstrap, fixtures):
    """Expected goals per fixture from bookmaker odds. An extra: {} when anything goes wrong."""
    try:
        start = min(fpl_deadline.parse_time(e["deadline_time"]) for e in bootstrap["events"])
        return odds.by_fixture(api.match_odds(start.year), fixtures, bootstrap["teams"])
    except Exception:
        return {}


def refresh(root, api, bootstrap, all_fixtures, clock, stamp):
    """Pick (or pick again) for the next GW. Returns the GW written, or None."""
    now = clock()
    coming = next_gw(bootstrap["events"], now)
    if coming is None or not due(read(root, coming[0]), coming[1], now):
        return None
    gw, deadline = coming
    done = [e["id"] for e in bootstrap["events"] if e["id"] < gw and e.get("finished")]
    live = {n: {e["id"]: e["stats"] for e in api.live(n).get("elements", [])} for n in done}
    goals = _odds_goals(api, bootstrap, all_fixtures)
    team = botteam.pick(bootstrap["elements"], all_fixtures, live, gw,
                        bootstrap.get("total_players"), goals)
    if team is None or clock() >= deadline:  # never change picks after the deadline
        return None
    squad = team["starters"] + team["bench"]
    bot = {"picked_at": stamp, "deadline": deadline.strftime("%Y-%m-%dT%H:%M:%SZ"),
           "formation": team["formation"], "cost": team["cost"], "predicted": team["predicted"],
           "odds": botteam.has_odds(all_fixtures, goals, gw),
           "xp": {str(p["el"]): round(p["score"], 1) for p in squad},
           "why": {str(p["el"]): p["why"] for p in squad},
           "costs": {str(p["el"]): p["cost"] for p in squad}}
    doc = _file(gw, _picks_response(team), [f for f in all_fixtures if f.get("event") == gw],
                {e["id"]: e for e in bootstrap["elements"]},
                {t["id"]: t for t in bootstrap["teams"]}, {}, bot, stamp)
    export.write_if_changed(path(root, gw), doc)
    return gw


def add_points(root, api, gw, fixtures, elements, teams, stamp):
    """Update the bot's points for the running GW. True when the file changed."""
    old = read(root, gw)
    if old is None or old.get("final") is True:
        return False
    live = {e["id"]: e for e in api.live(gw).get("elements", [])}
    doc = _file(gw, _saved_picks(old), fixtures, elements, teams, live, old["bot"], stamp)
    if {**doc, "updated_at": None} == {**old, "updated_at": None}:
        return False
    return export.write_if_changed(path(root, gw), doc)
