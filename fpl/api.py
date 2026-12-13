"""Thin client for the public FPL API (standard library only)."""
import json
import time
import urllib.request

BASE_URL = "https://fantasy.premierleague.com/api"
USER_AGENT = "Mozilla/5.0 (fpl-coffee-league bot)"
RETRY_DELAY_SECONDS = 2


class FplError(Exception):
    """Raised when the FPL API cannot be reached or returns an unusable body."""


def fetch_json(url, *, kind="request", timeout=30.0, retries=1,
               opener=urllib.request.urlopen, sleep=time.sleep):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    last_exc = None
    for attempt in range(retries + 1):
        try:
            with opener(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except (OSError, ValueError) as exc:  # URLError/HTTPError/timeout are OSError
            last_exc = exc
            if attempt < retries:
                sleep(RETRY_DELAY_SECONDS)
    # No URL in the message: it carries the league id and manager ids into public logs.
    status = getattr(last_exc, "code", None) or type(last_exc).__name__
    raise FplError(f"FPL {kind} failed after {retries + 1} attempt(s): {status}") from None


def bootstrap():
    return fetch_json(f"{BASE_URL}/bootstrap-static/", kind="bootstrap")


def fixtures(gw):
    return fetch_json(f"{BASE_URL}/fixtures/?event={gw}", kind="fixtures")


def live(gw):
    return fetch_json(f"{BASE_URL}/event/{gw}/live/", kind="live")


def standings(league_id):
    return fetch_json(f"{BASE_URL}/leagues-classic/{league_id}/standings/", kind="standings")


def history(entry_id):
    return fetch_json(f"{BASE_URL}/entry/{entry_id}/history/", kind="history")


def picks(entry_id, gw):
    return fetch_json(f"{BASE_URL}/entry/{entry_id}/event/{gw}/picks/", kind="picks")


def transfers(entry_id, gw=None):
    """All transfers of an entry; only those made in event ``gw`` when given."""
    rows = fetch_json(f"{BASE_URL}/entry/{entry_id}/transfers/", kind="transfers")
    if gw is None:
        return rows
    return [t for t in rows if t.get("event") == gw]


def all_fixtures():
    """The whole season's fixtures (with difficulty), no event filter."""
    return fetch_json(f"{BASE_URL}/fixtures/", kind="fixtures")
