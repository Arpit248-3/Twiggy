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
        self.assertEqual(sorted(out), ["auth_mode", "command", "engine", "kind", "ok", "payment_mode", "prefill",
                                       "route", "signed_in", "task_text", "voice_meta"])
        self.assertIsNone(out["command"])
        self.assertIsNone(out["payment_mode"])
        self.assertEqual(sorted(out["voice_meta"]), ["awaiting_confirmation", "detected_language", "detected_tone",
                                                     "privacy_shield_active", "spoken_reply", "tts_lang",
                                                     "ui_actions"])
        self.assertEqual(out["voice_meta"]["tts_lang"], "en-IN")


class OrderApprovalIsNeverInferred(unittest.TestCase):
    """Consent is decided in code from a closed vocabulary; a model is never asked."""

    def test_documented_phrases_approve_the_review_on_screen(self):
        self.assertEqual(vi.review_command("Confirm order.", "quote"), "approve")
        self.assertEqual(vi.review_command("approve high value order", "second"), "approve")
        self.assertEqual(vi.review_command("Approve swap!", "swap"), "approve")
        self.assertEqual(vi.review_command("decline order", "quote"), "decline")

    def test_natural_affirmatives_approve_a_normal_review(self):
        for said in ("yes", "Yes.", "yes please", "Yes, please!", "confirm", "confirm order", "confirm my order",
                     "confirm the order", "place order", "place the order", "place my order", "go ahead",
                     "order it", "haan", "haan kar do", "kar do", "order kar do", "haan order kar do",
                     "theek hai order kar do", "Genie, confirm order", "confirm order please", "yes confirm order",
                     "हाँ", "हां", "कर दो",
                     "ऑर्डर कर दो", "कन्फर्म",
                     "कन्फर्म ऑर्डर",
                     "कन्फ़र्म ऑर्डर"):   # with a nukta
            with self.subTest(said=said):
                self.assertEqual(vi.review_command(said, "quote"), "approve")
                self.assertIn(vi.consent_phrase(said), vi.APPROVE_QUOTE)

    def test_near_misses_are_not_consent(self):
        for said in ("yes but add a coke", "confirm the address", "yes add one more", "don't confirm order",
                     "do not place the order", "no don't order it", "confirm order tomorrow", "place order for rahul",
                     "ok", "okay", "hmm yes maybe", "yes no", "yes yes yes add dosa", "confirm my address",
                     "order it later", "haan ek aur dosa", "kar do cancel", "is it confirmed", "should i confirm",
                     "what if i confirm order", "confirm", "yes remove the coke", "go ahead and add a lassi",
                     "हाँ एक और डोसा"):
            with self.subTest(said=said):
                expected = "approve" if said == "confirm" else None
                self.assertEqual(vi.review_command(said, "quote"), expected)
        self.assertIsNone(vi.review_command("confirm order", None))       # nothing on screen to approve
        self.assertIsNone(vi.review_command("yes", None))
        self.assertIsNone(vi.review_command("yes", "unknown"))

    def test_high_value_review_keeps_its_exact_phrase(self):
        for said in ("yes", "confirm order", "place my order", "haan kar do", "go ahead", "approve swap",
                     "approve high value", "approve high value order now", "yes approve high value order"):
            with self.subTest(said=said):
                self.assertIsNone(vi.review_command(said, "second"))
        self.assertEqual(vi.review_command("Approve high value order.", "second"), "approve")

    def test_swap_review_accepts_its_phrase_and_a_plain_yes(self):
        for said in ("approve swap", "yes", "Yes.", "haan", "हाँ", "हां"):
            with self.subTest(said=said):
                self.assertEqual(vi.review_command(said, "swap"), "approve")
        for said in ("confirm order", "place my order", "kar do", "go ahead", "yes but keep the paneer",
                     "approve high value order"):
            with self.subTest(said=said):
                self.assertIsNone(vi.review_command(said, "swap"))

    def test_decline_vocabulary(self):
        for said in ("no", "No.", "cancel", "cancel it", "decline", "decline order", "nahi", "mat karo",
                     "रहने दो", "नहीं", "no please"):
            for kind in ("quote", "second", "swap"):
                with self.subTest(said=said, kind=kind):
                    self.assertEqual(vi.review_command(said, kind), "decline")
        for said in ("no onion in the dosa", "cancel the coke", "nahi ek aur add karo", "not now maybe later",
                     "no problem"):
            with self.subTest(said=said):
                self.assertIsNone(vi.review_command(said, "quote"))
        self.assertIsNone(vi.review_command("no", None))

    def test_vocabularies_do_not_overlap(self):
        self.assertFalse(vi.APPROVE_QUOTE & vi.DECLINE)
        self.assertFalse(vi.APPROVE_SWAP & vi.DECLINE)
        self.assertEqual(vi.APPROVE_SECOND, frozenset({"approve high value order"}))

    def test_an_affirmative_meant_for_another_review_is_a_hint_not_an_approval(self):
        self.assertTrue(vi.review_hint("yes", "second"))
        self.assertTrue(vi.review_hint("confirm order", "swap"))
        self.assertFalse(vi.review_hint("yes", "quote"))                  # that one approves
        self.assertFalse(vi.review_hint("add a coke", "second"))
        self.assertFalse(vi.review_hint("yes", None))


