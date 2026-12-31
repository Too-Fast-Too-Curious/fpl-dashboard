"""Year recap per manager, computed once from the published ``data/`` files. No network.

``python3 -m fpl.recap`` writes ``data/recap/2026.json``: GW1-GW18, the gameweeks of the 2026-27
season played in 2026. The file is frozen: later gameweeks never change it. Read by the web app
(``web/src/lib/recap.ts``). Points are what a squad really scored (multiplier and automatic
substitutions applied), except the captain points: before the multiplier, as on the dashboard.
"""
import json
from collections import Counter
from pathlib import Path

from fpl.export import write_if_changed
from fpl.squadcard import CLUBS
from fpl.stats import rank_gw, zone

YEAR, FIRST_GW, LAST_GW = 2026, 1, 18
BLANK_PTS = 1  # a starter with this many points or fewer is a blank
MAX_TITLES = 5
COMMON_TITLE = 3  # a title this many managers could draw is only used to fill up to MIN_TITLES
MIN_TITLES = 4
# A sale is worth a card when the player scored this much at once and the deal lost this much.
SOLD_PTS, SOLD_LOSS = 10, 7
FLOP_MIN = 6  # blanks by one player before we joke about it
ADDICT_MIN = 12  # weeks with the same captain
_REBUILD_CHIPS = ("wildcard", "freehit")  # the whole squad changes: not a transfer decision

# Titles for the league's most (or least) of something: (title, key, lowest wins).
_LEAGUE_TITLES = (
    ("free", "free", False), ("sponsor", "paid", False), ("armband", "missed", False),
    ("captain", "captain_points", False), ("bench", "bench_points", False),
    ("hits", "hits", False), ("record", "best_points", False), ("cold", "worst_points", True),
    ("blanks", "blanks", False), ("cards", "cards", False), ("bot", "bot_wins", True),
    ("trader", "transfers", False), ("rollercoaster", "swing", False), ("calm", "swing", True),
    ("undecided", "captains_used", False), ("floating", "even", False), ("prey", "preyed_on", False),
    ("regular", "paid_streak", False),
)


def _week(gw_file, mid):
    """One squad's gameweek: starters and bench as (player row, club short name, pick)."""
    players = {p["el"]: p for p in gw_file["players"]}
    rows = []
    for pick in gw_file["squads"][str(mid)]["picks"]:
        p = players[pick["el"]]
        rows.append((p, gw_file["teams"][str(p["team"])]["short"], pick))
    return rows


def _player(p, club):
    return {"name": p["name"], "club": club, "pts": p["pts"]}


def _card_count(p):
    return sum(line[1] for fx in p.get("exp") or [] for line in fx["s"]
               if line[0] in ("yellow_cards", "red_cards"))


def _sale(gw, gw_file, mid):
    """The gameweek's transfers with the points each player scored in it, or None."""
    squad = gw_file["squads"][str(mid)]
    if squad.get("chip") in _REBUILD_CHIPS:
        return None
    players = {p["el"]: p for p in gw_file["players"]}
    side = {k: [_player(players[el], gw_file["teams"][str(players[el]["team"])]["short"])
                for el in squad["transfers"][k] if el in players] for k in ("in", "out")}
    if not side["in"] or len(side["in"]) != len(side["out"]):
        return None
    side["out"].sort(key=lambda p: -p["pts"])
    loss = sum(p["pts"] for p in side["out"]) - sum(p["pts"] for p in side["in"])
    return {"gw": gw, "loss": loss, "out": side["out"], "in": side["in"]}


