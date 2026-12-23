"""LINE Flex card of the bot team: the XI on a pitch, the bench below. Pure, no I/O.

Input is a ``data/bot/{gw}.json`` document (fpl/botpicks.py). The ``/botpick`` command in
``worker/src/index.js`` draws the same card; both are tested against
``tests/golden/squad-card.json``, so change them together.
"""
from fpl import decide
from fpl import deadline as fpl_deadline
from fpl.i18n import Catalog

NAVY, PAGE, FG, MUTED = "#0B1F33", "#F4F5F7", "#111827", "#6B7280"
SUB, YELLOW = "#CBD5E1", "#FACC15"
PITCH, PITCH_LIGHT = "#0C6334", "#CDE8D6"
WHITE, BLACK = "#FFFFFF", "#111111"
# Flat club colours (background, text), not official kits. Unknown clubs are grey.
CLUBS = {
    "ARS": ("#EF0107", WHITE), "AVL": ("#670E36", WHITE), "BHA": ("#0057B8", WHITE),
    "BOU": ("#B50E12", WHITE), "BRE": ("#E30613", WHITE), "CHE": ("#034694", WHITE),
    "COV": ("#6CB4EE", BLACK), "CRY": ("#1B458F", WHITE), "EVE": ("#003399", WHITE),
    "FUL": (WHITE, BLACK), "HUL": ("#F5A12D", BLACK), "IPS": ("#3A64A3", WHITE),
    "LEE": (WHITE, "#1D428A"), "LIV": ("#C8102E", WHITE), "MCI": ("#6CABDD", BLACK),
    "MUN": ("#DA291C", WHITE), "NEW": ("#241F20", WHITE), "NFO": ("#DD0000", WHITE),
    "SUN": ("#EB172B", WHITE), "TOT": (WHITE, "#132257"),
}
NEUTRAL = (MUTED, WHITE)


def _text(text, size, color, **extra):
    return {"type": "text", "text": text, "size": size, "color": color, **extra}


def _small(text, color, **extra):
    return _text(text, "xxs", color, align="center", adjustMode="shrink-to-fit", **extra)


def _box(layout, contents, **extra):
    return {"type": "box", "layout": layout, "contents": contents, **extra}


def _deadline(raw, catalog):
    """Bangkok time: weekday, day, month and HH:MM, in the catalog's language."""
    t = decide.to_bangkok(fpl_deadline.parse_time(raw))
    return "%s %d %s %s" % (catalog.strings["deadline_weekdays"].split()[t.weekday()], t.day,
                            catalog.strings["deadline_months"].split()[t.month - 1],
                            t.strftime("%H:%M"))


def _opponents(team, doc):
    """"LEE (H)", "LEE (H), FUL (A)", or "-" for a club without a match."""
    out = []
    for f in doc["fixtures"]:
        if f["home"] == team:
            out.append("%s (H)" % doc["teams"][str(f["away"])]["short"])
        elif f["away"] == team:
            out.append("%s (A)" % doc["teams"][str(f["home"])]["short"])
    return ", ".join(out) or "-"


def _player(pick, players, doc, on_pitch):
    p = players[pick["el"]]
    club = doc["teams"][str(p["team"])]["short"]
    background, color = CLUBS.get(club, NEUTRAL)
    xp = "%.1f" % doc["bot"]["xp"][str(pick["el"])]
    chip = [_box("vertical", [_small(club, color, weight="bold")],
                 width="36px", height="26px", cornerRadius="7px", justifyContent="center",
                 backgroundColor=background, borderWidth="1px",
                 borderColor=WHITE if on_pitch else "#9CA3AF")]
    mark = ("C", YELLOW) if pick["c"] else ("V", SUB) if pick["vc"] else None
    if mark:
        chip.append(_box("vertical", [_small(mark[0], BLACK, weight="bold")],
                         position="absolute", offsetTop="0px", offsetEnd="0px", width="16px",
                         height="16px", cornerRadius="8px", justifyContent="center",
                         backgroundColor=mark[1]))
    return _box("vertical", [
        _box("vertical", chip, width="50px", paddingTop="4px", alignItems="center"),
        _small(p["name"], WHITE if on_pitch else FG, weight="bold"),
        _small(_opponents(p["team"], doc), PITCH_LIGHT if on_pitch else MUTED),
        _small(xp + " ×2" if pick["c"] else xp, YELLOW if on_pitch else FG, weight="bold"),
    ], flex=1, alignItems="center")


def message(doc, catalog: Catalog, base_url: str, note: bool = False) -> dict:
    """Flex message for one bot team. ``note`` adds "may still change before the deadline"."""
    s, bot, gw = catalog.strings, doc["bot"], doc["gw"]
    players = {p["el"]: p for p in doc["players"]}
    picks = doc["squads"]["0"]["picks"]
    starters = [p for p in picks if p["mult"] > 0]
    bench = [p for p in picks if p["mult"] == 0]
    captain = next(players[p["el"]]["name"] for p in picks if p["c"])
    pts = "%.1f" % bot["predicted"]
    deadline = _deadline(bot["deadline"], catalog)
    title = s["squad_title"].format(gw=gw)

    def line(row, on_pitch):
        return _box("horizontal", [_player(p, players, doc, on_pitch) for p in row])

    below = [_text(s["squad_bench"], "xxs", MUTED, weight="bold", align="center"),
             line(bench, False)]
    if note:
        below.append(_text(s["squad_note"], "xxs", MUTED, align="center", wrap=True, margin="md"))
    label = s["squad_button"]
    return {
        "type": "flex",
        "altText": s["squad_alt"].format(title=title, captain=captain, pts=pts, deadline=deadline),
        "contents": {
            "type": "bubble", "size": "giga",
            "header": _box("vertical", [
                _box("horizontal", [
                    _text(title, "md", WHITE, weight="bold", flex=1),
                    _text(s["squad_points"].format(pts=pts), "md", YELLOW, weight="bold", flex=0),
                ], alignItems="center"),
                _text("⏰ %s · %s · £%.1fm" % (deadline, bot["formation"], bot["cost"] / 10),
                      "xs", SUB, margin="xs"),
            ], backgroundColor=NAVY, paddingAll="12px"),
            "body": _box("vertical", [
                _box("vertical", [
                    line([p for p in starters if players[p["el"]]["pos"] == pos], True)
                    for pos in (1, 2, 3, 4)],
                    backgroundColor=PITCH, paddingAll="6px", paddingTop="8px",
                    paddingBottom="10px", spacing="md"),
                _box("vertical", below, backgroundColor=PAGE, paddingAll="6px", paddingTop="8px"),
            ], paddingAll="0px"),
            "footer": _box("vertical", [
                _box("vertical", [_text(label, "sm", WHITE, weight="bold", align="center")],
                     backgroundColor=NAVY, cornerRadius="8px", paddingAll="8px",
                     action={"type": "uri", "label": label,
                             "uri": "%s/?gw=%d&tab=bot&openExternalBrowser=1" % (
                                 base_url.rstrip("/"), gw)}),
            ], backgroundColor=PAGE, paddingAll="10px", paddingTop="4px"),
        },
    }
