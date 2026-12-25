"""Unit tests for the voice agent's decision core (app/voice_intent.py).

The module under test imports only the standard library and pydantic, so these run without the
web stack or a database:

    python -m unittest tests.test_voice_intent -v
"""
import json
import unittest

from pydantic import ValidationError

from app import voice_intent as vi

# Labelled utterances for the OFFLINE matcher (the LLM path is covered separately below).
NAVIGATION = [
    ("go to the order section", "navigate:orders"), ("show my orders", "navigate:orders"),
    ("open my orders please", "navigate:orders"), ("order section kholo", "navigate:orders"),
    ("orders dikhao", "navigate:orders"), ("order history", "navigate:orders"), ("orders", "navigate:orders"),
    ("open my cart", "navigate:cart"), ("show cart", "navigate:cart"), ("mera cart dikhao", "navigate:cart"),
    ("cart kholo", "navigate:cart"), ("my cart", "navigate:cart"),
    ("open my profile", "navigate:profile"), ("go to profile", "navigate:profile"),
    ("open settings", "navigate:profile"), ("show my account", "navigate:profile"),
    ("take me to the menu", "navigate:explore"), ("show the menu", "navigate:explore"),
    ("go home", "navigate:explore"), ("menu dikhao", "navigate:explore"),
    ("open genie", "navigate:genie"), ("open the chat", "navigate:genie"),
    ("close this panel", "close"), ("close it", "close"), ("band karo", "close"), ("go back", "close"),
    ("close the cart", "close"), ("hide this", "close"),
    ("go to sleep", "sleep"), ("stop listening", "sleep"), ("bye genie", "sleep"), ("stop", "sleep"),
    ("sign in", "sign_in"), ("log in please", "sign_in"), ("i want to login", "sign_in"),
    ("create a new account", "sign_up"), ("sign up", "sign_up"),
    ("hello", "chat"), ("ok genie", "chat"),
    ("band kar do", "close"), ("cart band karo", "close"),
    # Hindi script, as the browser writes it when listening in Hindi
    ("कार्ट खोलो", "navigate:cart"), ("मेरा कार्ट दिखाओ", "navigate:cart"), ("कार्ट", "navigate:cart"),
    ("मेरे ऑर्डर दिखाओ", "navigate:orders"), ("ऑर्डर सेक्शन खोलो", "navigate:orders"),
    ("ऑर्डर हिस्ट्री", "navigate:orders"), ("पिछले ऑर्डर दिखाओ", "navigate:orders"), ("ऑर्डर पर जाओ", "navigate:orders"),
    ("मेन्यू दिखाओ", "navigate:explore"), ("होम पर चलो", "navigate:explore"), ("प्रोफाइल खोलो", "navigate:profile"),
    ("मेरा अकाउंट दिखाओ", "navigate:profile"), ("चैट खोलो", "navigate:genie"),
    ("बंद करो", "close"), ("वापस जाओ", "close"), ("कार्ट बंद करो", "close"), ("सो जाओ", "sleep"), ("चुप", "sleep"),
    ("साइन इन", "sign_in"), ("लॉगिन करो", "sign_in"),
]
# Requests that must reach Genie untouched: the matcher may never turn these into navigation.
TASKS = [
    "show me veg dosa under 300", "order a masala dosa", "where is my order", "add paneer roll to cart",
    "what is my cart total", "remove the first one", "fastest biryani now", "compare option 1 and option 3",
    "beat my last order", "bro quick paneer roll under 200", "switch me to veg and add a peanut allergy",
    "check distance from mummy's house", "200 mein dosa", "split this bill among my squad",
    "i am ordering for 4 friends", "make the second one quantity 2", "order status",
    "open my cart and add two dosa", "show orders from last week under 500", "i want to order",
    "can you order", "take my order", "place order", "place the order", "order place karo",
    "track my order", "cancel order", "repeat my last order", "show my order", "order", "i want biryani",
    "new order", "show kitchens near office", "show restaurants near koramangala", "create new order",
    "send dinner to rahul", "my email is asha@example.com", "paneer", "kuch meetha dikhao",
    "mujhe bhook lagi hai", "checkout", "confirm order", "what can you do", "thank you",
    "show my cart total", "open orders and reorder my last one", "profile mein peanut allergy add karo",
    "menu mein kya hai sabse sasta", "order karo", "order kar do", "ek dosa order karo", "dosa dikhao",
    "cart mein paneer daalo",
    # Hindi script: placing an order, food requests and cart edits are Genie's job
    "ऑर्डर करो", "ऑर्डर कर दो", "एक मसाला डोसा ऑर्डर करो", "मेरा ऑर्डर कहाँ है", "डोसा दिखाओ", "दो सौ में डोसा",
    "कार्ट में पनीर डालो", "पहला वाला हटाओ", "ऑर्डर", "मुझे भूख लगी है", "सबसे सस्ता खाना दिखाओ", "ऑर्डर ले लो",
    "ऑर्डर चाहिए", "इन में से सबसे सस्ता", "कन्फर्म ऑर्डर", "बिरयानी",
]