def _squad_stats(mid, gw_files):
    top, clubs, blanks, secret, picks = {}, Counter(), Counter(), Counter(), Counter()
    captain_club, armband, bench, sales = {}, [], [], []
    missed = cards = transfers = 0
    for gw, gw_file in gw_files.items():
        best = captain = 0
        benched = []
        for p, club, pick in _week(gw_file, mid):
            if pick["c"]:
                picks[p["name"]] += 1
                captain_club[p["name"]] = club
                captain = p["pts"]
                armband.append((p["pts"], gw))
            if not pick["mult"]:
                benched.append(_player(p, club))
                continue
            row = top.setdefault(p["el"], {"name": p["name"], "club": club, "weeks": 0, "pts": 0})
            row["club"] = club
            row["weeks"] += 1
            row["pts"] += p["pts"] * pick["mult"]
            clubs[club] += 1
            blanks[p["name"]] += p["pts"] <= BLANK_PTS
            cards += _card_count(p)
            best = max(best, p["pts"])
            if p["owners"] == [mid]:
                secret[p["name"]] += p["pts"] * pick["mult"]
        missed += max(0, best - captain)
        benched.sort(key=lambda p: -p["pts"])
        bench.append((sum(p["pts"] for p in benched), -gw, benched))
        if gw_file["squads"][str(mid)].get("chip") not in _REBUILD_CHIPS:
            transfers += len(gw_file["squads"][str(mid)]["transfers"]["in"])
        sale = _sale(gw, gw_file, mid)
        if sale:
            sales.append(sale)
    pts, gw, players = max(bench, key=lambda b: b[:2])
    haul = max(p for p, _ in armband)
    sold = max(sales, key=lambda s: s["loss"], default=None)
    if sold and (sold["loss"] < SOLD_LOSS or sold["out"][0]["pts"] < SOLD_PTS):
        sold = None
    named = lambda pair, key: {"name": pair[0], key: pair[1]}
    return {
        "top": sorted(top.values(), key=lambda r: -r["pts"])[:5],
        "captains": [{"name": n, "club": captain_club[n], "weeks": k}
                     for n, k in picks.most_common(5)],
        "captains_more": max(0, len(picks) - 5), "captains_used": len(picks),
        "captain_best": {"pts": haul, "gws": [g for p, g in armband if p == haul]},
        "missed": missed,
        "bench_points": sum(b[0] for b in bench),
        "bench_worst": {"gw": -gw, "pts": pts, "players": players[:4]},
        "sold": sold,
        "transfers": transfers,
        "blanks": sum(blanks.values()),
        "flop": named(blanks.most_common(1)[0], "weeks"),
        "club_picks": dict(clubs),
        "fan": {"club": clubs.most_common(1)[0][0], "picks": clubs.most_common(1)[0][1]},
        "secret": named(secret.most_common(1)[0], "pts") if secret else None,
        "cards": cards,
    }


def _bot_points(bot_file):
    pts = {p["el"]: p["pts"] for p in bot_file["players"]}
    return sum(pts[x["el"]] * x["mult"] for x in bot_file["squads"]["0"]["picks"])


def _streak(zones, first_gw, wanted="free"):
    best, run = {"weeks": 0, "from": 0, "to": 0}, 0
    for i, z in enumerate(zones):
        run = run + 1 if z == wanted else 0
        if run > best["weeks"]:
            best = {"weeks": run, "from": first_gw + i - run + 1, "to": first_gw + i}
    return best


def _results(manager, ranks, gws, bot):
    """Weekly results: ranks, coffee, records, head-to-heads and the bot."""
    mid, n = manager["id"], len(ranks[gws[0]])
    recs = {gw: manager["history"][str(gw)] for gw in gws}
    place = {gw: ranks[gw].index(mid) + 1 for gw in gws}
    zones = [zone(place[gw], n) for gw in gws]
    net = {gw: recs[gw]["net"] for gw in gws}
    best, worst = max(gws, key=net.get), min(gws, key=net.get)
    wins = {o: sum(place[gw] < ranks[gw].index(o) + 1 for gw in gws)
            for o in ranks[gws[0]] if o != mid}
    victim, rival = max(sorted(wins), key=wins.get), min(sorted(wins), key=wins.get)
    diffs = [net[gw] - pts for gw, pts in bot.items()]
    return {
        "id": mid, "team_name": manager["team_name"], "player_name": manager["player_name"],
        "points": recs[gws[-1]]["total"],
        "weeks": [{"gw": gw, "net": net[gw], "rank": place[gw], "zone": z}
                  for gw, z in zip(gws, zones)],
        "free": zones.count("free"), "even": zones.count("even"), "paid": zones.count("pay"),
        "firsts": sum(p == 1 for p in place.values()),
        "streak": _streak(zones, gws[0]), "paid_streak": _streak(zones, gws[0], "pay")["weeks"],
        "average": round(sum(net.values()) / len(gws), 1),
        "best_points": net[best], "best_gw": best, "worst_points": net[worst], "worst_gw": worst,
        "hits": sum(r["hit"] for r in recs.values()),
        "captain_points": sum((r.get("captain") or {}).get("points", 0) for r in recs.values()),
        "victim": {"id": victim, "wins": wins[victim]},
        "rival": {"id": rival, "wins": wins[rival]},
        "bot_wins": sum(d > 0 for d in diffs), "bot_draws": diffs.count(0),
        "bot_losses": sum(d < 0 for d in diffs), "bot_diff": sum(diffs),
    }


def _near_miss(row, by_id, ranks):
    """The gameweek that missed free coffee by the fewest points (0: lost on the tie-break)."""
    misses = []
    for i, w in enumerate(row["weeks"]):
        if w["zone"] != "free":
            third = by_id[ranks[w["gw"]][2]]["weeks"][i]["net"]
            misses.append((third - w["net"], w["gw"]))
    return dict(zip(("pts", "gw"), min(misses))) if misses else None


