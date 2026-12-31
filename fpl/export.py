"""Writes every published data file under ``data/`` (see ``data/README.md``).

The league summary lives in ``data/league.json`` (formerly the root ``data.json``);
the bot never writes a root ``data.json``.

Standard library only; Python 3.10 compatible.

Public API
- ``write_if_changed(path, obj) -> bool``
- ``build_meta(*, max_gw, last_notified_gw, last_live_gw, last_live_finished_count,
  bot=None, files=None, season=None, now=None) -> dict``
- ``gw_file(gw, fixtures, live_rows, picks_by_manager, transfers_by_manager, elements,
  teams, live, *, updated_at=None, final=None) -> dict`` (contract:
  ideas/ux-ui-enhance/phase2-design.md, "Data contract")
- ``league_json(meta, league) -> dict`` and ``write_league(root, meta, league)``
  (``data/league.json``; history keeps raw/hit/net/total plus ``captain`` and ``tb`` when known)
- ``export_all(root, *, meta, league, teams, season_fixtures, gw_files,
  finalized_gws) -> list[Path]`` (changed paths; also refreshes ``data/league.json``)
- ``backfill_gw_files(root, gws, build_gw, *, limit=5) -> list[int]``: for Task 7.
  ``build_gw(n) -> dict`` fetches picks and transfers for GW ``n`` and returns
  ``gw_file(...)``. GWs in ``gws`` (ascending) whose ``data/gw/{n}.json`` is missing
  or has no ``squads`` (or standings without ``tb``) are built and written, at most ``limit`` (5) per run. Returns
  the GWs filled.

``export_all`` freezes ``data/gw/{n}.json`` (n in ``finalized_gws``) only when the
existing file parses as a dict with ``final: true``; otherwise it is overwritten.
Task 7 should derive ``finalized_gws`` from the same condition as ``gw_file``'s
``final`` (every GW fixture ``finished``).
Known limits: ``captains``/``c`` mirror the API ``is_captain`` flag, not the effective
armband; ``bench`` is empty under Bench Boost.

Input conventions: ``elements`` and ``teams`` are dicts keyed by id (as in
``fpl.live``); lists of FPL dicts are accepted too. ``live`` is ``{element_id:
{"stats": ...}}``. ``picks_by_manager`` is ``{entry_id: picks_response}``;
``transfers_by_manager`` is ``{entry_id: [transfer, ...]}`` (filtered by ``event``
here, so passing a whole season is safe).
"""
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

from fpl.live import provisional_bonus, rank_live

SCHEMA_VERSION = 1
BANGKOK = timezone(timedelta(hours=7))
_LEAGUE_HISTORY_KEYS = ("raw", "hit", "net", "total")
_LEAGUE_HISTORY_OPTIONAL = ("captain", "tb")


def _dumps(obj):
    return json.dumps(obj, ensure_ascii=False, indent=2)


def _write_text(path, text):
    path = Path(path)
    if path.exists() and path.read_text(encoding="utf-8") == text:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return True


def write_if_changed(path, obj):
    return _write_text(path, _dumps(obj))


def _bangkok_iso(now=None):
    now = now or datetime.now(timezone.utc)
    return now.astimezone(BANGKOK).replace(microsecond=0).isoformat()


def build_meta(*, max_gw, last_notified_gw, last_live_gw, last_live_finished_count,
               bot=None, files=None, season=None, now=None):
    meta = {
        "schema_version": SCHEMA_VERSION,
        "updated_at": _bangkok_iso(now),
        "max_gw": max_gw,
        "last_notified_gw": last_notified_gw,
        "last_live_gw": last_live_gw,
        "last_live_finished_count": last_live_finished_count,
        "bot": bot if bot is not None else {},
    }
    if season is not None:
        meta["season"] = season
    if files is not None:
        meta["files"] = files
    return meta


# ---- data/league.json -------------------------------------------------------

def league_json(meta, league):
    managers = []
    for m in league["managers"]:
        history = {}
        for gw, rec in (m.get("history") or {}).items():
            row = {k: rec[k] for k in _LEAGUE_HISTORY_KEYS}
            row.update({k: rec[k] for k in _LEAGUE_HISTORY_OPTIONAL if rec.get(k)})
            history[gw] = row
        managers.append({"id": m["id"], "team_name": m["team_name"],
                         "player_name": m["player_name"], "history": history})
    return {
        "league_name": league["league_name"],
        "max_gw": meta["max_gw"],
        "last_notified_gw": meta["last_notified_gw"],
        "last_live_gw": meta["last_live_gw"],
        "last_live_finished_count": meta["last_live_finished_count"],
        "managers": managers,
    }


