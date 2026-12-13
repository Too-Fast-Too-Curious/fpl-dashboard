import logging
import unittest

from fpl import line

TOKEN = "fake-token-abc123"
GROUP = "Cxxxxxxxx"
ROOM = "Rxxxxxxxx"
USER = "Uxxxx"


def make_get(routes):
    """routes: {path-suffix: (status, body)}; records calls."""
    calls = []

    def get(url, headers):
        calls.append((url, headers))
        for suffix, resp in routes.items():
            if url.endswith(suffix):
                if isinstance(resp, Exception):
                    raise resp
                return resp
        return (404, {})

    get.calls = calls
    return get


class RecipientCountTests(unittest.TestCase):
    def test_group_member_count_used(self):
        get = make_get({"/members/count": (200, {"count": 8})})
        self.assertEqual(line.recipient_count(GROUP, get, TOKEN), 8)
        self.assertEqual(
            get.calls[0][0],
            f"https://api.line.me/v2/bot/group/{GROUP}/members/count")

    def test_room_member_count(self):
        get = make_get({"/members/count": (200, {"count": 4})})
        self.assertEqual(line.recipient_count(ROOM, get, TOKEN), 4)
        self.assertIn("/v2/bot/room/", get.calls[0][0])

    def test_user_target_counts_one(self):
        get = make_get({})
        self.assertEqual(line.recipient_count(USER, get, TOKEN), 1)
        self.assertEqual(get.calls, [])

    def test_count_failure_raises_without_secrets(self):
        get = make_get({"/members/count": (500, {})})
        with self.assertRaises(line.LineError) as cm:
            line.recipient_count(GROUP, get, TOKEN)
        self.assertNotIn(GROUP, str(cm.exception))
        self.assertNotIn(TOKEN, str(cm.exception))


class QuotaTests(unittest.TestCase):
    def test_read_quota_limited(self):
        get = make_get({
            "/message/quota": (200, {"type": "limited", "value": 300}),
            "/quota/consumption": (200, {"totalUsage": 232}),
            "/members/count": (200, {"count": 8}),
        })
        q = line.read_quota(TOKEN, GROUP, get)
        self.assertEqual((q.limit, q.used), (300, 232))
        self.assertIn(f"Bearer {TOKEN}", get.calls[0][1]["Authorization"])

    def test_quota_endpoint_failure_falls_back_to_local_budget(self):
        get = make_get({
            "/message/quota": OSError("boom"),
            "/quota/consumption": (500, {}),
            "/members/count": (200, {"count": 8}),
        })
        q = line.read_quota(TOKEN, GROUP, get)
        self.assertIsNone(q.limit)
        self.assertIsNone(q.used)
        self.assertEqual(q.members, 8)
        self.assertTrue(line.can_push(q, local_used=2, fallback_budget=10))
        self.assertFalse(line.can_push(q, local_used=3, fallback_budget=10))

    def test_can_push_threshold_80_percent(self):
        q = line.Quota(limit=300, used=232, members=8)
        self.assertTrue(line.can_push(q, 0, 0))
        q = line.Quota(limit=300, used=233, members=8)
        self.assertFalse(line.can_push(q, 0, 10**6))

    def test_unlimited_plan_always_allows(self):
        get = make_get({
            "/message/quota": (200, {"type": "none"}),
            "/quota/consumption": (200, {"totalUsage": 999999}),
            "/members/count": (200, {"count": 8}),
        })
        q = line.read_quota(TOKEN, GROUP, get)
        self.assertIsNone(q.limit)
        self.assertEqual(q.used, 999999)
        self.assertTrue(q.unlimited)
        self.assertTrue(line.can_push(q, 10**6, 0))


class PushTests(unittest.TestCase):
    def test_push_success(self):
        seen = []

        def post(url, headers, payload):
            seen.append((url, headers, payload))
            return (200, {})

        line.push(TOKEN, GROUP, "hello", post)
        url, headers, payload = seen[0]
        self.assertEqual(url, "https://api.line.me/v2/bot/message/push")
        self.assertEqual(payload, {
            "to": GROUP, "messages": [{"type": "text", "text": "hello"}]})
        self.assertEqual(headers["Authorization"], f"Bearer {TOKEN}")

    def test_push_accepts_message_objects_in_one_request(self):
        seen = []

        def post(url, headers, payload):
            seen.append(payload)
            return (200, {})

        msgs = [{"type": "text", "text": "a"},
                {"type": "flex", "altText": "b", "contents": {"type": "bubble"}}]
        line.push(TOKEN, GROUP, msgs, post)
        self.assertEqual(len(seen), 1)
        self.assertEqual(seen[0], {"to": GROUP, "messages": msgs})

    def test_push_error_carries_http_status(self):
        with self.assertRaises(line.LineError) as cm:
            line.push(TOKEN, GROUP, "x", lambda u, h, p: (400, {}))
        self.assertEqual(cm.exception.status, 400)

    def test_http_exception_becomes_line_error_without_body(self):
        import http.client

        def post(u, h, p):
            raise http.client.IncompleteRead(("partial " + TOKEN).encode())
        with self.assertRaises(line.LineError) as cm:
            line.push(TOKEN, GROUP, "x", post)
        self.assertNotIn(TOKEN, str(cm.exception))
        self.assertNotIn("partial", str(cm.exception))
        self.assertIsNone(cm.exception.__cause__)
        self.assertTrue(cm.exception.__suppress_context__)

    def test_push_raises_on_429(self):
        with self.assertRaises(line.LineError):
            line.push(TOKEN, GROUP, "x", lambda u, h, p: (429, {}))

    def test_token_never_in_exception_message(self):
        cases = [
            lambda u, h, p: (401, {"message": f"bad {TOKEN} {GROUP}"}),
            lambda u, h, p: (500, {}),
            lambda u, h, p: (_ for _ in ()).throw(
                OSError(f"timeout {TOKEN} {GROUP}")),
        ]
        for post in cases:
            with self.assertLogs(level="DEBUG") as logs:
                logging.getLogger("probe").debug("start")
                with self.assertRaises(line.LineError) as cm:
                    line.push(TOKEN, GROUP, "x", post)
            msg = str(cm.exception)
            self.assertNotIn(TOKEN, msg)
            self.assertNotIn(GROUP, msg)
            self.assertNotIn(TOKEN, "\n".join(logs.output))
            self.assertNotIn(GROUP, "\n".join(logs.output))
            self.assertIsNone(cm.exception.__cause__)


if __name__ == "__main__":
    unittest.main()
