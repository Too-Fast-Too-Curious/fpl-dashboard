"""Bot entry point (``python -m fpl``): fetch FPL data, export data/, send capped LINE pushes.

Order of a run: load state -> bootstrap + fixtures (early exit when nothing is
new) -> standings, histories, picks, live -> plan -> for each send: quota check,
push, advance state only on success (persisted at once) -> export -> exit 0.
Rules live in fpl/decide.py. Secrets come from the environment only and are
never printed. Standard library only.
"""
import json
import os
import traceback
from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path

from fpl import api as fpl_api
from fpl import banter, botpicks, decide, export, flex, i18n, squadcard, stats
from fpl import deadline as fpl_deadline
from fpl import line as fpl_line
from fpl import live as fpl_live
from fpl import mentions as fpl_mentions
from fpl.api import FplError
from fpl.line import LineError

DASHBOARD_URL = "https://too-fast-too-curious.github.io/fpl-dashboard"
BACKFILL_LIMIT = 5
# Final GW files given the points breakdown per run: one FPL request each, so a whole
# backlog of finished GWs is done in one run.
BREAKDOWN_LIMIT = 14
DEFAULT_GROUP_SIZE = 10
DEFAULT_MONTHLY_BUDGET = 200  # LINE free plan; override with MONTHLY_PUSH_BUDGET


def log(msg):
    print(msg, flush=True)


def _env_int(env, key, default):
    try:
        return int(env.get(key) or default)
    except (TypeError, ValueError):
        return default


def _read_dict(path):
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def _iso(now):
    return decide.to_bangkok(now).replace(microsecond=0).isoformat()


def _stabilize(new, old):
    """Keep the old ``updated_at`` when nothing else changed (no timestamp-only commits)."""
    if isinstance(old, dict) and "updated_at" in old:
        strip = lambda d: {k: v for k, v in d.items() if k != "updated_at"}
        if strip(new) == strip(old):
            new["updated_at"] = old["updated_at"]
    return new


def _deadlines(events):
    """{"<gw>": "<deadline_time as FPL gives it>"} for events with a usable deadline."""
    return {str(e["id"]): e["deadline_time"] for e in events
            if isinstance(e.get("id"), int)
            and fpl_deadline.parse_time(e.get("deadline_time")) is not None}


def _season(events):
    for e in events:
        raw = e.get("deadline_time")
        if isinstance(raw, str) and raw[:4].isdigit():
            y = int(raw[:4])
            return "%d-%02d" % (y, (y + 1) % 100)
    return None


# ---- data building ---------------------------------------------------------

def _build_league(api, entries, league_name, old_league):
    old = {m["id"]: m for m in (old_league or {}).get("managers", [])}
    managers = []
    for entry in entries:
        mid = entry["entry"]
        hist = api.history(mid)
        chips = {c["event"]: c["name"] for c in hist.get("chips", [])}
        history = {}
        old_hist = (old.get(mid) or {}).get("history") or {}
        for h in hist.get("current", []):
            gw = str(h["event"])
            rec = {"raw": h["points"], "hit": h["event_transfers_cost"],
                   "net": h["points"] - h["event_transfers_cost"],
                   "total": h["total_points"], "bench": h.get("points_on_bench", 0),
                   "transfers": h.get("event_transfers", 0), "chip": chips.get(h["event"])}
            for key in ("captain", "tb"):
                kept = (old_hist.get(gw) or {}).get(key)
                if kept is not None:
                    rec[key] = kept
            history[gw] = rec
        managers.append({"id": mid, "team_name": entry["entry_name"],
                         "player_name": entry["player_name"], "history": history})
    return {"schema_version": export.SCHEMA_VERSION, "league_name": league_name,
            "managers": managers}


def _apply_captains(league, gw_file):
    players = {p["el"]: p for p in gw_file.get("players", [])}
    gw = str(gw_file["gw"])
    for m in league["managers"]:
        squad = (gw_file.get("squads") or {}).get(str(m["id"]))
        rec = m["history"].get(gw)
        if not squad or rec is None:
            continue
        cap = next((p["el"] for p in squad["picks"] if p.get("c")), None)
        if cap is not None and cap in players:
            rec["captain"] = {"el": cap, "points": players[cap]["pts"]}


