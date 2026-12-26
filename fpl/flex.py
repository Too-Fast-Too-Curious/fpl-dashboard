"""LINE Flex card (design C, light skin) built from a MessagePlan. Pure, no I/O.

Every visible string comes from the locale Catalog, a team name or number in the
plan. Team names are only placed in ``text`` nodes; the only ``uri`` is plan.link and
the only image is plan.portrait.
Layout and colours follow the dashboard tokens (web/src/styles.css, light skin).
Limits (LINE Messaging API): bubble <= 30 KB, altText <= 1,500 chars.
"""
from collections import ChainMap

from fpl import banter, mentions
from fpl.i18n import Catalog

ALT_MAX = 1500

NAVY, PAGE, CARD, BORDER = "#0B1F33", "#F4F5F7", "#FFFFFF", "#E5E7EB"
FG, MUTED, SUB = "#111827", "#6B7280", "#CBD5E1"
YELLOW, LIVE_RED, NOTE_BG = "#FACC15", "#DC2626", "#FEF7DA"
HERO_BG, HERO_FG = "#0C6334", "#111111"  # the portraits in web/public/line fade into HERO_BG
PORTRAIT_SIZE = "140px"
ZONES = {  # zone -> (label colour, rule colour, rank block colour)
    "free": ("#15803D", "#A6D8BA", "#16A34A"),
    "even": ("#4B5563", "#D5D8DE", "#9CA3AF"),
    "pay": ("#B91C1C", "#ECADAE", "#DC2626"),
}
_HEADINGS = {
    "str:final_top_heading": "top", "str:live_top_heading": "top",
    "str:final_middle_heading": "mid",
    "str:final_bottom_heading": "bottom", "str:live_bottom_heading": "bottom",
}
_ROWS = ("str:row", "str:row_live")
# Small notes under the rows (card body) and after the summary (altText), in this order.
NOTE_KEYS = ("cups_owed", "finals_remaining", "live_skipped_quota", "next_deadline")


def _s(catalog, key, **slots):
    return catalog.strings[key].format_map(ChainMap(slots, catalog.strings))


def _text(text, size, color, weight=None, **extra):
    node = {"type": "text", "text": text, "wrap": False, "size": size}
    if weight:
        node["weight"] = weight
    node.update(extra)
    node["color"] = color
    return node


def _split(plan):
    """Return (top, mid, bottom) lists of (rank, team, net) and the other slots."""
    groups = {"top": [], "mid": [], "bottom": []}
    cur = "top"
    other = {}
    for _, tid, slots in plan.lines:
        if tid in _HEADINGS:
            cur = _HEADINGS[tid]
        elif tid in _ROWS:
            groups[cur].append((slots["rank"], slots["team"], slots["net"]))
        elif tid in ("str:cups_owed", "str:finals_remaining", "str:live_skipped_quota",
                     "str:next_deadline"):
            other[tid[4:]] = slots
    return groups["top"], groups["mid"], groups["bottom"], other


def _header(plan, catalog):
    title = [_text(_s(catalog, "flex_title"), "lg", "#FFFFFF", "bold",
                   style="italic", flex=1)]
    if plan.kind == "live":
        title.append({
            "type": "box", "layout": "horizontal", "flex": 0,
            "backgroundColor": YELLOW, "cornerRadius": "3px",
            "paddingTop": "1px", "paddingBottom": "1px",
            "paddingStart": "6px", "paddingEnd": "6px", "spacing": "xs",
            "alignItems": "center",
            "contents": [
                {"type": "box", "layout": "vertical", "width": "6px", "height": "6px",
                 "cornerRadius": "3px", "backgroundColor": LIVE_RED, "flex": 0,
                 "contents": []},
                _text(_s(catalog, "flex_tag_live"), "xxs", HERO_FG, "bold",
                      style="italic", flex=0)]})
        finished, total = plan.progress
        sub = _s(catalog, "flex_sub_live", finished=finished, total=total)
    else:
        sub = _s(catalog, "flex_sub_final")
    return {
        "type": "box", "layout": "vertical", "backgroundColor": NAVY,
        "paddingAll": "12px",
        "contents": [
            {"type": "box", "layout": "horizontal", "alignItems": "center",
             "contents": title},
            {"type": "text", "wrap": False, "margin": "sm", "color": "#FFFFFF",
             "contents": [
                 {"type": "span", "text": _s(catalog, "flex_gw"), "size": "md",
                  "weight": "bold"},
                 {"type": "span", "text": str(plan.gw), "size": "xxl", "weight": "bold"},
                 {"type": "span", "text": sub, "size": "xs", "color": SUB}]}]}


