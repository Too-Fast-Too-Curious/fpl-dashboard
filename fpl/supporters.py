"""Supporters loader: manager id -> club code (and optional avatar colors).

``managers`` values may be ``"LIV"`` or ``{"club": "LIV", "skin": "#RRGGBB",
"hair": "#RRGGBB"}``. Invalid entries (bad code, bad color, non-integer id) are
dropped; a missing or unparseable file gives ``{}``.
"""
import json
import re

_CODE = re.compile(r"^[A-Z]{3}$")
_COLOR = re.compile(r"^#[0-9A-Fa-f]{6}$")


def _entry(value):
    if isinstance(value, str):
        value = {"club": value}
    if not isinstance(value, dict):
        return None
    club = value.get("club")
    if not isinstance(club, str) or not _CODE.match(club):
        return None
    out = {"club": club}
    for key in ("skin", "hair"):
        if key in value:
            color = value[key]
            if not isinstance(color, str) or not _COLOR.match(color):
                return None
            out[key] = color
    return out


def load(path):
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        managers = data["managers"]
        if not isinstance(managers, dict):
            return {}
    except (OSError, ValueError, KeyError, TypeError):
        return {}
    result = {}
    for key, value in managers.items():
        try:
            manager_id = int(key)
        except (TypeError, ValueError):
            continue
        entry = _entry(value)
        if entry is not None:
            result[manager_id] = entry
    return result