def _apply_tb(league, gw_file):
    """Copy the tie-break triple from the gw file's standings into league history."""
    gw = str(gw_file["gw"])
    tbs = {r["id"]: r["tb"] for r in (gw_file.get("live") or {}).get("standings", [])
           if "tb" in r}
    for m in league["managers"]:
        rec = m["history"].get(gw)
        if rec is not None and m["id"] in tbs:
            rec["tb"] = tbs[m["id"]]


def _apply_live_points(league, gw_file, confirmed):
    """Until FPL confirms a GW, take its raw/hit/net from the gw file's live standings.

    FPL's entry history lags the live element points during matches, so without this the
    league table showed fewer points than the squad view. ``total`` moves by the same
    difference. ``confirmed`` is the condition for sending the final (event ``finished`` and
    ``data_checked``): every fixture can be finished hours earlier, while FPL history still
    lacks the automatic substitutions. Once confirmed, FPL history is kept as is."""
    if confirmed:
        return
    gw = str(gw_file["gw"])
    rows = {r["id"]: r for r in (gw_file.get("live") or {}).get("standings", [])}
    for m in league["managers"]:
        rec = m["history"].get(gw)
        row = rows.get(m["id"])
        if rec is None or row is None:
            continue
        if isinstance(rec.get("total"), int):
            rec["total"] += row["net"] - rec["net"]
        rec["raw"], rec["hit"], rec["net"] = row["raw"], row["hit"], row["net"]


def _build_gw(api, n, fixtures_n, managers, elements, teams, transfers_of, now,
              skip_missing=False):
    live = {e["id"]: e for e in api.live(n).get("elements", [])}
    picks = {}
    for m in managers:
        try:
            picks[m["id"]] = api.picks(m["id"], n)
        except FplError:
            if not skip_missing:
                raise
            log("backfill GW%d: picks unavailable for one manager; skipped" % n)
    rows = [fpl_live.score_manager(mid, p, elements, fixtures_n, live)
            for mid, p in picks.items()]
    transfers = {mid: transfers_of(mid) for mid in picks}
    gw = export.gw_file(n, fixtures_n, rows, picks, transfers, elements, teams, live,
                        updated_at=_iso(now))
    return gw, rows


# ---- messages --------------------------------------------------------------

def _name(league):
    return {m["id"]: m["team_name"] for m in league["managers"]}


def _close_call(ranked):
    n = len(ranked)
    if n < 7:
        return None
    safe, pay = ranked[n - 4], ranked[n - 3]
    gap = safe["net"] - pay["net"]
    if gap <= 0:  # a tie has no "gap" to talk about
        return None
    return {"id": pay["id"], "team": pay["team"], "other": safe["team"], "gap": gap}


def _live_captain_ids(gw_file, elements, fixtures):
    """Managers whose captain's team has finished its fixtures (captain_fail is
    meaningless before that)."""
    ids = set()
    for mid, squad in (gw_file.get("squads") or {}).items():
        cap = next((p["el"] for p in squad["picks"] if p.get("c")), None)
        if cap in elements and fpl_live.is_done(elements[cap]["team"], fixtures):
            ids.add(int(mid))
    return ids


def _armband_fail(ranked, gw_file):
    """Lowest armband points (multiplier included, vice-captain when the captain did not play)
    from the gw file's standings, as in the live message; ties go to the better rank."""
    pts = {r["id"]: r["captain_points"]
           for r in ((gw_file or {}).get("live") or {}).get("standings", [])
           if "captain_points" in r}
    rows = [r for r in ranked if r["id"] in pts]
    if not rows:
        return None
    worst = min(rows, key=lambda r: pts[r["id"]])
    return {"id": worst["id"], "team": worst["team"], "pts": pts[worst["id"]]}


