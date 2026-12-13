"""LINE Messaging API push with a monthly-quota guard (standard library only).

Endpoints and response shapes were verified on 2026-12-13 against the LINE
Messaging API reference (Markdown copy):
https://developers.line.biz/en/reference/messaging-api/index.html.md
  - GET /v2/bot/message/quota -> {"type": "none"|"limited", "value": N};
    "value" is present only when type is "limited".
  - GET /v2/bot/message/quota/consumption -> {"totalUsage": N}. The reference
    says this is approximate and may include reserved deliveries.
  - GET /v2/bot/group/{groupId}/members/count and
    /v2/bot/room/{roomId}/members/count -> {"count": N}. The count excludes
    the LINE Official Account itself.
  - POST /v2/bot/message/push. A 429 can mean the monthly limit was exceeded.
Not verified: whether a group push counts once per member. The reference
defers to https://developers.line.biz/en/docs/messaging-api/pricing/.

HTTP is injected: ``get(url, headers) -> (status, body_dict)`` and
``post(url, headers, payload) -> (status, body_dict)``. Non-2xx statuses are
returned, not raised. Secrets rule: the token and the raw target id never
appear in exception messages or logs.
"""
import http.client
import json
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Optional

BASE_URL = "https://api.line.me/v2/bot"
TIMEOUT_SECONDS = 30
QUOTA_FRACTION = 0.8


class LineError(Exception):
    """LINE call failed. Messages never contain the token or target id."""

    def __init__(self, message="", status=None):
        super().__init__(message)
        self.status = status  # HTTP status when the failure was an HTTP reply


@dataclass
class Quota:
    limit: Optional[int]
    used: Optional[int]
    members: int
    unlimited: bool = False  # plan reports type "none"


def _decode(raw):
    try:
        body = json.loads(raw.decode("utf-8")) if raw else {}
    except ValueError:
        body = {}
    return body if isinstance(body, dict) else {}


def _request(req):
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_SECONDS) as resp:
            return resp.status, _decode(resp.read())
    except urllib.error.HTTPError as exc:
        return exc.code, _decode(exc.read())


def default_get(url, headers):
    return _request(urllib.request.Request(url, headers=headers, method="GET"))


def default_post(url, headers, payload):
    req = urllib.request.Request(
        url, data=json.dumps(payload).encode("utf-8"),
        headers=headers, method="POST")
    return _request(req)


def _auth(token):
    return {"Authorization": f"Bearer {token}"}


def recipient_count(target_id, get=default_get, token=None):
    """Number of people a push to target_id reaches (C group, R room, U user)."""
    kind = target_id[:1]
    if kind == "U":
        return 1
    if kind == "C":
        url = f"{BASE_URL}/group/{target_id}/members/count"
    elif kind == "R":
        url = f"{BASE_URL}/room/{target_id}/members/count"
    else:
        raise LineError("unsupported LINE target id prefix")
    try:
        status, body = get(url, _auth(token) if token else {})
    except (OSError, ValueError, http.client.HTTPException):
        raise LineError("member count request failed") from None
    count = body.get("count")
    if not 200 <= status < 300 or not isinstance(count, int):
        raise LineError(f"member count request failed (HTTP {status})")
    return count


def _get_int(get, path, key, token):
    try:
        status, body = get(f"{BASE_URL}{path}", _auth(token))
    except (OSError, ValueError, http.client.HTTPException):
        return None, None
    if not 200 <= status < 300:
        return None, None
    return body, body.get(key)


def read_quota(token, target_id, get=default_get):
    """Read plan limit and usage; unknown values are None. Raises LineError
    only if the recipient count cannot be determined."""
    members = recipient_count(target_id, get, token)
    limit = used = None
    unlimited = False
    body, _ = _get_int(get, "/message/quota", "value", token)
    if body is not None and body.get("type") == "limited" \
            and isinstance(body.get("value"), int):
        limit = body["value"]
    elif body is not None and body.get("type") == "none":
        unlimited = True
    _, total = _get_int(get, "/message/quota/consumption", "totalUsage", token)
    if isinstance(total, int):
        used = total
    return Quota(limit=limit, used=used, members=members, unlimited=unlimited)


def can_push(q, local_used, fallback_budget):
    """Allow a push if it keeps usage within 80% of the monthly limit.

    Unlimited plan (type "none") always allows. If either
    value is unknown (endpoint failure), use the local counter instead.
    """
    if q.limit is not None and q.used is not None:
        return q.used + q.members <= q.limit * QUOTA_FRACTION
    if q.unlimited:
        return True
    return local_used + q.members <= fallback_budget


def push(token, target_id, messages, post=default_post):
    """One push request. ``messages`` is a text string (the original call) or a
    list of LINE message objects (at most 5 per request)."""
    if isinstance(messages, str):
        messages = [{"type": "text", "text": messages}]
    payload = {"to": target_id, "messages": list(messages)}
    headers = {"Content-Type": "application/json", **_auth(token)}
    try:
        status, _ = post(f"{BASE_URL}/message/push", headers, payload)
    except (OSError, ValueError, http.client.HTTPException):
        raise LineError("LINE push request failed") from None
    if not 200 <= status < 300:
        raise LineError(f"LINE push failed (HTTP {status})", status=status)
