import unittest
from unittest import mock
import urllib.request
from urllib.error import URLError

from fpl import api


class FakeResponse:
    def __init__(self, body):
        self._body = body

    def read(self):
        return self._body

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


class FetchJsonTest(unittest.TestCase):
    def test_fetch_json_parses_body(self):
        opener = lambda req, timeout=None: FakeResponse(b'{"a": 1}')
        self.assertEqual(api.fetch_json("https://x.test/", opener=opener), {"a": 1})

    def test_fetch_json_retries_once_then_succeeds(self):
        calls = []

        def opener(req, timeout=None):
            calls.append(req)
            if len(calls) == 1:
                raise URLError("boom")
            return FakeResponse(b'{"a": 1}')

        sleeps = []
        result = api.fetch_json("https://x.test/", opener=opener, sleep=sleeps.append)
        self.assertEqual(result, {"a": 1})
        self.assertEqual(len(calls), 2)
        self.assertEqual(sleeps, [2])

    def test_fetch_json_raises_fpl_error_after_retries(self):
        calls = []

        def opener(req, timeout=None):
            calls.append(req)
            raise URLError("down")

        with self.assertRaises(api.FplError):
            api.fetch_json("https://x.test/", retries=2, opener=opener, sleep=lambda s: None)
        self.assertEqual(len(calls), 3)

    def test_user_agent_is_generic(self):
        seen = []

        def opener(req, timeout=None):
            seen.append(req)
            return FakeResponse(b"[]")

        api.fetch_json("https://x.test/", opener=opener)
        self.assertIsInstance(seen[0], urllib.request.Request)
        self.assertEqual(
            seen[0].get_header("User-agent"), "Mozilla/5.0 (fpl-coffee-league bot)"
        )


class TransfersTest(unittest.TestCase):
    def test_api_transfers_filters_by_event(self):
        body = [
            {"element_in": 9001, "element_out": 9010, "event": 15, "entry": 1001},
            {"element_in": 9002, "element_out": 9011, "event": 14, "entry": 1001},
        ]
        urls = []

        def fake_fetch(url, **kwargs):
            urls.append(url)
            return body

        with mock.patch.object(api, "fetch_json", fake_fetch):
            self.assertEqual(api.transfers(1001), body)
            only = api.transfers(1001, gw=15)
        self.assertEqual([t["element_in"] for t in only], [9001])
        self.assertTrue(urls[0].endswith("/entry/1001/transfers/"))


if __name__ == "__main__":
    unittest.main()