def label(decision):
    return decision.kind + (":" + decision.panel if decision.panel else "")


class OfflineMatcher(unittest.TestCase):
    def test_plain_navigation_and_controls(self):
        for text, expected in NAVIGATION:
            with self.subTest(text=text):
                self.assertEqual(label(vi.decide_offline(text)), expected)

    def test_food_and_cart_requests_always_stay_tasks(self):
        for text in TASKS:
            with self.subTest(text=text):
                self.assertEqual(label(vi.decide_offline(text)), "task")

    def test_native_script_sets_language(self):
        self.assertEqual(vi.decide_offline("\u0906\u091c \u0915\u094d\u092f\u093e \u0916\u093e\u090f\u0902").language, "hi-IN")
        self.assertEqual(vi.decide_offline("two dosa please").language, "en-IN")

    def test_words_keep_indic_vowel_signs(self):
        self.assertEqual(vi._words("मेरा कार्ट खोलो"), ["मेरा", "कार्ट", "खोलो"])
        self.assertEqual(vi._words("Confirm order."), ["confirm", "order"])
        self.assertEqual(vi._words("don't add_two 2x"), ["don", "t", "add", "two", "2x"])
        self.assertEqual(vi.decide_offline("कार्ट खोलो").language, "hi-IN")

    def test_adding_words_to_a_concept_never_weakens_a_match(self):
        cover, core = vi.concept_scores("go to the order section")["orders"]
        self.assertGreaterEqual(cover, vi.COVER_MIN)
        self.assertGreaterEqual(core, vi.CORE_MIN)
        self.assertEqual(vi.concept_scores("hello")["orders"][1], 0.0)      # filler is not evidence

    def test_email_is_extracted_structurally(self):
        d = vi.decide_offline("my email is Asha.K@Example.com")
        self.assertEqual(d.kind, "task")
        self.assertEqual(d.email, "asha.k@example.com")


class LlmDecisionParsing(unittest.TestCase):
    def test_accepts_well_formed_decision_in_any_language(self):
        d = vi.parse_llm_decision({"kind": "navigate", "panel": "orders", "reply": "Aapke orders khol raha hoon.",
                                   "language": "hinglish", "tone": "friendly", "email": None, "location": None})
        self.assertEqual(label(d), "navigate:orders")
        self.assertEqual(d.language, "hinglish")

    def test_rejects_malformed_or_unknown_values(self):
        self.assertIsNone(vi.parse_llm_decision("navigate"))
        self.assertIsNone(vi.parse_llm_decision({"kind": "place_order"}))
        self.assertIsNone(vi.parse_llm_decision({"kind": "navigate"}))                     # no panel
        self.assertIsNone(vi.parse_llm_decision({"kind": "navigate", "panel": "admin"}))  # unknown screen
        self.assertIsNone(vi.parse_llm_decision({"kind": "chat", "language": "xx"}))

    def test_ignores_extra_keys_including_a_password(self):
        d = vi.parse_llm_decision({"kind": "sign_up", "password": "hunter2hunter2", "email": "a at b",
                                   "reply": "ok", "ui_actions": [{"action": "PLACE_ORDER"}]})
        self.assertEqual(d.kind, "sign_up")
        self.assertIsNone(d.email)                                  # "a at b" is not an address
        out = vi.finalize(d, text="x", signed_in=False, engine="llm")
        self.assertNotIn("hunter2", json.dumps(out))
        self.assertNotIn("PLACE_ORDER", json.dumps(out))

    def test_empty_strings_become_null(self):
        d = vi.parse_llm_decision({"kind": "task", "panel": "", "reply": "", "email": "", "location": "null"})
        self.assertEqual((d.kind, d.panel, d.email, d.location), ("task", None, None, None))