def _true_titles(row, rows):
    """Every title id that is true for the manager."""
    out = []
    for title, key, low in _LEAGUE_TITLES:
        values = [r[key] for r in rows]
        if row[key] == (min if low else max)(values) and len(set(values)) > 1:
            out.append(title)
    club, own = row["fan"]["club"], row["own_club"]
    checks = (
        ("cheater", bool(own) and own != club and row["own_picks"] == min(
            r["own_picks"] for r in rows if r["own_club"])),
        ("sold", bool(row["sold"])),
        ("loyal", own == club), ("addict", row["captains"][0]["weeks"] >= ADDICT_MIN),
        ("boss", row["rival"]["wins"] * 2 > len(row["weeks"])), ("bridesmaid", row["firsts"] == 0),
        ("tiebreak", bool(row["near"]) and row["near"]["pts"] == 0),
        ("almost", bool(row["near"]) and row["near"]["pts"] == 1),
        ("thrifty", row["hits"] == 0), ("flop", row["flop"]["weeks"] >= FLOP_MIN),
    )
    return out + [title for title, true in checks if true]


def _share_titles(rows):
    """Titles per manager id, rarest first, so that people do not all draw the same ones."""
    true = {r["id"]: _true_titles(r, rows) for r in rows}
    holders = Counter(t for titles in true.values() for t in titles)
    out = {}
    for mid, titles in true.items():
        ranked = sorted(titles, key=holders.get)
        rare = [t for t in ranked if holders[t] < COMMON_TITLE][:MAX_TITLES]
        out[mid] = rare if len(rare) >= MIN_TITLES else ranked[:MIN_TITLES]
    return out


def build(league, gw_files, bot_files, supported=None, *, year=YEAR):
    """The recap document. ``gw_files`` and ``bot_files`` map gw -> parsed file; all GWs final.
    ``supported`` maps manager id -> short name of the club they support."""
    gws = sorted(gw_files)
    open_gws = [gw for gw in gws if not gw_files[gw].get("final")]
    if open_gws:
        raise ValueError("gameweeks not final: %s" % open_gws)
    ranks = {gw: [r["id"] for r in rank_gw(league, gw)] for gw in gws}
    bot = {gw: _bot_points(f) for gw, f in sorted(bot_files.items()) if gw in gw_files}
    rows = [{**_results(m, ranks, gws, bot),
             **_squad_stats(m["id"], {gw: gw_files[gw] for gw in gws})}
            for m in league["managers"]]
    by_id = {r["id"]: r for r in rows}
    for r in rows:
        r["place"] = 1 + sum(o["points"] > r["points"] for o in rows)
        r["captain_place"] = 1 + sum(o["captain_points"] > r["captain_points"] for o in rows)
        r["missed_most"] = r["missed"] == max(o["missed"] for o in rows)
        r["near"] = _near_miss(r, by_id, ranks)
        r["own_club"] = (supported or {}).get(r["id"])
        r["own_picks"] = r.pop("club_picks").get(r["own_club"], 0)
        r["swing"] = r["best_points"] - r["worst_points"]
        r["preyed_on"] = sum(o["victim"]["id"] == r["id"] for o in rows)
    titles = _share_titles(rows)
    for r in rows:
        r["titles"] = titles[r["id"]]
    used = {p["club"] for r in rows
            for p in r["top"] + r["captains"] + r["bench_worst"]["players"]
            + (r["sold"]["out"] + r["sold"]["in"] if r["sold"] else [])}
    return {
        "schema_version": 1, "year": year, "first_gw": gws[0], "last_gw": gws[-1],
        "bot_first_gw": min(bot, default=0),
        "bot_simulated_to": max((gw for gw in bot if bot_files[gw]["bot"].get("simulated")),
                                default=0),
        "max_net": max(w["net"] for r in rows for w in r["weeks"]),
        "clubs": {c: list(CLUBS[c]) for c in sorted(used) if c in CLUBS},
        "managers": {str(r["id"]): r for r in rows},
    }


def _supported(doc):
    return {int(mid): v["club"] if isinstance(v, dict) else v
            for mid, v in doc["managers"].items()}


def main(root="."):
    data = Path(root) / "data"
    read = lambda path: json.loads(path.read_text(encoding="utf-8"))
    gws = range(FIRST_GW, LAST_GW + 1)
    doc = build(read(data / "league.json"),
                {gw: read(data / "gw" / ("%d.json" % gw)) for gw in gws},
                {gw: read(data / "bot" / ("%d.json" % gw)) for gw in gws
                 if (data / "bot" / ("%d.json" % gw)).exists()},
                _supported(read(data / "supporters.json")))
    changed = write_if_changed(data / "recap" / ("%d.json" % YEAR), doc)
    print("recap %d: %s" % (YEAR, "written" if changed else "unchanged"))


if __name__ == "__main__":
    main()
