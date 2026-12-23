"""Tests for Bhashini ULCA pipeline translation, Indic consent safety, and chat_completions."""
import json
import uuid
from unittest.mock import patch

import httpx

from app.translate import clear_cache, detect_script_language, resolve_input_language
from tests.support import BASE, PROFILE, RealService


class MultilingualTests(RealService):
    def setUp(self):
        clear_cache()

    def test_script_detection_preserves_hinglish_and_detects_indic(self):
        self.assertEqual(detect_script_language("do plate paneer 300 ke andar"), "en")
        self.assertEqual(detect_script_language("haan"), "en")
        self.assertEqual(detect_script_language("दो प्लेट पनीर"), "hi")
        self.assertEqual(detect_script_language("ಮಸಾಲೆ ದೋಸೆ"), "kn")
        self.assertEqual(detect_script_language("பனீர் பிரியாணி"), "ta")
        self.assertEqual(detect_script_language("మసాలా దోసె"), "te")
        self.assertEqual(detect_script_language("পনির বিরিয়ানি"), "bn")
        self.assertEqual(detect_script_language("પુલાવ"), "gu")
        self.assertEqual(detect_script_language("ਪਨੀਰ"), "pa")
        self.assertEqual(detect_script_language("മസാല ദോശ"), "ml")
        self.assertEqual(detect_script_language("ପନୀର"), "or")
        self.assertEqual(detect_script_language("پنیر"), "ur")
        self.assertEqual(resolve_input_language("पनीर भाजी", "mr"), "mr")
        self.assertEqual(resolve_input_language("পনীৰ", "as"), "as")

    def test_languages_and_unconfigured_translate(self):
        info = self.client.get("/api/languages").json()
        self.assertFalse(info["configured"])
        self.assertEqual(info["provider"], "bhashini")
        self.assertIn("hi", info["languages"])
        self.assertIn("kn", info["languages"])
        self.assertEqual(
            self.client.post("/api/translate", json={"text": "पनीर"}).status_code, 403
        )
        self.assertEqual(
            self.client.post("/api/translate", headers={"Origin": BASE}, json={"text": "पनीर"}).status_code,
            401,
        )
        c, _ = self.account()
        r = c.post("/api/translate", json={"text": "पनीर", "target_lang": "en"})
        self.assertEqual(r.status_code, 503)

    def test_bhashini_ulca_pipeline_browse_and_cache(self):
        calls = {"config": 0, "compute": 0}

        def handler(request):
            url = str(request.url)
            body = json.loads(request.content)
            if url.endswith("getModelsPipeline"):
                calls["config"] += 1
                self.assertEqual(request.headers["userID"], "u-test")
                self.assertEqual(request.headers["ulcaApiKey"], "k-test")
                lang = body["pipelineTasks"][0]["config"]["language"]
                return httpx.Response(
                    200,
                    json={
                        "pipelineResponseConfig": [
                            {
                                "taskType": "translation",
                                "config": [{"serviceId": "svc-indic-en", "language": lang}],
                            }
                        ],
                        "pipelineInferenceAPIEndPoint": {
                            "callbackUrl": "https://dhruva.invalid/infer",
                            "inferenceApiKey": {"name": "Authorization", "value": "inf-secret"},
                        },
                    },
                )
            calls["compute"] += 1
            self.assertEqual(request.headers["Authorization"], "inf-secret")
            src_text = body["inputData"]["input"][0]["source"]
            mapped = {"पनीर": "Paneer", "ಮಸಾಲೆ ದೋಸೆ": "Masala Dosa"}.get(src_text, "Idli")
            return httpx.Response(
                200,
                json={"pipelineResponse": [{"taskType": "translation", "output": [{"source": src_text, "target": mapped}]}]},
            )

        real_client = httpx.AsyncClient

        def make_client(**kw):
            if "transport" in kw:
                return real_client(**kw)
            return real_client(transport=httpx.MockTransport(handler))

        token = "Bearer " + self.client.post("/api/guest", json=PROFILE).json()["token"]
        headers = {"Authorization": token, "Origin": BASE}
        with patch.dict(
            "os.environ", {"BHASHINI_USER_ID": "u-test", "BHASHINI_ULCA_API_KEY": "k-test"}
        ), patch("app.translate.httpx.AsyncClient", side_effect=make_client):
            tr = self.client.post(
                "/api/translate",
                headers=headers,
                json={"text": "ಮಸಾಲೆ ದೋಸೆ", "source_lang": "auto", "target_lang": "en"},
            )
            self.assertEqual(tr.status_code, 200)
            self.assertEqual(tr.json()["text"], "Masala Dosa")
            self.assertEqual(tr.json()["source_lang"], "kn")

            # Browse in Hindi Devanagari translates query to "Paneer" and returns real SQL rows.
            browse1 = self.client.post("/api/browse", headers=headers, json={"query": "पनीर"})
            self.assertEqual(browse1.status_code, 200)
            self.assertGreater(browse1.json()["matches"], 0)
            browse2 = self.client.post("/api/browse", headers=headers, json={"query": "पनीर"})
            self.assertEqual(browse2.status_code, 200)
            # Config called once per language pair (kn->en and hi->en), compute called 3 times.
            self.assertEqual(calls["config"], 2)
            self.assertEqual(calls["compute"], 3)

    def test_multilingual_chat_consent_and_gemini_chat_completions(self):
        c, _ = self.account(budget=500)
        self.tool(c, "add_to_cart", dish_id="D0001")

        def bhashini_or_llm(request):
            url = str(request.url)
            body = json.loads(request.content)
            if url.endswith("getModelsPipeline"):
                lang = body["pipelineTasks"][0]["config"]["language"]
                return httpx.Response(
                    200,
                    json={
                        "pipelineResponseConfig": [
                            {"taskType": "translation", "config": [{"serviceId": "svc-hi", "language": lang}]}
                        ],
                        "pipelineInferenceAPIEndPoint": {
                            "callbackUrl": "https://dhruva.invalid/infer",
                            "inferenceApiKey": {"name": "Authorization", "value": "inf-secret"},
                        },
                    },
                )
            if url == "https://dhruva.invalid/infer":
                text = body["inputData"]["input"][0]["source"]
                table = {
                    "हाँ, लेकिन पता बदलो": "Yes, but change the address",
                    "नहीं": "No",
                    "हाँ": "Yes",
                    "मैसूर मसाला डोसा (D0001) कार्ट में है।": "Mysore Masala Dosa (D0001) is in cart.",
                    "Mysore Masala Dosa (D0001) is in your cart at ₹343.": "मैसूर मसाला डोसा (D0001) आपके कार्ट में ₹343 में है।",
                    "कार्ट में क्या है?": "What is in my cart?",
                }
                return httpx.Response(
                    200,
                    json={"pipelineResponse": [{"taskType": "translation", "output": [{"source": text, "target": table.get(text, text)}]}]},
                )
            # OpenAI-compatible chat/completions endpoint (e.g. Gemini)
            msgs = body["messages"]
            if msgs[-1]["role"] == "user":
                return httpx.Response(
                    200,
                    json={
                        "choices": [
                            {
                                "message": {
                                    "role": "assistant",
                                    "content": None,
                                    "tool_calls": [
                                        {
                                            "id": "call_1",
                                            "type": "function",
                                            "function": {"name": "view_cart", "arguments": "{}"},
                                        }
                                    ],
                                }
                            }
                        ],
                        "usage": {"prompt_tokens": 12, "completion_tokens": 4},
                    },
                )
            return httpx.Response(
                200,
                json={
                    "choices": [
                        {
                            "message": {
                                "role": "assistant",
                                "content": "Mysore Masala Dosa (D0001) is in your cart at ₹343.",
                            }
                        }
                    ],
                    "usage": {"prompt_tokens": 20, "completion_tokens": 10},
                },
            )

        real_client = httpx.AsyncClient

        def make_client(**kw):
            if "transport" in kw:
                return real_client(**kw)
            return real_client(transport=httpx.MockTransport(bhashini_or_llm))

        with patch.dict(
            "os.environ",
            {
                "BHASHINI_USER_ID": "u-test",
                "BHASHINI_ULCA_API_KEY": "k-test",
                "MODEL_API_KEY": "test-llm-key",
                "MODEL_NAME": "gemini-2.5-flash",
                "MODEL_BASE_URL": "https://generativelanguage.googleapis.com/v1beta/openai",
            },
        ), patch("app.translate.httpx.AsyncClient", side_effect=make_client), patch(
            "app.genie.httpx.AsyncClient", side_effect=make_client
        ):
            # 1. Hindi chat through Bhashini + chat_completions + Bhashini reply translation
            r_chat = c.post(
                "/api/chat",
                json={"request_id": str(uuid.uuid4()), "text": "कार्ट में क्या है?", "lang": "auto"},
            )
            self.assertEqual(r_chat.status_code, 200)
            evs = [json.loads(line) for line in r_chat.text.splitlines()]
            self.assertTrue(any(e["type"] == "translated" and e["direction"] == "in" for e in evs))
            self.assertTrue(any(e["type"] == "translated" and e["direction"] == "out" and e["target_lang"] == "hi" for e in evs))
            self.assertIn("₹343", "".join(e["delta"] for e in evs if e["type"] == "text"))

            # 2. Hindi conditional yes ("Yes, but change the address") MUST NOT place an order
            rev = next(
                json.loads(l)
                for l in c.post("/api/chat", json={"request_id": str(uuid.uuid4()), "action": "review"}).text.splitlines()
                if json.loads(l)["type"] == "review"
            )
            c.post(
                "/api/chat",
                json={"request_id": str(uuid.uuid4()), "text": "हाँ, लेकिन पता बदलो", "review_id": rev["id"]},
            )
            self.assertEqual(c.get("/api/orders").json(), [])

            # 3. Hindi "No" declines cleanly, and Hindi "Yes" ("हाँ") places the order
            rev2 = next(
                json.loads(l)
                for l in c.post("/api/chat", json={"request_id": str(uuid.uuid4()), "action": "review"}).text.splitlines()
                if json.loads(l)["type"] == "review"
            )
            c.post(
                "/api/chat",
                json={"request_id": str(uuid.uuid4()), "text": "नहीं", "review_id": rev2["id"]},
            )
            self.assertEqual(c.get("/api/orders").json(), [])

            rev3 = next(
                json.loads(l)
                for l in c.post("/api/chat", json={"request_id": str(uuid.uuid4()), "action": "review"}).text.splitlines()
                if json.loads(l)["type"] == "review"
            )
            r_yes = c.post(
                "/api/chat",
                json={"request_id": str(uuid.uuid4()), "text": "हाँ", "review_id": rev3["id"]},
            )
            self.assertTrue(any(json.loads(l)["type"] == "order" for l in r_yes.text.splitlines()))
            self.assertEqual(len(c.get("/api/orders").json()), 1)

    def test_bhashini_failure_preserves_cart_and_orders(self):
        c, _ = self.account()
        self.tool(c, "add_to_cart", dish_id="D0001")

        def broken(_request):
            return httpx.Response(503, json={"error": "upstream down"})

        real_client = httpx.AsyncClient

        def make_client(**kw):
            if "transport" in kw:
                return real_client(**kw)
            return real_client(transport=httpx.MockTransport(broken))

        with patch.dict(
            "os.environ", {"BHASHINI_INFERENCE_API_KEY": "bad-key"}
        ), patch("app.translate.httpx.AsyncClient", side_effect=make_client):
            r = c.post("/api/chat", json={"request_id": str(uuid.uuid4()), "text": "दोसा लाओ"})
            self.assertEqual(r.status_code, 200)
            evs = [json.loads(l) for l in r.text.splitlines()]
            self.assertTrue(any(e["type"] == "error" for e in evs))
            self.assertEqual(c.get("/api/orders").json(), [])
            self.assertEqual(self.tool(c, "view_cart")["total"], 343)

    def test_voice_endpoints_unconfigured_and_bhashini_asr_tts(self):
        import base64

        sample_b64 = base64.b64encode(b"RIFFtestwav").decode()
        self.assertEqual(
            self.client.post("/api/voice/transcribe", json={"audio_base64": sample_b64}).status_code, 403
        )
        self.assertEqual(
            self.client.post(
                "/api/voice/speak", headers={"Origin": BASE}, json={"text": "hello"}
            ).status_code,
            401,
        )
        c, _ = self.account()
        self.assertEqual(
            c.post("/api/voice/transcribe", json={"audio_base64": sample_b64, "source_lang": "hi"}).status_code,
            503,
        )
        self.assertEqual(
            c.post("/api/voice/speak", json={"text": "Order ready", "source_lang": "en"}).status_code,
            503,
        )

        # Controlled Bhashini ULCA double covering asr + tts pipeline discovery & compute.
        def handler(request):
            url = str(request.url)
            body = json.loads(request.content)
            task_type = body["pipelineTasks"][0]["taskType"]
            if url.endswith("getModelsPipeline"):
                lang = body["pipelineTasks"][0]["config"]["language"]
                return httpx.Response(
                    200,
                    json={
                        "pipelineResponseConfig": [
                            {"taskType": task_type, "config": [{"serviceId": "svc-" + task_type, "language": lang}]}
                        ],
                        "pipelineInferenceAPIEndPoint": {
                            "callbackUrl": "https://dhruva.invalid/infer",
                            "inferenceApiKey": {"name": "Authorization", "value": "inf-secret"},
                        },
                    },
                )
            if task_type == "asr":
                return httpx.Response(
                    200,
                    json={"pipelineResponse": [{"taskType": "asr", "output": [{"source": "दो प्लेट पनीर"}]}]},
                )
            return httpx.Response(
                200,
                json={"pipelineResponse": [{"taskType": "tts", "audio": [{"audioContent": sample_b64}]}]},
            )

        real_client = httpx.AsyncClient

        def make_client(**kw):
            if "transport" in kw:
                return real_client(**kw)
            return real_client(transport=httpx.MockTransport(handler))

        with patch.dict(
            "os.environ", {"BHASHINI_USER_ID": "u-test", "BHASHINI_ULCA_API_KEY": "k-test"}
        ), patch("app.translate.httpx.AsyncClient", side_effect=make_client):
            asr = c.post("/api/voice/transcribe", json={"audio_base64": sample_b64, "source_lang": "hi"})
            self.assertEqual(asr.status_code, 200)
            self.assertEqual(asr.json()["text"], "दो प्लेट पनीर")
            tts = c.post("/api/voice/speak", json={"text": "Total ₹343", "source_lang": "en"})
            self.assertEqual(tts.status_code, 200)
            self.assertEqual(tts.json()["audio_base64"], sample_b64)