def _final_events(league, gw, names, ranked, gw_file=None):
    aw = stats.awards(league, gw)
    ev = {}
    fail = _armband_fail(ranked, gw_file)
    if fail:
        ev["captain_fail"] = fail
    elif aw["captain_fail"]:
        ev["captain_fail"] = {"id": aw["captain_fail"]["id"],
                              "team": names[aw["captain_fail"]["id"]],
                              "pts": aw["captain_fail"]["value"]}
    if aw["worst_hit"]:
        ev["worst_hit"] = {"id": aw["worst_hit"]["id"],
                           "team": names[aw["worst_hit"]["id"]],
                           "hit": aw["worst_hit"]["value"]}
    if aw["bench_hero"]:
        ev["bench_hero"] = {"id": aw["bench_hero"]["id"],
                            "team": names[aw["bench_hero"]["id"]],
                            "pts": aw["bench_hero"]["value"]}
    cc = _close_call(ranked)
    if cc:
        ev["close_call"] = cc
    best = None
    for m in league["managers"]:
        z, run = stats.streak(league, gw, m["id"])
        if z == "pay" and (best is None or run > best[1]):
            best = (m["id"], run)
    if best:
        ev["streak_pay"] = {"id": best[0], "team": names[best[0]], "n": best[1]}
    cups = stats.season_cups(league, gw)
    owed = [c for c in cups if c["balance"] < 0]
    if owed:
        worst = min(owed, key=lambda c: c["balance"])
        ev["cups_owed"] = {"team": names[worst["id"]], "n": -worst["balance"]}
    return ev


def _portrait_url(root, base_url, manager_id):
    """Published portrait of a manager for the LINE card, or "" when there is none."""
    name = "%d.jpg" % manager_id
    if not (Path(root) / "web" / "public" / "line" / name).is_file():
        return ""
    return "%s/line/%s" % (base_url.rstrip("/"), name)


def _final_message(plan, league, fixtures, catalog, state, base_url, notes=None, root=".",
                   gw_file=None):
    gw = plan["gw"]
    names = _name(league)
    ranked = [{"id": r["id"], "team": names[r["id"]], "net": r["net"], "raw": r["raw"]}
              for r in stats.rank_gw(league, gw)]
    events = _final_events(league, gw, names, ranked, gw_file)
    events.update(notes or {})
    seed = gw * 100 + decide.finished_count(fixtures)
    bp = banter.build_plan("final", gw, ranked, events, state.recent_template_ids,
                           seed, base_url, catalog)
    if ranked:
        bp.portrait = _portrait_url(root, base_url, ranked[0]["id"])
    return bp, banter.used_template_ids(bp)


def _deadline_message(plan, catalog, state, base_url, now):
    info = fpl_deadline.describe(plan["deadline"], now)
    bp = banter.build_deadline_plan(plan["gw"], info, state.recent_template_ids,
                                    plan["gw"] * 100, base_url, catalog)
    return bp, banter.used_template_ids(bp)


def _live_message(plan, rows, league, fixtures, catalog, state, base_url,
                  captain_ok=None):
    gw = plan["gw"]
    names = _name(league)
    ordered = fpl_live.rank_live(rows)
    ranked = [{"id": r.id, "team": names[r.id], "net": r.net, "raw": r.raw}
              for r in ordered]
    done = decide.finished_count(fixtures)
    events = {"progress": {"finished": done, "total": len(fixtures)}}
    eligible = [r for r in ordered if captain_ok is None or r.id in captain_ok]
    if eligible:
        cap = min(eligible, key=lambda r: (r.captain_points, -r.id))
        events["captain_fail"] = {"id": cap.id, "team": names[cap.id],
                                  "pts": cap.captain_points}
    if ordered:
        hits = [r for r in ordered if r.hit > 0]
        if hits:
            h = max(hits, key=lambda r: (r.hit, -r.id))
            events["worst_hit"] = {"id": h.id, "team": names[h.id], "hit": h.hit}
    cc = _close_call(ranked)
    if cc:
        events["close_call"] = cc
    bp = banter.build_plan("live", gw, ranked, events, state.recent_template_ids,
                           gw * 100 + done, base_url, catalog)
    return bp, banter.used_template_ids(bp)