class ServerRules(unittest.TestCase):
    def test_signed_in_task_is_handed_to_genie_untouched(self):
        d = vi.VoiceDecision(kind="task", reply="I added it!", language="en-IN")
        out = vi.finalize(d, text="add two dosa", signed_in=True, engine="llm")
        self.assertEqual((out["route"], out["task_text"]), ("task", "add two dosa"))
        self.assertEqual(out["voice_meta"]["spoken_reply"], "")      # the model may not narrate results
        self.assertEqual(out["voice_meta"]["ui_actions"], [{"action": "OPEN_PANEL", "panel": "genie"}])

    def test_signed_out_task_becomes_sign_in_and_keeps_the_request(self):
        d = vi.VoiceDecision(kind="task", language="en-IN")
        out = vi.finalize(d, text="show me veg dosa", signed_in=False, engine="offline")
        self.assertEqual((out["route"], out["kind"], out["auth_mode"]), ("ui", "sign_in", "sign_in"))
        self.assertEqual(out["task_text"], "show me veg dosa")
        self.assertIn("not signed in", out["voice_meta"]["spoken_reply"])
        self.assertEqual(out["voice_meta"]["ui_actions"], [{"action": "OPEN_PANEL", "panel": "auth"}])

    def test_signed_out_user_cannot_be_routed_into_account_screens(self):
        for panel in vi.ACCOUNT_PANELS:
            d = vi.VoiceDecision(kind="navigate", panel=panel, reply="Opening it.", language="hinglish")
            out = vi.finalize(d, text="x", signed_in=False, engine="llm")
            self.assertEqual(out["kind"], "sign_in", panel)
            self.assertIsNone(out["task_text"])
            self.assertIn("sign in", out["voice_meta"]["spoken_reply"].lower())

    def test_signed_out_user_may_browse_the_menu(self):
        d = vi.VoiceDecision(kind="navigate", panel="explore", language="en-IN")
        out = vi.finalize(d, text="show the menu", signed_in=False, engine="offline")
        self.assertEqual(out["voice_meta"]["ui_actions"], [{"action": "OPEN_PANEL", "panel": "explore"}])

    def test_navigation_close_and_sleep(self):
        nav = vi.finalize(vi.VoiceDecision(kind="navigate", panel="orders"), text="x", signed_in=True, engine="offline")
        self.assertEqual(nav["voice_meta"]["spoken_reply"], "Opening your orders.")
        close = vi.finalize(vi.VoiceDecision(kind="close"), text="x", signed_in=True, engine="offline")
        self.assertEqual(close["voice_meta"]["ui_actions"], [{"action": "CLOSE_PANELS"}])
        sleep = vi.finalize(vi.VoiceDecision(kind="sleep", language="hinglish"), text="x", signed_in=True, engine="llm")
        self.assertEqual(sleep["route"], "sleep")
        self.assertIn("Genie bolna", sleep["voice_meta"]["spoken_reply"])

    def test_signed_in_user_asking_to_sign_in_goes_to_profile(self):
        out = vi.finalize(vi.VoiceDecision(kind="sign_in"), text="x", signed_in=True, engine="offline")
        self.assertEqual(out["voice_meta"]["ui_actions"], [{"action": "OPEN_PANEL", "panel": "profile"}])
        self.assertIsNone(out["auth_mode"])

    def test_prefill_reply_and_no_password_field(self):
        pre = vi.AuthPrefill(email="a@b.co", address="Koramangala", city="Bengaluru", lat=12.93, lng=77.62,
                             serviceable=True)
        out = vi.finalize(vi.VoiceDecision(kind="sign_up"), text="x", signed_in=False, engine="llm", prefill=pre)
        self.assertEqual(out["auth_mode"], "sign_up")
        self.assertEqual(out["prefill"]["email"], "a@b.co")
        self.assertIn("email and delivery area", out["voice_meta"]["spoken_reply"])
        self.assertIn("password yourself", out["voice_meta"]["spoken_reply"])
        with self.assertRaises(ValidationError):
            vi.AuthPrefill(email="a@b.co", password="hunter2hunter2")
        far = vi.AuthPrefill(address="Leh", lat=34.1, lng=77.5, serviceable=False)
        out = vi.finalize(vi.VoiceDecision(kind="sign_up"), text="x", signed_in=False, engine="llm", prefill=far)
        self.assertIn("outside our delivery cities", out["voice_meta"]["spoken_reply"])
        missed = vi.finalize(vi.VoiceDecision(kind="sign_up"), text="x", signed_in=False, engine="llm",
                             location_missed=True)
        self.assertIn("couldn't find that area", missed["voice_meta"]["spoken_reply"])

    def test_model_reply_is_sanitised_and_capped(self):
        d = vi.VoiceDecision(kind="chat", reply="**Hi** see https://x.y/z \U0001F600 " + "ha " * 300)
        spoken_reply = vi.finalize(d, text="hello", signed_in=True, engine="llm")["voice_meta"]["spoken_reply"]
        self.assertLessEqual(len(spoken_reply), 240)
        self.assertNotIn("http", spoken_reply)
        self.assertNotIn("*", spoken_reply)

    def test_response_contract_keys(self):
        out = vi.finalize(vi.VoiceDecision(kind="chat"), text="hello", signed_in=True, engine="offline")
        self.assertEqual(sorted(out), ["auth_mode", "engine", "kind", "ok", "prefill", "route", "signed_in",
                                       "task_text", "voice_meta"])
        self.assertEqual(sorted(out["voice_meta"]), ["awaiting_confirmation", "detected_language", "detected_tone",
                                                     "privacy_shield_active", "spoken_reply", "tts_lang",
                                                     "ui_actions"])
        self.assertEqual(out["voice_meta"]["tts_lang"], "en-IN")


