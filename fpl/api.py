"""Thin client for the public FPL API, and the match odds files (standard library only)."""
import json
import time
import urllib.request

BASE_URL = "https://fantasy.premierleague.com/api"
ODDS_URL = "https://football-data.co.uk"
USER_AGENT = "Mozilla/5.0 (fpl-coffee-league bot)"
RETRY_DELAY_SECONDS = 2


class FplError(Exception):
    """Raised when the FPL API cannot be reached or returns an unusable body."""


def _fetch(url, read, *, kind="request", timeout=30.0, retries=1,
           opener=urllib.request.urlopen, sleep=time.sleep):
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    last_exc = None
    for attempt in range(retries + 1):
        try:
            with opener(req, timeout=timeout) as resp:
                return read(resp.read())
        except (OSError, ValueError) as exc:  # URLError/HTTPError/timeout are OSError
            last_exc = exc
            if attempt < retries:
                sleep(RETRY_DELAY_SECONDS)
    # No URL in the message: it carries the league id and manager ids into public logs.
    status = getattr(last_exc, "code", None) or type(last_exc).__name__
    raise FplError(f"FPL {kind} failed after {retries + 1} attempt(s): {status}") from None


def fetch_json(url, **kw):
    return _fetch(url, lambda body: json.loads(body.decode("utf-8")), **kw)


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


def match_odds(start_year, **kw):
    """CSV texts with bookmaker odds: the coming matches, then the season from ``start_year``."""
    season = "%02d%02d" % (start_year % 100, (start_year + 1) % 100)
    return [_fetch(ODDS_URL + path, lambda body: body.decode("utf-8-sig", errors="replace"),
                   kind="odds", **kw)
            for path in ("/fixtures.csv", "/mmz4281/%s/E0.csv" % season)]