def write_league(root, meta, league):
    """Same bytes as the bot's original ``json.dump(..., indent=2)``: no trailing newline."""
    return _write_text(Path(root) / "data" / "league.json", _dumps(league_json(meta, league)))


# ---- data/gw/{n}.json -------------------------------------------------------

def _by_id(items):
    return items if isinstance(items, dict) else {i["id"]: i for i in items}


def _status(fx):
    if fx.get("finished"):
        return "ft"
    if fx.get("finished_provisional"):
        return "ft_provisional"
    if fx.get("started"):
        return "live"
    return "pre"


def _stat_pairs(fx, identifier):
    pairs = []
    for stat in fx.get("stats") or []:
        if stat.get("identifier") == identifier:
            for side in ("h", "a"):
                pairs.extend([e["element"], e["value"]] for e in stat.get(side, []))
    return pairs


def _fixture_entry(fx):
    bonus = _stat_pairs(fx, "bonus")
    if not bonus:
        prov = provisional_bonus(fx)
        bonus = [[el, v] for el, v in sorted(prov.items(), key=lambda kv: -kv[1])]
    return {
        "id": fx["id"], "ko": fx.get("kickoff_time"),
        "home": fx["team_h"], "away": fx["team_a"],
        "home_score": fx.get("team_h_score"), "away_score": fx.get("team_a_score"),
        "status": _status(fx), "minutes": fx.get("minutes", 0),
        "goals": _stat_pairs(fx, "goals_scored"),
        "assists": _stat_pairs(fx, "assists"),
        "bonus": bonus,
    }


def _explain(entry, provisional):
    """Compact per-fixture points breakdown for one player.

    ``entry`` is the player's ``event/{gw}/live`` element (its ``explain`` list); ``provisional``
    is ``{fixture_id: bonus}`` of provisional bonus that ``pts`` also includes. Each item is
    ``{"fx": fixture id, "s": [[identifier, value, points], ...]}``: ``minutes`` is always kept,
    other stats only when they scored points; provisional bonus is a ``provisional_bonus`` line.
    Empty for a blank gameweek or before kickoff.
    """
    out, by_fx = [], {}
    for block in (entry or {}).get("explain") or []:
        fx = block.get("fixture")
        if fx is None:
            continue
        lines = [[st["identifier"], st.get("value", 0), st.get("points", 0)]
                 for st in block.get("stats") or []
                 if st.get("identifier") and
                 (st["identifier"] == "minutes" or st.get("points", 0))]
        if fx in by_fx:
            by_fx[fx]["s"].extend(lines)
        else:
            by_fx[fx] = {"fx": fx, "s": lines}
            out.append(by_fx[fx])
    for fx, v in provisional.items():
        if fx not in by_fx:
            by_fx[fx] = {"fx": fx, "s": []}
            out.append(by_fx[fx])
        by_fx[fx]["s"].append(["provisional_bonus", v, v])
    return out


# Whole-GW stats shown next to the points breakdown, whether they scored or not.
EXTRA_STATS = ("bps", "saves", "defensive_contribution", "expected_goals",
               "expected_assists", "expected_goals_conceded")


def _extra_stats(stats):
    """Non-zero ``EXTRA_STATS`` of a player who played, from the live ``stats`` (whole GW, so a
    double gameweek is summed). Expected stats come as strings ("0.45") and are stored as numbers
    rounded to 2 decimals. Empty when the player has not played."""
    stats = stats or {}
    if not stats.get("minutes"):
        return {}
    out = {}
    for key in EXTRA_STATS:
        raw = stats.get(key)
        try:
            value = float(raw) if isinstance(raw, str) else raw
        except ValueError:
            continue
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not value:
            continue
        out[key] = round(value, 2) if isinstance(value, float) else value
    return out