# ---- state persistence -----------------------------------------------------

def _save_state(root, state, max_gw, now):
    path = Path(root) / "data" / "meta.json"
    old = _read_dict(path) or {}
    meta = export.build_meta(
        max_gw=old.get("max_gw", max_gw), last_notified_gw=state.last_notified_gw,
        last_live_gw=state.last_live_gw,
        last_live_finished_count=state.last_live_finished_count,
        bot=state.bot_dict(), files=old.get("files"), season=old.get("season"), now=now)
    export.write_if_changed(path, _stabilize(meta, old))


# ---- early exit ------------------------------------------------------------

def _has_squads(root, n):
    d = _read_dict(Path(root) / "data" / "gw" / ("%d.json" % n))
    return d if export.gw_file_complete(d) else None


def _nothing_new(root, gw, fixtures):
    root = Path(root)
    cur = _has_squads(root, gw)
    if cur is None or decide.any_in_progress(fixtures):
        return False
    gw_fixtures = [f for f in fixtures if f.get("event") == gw]
    final = bool(gw_fixtures) and all(f.get("finished") for f in gw_fixtures)
    if (cur.get("live") or {}).get("finished_fixtures") != decide.finished_count(gw_fixtures):
        return False
    if cur.get("final") is not final:
        return False
    if not all((root / "data" / name).exists() for name in
               ("meta.json", "league.json", "season/teams.json", "season/fixtures.json")):
        return False
    # A finished GW still missing the points breakdown keeps the run going until it is added.
    files = [_has_squads(root, n) for n in range(1, gw)]
    return all(files) and not any(export.needs_breakdown(f) for f in files)


def _scores_corrected(api, root, gw, fixtures):
    """FPL changed player scores after full time. A final GW file is frozen, so it is not checked;
    an API error only postpones the check to the next run."""
    cur = _has_squads(root, gw)
    if cur is None or cur.get("final"):
        return False
    try:
        live = {e["id"]: e for e in api.live(gw).get("elements", [])}
    except FplError as exc:
        log("Score correction check skipped (%s); will retry next run" % exc)
        return False
    return export.scores_changed(cur, fixtures, live)


# ---- LINE send ---------------------------------------------------------------

def _line_format(env):
    """BOT_LINE_FORMAT: card (default) or text. Unset, empty or unknown means card."""
    raw = (env.get("BOT_LINE_FORMAT") or "").strip().lower()
    if raw in ("card", "text"):
        return raw
    if raw:
        log("BOT_LINE_FORMAT has an unknown value; using card")
    return "card"


def _log_mention_coverage(root, user_ids):
    """Log which managers of the published league LINE_MENTIONS misses: team names only,
    never a LINE user id. Nothing is logged when tagging is off or there is no league yet."""
    managers = (_read_dict(root / "data" / "league.json") or {}).get("managers")
    if not user_ids or not managers:
        return
    missing = [banter.sanitize_name(m["team_name"]) for m in managers
               if m["id"] not in user_ids]
    log("LINE_MENTIONS: %d/%d managers mapped; missing: %s" % (
        len(managers) - len(missing), len(managers), ", ".join(missing) or "none"))


def _send(line, token, target, bp, catalog, fmt, user_ids=None, card=None):
    """Push one update. After an HTTP 400 it is retried without the @mentions (if any),
    then without the card (if any), so a send is never more than 3 requests.
    ``card`` is an extra message in the same push (the bot team in the reminder)."""
    extra = [card] if card else []
    attempts = [("", flex.messages(bp, catalog, fmt, user_ids) + extra)]
    plain = flex.messages(bp, catalog, fmt) + extra
    if plain != attempts[0][1]:
        attempts.append(("LINE rejected the mentions (HTTP 400); retrying without them", plain))
    if len(plain) > 1:
        attempts.append(("LINE rejected the card (HTTP 400); retrying as text only",
                         flex.messages(bp, catalog, "text")))
    for i, (why, msgs) in enumerate(attempts):
        if why:
            log(why)
        try:
            line.push(token, target, msgs)
            return
        except LineError as exc:
            if i == len(attempts) - 1 or getattr(exc, "status", None) != 400:
                raise