def _footer(plan, catalog):
    label = _s(catalog, "flex_button")
    return {
        "type": "box", "layout": "vertical", "backgroundColor": PAGE,
        "paddingAll": "12px", "paddingTop": "0px",
        "contents": [{
            "type": "box", "layout": "vertical", "backgroundColor": NAVY,
            "cornerRadius": "8px", "paddingAll": "10px",
            "action": {"type": "uri", "label": label, "uri": plan.link},
            "contents": [_text(label, "sm", "#FFFFFF", "bold", align="center")]}]}


def _hero(plan, catalog, row):
    """Rank-1 block, like the dashboard's "Top of the week". With a portrait the block has a
    fixed height, the picture fills its right side and the name may wrap to two lines."""
    _, team, net = row
    name = _text(team.upper(), "lg", "#FFFFFF", "bold", style="italic", margin="sm")
    hero = {
        "type": "box", "layout": "vertical", "backgroundColor": HERO_BG,
        "cornerRadius": "14px", "paddingAll": "12px", "spacing": "xs",
        "contents": [
            {"type": "box", "layout": "horizontal", "contents": [
                {"type": "box", "layout": "vertical", "flex": 0,
                 "backgroundColor": YELLOW, "paddingStart": "6px", "paddingEnd": "6px",
                 "paddingTop": "1px", "paddingBottom": "1px",
                 "contents": [_text(_s(catalog, "flex_hero_tag", gw=plan.gw), "xxs",
                                    HERO_FG, "bold", style="italic", flex=0)]},
                {"type": "filler"}]},
            name,
            {"type": "text", "wrap": False, "color": "#FFFFFF", "contents": [
                {"type": "span", "text": str(net), "size": "xxl", "weight": "bold"},
                {"type": "span", "text": _s(catalog, "flex_pts"), "size": "xs",
                 "weight": "bold"}]}]}
    if plan.portrait:
        longest = max(map(len, team.split()), default=0)  # a smaller size keeps words whole
        name.update(wrap=True, maxLines=2,
                    size="lg" if longest <= 8 else "md" if longest <= 11 else "sm")
        hero.update(height=PORTRAIT_SIZE, paddingEnd="96px", justifyContent="center")
        # First, so the text is drawn over the faded left edge of the picture.
        hero["contents"].insert(0, {
            "type": "box", "layout": "vertical", "position": "absolute",
            "offsetTop": "0px", "offsetEnd": "0px",
            "width": PORTRAIT_SIZE, "height": PORTRAIT_SIZE,
            "contents": [{"type": "image", "url": plan.portrait, "size": "full",
                          "aspectRatio": "1:1", "aspectMode": "cover"}]})
    return hero


def _zone_header(catalog, zone):
    label, rule, _ = ZONES[zone]
    return {
        "type": "box", "layout": "horizontal", "alignItems": "center",
        "spacing": "sm", "margin": "lg",
        "contents": [
            _text(_s(catalog, "zone_" + zone), "sm", label, "bold", flex=0),
            _text(_s(catalog, "flex_zone_%s_sub" % zone), "xxs", label, "bold", flex=0),
            {"type": "box", "layout": "vertical", "height": "2px", "flex": 1,
             "backgroundColor": rule, "contents": []}]}


def _row(zone, row):
    rank, team, net = row
    return {
        "type": "box", "layout": "horizontal", "alignItems": "center",
        "spacing": "md", "margin": "sm", "backgroundColor": CARD,
        "borderWidth": "1px", "borderColor": BORDER, "cornerRadius": "8px",
        "paddingAll": "4px", "paddingEnd": "6px",
        "contents": [
            {"type": "box", "layout": "vertical", "width": "26px", "height": "30px",
             "flex": 0, "cornerRadius": "6px", "backgroundColor": ZONES[zone][2],
             "justifyContent": "center",
             "contents": [_text(str(rank), "md", "#FFFFFF", "bold", style="italic",
                                align="center")]},
            _text(team, "sm", FG, "bold", flex=1),
            {"type": "box", "layout": "vertical", "width": "40px", "flex": 0,
             "cornerRadius": "4px", "backgroundColor": NAVY,
             "paddingTop": "3px", "paddingBottom": "3px",
             "contents": [_text(str(net), "md", "#FFFFFF", "bold", align="center")]}]}