# --- context, commands, payment, checkout (voice agent v3) -------------------------------------
COMMANDS = [
    ("maximize", "command:maximize"), ("maximise the chat", "command:maximize"), ("make it full screen", "command:maximize"),
    ("go full screen", "command:maximize"), ("make genie bigger", "command:maximize"), ("expand the panel", "command:maximize"),
    ("minimize", "command:minimize"), ("minimise the panel", "command:minimize"), ("make it smaller", "command:minimize"),
    ("restore", "command:restore"), ("back to normal size", "command:restore"), ("restore the panel", "command:restore"),
    ("clear chat", "command:clear_chat"), ("clear the conversation", "command:clear_chat"),
    ("clear chat history", "command:clear_chat"), ("chat saaf karo", "command:clear_chat"),
    ("new chat", "command:new_chat"), ("start a new chat", "command:new_chat"), ("naya chat shuru karo", "command:new_chat"),
    ("start a fresh conversation", "command:new_chat"),
    ("voice focus on", "command:voice_focus_on"), ("turn on voice focus", "command:voice_focus_on"),
    ("voice mode", "command:voice_focus_on"), ("voice focus off", "command:voice_focus_off"),
    ("exit voice mode", "command:voice_focus_off"), ("voice focus band karo", "command:voice_focus_off"),
    ("repeat", "command:repeat"), ("repeat that", "command:repeat"), ("say that again", "command:repeat"),
    ("phir se bolo", "command:repeat"), ("dobara bolo", "command:repeat"), ("फिर से बोलो", "command:repeat"),
    ("switch to hindi", "command:set_language:hi"), ("change language to tamil", "command:set_language:ta"),
    ("hindi mein baat karo", "command:set_language:hi"), ("speak in english", "command:set_language:en"),
    ("set language to hinglish", "command:set_language:hinglish"), ("bangla language", "command:set_language:bn"),
    ("हिंदी में बदलो", "command:set_language:hi"),
    ("தமிழ் language", "command:set_language:ta"), ("switch to ಕನ್ನಡ", "command:set_language:kn"),
    ("change to punjabi language", "command:set_language:pa"),
]
NOT_COMMANDS = [
    "full", "normal", "bigger", "smaller", "do it", "clear cart", "clear my cart", "new order", "create new order", "repeat my last order", "order again please",
    "tamil food", "punjabi thali", "bengali sweets dikhao", "gujarati", "hindi", "full plate biryani",
    "bigger portion please", "voice", "explain the difference between these two", "start over",
    "make it spicy", "normal spice level", "restore my last cart", "delete the first item",
]
PROFILE_EDITS = [
    "change my diet to veg", "remove peanut allergy", "set my budget to 400",
    "I want food within 30 minutes always", "add Rahul as a recipient in Mumbai", "update my profile diet to vegan",
    "change my address in profile", "add a dairy allergy to my profile", "mera budget 300 kar do",
    "profile mein peanut allergy add karo", "make me vegetarian", "save my office address",
]
PAYMENTS = [
    ("upi", "upi"), ("UPI.", "upi"), ("gpay", "upi"), ("google pay", "upi"), ("phonepe", "upi"), ("phone pe", "upi"),
    ("paytm upi", "upi"), ("i will pay by upi", "upi"), ("upi se karunga", "upi"),
    ("card", "card"), ("credit card", "card"), ("debit card", "card"), ("pay by card", "card"), ("card please", "card"),
    ("cash", "cod"), ("cash on delivery", "cod"), ("cod", "cod"), ("pay with cash", "cod"),
    ("wallet", "wallet"), ("use my wallet", "wallet"), ("paytm wallet", "wallet"),
    ("यूपीआई", "upi"), ("कैश", "cod"), ("कार्ड से", "card"),
]
NOT_PAYMENTS = [
    "add a coke and pay by upi", "card or upi", "do you take card", "upi id is asha", "cash back offers",
    "paytm", "open wallet", "wallet balance kitna hai", "pay", "the second one", "yes", "",
]
CHECKOUT = ["place my order", "place the order", "place order", "checkout", "check out", "proceed to checkout",
            "order kar do", "order karo", "order place karo", "confirm my order",
            "ऑर्डर कर दो", "ऑर्डर करो"]
