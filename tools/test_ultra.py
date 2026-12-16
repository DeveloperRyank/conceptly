"""Offline routing checks. No external requests or real student work."""
import unittest
from unittest.mock import patch
import requests
import llm


class Ultra(unittest.TestCase):
    def setUp(self):
        for context in (patch.multiple(llm, PROVIDER="nemotron", OR_API_KEY="test", GEMINI_API_KEY="test"),
                        patch.object(llm.requests, "post"), patch.object(llm, "_gemini_chat", return_value='{"backup":true}')):
            context.start()
            self.addCleanup(context.stop)
        self.post = llm.requests.post
        self.gemini = llm._gemini_chat
        self.choice = {"finish_reason":"stop", "message":{"content":'{"ok":true}'}}
        self.post.return_value.json.return_value = {"choices":[self.choice]}

    def test_live_reply_primary(self):
        self.choice["message"]["content"]='{"say":"Try halving the area.","move":"continue"}'
        self.assertEqual(llm.live_reply("question","test")["move"], "continue")
        self.gemini.assert_not_called()

    def test_live_reply_slow_primary(self):
        import threading
        release=threading.Event()
        self.gemini.return_value='{"say":"Check the units.","move":"continue"}'
        with patch.object(llm, "_ultra", side_effect=lambda *args: release.wait(6)):
            try:
                self.assertEqual(llm.live_reply("question","test")["say"], "Check the units.")
                self.gemini.assert_called_once()
            finally:
                release.set()

    def test_primary(self):
        self.assertTrue(llm.chat_json("mark", "attempt")["ok"])
        body = self.post.call_args.kwargs["json"]
        self.assertEqual(body["model"], "nvidia/nemotron-3-ultra-550b-a55b:free")
        self.assertTrue(body["reasoning"]["exclude"])
        self.assertNotIn("response_format", body)
        self.gemini.assert_not_called()

    def test_invalid_schema(self):
        llm.chat("teach", "topic", response_schema={"type":"object","required":["core"]})
        self.gemini.assert_called_once()

    def test_bad_json(self):
        self.choice["message"]["content"] = '{"steps":['
        self.assertTrue(llm.chat_json("teach", "topic")["backup"])

    def test_rate_limit(self):
        self.post.return_value.raise_for_status.side_effect = requests.HTTPError("429")
        self.assertTrue(llm.chat_json("walkthrough", "question")["backup"])

    def test_transcribed_work(self):
        for mime in ["application/pdf", "image/png"]:
            self.gemini.return_value = "2x=4 [END]"
            self.assertTrue(llm.chat_json_with_file("mark","paper",dict(mime=mime,data_b64="raw"))["ok"])
            msg = self.post.call_args.kwargs["json"]["messages"][1]["content"]
            self.assertIn("2x=4", msg)
            self.assertNotIn("raw", msg)

    def test_visual_fallback(self):
        file = dict(mime="image/png", data_b64="raw")
        self.gemini.side_effect = ["[NEEDS_VISION]", '{"graded":true}']
        self.assertTrue(llm.chat_json_with_file("mark","graph",file)["graded"])
        self.assertEqual(self.gemini.call_args.kwargs["file"],file)
        self.post.assert_not_called()
