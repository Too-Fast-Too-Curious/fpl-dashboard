"""Locale catalogs for LINE message text (all user-facing strings live in JSON)."""
import json
import logging
import re
from dataclasses import dataclass, field
from pathlib import Path

log = logging.getLogger(__name__)

DEFAULT_LOCALE = "th"
SCHEMA_VERSION = 1
DEFAULT_ROOT = Path(__file__).resolve().parent.parent / "locales" / "line"
_LOCALE_RE = re.compile(r"^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$")


@dataclass
class Catalog:
    locale: str
    pools: dict = field(default_factory=dict)    # pool name -> [{"id", "text"}]
    strings: dict = field(default_factory=dict)  # fixed labels


def _read(path: Path) -> Catalog:
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or data.get("schema_version") != SCHEMA_VERSION:
        raise ValueError("unsupported schema_version")
    strings, pools = data.get("strings"), data.get("pools")
    if not isinstance(strings, dict) or not all(
            isinstance(k, str) and isinstance(v, str) for k, v in strings.items()):
        raise ValueError("invalid strings")
    if not isinstance(pools, dict):
        raise ValueError("invalid pools")
    for name, entries in pools.items():
        if not isinstance(entries, list) or not entries or not all(
                isinstance(e, dict) and isinstance(e.get("id"), str)
                and isinstance(e.get("text"), str) for e in entries):
            raise ValueError("invalid pool %s" % name)
    return Catalog(locale=str(data.get("locale", path.stem)), pools=pools, strings=strings)


def load(locale: str = DEFAULT_LOCALE, root: Path = DEFAULT_ROOT) -> Catalog:
    """Load <root>/<locale>.json; unknown or invalid locale falls back to th."""
    root = Path(root)
    if isinstance(locale, str) and _LOCALE_RE.match(locale):
        try:
            return _read(root / ("%s.json" % locale))
        except (OSError, ValueError) as exc:
            log.warning("locale %r unavailable (%s); falling back to %s",
                        locale, type(exc).__name__, DEFAULT_LOCALE)
    else:
        log.warning("invalid locale name; falling back to %s", DEFAULT_LOCALE)
    return _read(root / ("%s.json" % DEFAULT_LOCALE))