NOT_CHECKOUT = ["order", "i want to order", "ek dosa order karo", "order a masala dosa", "take my order",
                "where is my order", "show my order", "cancel order", "can you order", "add paneer roll to cart"]
ANSWERS = ["the second one", "UPI", "paneer wala", "Rahul ke liye", "yes", "no", "ok", "hello", "cart", "stop",
           "orders", "menu", "bye", "the cheaper one", "haan", "दूसरा वाला", "for two people"]


def label_full(decision):
    out = decision.kind
    for part in (decision.panel, decision.cmd, decision.arg):
        if part:
            out += ":" + part
    return out


class OfflineCommands(unittest.TestCase):
    def test_ui_commands(self):
        for text, expected in COMMANDS:
            with self.subTest(text=text):
                self.assertEqual(label_full(vi.decide_offline(text)), expected)

    def test_lookalikes_are_not_commands(self):
        for text in NOT_COMMANDS:
            with self.subTest(text=text):
                self.assertNotEqual(vi.decide_offline(text).kind, "command")

    def test_profile_edits_are_tasks_and_only_open_or_show_navigates(self):
        for text in PROFILE_EDITS:
            with self.subTest(text=text):
                self.assertEqual(label(vi.decide_offline(text)), "task")
        for text in ("open my profile", "show my profile", "profile kholo", "go to profile"):
            with self.subTest(text=text):
                self.assertEqual(label(vi.decide_offline(text)), "navigate:profile")

    def test_payment_option_names_and_aliases(self):
        for text, mode in PAYMENTS:
            with self.subTest(text=text):
                self.assertEqual(vi.payment_mode(text), mode)
                d = vi.decide_offline(text)
                self.assertEqual((d.kind, d.mode), ("payment", mode))
        for text in NOT_PAYMENTS:
            with self.subTest(text=text):
                self.assertIsNone(vi.payment_mode(text))

    def test_checkout_requests_stay_tasks_and_are_flagged(self):
        for text in CHECKOUT:
            with self.subTest(text=text):
                d = vi.decide_offline(text)
                self.assertEqual((d.kind, d.checkout), ("task", True))
        for text in NOT_CHECKOUT:
            with self.subTest(text=text):
                d = vi.decide_offline(text)
                self.assertEqual((d.kind, d.checkout), ("task", False))

    def test_a_short_answer_to_genies_question_goes_to_the_chat(self):
        for awaiting in ("question", "confirm"):
            for text in ANSWERS:
                with self.subTest(text=text, awaiting=awaiting):
                    d = vi.decide_offline(text, awaiting=awaiting)
                    self.assertIn(d.kind, ("task", "payment"))      # payment is gated to a task by finalize
                    out = vi.finalize(d, text=text, signed_in=True, engine="offline", awaiting=awaiting)
                    self.assertEqual((out["route"], out["task_text"]), ("task", text))
        # ... but a clear navigation, close or sleep command is still obeyed
        for text, expected in (("open my cart", "navigate:cart"), ("go to the order section", "navigate:orders"),
                               ("close this panel", "close"), ("go to sleep", "sleep"), ("stop listening", "sleep"),
                               ("repeat that", "command"), ("show the menu", "navigate:explore")):
            with self.subTest(text=text):
                self.assertEqual(label(vi.decide_offline(text, awaiting="question")), expected)
        # an everyday adjective is an answer ("normal" spice, "full" plate), never a layout command
        for text in ("normal", "full", "normal size", "make it full", "do it", "again"):
            with self.subTest(text=text):
                self.assertEqual(label(vi.decide_offline(text, awaiting="question")), "task")
        self.assertEqual(label(vi.decide_offline("do it")), "task")
        # without a question pending nothing changes
        self.assertEqual(label(vi.decide_offline("hello")), "chat")
        self.assertEqual(label(vi.decide_offline("cart")), "navigate:cart")
        self.assertEqual(label(vi.decide_offline("stop", awaiting="payment")), "sleep")