# ---- bot team --------------------------------------------------------------

def _bot_team(root, api, bootstrap, all_fixtures, gw, fixtures, now, clock):
    """Save the bot's own team and its points. An extra: a failure never stops the run."""
    try:
        elements = {e["id"]: e for e in bootstrap["elements"]}
        teams = {t["id"]: t for t in bootstrap["teams"]}
        if botpicks.add_points(root, api, gw, fixtures, elements, teams, _iso(now)):
            log("Updated the bot team's points for GW%d" % gw)
        picked = botpicks.refresh(root, api, bootstrap, all_fixtures, clock, _iso(now), log)
        if picked:
            used = "with" if botpicks.read(root, picked)["bot"]["odds"] else "without"
            log("Saved the bot team for GW%d (%s bookmaker odds)" % (picked, used))
        botpicks.write_index(root)
    except Exception as exc:  # type only: no message, like main()
        log("Bot team skipped (%s)" % type(exc).__name__)


def _squad_card(env, fmt, root, plan, catalog, base_url):
    """The bot team's card for the deadline reminder, or None. An extra: without it (turned
    off, no team, other deadline, any error) the reminder is sent as text only."""
    if fmt == "text" or (env.get("BOT_SQUAD_CARD") or "").strip().lower() == "off":
        return None
    try:
        doc = botpicks.read(root, plan["gw"])
        if doc is None or fpl_deadline.parse_time(doc["bot"]["deadline"]) != plan["deadline"]:
            log("No bot team for GW%d; reminder without the squad card" % plan["gw"])
            return None
        return squadcard.message(doc, catalog, base_url, note=True)
    except Exception as exc:  # type only: no message, like main()
        log("Squad card skipped (%s)" % type(exc).__name__)
        return None


# ---- main ------------------------------------------------------------------

def _utc_now():
    return datetime.now(timezone.utc)


def main(env=os.environ, api=fpl_api, line=fpl_line, root=Path("."), now=None,
         clock=None):
    # clock() is read right before each scheduled push; a fixed `now` pins it for tests.
    sent = []
    if clock is None:
        clock = (lambda: now) if now else _utc_now
    try:
        _run(env, api, line, Path(root), now or _utc_now(), clock, sent)
    except FplError as exc:
        if sent:
            log("FPL API failure; %d push(es) already sent (state saved), "
                "the rest of the run was skipped: %s" % (len(sent), exc))
        else:
            log("FPL API failure; nothing sent, nothing written: %s" % exc)
    except Exception as exc:  # never fail the workflow; no message, no locals
        frames = ["%s:%d in %s" % (os.path.basename(f.filename), f.lineno, f.name)
                  for f in traceback.extract_tb(exc.__traceback__)]
        log("Unexpected %s; run aborted. frames: %s" % (type(exc).__name__,
                                                       " <- ".join(reversed(frames))))
        log("::error title=fpl-bot::%s" % type(exc).__name__)
    return 0