def _provisional_maps(gw_fixtures):
    """Provisional bonus as ``({element: total}, {element: {fixture id: bonus}})``."""
    by_el, by_fx = {}, {}
    for fx in gw_fixtures:
        for el, v in provisional_bonus(fx).items():
            by_el[el] = by_el.get(el, 0) + v
            by_fx.setdefault(el, {})[fx["id"]] = v
    return by_el, by_fx


def _player_score(entry, bonus, bonus_fx):
    """The fields of a GW file player that come from the live feed."""
    stats = entry.get("stats", {})
    bonus_in = stats.get("bonus", 0) > 0
    return {
        "pts": stats.get("total_points", 0) + (0 if bonus_in else bonus),
        "min": stats.get("minutes", 0),
        "exp": _explain(entry, {} if bonus_in else bonus_fx),
        "st": _extra_stats(stats),
    }


def scores_changed(data, fixtures, live):
    """True when FPL's live feed no longer matches the players saved in GW file ``data``.

    FPL corrects stats (defensive contributions, BPS, bonus) after full time, when the number of
    finished fixtures no longer moves."""
    by_el, by_fx = _provisional_maps([fx for fx in fixtures if fx.get("event") == data["gw"]])
    for p in data.get("players") or []:
        el = p["el"]
        score = _player_score(live.get(el, {}), by_el.get(el, 0), by_fx.get(el, {}))
        if any(p.get(key) != value for key, value in score.items()):
            return True
    return False


def gw_file(gw, fixtures, live_rows, picks_by_manager, transfers_by_manager,
            elements, teams, live, *, updated_at=None, final=None):
    elements, teams = _by_id(elements), _by_id(teams)
    gw_fixtures = [fx for fx in fixtures if fx.get("event") == gw]  # drops postponed
    if final is None:
        final = bool(gw_fixtures) and all(fx.get("finished") for fx in gw_fixtures)

    fixture_entries = [_fixture_entry(fx) for fx in gw_fixtures]
    provisional_by_el, provisional_fx = _provisional_maps(gw_fixtures)

    squads, owners, captains, bench = {}, {}, {}, {}
    rows = {r.id: r for r in live_rows}
    needed = set()
    for mid in sorted(picks_by_manager):
        resp = picks_by_manager[mid]
        chip = resp.get("active_chip")
        picks = sorted(resp["picks"], key=lambda p: p["position"])
        moves = [t for t in transfers_by_manager.get(mid, []) if t.get("event") == gw]
        t_in = [t["element_in"] for t in moves]
        t_out = [t["element_out"] for t in moves]
        for p in picks:
            el = p["element"]
            owners.setdefault(el, []).append(mid)
            if p.get("is_captain"):
                captains.setdefault(el, []).append(mid)
            if p["position"] > 11 and chip != "bboost":
                bench.setdefault(el, []).append(mid)
        needed.update(p["element"] for p in picks)
        needed.update(t_out)
        needed.update(t_in)
        row = rows.get(mid)
        squads[str(mid)] = {
            "picks": [{"el": p["element"], "pos": p["position"], "mult": p["multiplier"],
                       "c": bool(p.get("is_captain")), "vc": bool(p.get("is_vice_captain"))}
                      for p in picks],
            "chip": chip,
            "hit": abs(resp.get("entry_history", {}).get("event_transfers_cost", 0)),
            "transfers": {"in": t_in, "out": t_out},
            "autosubs": [dict(a) for a in row.autosubs] if row else [],
        }

    players = []
    for el in sorted(needed):
        e = elements[el]
        score = _player_score(live.get(el, {}), provisional_by_el.get(el, 0),
                              provisional_fx.get(el, {}))
        players.append({
            "el": el, "name": e["web_name"], "team": e["team"], "pos": e["element_type"],
            "code": e["code"], "pts": score["pts"], "min": score["min"],
            "owners": owners.get(el, []), "captains": captains.get(el, []),
            "bench": bench.get(el, []),
            "exp": score["exp"],
            "st": score["st"],
        })

    team_ids = {fx["team_h"] for fx in gw_fixtures} | {fx["team_a"] for fx in gw_fixtures}
    team_ids |= {p["team"] for p in players}
    teams_out = {str(t): {"short": teams[t]["short_name"], "name": teams[t]["name"],
                          "code": teams[t]["code"]} for t in sorted(team_ids)}

    ranked = rank_live(live_rows)
    return {
        "schema_version": SCHEMA_VERSION,
        "gw": gw,
        "updated_at": updated_at or _bangkok_iso(),
        "final": final,
        "teams": teams_out,
        "fixtures": fixture_entries,
        "players": players,
        "squads": squads,
        "live": {
            "finished_fixtures": sum(1 for fx in gw_fixtures
                                     if fx.get("finished_provisional") or fx.get("finished")),
            "total_fixtures": len(gw_fixtures),
            "provisional": not final,
            "standings": [{"id": r.id, "raw": r.raw, "hit": r.hit, "net": r.net,
                           "captain_points": r.captain_points,
                           "tb": [r.cap_pts, r.vc_pts, r.goals]} for r in ranked],
        },
    }