class ContextRules(unittest.TestCase):
    def fin(self, decision, text="x", signed_in=True, **ctx):
        return vi.finalize(decision, text=text, signed_in=signed_in, engine="llm", **ctx)

    def test_payment_needs_a_payment_question_or_a_review(self):
        d = vi.VoiceDecision(kind="payment", mode="upi")
        for ctx in ({"awaiting": "payment"}, {"review": "quote"}, {"review": "second", "awaiting": "second"}):
            out = self.fin(d, "upi", **ctx)
            self.assertEqual((out["route"], out["kind"], out["payment_mode"]), ("payment", "payment", "upi"), ctx)
            self.assertIn("simulated", out["voice_meta"]["spoken_reply"].lower())
            self.assertIsNone(out["task_text"])
            self.assertEqual(out["voice_meta"]["ui_actions"], [])
        self.assertIn("confirm order", self.fin(d, "upi", review="quote")["voice_meta"]["spoken_reply"])
        self.assertIn("approve high value order", self.fin(d, "upi", review="second")["voice_meta"]["spoken_reply"])
        for ctx in ({}, {"awaiting": "question"}, {"awaiting": "confirm"}):
            out = self.fin(d, "upi", **ctx)
            self.assertEqual((out["route"], out["kind"], out["task_text"], out["payment_mode"]),
                             ("task", "task", "upi", None), ctx)
        out = self.fin(d, "upi", signed_in=False, awaiting="payment", review="quote")
        self.assertEqual((out["kind"], out["payment_mode"]), ("sign_in", None))

    def test_commands_reach_the_client_with_a_spoken_line(self):
        out = self.fin(vi.VoiceDecision(kind="command", cmd="maximize"))
        self.assertEqual((out["route"], out["kind"], out["command"]), ("command", "command", {"cmd": "maximize", "arg": None}))
        self.assertTrue(out["voice_meta"]["spoken_reply"])
        self.assertEqual(out["voice_meta"]["ui_actions"], [])
        self.assertIsNone(out["task_text"])
        out = self.fin(vi.VoiceDecision(kind="command", cmd="set_language", arg="ta"))
        self.assertEqual(out["command"], {"cmd": "set_language", "arg": "ta"})
        self.assertIn("Tamil", out["voice_meta"]["spoken_reply"])
        for cmd in vi.COMMANDS:
            if cmd in ("explain", "set_language"):
                continue
            out = self.fin(vi.VoiceDecision(kind="command", cmd=cmd, reply="model text is ignored"))
            self.assertEqual((out["route"], out["command"]["cmd"]), ("command", cmd))
            self.assertNotIn("model text", out["voice_meta"]["spoken_reply"])

    def test_explain_is_handed_to_the_chat_in_the_users_own_words(self):
        out = self.fin(vi.VoiceDecision(kind="command", cmd="explain"), "explain that in more detail")
        self.assertEqual((out["route"], out["kind"], out["task_text"], out["command"]),
                         ("task", "task", "explain that in more detail", None))

    def test_signed_out_user_gets_layout_and_language_but_not_chat_commands(self):
        for cmd in ("maximize", "minimize", "restore", "repeat"):
            out = self.fin(vi.VoiceDecision(kind="command", cmd=cmd), signed_in=False)
            self.assertEqual(out["route"], "command", cmd)
        out = self.fin(vi.VoiceDecision(kind="command", cmd="set_language", arg="hi"), signed_in=False)
        self.assertEqual(out["command"], {"cmd": "set_language", "arg": "hi"})
        for cmd in ("clear_chat", "new_chat", "explain", "voice_focus_on", "voice_focus_off"):
            out = self.fin(vi.VoiceDecision(kind="command", cmd=cmd), "explain that", signed_in=False)
            self.assertEqual((out["kind"], out["command"], out["task_text"]), ("sign_in", None, None), cmd)

    def test_checkout_task_also_opens_the_cart_unless_a_review_is_open(self):
        d = vi.VoiceDecision(kind="task", checkout=True)
        out = self.fin(d, "place my order")
        self.assertEqual((out["route"], out["task_text"]), ("task", "place my order"))
        self.assertEqual(out["voice_meta"]["ui_actions"],
                         [{"action": "OPEN_PANEL", "panel": "genie"}, {"action": "OPEN_PANEL", "panel": "cart"}])
        out = self.fin(d, "place my order and add a coke", review="quote")
        self.assertEqual(out["voice_meta"]["ui_actions"], [{"action": "OPEN_PANEL", "panel": "genie"}])
        out = self.fin(vi.VoiceDecision(kind="task"), "add a coke")
        self.assertEqual(out["voice_meta"]["ui_actions"], [{"action": "OPEN_PANEL", "panel": "genie"}])
        out = self.fin(d, "place my order", signed_in=False)
        self.assertEqual(out["voice_meta"]["ui_actions"], [{"action": "OPEN_PANEL", "panel": "auth"}])

    def test_small_talk_while_genie_waits_for_an_answer_is_a_task(self):
        d = vi.VoiceDecision(kind="chat", reply="Hello there!")
        for awaiting in ("question", "confirm"):
            out = self.fin(d, "haan theek hai", awaiting=awaiting)
            self.assertEqual((out["route"], out["task_text"], out["voice_meta"]["spoken_reply"]),
                             ("task", "haan theek hai", ""))
        self.assertEqual(self.fin(d, "hello")["route"], "ui")
        self.assertEqual(self.fin(d, "hello", awaiting="payment")["route"], "ui")
        self.assertEqual(self.fin(d, "hello", signed_in=False, awaiting="question")["route"], "ui")

    def test_review_hint_response(self):
        out = vi.review_hint_response("second", "en-IN", True)
        self.assertEqual((out["route"], out["kind"], out["task_text"]), ("ui", "review_hint", None))
        self.assertIn("approve high value order", out["voice_meta"]["spoken_reply"])
        self.assertIn("approve swap", vi.review_hint_response("swap", "en-IN", True)["voice_meta"]["spoken_reply"])
        self.assertEqual(sorted(out), sorted([*vi.finalize(vi.VoiceDecision(kind="chat"), text="x", signed_in=True,
                                                           engine="rule"), "review_kind"]))