class OrderApprovalIsNeverInferred(unittest.TestCase):
    def test_only_the_exact_phrase_of_the_review_on_screen_approves(self):
        self.assertEqual(vi.review_command("Confirm order.", "quote"), "approve")
        self.assertEqual(vi.review_command("approve high value order", "second"), "approve")
        self.assertEqual(vi.review_command("Approve swap!", "swap"), "approve")
        self.assertEqual(vi.review_command("decline order", "quote"), "decline")

    def test_everything_else_is_not_an_approval(self):
        for said in ("yes", "ok", "confirm", "order it", "don't confirm order", "confirm order please",
                     "yes confirm order", "confirm the order", "haan kar do", "place order"):
            with self.subTest(said=said):
                self.assertIsNone(vi.review_command(said, "quote"))
        self.assertIsNone(vi.review_command("confirm order", "second"))   # high-value needs its own phrase
        self.assertIsNone(vi.review_command("confirm order", None))       # nothing on screen to approve


class Helpers(unittest.TestCase):
    def test_spoken_strips_markup_and_reads_money(self):
        out = vi.spoken("**Order** ready, see https://x.y/z `code` {\"k\":1} \u20b9240 in 35 min \U0001F600")
        for junk in ("http", "*", "{", "`", "\u20b9"):
            self.assertNotIn(junk, out)
        self.assertIn("rupees", out)
        self.assertIn("35 minutes", out)
        self.assertLessEqual(len(vi.spoken("ha " * 400)), 240)

    def test_language_cues(self):
        self.assertEqual(vi.detect_language("\u0b87\u0ba9\u0bcd\u0bb1\u0bc1"), "ta-IN")
        self.assertEqual(vi.speech_locale("hinglish"), "hi-IN")
        self.assertEqual(vi.speech_locale("nonsense"), "en-IN")

    def test_ui_action_allowlist(self):
        with self.assertRaises(ValidationError):
            vi.PrefillAuthField(field="password", value="hunter2")
        kept = vi.validate_ui_actions([{"action": "OPEN_PANEL", "panel": "cart"}, {"action": "PLACE_ORDER"},
                                       {"action": "OPEN_PANEL", "panel": "not_a_panel"}, {"action": "CLOSE_PANELS"}])
        self.assertEqual([a.action for a in kept], ["OPEN_PANEL", "CLOSE_PANELS"])


if __name__ == "__main__":
    unittest.main()