# ---- orchestration ----------------------------------------------------------

def _is_final_file(path):
    try:
        existing = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return False
    return isinstance(existing, dict) and existing.get("final") is True


def export_all(root, *, meta, league, teams, season_fixtures, gw_files, finalized_gws):
    root = Path(root)
    data = root / "data"
    changed = []

    def put(path, obj):
        if write_if_changed(path, obj):
            changed.append(path)

    for n in sorted(gw_files):
        path = data / "gw" / f"{n}.json"
        if n in finalized_gws and _is_final_file(path):
            continue
        put(path, gw_files[n])
    put(data / "season" / "teams.json", teams)
    put(data / "season" / "fixtures.json", season_fixtures)
    put(data / "meta.json", meta)
    if write_league(root, meta, league):
        changed.append(data / "league.json")
    return changed


def gw_file_complete(data):
    """A gw file is complete when it has squads and every standings row carries ``tb``."""
    if not isinstance(data, dict) or "squads" not in data:
        return False
    standings = (data.get("live") or {}).get("standings") or []
    return all("tb" in row for row in standings)


def needs_breakdown(data):
    """A final GW file with a player not yet processed by ``add_breakdowns``.

    ``st`` marks a processed player: it is always added, while ``exp`` is left out when it does
    not add up, so such a player is not retried on every run."""
    return (isinstance(data, dict) and data.get("final") is True
            and any(isinstance(p, dict) and "st" not in p for p in data.get("players") or []))


def add_breakdowns(root, gws, live_of, *, limit=5):
    """Add the ``exp`` points breakdown and ``st`` extra stats to final GW files written before
    they existed.

    Only a player's missing ``exp`` and ``st`` are added; every other field stays as it is, so a
    frozen file is never otherwise rewritten. ``live_of(n)`` returns ``{element id: live
    element}`` for GW ``n``, or None to stop (for example after an API error). A player's breakdown is added only when its points add up to the
    stored ``pts`` (a final GW has no provisional bonus); otherwise that player keeps none and
    the dashboard shows the shorter fallback. At most ``limit`` GWs are fetched per call.
    Returns the GWs whose file changed.
    """
    gw_dir = Path(root) / "data" / "gw"
    done, attempts = [], 0
    for n in sorted(gws):
        if attempts >= limit:
            break
        path = gw_dir / f"{n}.json"
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not needs_breakdown(data):
            continue
        attempts += 1
        live = live_of(n)
        if live is None:
            break
        for p in data["players"]:
            if not isinstance(p, dict):
                continue
            entry = live.get(p.get("el"))
            if "exp" not in p:
                exp = _explain(entry, {})
                if sum(line[2] for item in exp for line in item["s"]) == p.get("pts"):
                    p["exp"] = exp
            if "st" not in p:
                p["st"] = _extra_stats((entry or {}).get("stats"))
        if write_if_changed(path, data):
            done.append(n)
    return done


def backfill_gw_files(root, gws, build_gw, *, limit=5):
    gw_dir = Path(root) / "data" / "gw"
    done, attempts = [], 0
    for n in sorted(gws):
        if attempts >= limit:
            break
        path = gw_dir / f"{n}.json"
        old_squads = 0
        if path.exists():
            try:
                existing = json.loads(path.read_text(encoding="utf-8"))
                if gw_file_complete(existing):
                    continue
                if isinstance(existing, dict):
                    old_squads = len(existing.get("squads") or {})
            except ValueError:
                pass
        attempts += 1
        new = build_gw(n)
        if len(new.get("squads") or {}) < old_squads:
            continue  # degraded result: keep what is on disk
        write_if_changed(path, new)
        done.append(n)
    return done