def _run(env, api, line, root, now, clock, sent):
    dry = env.get("DRY_RUN") == "1"
    league_id = env.get("FPL_LEAGUE_ID")
    token = env.get("LINE_CHANNEL_ACCESS_TOKEN")
    target = env.get("LINE_TARGET_ID")
    if not league_id:
        log("FPL_LEAGUE_ID is not set; nothing to do")
        return
    catalog = i18n.load(env.get("BOT_LOCALE", "th"))
    fmt = _line_format(env)
    user_ids, mentions_ok = fpl_mentions.load(env.get("LINE_MENTIONS"))
    if not mentions_ok:  # never print the value: LINE user ids are personal data
        log("LINE_MENTIONS has invalid entries; those people are not tagged")
    _log_mention_coverage(root, user_ids)
    state = decide.roll_month(decide.load_state(root), now)

    bootstrap = api.bootstrap()
    events = bootstrap.get("events", [])
    current = next((e for e in events if e.get("is_current")), None)
    if current is None:
        log("No current gameweek; nothing to do")
        return
    gw = current["id"]
    latest_final = max((e["id"] for e in events
                        if e.get("finished") and e.get("data_checked")), default=0)
    if state.fresh:  # no state at all: start from now, no backlog (design 7.3)
        state = replace(state, last_notified_gw=latest_final,
                        last_deadline_gw=decide.passed_deadline_gw(events, now))
    fixtures = api.fixtures(gw)
    force = (env.get("BOT_SEND") or "").strip().lower()
    force_send = force in ("live", "final", "deadline")
    if force_send:
        plans = decide.forced_plans(force, current, fixtures, latest_final, events, now)
    else:
        plans = decide.plan_sends(state, events, current, fixtures, now)
    log("gw=%d finished=%d/%d last_notified=%d plans=%s" % (
        gw, decide.finished_count(fixtures), len(fixtures), state.last_notified_gw,
        [(p["kind"], p["gw"]) for p in plans]))
    # The calendar is fetched once, before the early exit: kickoffs move and the
    # schedule gate reads them, so a changed calendar alone makes the run proceed.
    season = _season(events)
    all_fixtures = api.all_fixtures()
    season_fixtures = {"schema_version": export.SCHEMA_VERSION, "season": season,
                       "fixtures": [
                           {"id": f["id"], "gw": f["event"], "ko": f.get("kickoff_time"),
                            "home": f["team_h"], "away": f["team_a"],
                            "fdr_home": f.get("team_h_difficulty"),
                            "fdr_away": f.get("team_a_difficulty")}
                           for f in all_fixtures if f.get("event") is not None],
                       # FPL transfer deadlines by GW, for the gate's reminder window.
                       "deadlines": _deadlines(events)}
    sf_path = root / "data" / "season" / "fixtures.json"
    calendar_changed = _read_dict(sf_path) != season_fixtures
    if (not dry and not plans and not calendar_changed
            and _nothing_new(root, gw, fixtures)
            and not _scores_corrected(api, root, gw, fixtures)):
        log("Nothing new; exiting early")
        _bot_team(root, api, bootstrap, all_fixtures, gw, fixtures, now, clock)
        return

    standings = api.standings(league_id)
    entries = standings["standings"]["results"]
    elements = {e["id"]: e for e in bootstrap["elements"]}
    teams = {t["id"]: t for t in bootstrap["teams"]}
    old_league = _read_dict(root / "data" / "league.json")
    league = _build_league(api, entries, standings["league"]["name"], old_league)

    transfer_cache = {}

    def transfers_of(mid):
        if mid not in transfer_cache:
            transfer_cache[mid] = api.transfers(mid)
        return transfer_cache[mid]

    gw_path = root / "data" / "gw" / ("%d.json" % gw)
    cur_file, live_rows = _build_gw(api, gw, fixtures, league["managers"], elements,
                                    teams, transfers_of, now)
    _stabilize(cur_file, _read_dict(gw_path))
    _apply_captains(league, cur_file)
    _apply_tb(league, cur_file)
    _apply_live_points(league, cur_file,
                       confirmed=bool(current.get("finished") and current.get("data_checked")))

    base_url = env.get("DASHBOARD_URL") or DASHBOARD_URL
    fixtures_cache = {gw: fixtures}
    can_send = bool(token and target) and not dry
    group_size = _env_int(env, "LINE_GROUP_SIZE", DEFAULT_GROUP_SIZE)
    budget = _env_int(env, "MONTHLY_PUSH_BUDGET", DEFAULT_MONTHLY_BUDGET)

    last_final = max((i for i, p in enumerate(plans) if p["kind"] == "final"), default=-1)
    live_planned = any(p["kind"] == "live" for p in plans)
    # A reminder is planned between the last final and the live and takes a push too.
    after_final = 2 + any(p["kind"] == "deadline" for p in plans)
    remaining = max(0, len(decide.pending_finals(state, events)) - decide.MAX_FINALS_PER_RUN)
    captain_ok = _live_captain_ids(cur_file, elements, fixtures)
    pushed_members = 0
    # The reminder shows the bot team, so pick it with the latest data before sending.
    bot_team_saved = not dry and any(p["kind"] == "deadline" for p in plans)
    if bot_team_saved:
        _bot_team(root, api, bootstrap, all_fixtures, gw, fixtures, now, clock)

    for i, plan in enumerate(plans):
        quota = card = None
        if can_send:
            try:
                quota = line.read_quota(token, target)
            except LineError as exc:  # status only, safe by contract
                log("LINE quota endpoints unavailable (%s); using local budget" % exc)
                quota = line.Quota(limit=None, used=None, members=group_size)
        local_used = state.pushes_this_month * quota.members if quota else 0
        notes = {}
        if plan["kind"] == "final":
            if i == last_final:
                if remaining:
                    notes["finals_remaining"] = {"n": remaining}
                if quota and live_planned and not decide.allow_push(
                        line, quota, local_used, budget,
                        used_extra=pushed_members + after_final * quota.members,
                        local_extra=after_final * quota.members):
                    notes["live_skipped_quota"] = True
            nd = fpl_deadline.next_gw_deadline(events, plan["gw"] + 1, clock())
            if nd:
                notes["next_deadline"] = nd
            if plan["gw"] not in fixtures_cache:
                fixtures_cache[plan["gw"]] = api.fixtures(plan["gw"])
            plan_file = cur_file if plan["gw"] == gw else _read_dict(
                root / "data" / "gw" / ("%d.json" % plan["gw"]))
            bp, ids = _final_message(plan, league, fixtures_cache[plan["gw"]],
                                     catalog, state, base_url, notes, root, plan_file)
        elif plan["kind"] == "deadline":
            bp, ids = _deadline_message(plan, catalog, state, base_url, clock())
            card = _squad_card(env, fmt, root, plan, catalog, base_url)
        else:
            bp, ids = _live_message(plan, live_rows, league, fixtures, catalog,
                                      state, base_url, captain_ok)
        text = banter.render(bp, catalog)
        if not can_send:
            why = "DRY_RUN" if dry else "no LINE credentials"
            msgs = flex.messages(bp, catalog, fmt)
            if len(msgs) > 1:
                shown = "%s\naltText: %s\ncard bytes: %d" % (
                    msgs[0]["text"], msgs[1]["altText"],
                    len(json.dumps(msgs[1]["contents"], ensure_ascii=False,
                                   separators=(",", ":")).encode("utf-8")))
            else:
                shown = text
            log("[%s] would send %s for GW%d:\n%s" % (why, plan["kind"], plan["gw"], shown))
            if card:
                log("with the squad card: %s" % card["altText"])
            if user_ids:
                first = flex.messages(bp, catalog, fmt, user_ids)[0]
                log("people tagged: %d" % len(first.get("substitution", {})))
            continue
        # A live or a reminder leaves room for one final (finals always win).
        reserve = quota.members if plan["kind"] != "final" else 0
        if not decide.allow_push(line, quota, local_used, budget,
                                 used_extra=pushed_members + reserve, local_extra=reserve):
            log("Quota tight; skipping %s for GW%d" % (plan["kind"], plan["gw"]))
            if plan["kind"] == "final":
                break  # keep finals in order; retry on the next run
            continue
        if plan["kind"] == "deadline" and clock() >= plan["deadline"]:
            log("Deadline for GW%d has passed; not sending the reminder" % plan["gw"])
            continue
        if not force_send and decide.is_quiet(clock()):
            log("Quiet hours began during the run; not sending %s for GW%d"
                % (plan["kind"], plan["gw"]))
            break
        try:
            _send(line, token, target, bp, catalog, fmt, user_ids, card)
        except LineError as exc:
            log("LINE push failed (%s); state not advanced" % exc)
            break
        pushed_members += quota.members
        sent.append(plan["kind"])
        state = decide.record_push(state, plan, now, ids)
        log("Sent %s for GW%d" % (plan["kind"], plan["gw"]))
        _save_state(root, state, gw, now)

    if dry:
        log("DRY_RUN: nothing written")
        return

    # ---- export ----
    gw_files = {gw: cur_file}
    old_meta = _read_dict(root / "data" / "meta.json") or {}
    files = dict(old_meta.get("files") or {})
    files_gw = dict(files.get("gw") or {})
    stamp = _iso(now)

    built = []

    def build_old(n):
        fx = api.fixtures(n)
        out = _build_gw(api, n, fx, league["managers"], elements, teams,
                        transfers_of, now, skip_missing=True)[0]
        # Managers who joined later have no history for GW n and no picks to fetch.
        expected = sum(1 for m in league["managers"] if str(n) in m["history"])
        if len(out["squads"]) < expected:
            raise FplError("GW%d: picks missing for %d manager(s); retry next run"
                           % (n, expected - len(out["squads"])))
        built.append(n)
        return out

    try:
        export.backfill_gw_files(root, range(1, gw), build_old, limit=BACKFILL_LIMIT)
    except FplError as exc:
        log("Backfill stopped early (%s); will retry next run" % exc)
    # GWs written before a stop still count; a refused (degraded) rewrite does not.
    filled = [n for n in built if _has_squads(root, n)]
    for n in filled:
        files_gw[str(n)] = stamp
        filled_file = _read_dict(root / "data" / "gw" / ("%d.json" % n))
        _apply_captains(league, filled_file)
        _apply_tb(league, filled_file)
    if filled:
        log("Backfilled GWs: %s" % filled)
    def live_of(n):
        try:
            return {e["id"]: e for e in api.live(n).get("elements", [])}
        except FplError as exc:
            log("Points breakdown backfill stopped early (%s); will retry next run" % exc)
            return None

    explained = export.add_breakdowns(root, range(1, gw), live_of, limit=BREAKDOWN_LIMIT)
    for n in explained:
        files_gw[str(n)] = stamp
    if explained:
        log("Added points breakdowns to GWs: %s" % explained)

    teams_out = {"schema_version": export.SCHEMA_VERSION, "season": season,
                 "teams": [{"id": t["id"], "short": t["short_name"], "name": t["name"],
                            "code": t["code"]} for t in bootstrap["teams"]]}
    def changed(path, obj):
        return _read_dict(path) != obj

    data = root / "data"
    league_doc = export.league_json(
        {"max_gw": gw, "last_notified_gw": state.last_notified_gw,
         "last_live_gw": state.last_live_gw,
         "last_live_finished_count": state.last_live_finished_count}, league)
    if changed(data / "league.json", league_doc):
        files["league"] = stamp
    if changed(data / "season" / "teams.json", teams_out):
        files["season_teams"] = stamp
    if changed(sf_path, season_fixtures):
        files["season_fixtures"] = stamp
    if changed(gw_path, cur_file):
        files_gw[str(gw)] = stamp
    files["gw"] = files_gw

    meta = export.build_meta(
        max_gw=gw, last_notified_gw=state.last_notified_gw, last_live_gw=state.last_live_gw,
        last_live_finished_count=state.last_live_finished_count, bot=state.bot_dict(),
        files=files, season=season, now=now)
    _stabilize(meta, old_meta)
    finalized = {n for n, f in gw_files.items() if f["final"]}
    paths = export.export_all(root, meta=meta, league=league, teams=teams_out,
                              season_fixtures=season_fixtures, gw_files=gw_files,
                              finalized_gws=finalized)
    log("Exported %d changed file(s)" % len(paths))
    if not bot_team_saved:
        _bot_team(root, api, bootstrap, all_fixtures, gw, fixtures, now, clock)