def _mid(catalog, rows):
    line = _s(catalog, "flex_alt_sep").join(
        _s(catalog, "flex_alt_item", team=t, net=n) for _, t, n in rows)
    return {
        "type": "box", "layout": "vertical", "margin": "sm", "backgroundColor": CARD,
        "borderWidth": "1px", "borderColor": BORDER, "cornerRadius": "8px",
        "paddingAll": "8px",
        "contents": [{"type": "text", "text": line, "wrap": True, "size": "xs",
                      "color": FG}]}


def _live_note(plan, catalog):
    return {
        "type": "box", "layout": "horizontal", "margin": "md",
        "backgroundColor": NOTE_BG, "cornerRadius": "4px",
        "contents": [
            {"type": "box", "layout": "vertical", "width": "4px", "flex": 0,
             "backgroundColor": YELLOW, "contents": []},
            {"type": "box", "layout": "vertical", "paddingAll": "8px", "flex": 1,
             "contents": [{"type": "text", "wrap": True, "size": "xs", "color": FG,
                           "text": _s(catalog, "flex_live_note",
                                      finished=plan.progress[0])}]}]}


def _small(text):
    return {"type": "text", "text": text, "wrap": True, "size": "xxs",
            "color": MUTED, "margin": "lg"}


def _body(plan, catalog):
    top, mid, bottom, other = _split(plan)
    body = []
    if plan.kind == "live":
        body.append(_live_note(plan, catalog))
    elif top:
        body.append(_hero(plan, catalog, top[0]))
    if top:
        body.append(_zone_header(catalog, "free"))
        body += [_row("free", r) for r in top]
    if mid:
        body += [_zone_header(catalog, "even"), _mid(catalog, mid)]
    if bottom:
        body.append(_zone_header(catalog, "pay"))
        body += [_row("pay", r) for r in bottom]
    for key in NOTE_KEYS:
        if key in other:
            body.append(_small(_s(catalog, key, **other[key])))
    return {"type": "box", "layout": "vertical", "backgroundColor": PAGE,
            "paddingAll": "12px", "contents": body}


def render_card(plan, catalog: Catalog) -> dict:
    """The compact `kilo` bubble for a plan (final or live)."""
    return {"type": "bubble", "size": "kilo", "header": _header(plan, catalog),
            "footer": _footer(plan, catalog), "body": _body(plan, catalog)}


def render_alt(plan, catalog: Catalog) -> str:
    """Notification / chat-list text for the card, <= 1,500 characters.

    Readers without Flex see only this: summary, then cups owed, the notes that
    apply and the dashboard link. The summary is trimmed first, never the link.
    """
    top, _, bottom, other = _split(plan)
    sep = _s(catalog, "flex_alt_sep")

    def item(r):
        return _s(catalog, "flex_alt_item", team=r[1], net=r[2])

    slots = {"gw": plan.gw, "finished": plan.progress[0], "total": plan.progress[1],
             "top": sep.join(item(r) for r in top[:3]),
             "bottom": item(bottom[-1]) if bottom else ""}
    summary = _s(catalog, "flex_alt_" + plan.kind, **slots)
    link = _s(catalog, "link_" + plan.kind, url=plan.link)
    extras = [_s(catalog, k, **other[k])
              for k in NOTE_KEYS if k in other]
    while extras and len("\n".join(extras + [link])) > ALT_MAX:
        extras.pop()  # least important note first
    tail = "\n".join(extras + [link])
    room = ALT_MAX - len(tail) - 1
    if room <= 0:
        return tail[-ALT_MAX:]
    return "\n".join([summary[:room], tail])


def messages(plan, catalog: Catalog, fmt: str = "card", user_ids=None) -> list:
    """Message objects for one push: [text] or [text, flex] (default).

    ``user_ids`` (manager id -> LINE user id) tags people in the banter lines."""
    user_ids = user_ids or {}
    full = banter.render(plan, catalog, tag=True)
    top, mid, bottom, _ = _split(plan)
    if fmt == "text" or not (top or mid or bottom):  # nothing to show in a card
        return [mentions.text_message(full, user_ids)]
    text = banter.render_banter(plan, catalog, tag=True) or full
    return [mentions.text_message(text, user_ids),
            {"type": "flex", "altText": render_alt(plan, catalog),
             "contents": render_card(plan, catalog)}]