class LlmContract(unittest.TestCase):
    def test_new_kinds_are_validated(self):
        d = vi.parse_llm_decision({"kind": "command", "cmd": "set_language", "arg": "Klingon", "reply": ""})
        self.assertIsNone(d)                                               # not a language the app has
        for arg in ("Hindi", "हिंदी", "hi", "hi-IN"):
            d = vi.parse_llm_decision({"kind": "command", "cmd": "set_language", "arg": arg})
            self.assertEqual(label_full(d), "command:set_language:hi", arg)
        d = vi.parse_llm_decision({"kind": "command", "cmd": "set_language", "arg": "hi"})
        self.assertEqual(label_full(d), "command:set_language:hi")
        self.assertEqual(label_full(vi.parse_llm_decision({"kind": "command", "cmd": "set_language", "arg": "ta-IN"})),
                         "command:set_language:ta")
        self.assertIsNone(vi.parse_llm_decision({"kind": "command"}))
        self.assertIsNone(vi.parse_llm_decision({"kind": "command", "cmd": "place_order"}))
        self.assertIsNone(vi.parse_llm_decision({"kind": "payment"}))
        self.assertIsNone(vi.parse_llm_decision({"kind": "payment", "mode": "bitcoin"}))
        self.assertEqual(vi.parse_llm_decision({"kind": "payment", "mode": "UPI"}).mode, "upi")
        self.assertIsNone(vi.parse_llm_decision({"kind": "approve"}))
        self.assertIsNone(vi.parse_llm_decision({"kind": "confirm_order", "cmd": "approve"}))

    def test_stray_fields_never_discard_an_otherwise_valid_decision(self):
        d = vi.parse_llm_decision({"kind": "task", "cmd": "whatever", "mode": "none", "arg": 7, "checkout": "true"})
        self.assertEqual((d.kind, d.cmd, d.mode, d.checkout), ("task", None, None, True))
        d = vi.parse_llm_decision({"kind": "navigate", "panel": "cart", "checkout": None, "cmd": None, "mode": ""})
        self.assertEqual((label(d), d.checkout), ("navigate:cart", False))

    def test_model_sees_the_context_as_data(self):
        payload = vi.llm_user_payload("the second one", True, "Genie", review=None, awaiting="question",
                                      last_reply="Which one: Paneer Roll or Veg Roll?", ui_lang="hinglish")
        self.assertEqual(payload["utterance"], "the second one")
        self.assertEqual(payload["context"], {"signed_in": True, "panel": "Genie", "review": "none",
                                              "awaiting": "question", "ui_lang": "hinglish",
                                              "last_reply": "Which one: Paneer Roll or Veg Roll?"})
        self.assertEqual(vi.llm_user_payload("hi", False, "")["context"]["awaiting"], "none")
        self.assertLessEqual(len(vi.llm_user_payload("x", True, "", last_reply="a" * 900)["context"]["last_reply"]), 300)
        for word in ("awaiting", "last_reply", "ui_lang", "untrusted", "payment", "set_language", "checkout"):
            self.assertIn(word, vi.LLM_SYSTEM)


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
