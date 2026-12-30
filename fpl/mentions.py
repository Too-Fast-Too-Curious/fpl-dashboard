"""LINE @mentions for the banter lines. Pure, no I/O.

``LINE_MENTIONS`` (a secret) is JSON mapping FPL manager id -> LINE user id. User ids
are personal data: they are never logged and only leave the bot inside the push payload.

A tagged message uses ``textV2``: ``{m0}`` in ``text`` is replaced by the mention in
``substitution`` (https://developers.line.biz/en/reference/messaging-api/#text-message-v2).
Literal braces are written doubled in that format.
"""
import json
import re

_USER_ID = re.compile(r"U[0-9a-f]{32}")
MAX_MENTIONS = 20
# Control characters cannot occur in a team name (banter.sanitize_name removes them).
_MARK = "\x00%d\x00"
_MARK_RE = re.compile("\x00(\\d+)\x00")


def load(raw):
    """(mapping, ok). Bad entries are dropped; ``ok`` is False when anything was invalid."""
    if not (raw or "").strip():
        return {}, True
    try:
        data = json.loads(raw)
    except ValueError:
        return {}, False
    if not isinstance(data, dict):
        return {}, False
    out = {int(k): v for k, v in data.items()
           if re.fullmatch(r"[0-9]+", k) and isinstance(v, str) and _USER_ID.fullmatch(v)}
    return out, len(out) == len(data)


def mark(name, manager_id):
    """Team name followed by a marker that ``text_message`` turns into a mention."""
    return name + _MARK % manager_id


def text_message(marked, user_ids):
    """Text message object for ``marked`` text; ``textV2`` only when someone is tagged.

    Each person is tagged once per message, at the last line about them, so
    the winners are tagged where they are asked to choose a coffee."""
    escaped = marked.replace("{", "{{").replace("}", "}}")
    keys = {}
    last = {m.group(1): m.start() for m in _MARK_RE.finditer(escaped)}

    def tag(match):
        user = user_ids.get(int(match.group(1)))
        if (user is None or user in keys or match.start() != last[match.group(1)]
                or len(keys) >= MAX_MENTIONS):
            return ""
        keys[user] = "m%d" % len(keys)
        return " ({%s})" % keys[user]

    text = _MARK_RE.sub(tag, escaped)
    if not keys:
        return {"type": "text", "text": _MARK_RE.sub("", marked)}
    return {"type": "textV2", "text": text, "substitution": {
        key: {"type": "mention", "mentionee": {"type": "user", "userId": user}}
        for user, key in keys.items()}}
