"""Saves the bot team (fpl/botteam.py) to data/bot/{gw}.json and adds its points.

- Until the FPL deadline the picks for the next GW are refreshed with the latest data: at most
  every 6 hours, and on every run in the last 5 hours. After the deadline they never change.
- During the GW the same file gets the points: automatic substitutions and the captain rule are
  the ones used for real managers (fpl/live.py). The bot never plays a chip or takes a hit.

Two models pick a team (``botteam``). LINE uses data/bot/{gw}.json: model B, or model A for the GWs
before B existed (no ``model`` in the file). The other files are only for the dashboard's comparison:
data/bot/a/ has model A since then, data/bot/b/ has model B run afterwards on the GWs before.

The file has the shape of data/gw/{n}.json with one squad, manager id 0, so the web app reads both
the same way. ``bot`` holds the rest: ``picked_at``, ``deadline``, ``formation``, ``cost`` (tenths
of a million), ``matches`` ({fixture id: ``odds.summary``}, only when odds were used), ``predicted`` and per-player ``xp`` (expected points), ``why`` (the points each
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

MODEL = "B"  # the one LINE uses
FOLDERS = ("", "a", "b")
BOT_ID = 0  # not a valid FPL manager id
REFRESH = timedelta(hours=6)
LAST_HOURS = timedelta(hours=5)


def path(root, gw, folder=""):
    return Path(root) / "data" / "bot" / folder / ("%d.json" % gw)


def read(root, gw, folder=""):
    try:
        doc = json.loads(path(root, gw, folder).read_text(encoding="utf-8"))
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
    """True when the picks are missing, have no reasons yet, are from the older model, or are old
    enough to refresh."""
    if doc and ("why" not in doc["bot"] or doc["bot"].get("model") != MODEL):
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


def _rows(root, folder):
    """[(model, index row)] of the files in one folder."""
    rows = []
    for file in (Path(root) / "data" / "bot" / folder).glob("[0-9]*.json"):
        doc = read(root, int(file.stem), folder)
        if doc is None:
            continue
        rows.append((doc["bot"].get("model", "A"), {
            "gw": doc["gw"], "deadline": doc["bot"]["deadline"],
            "predicted": doc["bot"]["predicted"],
            "points": doc["live"]["standings"][0]["net"], "final": doc["final"],
            "started": any(f["status"] != "pre" for f in doc["fixtures"]),
            "simulated": doc["bot"].get("simulated") is True}))
    return sorted(rows, key=lambda r: -r[1]["gw"])


def write_index(root):
    """data/bot/index.json, so the web app needs one request. ``gws``: one row per GW of the team
    LINE uses, newest first. ``models``: the same per model, with the ``folder`` of each file."""
    models = {"A": [], "B": []}
    for folder in FOLDERS:
        for model, row in _rows(root, folder):
            models[model].append({**row, "folder": folder})
    for rows in models.values():
        rows.sort(key=lambda r: -r["gw"])
    return export.write_if_changed(Path(root) / "data" / "bot" / "index.json",
                                   {"schema_version": export.SCHEMA_VERSION,
                                    "gws": [row for _, row in _rows(root, "")],
                                    "models": models})


def _odds_goals(api, bootstrap, fixtures, gw, log):
    """Expected goals per fixture from bookmaker odds. An extra: {} when anything goes wrong."""
    try:
        start = min(fpl_deadline.parse_time(e["deadline_time"]) for e in bootstrap["events"])
        goals = odds.by_fixture(api.match_odds(start.year), fixtures, bootstrap["teams"])
    except Exception as exc:  # type only, like the rest of the bot team
        log("Bookmaker odds unavailable (%s)" % type(exc).__name__)
        return {}
    ids = [f["id"] for f in fixtures if f.get("event") == gw]
    log("Bookmaker odds for %d of %d matches in GW%d, %d in the season"
        % (sum(i in goals for i in ids), len(ids), gw, len(goals)))
    return goals


def refresh(root, api, bootstrap, all_fixtures, clock, stamp, log=lambda message: None):
    """Pick (or pick again) for the next GW. Returns the GW written, or None."""
    now = clock()
    coming = next_gw(bootstrap["events"], now)
    if coming is None or not due(read(root, coming[0]), coming[1], now):
        return None
    gw, deadline = coming
    done = [e["id"] for e in bootstrap["events"] if e["id"] < gw and e.get("finished")]
    live = {n: {e["id"]: e["stats"] for e in api.live(n).get("elements", [])} for n in done}
    goals = _odds_goals(api, bootstrap, all_fixtures, gw, log)
    by_id = {e["id"]: e for e in bootstrap["elements"]}
    teams = {t["id"]: t for t in bootstrap["teams"]}
    coming = [f for f in all_fixtures if f.get("event") == gw]
    saved = None
    for model, folder in ((MODEL, ""), ("A", "a")):
        team = botteam.pick(bootstrap["elements"], all_fixtures, live, gw,
                            bootstrap.get("total_players"), goals, model)
        if clock() >= deadline:  # never change picks after the deadline
            break
        if team is None:
            continue
        squad = team["starters"] + team["bench"]
        bot = {"model": model, "picked_at": stamp,
               "deadline": deadline.strftime("%Y-%m-%dT%H:%M:%SZ"),
               "formation": team["formation"], "cost": team["cost"],
               "predicted": team["predicted"],
               "odds": model != "A" and botteam.has_odds(all_fixtures, goals, gw),
               "xp": {str(p["el"]): round(p["score"], 1) for p in squad},
               "why": {str(p["el"]): p["why"] for p in squad},
               "costs": {str(p["el"]): p["cost"] for p in squad}}
        if bot["odds"]:
            bot["matches"] = {str(f["id"]): odds.summary(*goals[f["id"]]) for f in coming}
        doc = _file(gw, _picks_response(team), coming, by_id, teams, {}, bot, stamp)
        export.write_if_changed(path(root, gw, folder), doc)
        if model == MODEL:
            saved = gw
    return saved


def add_points(root, api, gw, fixtures, elements, teams, stamp):
    """Update the points of every model for the running GW. True when a file changed."""
    live, changed = None, False
    for folder in FOLDERS:
        old = read(root, gw, folder)
        if old is None or old.get("final") is True:
            continue
        if live is None:
            live = {e["id"]: e for e in api.live(gw).get("elements", [])}
        doc = _file(gw, _saved_picks(old), fixtures, elements, teams, live, old["bot"], stamp)
        if {**doc, "updated_at": None} != {**old, "updated_at": None}:
            changed = export.write_if_changed(path(root, gw, folder), doc) or changed
    return changed
