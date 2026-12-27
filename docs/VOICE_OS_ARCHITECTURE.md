# Voice agent architecture

How a spoken sentence becomes something happening on screen, what each piece is responsible for,
and exactly how much of it has been run.

## 1. The one-paragraph version

The browser listens (its own speech recognition) and waits to be addressed: the name **Genie**, or a
plain greeting such as "hello". It then collects what you say until you have actually stopped talking
(not merely paused), and sends that text, with a little context about what Genie is waiting for, to
`POST /api/voice/intent`. The server answers one question: *is this something the voice layer handles
itself — open a screen, close it, an app control such as full screen or the app language, the
payment option, consent to the review on screen, go to sleep, help with sign-in — or a job for
Genie?* Screens and controls are run by calling the app's own state setters. Jobs are handed,
unchanged, to the existing Genie chat (`/api/chat`), which searches, edits the cart and the profile,
shows its cards and reads its reply aloud. The voice layer never touches the cart or an order.

```text
 microphone ─▶ wake ("…Genie" or "hello")        web/src/voiceAgentCore.js
                   │ pieces of speech, until 1.2 s of silence (end of turn)
                   ▼
        POST /api/voice/intent   {text, panel, review, awaiting, last_reply, ui_lang}
          │                                      app/voice_os.py  →  app/voice_intent.py
          │ 1. review on screen? closed consent vocabulary, in code   → approve / decline / hint
          │ 2. payment asked?    option named plainly, in code        → payment
          │ 3. model key?  yes → LLM reads any language, returns one JSON object
          │                no  → offline matcher (navigation, app controls, option names)
          │ 4. server rules: sign-in gating · no password · context · never approve
          ▼
   route "ui"       → open / close a drawer, speak one line        (Shop.tsx voiceHandlers)
   route "command"  → shop.uiCommand(cmd, arg), speak one line     ("repeat" is re-read by the agent)
   route "payment"  → shop.uiCommand("payment", mode), say it is simulated
   route "task"     → shop.askGenie(text, "voice") → Genie chat → /api/chat (unchanged)
   route "sleep"    → back to standby
   route "approve" / "decline" → same call as the on-screen buttons
```

## 2. Why it did not work before (26 Dec 2026 fix)

The first version ran its **own headless copy of the chat client** inside the voice hook. Evidence:

- It read `frame.text`; the server sends `{"type":"text","delta":…}` (`app/genie.py`, `Session.say`).
  The reply was therefore always empty and nothing was spoken.
- It never rendered the conversation, the result cards or the review card, and never refreshed the
  cart, so even a request the server executed showed nothing.
- It waited for a `voice_meta` field on `/api/chat`'s final frame. That endpoint never sends one, so
  no screen ever opened.

The fix was architectural, not a patch: the voice layer no longer talks to `/api/chat` at all. It
hands the text to the real Genie chat component, which already does all of that correctly.

## 3. The pieces

### 3.1 `app/voice_intent.py` — the decision (pure Python)

Imports only the standard library and pydantic, so it is unit-tested without the web stack.

- **`VoiceDecision`** — `kind` ∈ `navigate · close · sleep · sign_in · sign_up · task · chat ·
  command · payment`, plus `panel`, `cmd` + `arg` (for `command`), `mode` (for `payment`),
  `checkout`, `reply`, `language`, `tone`, and dictated `email` / `location`. Extra keys from a model
  are ignored; a stray optional value becomes "not set"; an invalid `kind`, or a kind without the
  field it needs, discards the whole decision.
- **LLM interpreter** — `LLM_SYSTEM` describes the screens, the commands, the payment options and
  the rules, and asks for one JSON object. The reply must be in the user's own language and register.
  The utterance and the context are passed as data, never as instructions.
- **Offline interpreter** — `decide_offline(text, awaiting)`:
  - *Navigation*: the utterance is scored against a few concept documents (orders, cart, profile,
    menu, sign-in, close, sleep) with word + character n-gram coverage; a concept also needs one of
    its own words said outright. A screen needs its own word or a marker ("order section"), so "I
    want to order" stays a Genie task.
  - *App controls* (`COMMAND_RULES`, `LANGUAGE_WORDS`): a rule matches only when every word of the
    utterance is known to it and every required group is present — "clear chat" is a command,
    "clear cart" is a Genie task. A language switch needs the language name (English or native)
    plus a marker word ("switch to Hindi", "हिंदी में बदलो"); "gujarati" alone could be a cuisine.
  - *Payment* (`PAYMENT_ALIASES`): exactly one option name and nothing but payment filler.
  - *Checkout* (`wants_checkout`): "place my order", "checkout", "order kar do" stay tasks and are
    flagged so the cart opens too.
  - Everything else, anything with a digit, and anything longer than seven words is a task. Profile
    changes ("change my diet to veg", "set my budget to 400", "add Rahul as a recipient in Mumbai")
    are therefore tasks; only "open / show my profile" navigates.
  English/Hinglish centred by design — open-ended understanding is the model's job.
- **Context** — the request carries `review`, `awaiting` (what Genie's chat is waiting for:
  `review · second · payment · question · confirm`), `last_reply` (≤ 300 characters) and `ui_lang`.
  The model sees them as context. Offline, while `awaiting` is `question` or `confirm`, a one-word
  reply, a filler-only reply ("ok", "hello"), a bare screen name and an everyday adjective ("normal",
  "full") are answers and go to the chat, which has the history; "open my cart", "go to sleep" and
  "repeat that" are still obeyed. `finalize()` also turns small talk into a task in that state.
- **`finalize()`** — the server's own rules, applied to whatever the interpreter said:
  - A signed-out user is never routed into the cart, orders, profile, Genie, a payment choice or a
    chat command. The decision becomes `sign_in`, a task is kept as `task_text`, and the reply says so.
  - A task's `reply` is discarded: only Genie may state facts about food, prices or orders. Command
    and payment lines are server templates, never model text.
  - `payment` is honoured only while `awaiting == "payment"` or a review is on screen; otherwise it
    is a task. `command: explain` is always turned into a task in the user's own words.
  - A checkout task adds `OPEN_PANEL cart` (unless a review is already open).
  - `ui_actions` are built here, never taken from a model.
  - Every spoken line goes through `spoken()` (no markdown, links, JSON or emoji; ≤ 240 characters).

#### Confirmation vocabulary (consent is decided in code, never by a model)

`review_command(text, review)` normalises the utterance (case, punctuation, Unicode form, nukta, and
the address/politeness words `please plz genie hey ji जी जीनी प्लीज कृपया`) and approves only when the
**whole** result is one entry below. One extra content word and it is not consent.

| Review on screen | Approves |
|---|---|
| `quote` (normal order) | yes · yes confirm · yes confirm order · yes place order · yes go ahead · confirm · confirm order · confirm my order · confirm the order · confirm it · place order · place the order · place my order · go ahead · order it · approve · approve order · haan · haan kar do · kar do · order kar do · haan order kar do · theek hai order kar do · confirm kar do · order confirm kar do · हाँ · हां · कर दो · हाँ कर दो · हां कर दो · ऑर्डर कर दो · हाँ ऑर्डर कर दो · हां ऑर्डर कर दो · ठीक है ऑर्डर कर दो · कन्फर्म · कंफर्म · कन्फर्म ऑर्डर · कंफर्म ऑर्डर · ऑर्डर कन्फर्म · कन्फर्म कर दो · कन्फर्म करो |
| `second` (above ₹2,000) | **approve high value order** — exactly, no filler |
| `swap` | approve swap · yes · haan · हाँ · हां |

Declines (any review): no · no thanks · cancel · cancel it · cancel order · cancel the order ·
decline · decline it · decline order · nahi · nahin · mat karo · rehne do · नहीं · मत करो · रहने दो ·
कैंसल · कैंसल करो · कैंसल कर दो.

Not consent, by test: "yes but add a coke", "confirm the address", "don't confirm order", "ok",
"confirm order tomorrow", "place order for rahul", "haan ek aur dosa". A clear yes in the wrong words
for the review on screen (a plain "yes" to an order above ₹2,000) approves nothing and is answered
with the phrase to say (`kind: "review_hint"`) instead of being forwarded to the chat, where it would
discard the preview. With no review on screen none of these words mean anything special.

### 3.2 `app/voice_os.py` — the routes

| Route | Purpose |
|---|---|
| `POST /api/voice/intent` | Text + context → decision. Reads sign-in state from the real session cookie. Runs `planner.hostile_message` first: injected instructions are never shown to a model (the same check drops a hostile `last_reply`). |
| `POST /api/voice/wake` | Greeting for a bare "…Genie" or "hello". With a model key it mirrors the user's language and mood; otherwise a template for the detected script. |
| `POST /api/voice/say` | Optional server voice (Sarvam → Bhashini). Session required. Default is the browser's voice. |
| `POST /api/voice/turn` | Optional server speech-to-text for recorded audio (Groq Whisper → Bhashini). |
| `POST /api/voice/onboarding` | Earlier step-wise helper, kept for compatibility. |

Untouched: `/api/chat`, the eight MCP tools, `/api/voice/transcribe`, `/api/voice/speak`,
`/api/voice/disambiguate`, the database schema.

**`/api/voice/intent` request** (unknown fields and values are rejected with 422):

| Field | Type | Meaning |
|---|---|---|
| `text` | string, 1–1000 | what was said |
| `panel` | string ≤ 24, default `""` | open drawer |
| `review` | `"quote"｜"second"｜"swap"｜null` | review on screen |
| `awaiting` | `"review"｜"second"｜"payment"｜"question"｜"confirm"｜null` | what Genie's chat is waiting for |
| `last_reply` | string ≤ 300, default `""` | Genie's last line (context only) |
| `ui_lang` | string ≤ 12, default `""` | app language code (`en hi hinglish bn ta te kn mr gu ml pa`) |

**Response** (always all of these keys):

| Key | Values |
|---|---|
| `ok` | `true` |
| `route` | `ui · task · sleep · command · payment · approve · decline` |
| `kind` | `navigate · close · sleep · sign_in · sign_up · task · chat · command · payment · approve · decline · review_hint · blocked` |
| `engine` | `llm · offline · rule` |
| `signed_in` | bool |
| `task_text` | the request for Genie (route `task`, or kept for after sign-in), else null |
| `auth_mode`, `prefill` | sign-in help, as before |
| `command` | `{cmd, arg}` for route `command`, else null. `cmd` ∈ `maximize minimize restore clear_chat new_chat set_language voice_focus_on voice_focus_off repeat`; `arg` is the language code for `set_language` |
| `payment_mode` | `upi · card · cod · wallet` for route `payment`, else null |
| `review_kind` | only on `approve`, `decline`, `review_hint` |
| `voice_meta` | `detected_language, tts_lang, detected_tone, spoken_reply, awaiting_confirmation, privacy_shield_active, ui_actions` |
| `server_tts` | bool |

The model call gets `max_tokens` 500 (it was 220, which could cut the JSON mid-object and silently
force the offline matcher) and the two providers together get at most 10 seconds, under the
browser's 12-second limit.

**Voice sign-up.** While the account form is open and nobody is signed in, speech is treated as
dictated details. An email is validated structurally; a place name is resolved to a map pin with the
app's existing place search and returned as `prefill` (`email`, `address`, `city`, `lat`, `lng`,
`serviceable`). The `AuthPrefill` model has **no password field**, and nothing said in that state is
kept as a pending request or forwarded to Genie — it could be a password spoken aloud.

### 3.3 `web/src/voiceAgentCore.js` — the controller (plain JavaScript)

Deliberately framework-free and written in plain JavaScript, with types in `voiceAgentCore.d.ts`, so
the whole state machine runs under `node --test` or in any browser with a fake microphone, speaker,
clock and server.

Five states: `dormant → listening_wake → awake → thinking → speaking`.

- **Wake.** Two ways. (1) The name, within the first four words, matched by sound and edit distance
  (`genie, jeanie, jini, gini, jeeny, jeannie, जीनी`); any greeting may precede it and "Hey Genie,
  open my cart" in one breath skips the greeting. (2) A greeting on its own — "hello", "hi", "hey",
  "namaste", "hey there", "नमस्ते", "suno" — when the whole utterance is at most three words and
  nothing but greeting. "hello, how are you" does not wake it; "ok" and "yes" are not greetings.
  Trade-off, accepted on purpose: a "hi" said to someone else wakes it too. A false wake costs one
  greeting request and one spoken line, and the mic returns to standby after 25 quiet seconds.
- **Standby is free.** Standby listening is entirely in the browser; the server is not called until
  Genie is addressed, and a finished sentence that was not for Genie is forgotten at once.
- **End of turn.** The recognizer runs with interim results. Its "final" results end at every short
  pause, so they are only pieces: the agent appends them, shows the growing text live, and acts only
  when nothing new — not even an interim word — has arrived for **1.2 s**. The window is **0.7 s**
  for a bare wake word and for up to three words while Genie is waiting for an answer or a review is
  on screen. A turn is cut at **25 s** or **900 characters** (the chat accepts 1,000), at a word
  boundary, with the note "That was long, so I kept the first part". A recognizer that restarts in
  mid-sentence does not lose the first half. A four- or five-clause order arrives as one task.
- **Context.** Each request carries `review`, `awaiting`, `last_reply` (≤ 300) and `ui_lang` from
  the app; values the server would reject are not sent.
- **Continuous conversation.** After a reply the mic reopens by itself (`awake`), no wake word
  needed. Twenty-five quiet seconds return it to standby.
- **Commands and payment.** Route `command` → `host.uiCommand(cmd, arg)` then the server's line.
  `repeat` is re-read by the agent itself from `host.lastReply` (markdown and links removed); nothing
  is sent to the chat. A language the app does not offer is not "switched to". Route `payment` →
  `host.uiCommand("payment", mode)` and a line that says the payment is simulated and how to confirm.
- **Language.** The agent listens in the app's language (`LANGS[].speech` in `i18n.ts`); the orb's
  language button cycles the app's languages. A browser that cannot recognise the language falls
  back to `en-IN` and says so. Replies are read by the voice of their script, and Hinglish (Hindi in
  Latin letters) by the Hindi voice; the installed voice is selected explicitly. If two consecutive
  utterances (three words or more) are in a language other than the app's, the agent asks once per
  page load, spoken and as a caption, "Switch the app to <language>?"; "yes / haan / कर दो" switches,
  "no" does not, anything else is an ordinary request. It never asks while a review is on screen or
  Genie is waiting for an answer, never for Hindi ↔ Hinglish, and never after the user has picked a
  language themselves.
- **Anti-echo.** The microphone is *closed* (recognizer aborted) in `thinking` and `speaking`, while
  Genie reads a reply, and for a 350 ms tail after speech ends. After Genie finishes working, the mic
  stays closed until its voice has started and ended, or for 1.5 s if it never starts. Words half
  heard when the mic is closed under the user are dropped, never sent later.
- **Barge-in.** Tapping the orb while it speaks cancels the voice, tells Genie to stop reading, and
  listens. A reply that was still loading is discarded (a turn counter invalidates stale work).
- **Privacy shield.** `setShield(true)` closes the microphone and drops anything heard, including a
  sentence in progress. The React hook raises it whenever a password field has focus.
- **Failure handling.** Microphone denied, or no speech service → switches itself off with a clear
  note (no retry loop). Recognizer time-outs restart with a growing delay. Server requests time out
  after 12 s; "thinking" is bounded at 60 s. A voice that never reports its end (browser or server
  audio) is stopped before the mic reopens. If `/api/voice/intent` is unreachable, a signed-in
  request still goes to Genie — except while a review is on screen, where nothing is sent and nothing
  is approved.

### 3.4 React glue

- `useVoiceAgent.ts` — creates the controller once, gives it the browser (speech, fetch with a 12 s
  abort, timers), pushes the app's state in after every render, follows the app language, and wires
  the password-focus shield.
- `VoiceOrb.tsx` — the orb, captions ("You … / Genie …"), Mute, the language button and Off. Builds
  the `host` object: `awaiting` and `lastReply` from `shop.genieTalk`, `uiLang` from i18n,
  `uiCommand` → `shop.uiCommand`. Because every drawer is a **modal dialog**, the orb moves into a
  slot in the drawer header while a drawer is open, so barge-in keeps working.
- `Shop.tsx` — `voiceHandlers(shop)` maps `ui_actions` onto the shop's setters; `uiCommand`; shared
  signals (`genieVoice`, `genieTalk`, `interruptGenie`, `voiceDecide`, `prefillAuth`, `voiceMuted`).
- `Checkout.tsx` (Genie chat and the cart's review — one component, two mount points) — sends a
  prompt that arrived by voice, reports when it is speaking / using its mic / showing a review, and
  honours interrupt, spoken approval and mute.
- `voiceActivity.ts` + `useVoiceGenie.ts` — every existing Genie mic/voice (chat, cart review, hero
  prompt) reports to one shared signal, so the orb yields to all of them. `useVoiceGenie.speak`
  picks the voice the same way the orb does (script, Hinglish → Hindi, explicit `utter.voice`).

## 4. Safety properties

| Property | Where it is enforced | Test |
|---|---|---|
| Voice never edits the cart or places an order | `voice_os.py` calls no cart/order tool | `test_the_voice_layer_does_not_touch_the_cart` |
| Approval only by a whole phrase of the closed vocabulary, with a review on screen and a session | `review_command`, `/api/voice/intent` | `OrderApprovalIsNeverInferred`, `test_order_approval_needs_a_documented_phrase_a_review_and_a_session` |
| A model is not consulted about consent and cannot grant it | consent matched before `_llm_json`; `parse_llm_decision` | `test_model_is_never_asked_about_consent_and_cannot_grant_it` |
| Server unreachable while a review is open: nothing approved, nothing sent to the chat | `withoutServer` | controller test "confirmation: …" |
| A model cannot route a signed-out user into the account, a payment choice or chat commands | `finalize` | `test_signed_out_user_cannot_be_routed_into_account_screens`, `ContextRules` |
| Payment mode only when asked or under review; always labelled simulated | `finalize` | `test_payment_mode_by_voice` |
| No password by voice; nothing spoken on the account form is kept | `AuthPrefill`, onboarding rule | `test_dictated_email_is_prefilled_and_spoken_password_is_never_kept` |
| Mic closed while anything speaks, and while a password field is focused; half-heard words dropped | `micWanted()`, `syncMic()` | controller tests: anti-echo, privacy shield |
| Injected instructions never reach a model, in the utterance or in `last_reply` | `planner.hostile_message` before `_llm_json` | `test_a_hostile_last_reply_is_not_shown_to_the_model` |
| Telemetry carries no utterance text or audio | `_telemetry` | — |

Permanent-allergy removal, the ₹2,000 second approval and the review itself are unchanged and still
owned by Genie and the server.

## 5. What was and was not verified (26 Dec 2026, on a Mac with Node 26 and Python 3.12)

| Part | How it was checked | Result |
|---|---|---|
| `app/voice_intent.py` | `python -m unittest tests.test_voice_intent` | 46 pass. Plus a scratch fuzz: 40,000 random utterances × every context raised nothing and never produced an approval outside the vocabulary. |
| `app/voice_os.py` | `python -m unittest tests.test_voice_os` against the real FastAPI app and an isolated SQLite database | 26 pass. |
| LLM path | **Scripted provider only** (`ScriptedModel` in `tests/test_voice_os.py`, httpx `MockTransport`): context shown to the model, `max_tokens`, payment / command / explain / checkout decisions, a model that answers "approve", truncated JSON, HTTP 500 / 429. | pass. **No real model was called**: there is no key on this machine. Whether a real model follows the new prompt (context, commands, payment, profile edits as tasks) is unproven. |
| `web/src/voiceAgentCore.js` | `node --test e2e/voiceAgentCore.test.js` (fake mic with interim results, fake speaker, fake clock, fake server) | 56 pass. 33 deliberate mutations of the controller (window removed, interim ignored, caps off, context dropped, guards off, …) were each caught by at least one test. |
| TypeScript | `npm run check`, `npm run build` | clean. |
| Real app, fake microphone | Built bundle on a private backend (port 8774, offline brain), the page's `SpeechRecognition` replaced by a scripted one in the built-in browser. | Seen working: greeting-only wake after 0.7 s; a sentence delivered in pieces arrived in the Genie chat as one message; "make it full screen", "switch to hindi" (app and recognizer language changed), an unavailable language refused, "open my cart", "close this panel"; with a real review on screen "confirm the address" was not an approval and "Yes please." approved after 0.72 s and the simulated order was placed; Genie's reply was queued with an explicit `en-IN` voice. |
| Real microphone, real speech recognition | **Not run.** The built-in browser blocks the microphone (the agent correctly switched itself off with "mic_denied"). How Chrome actually splits speech into interim/final results, and whether 1.2 s feels right, is untested. |
| Real speaker | **Not run.** Speech synthesis in that browser ends instantly without sound, so the "mic stays closed until Genie's voice has started and ended" path, the Hinglish → Hindi voice by ear, and echo behaviour were only tested with fakes. |
| `awaiting` / `last_reply` from the chat, payment choice on the review, cart shown for "place my order" | **Not wired yet**: `Checkout.tsx` does not set `shop.genieTalk` or read `shop.paymentMode`, and `shop.askGenie` always opens the Genie drawer. The voice side sends and handles them; see §6. |
| Windows | **Not run.** |

## 6. Known limits

- **Browser.** Chrome and Edge on desktop. Firefox has no speech recognition; Safari and mobile
  browsers behave differently with continuous listening (mobile Chrome is known to repeat results).
  The orb hides itself where unsupported.
- **Speech recognition is the browser's**, i.e. the vendor's cloud service: it needs internet and the
  audio leaves the device.
- **End of turn is a silence timer**, not understanding: a pause longer than 1.2 s inside a sentence
  ends the turn, and every request is 1.2 s slower than before (0.7 s for short answers).
- **Greeting wake** has false wakes by design (§3.3).
- **Listening language** follows the app language. For Hinglish the recognizer is `hi-IN`, which
  writes Devanagari; plain navigation and the confirmation vocabulary cover that, everything else
  needs the model key.
- **Without a model key** understanding is limited to the documented vocabularies in English,
  Hinglish and Hindi script, plus whatever the offline Genie brain handles; replies are English or
  Hinglish templates, and the language offer can only tell scripts apart.
- **Any other sentence during a review is a task**, and the chat discards the preview when it gets a
  new request (unchanged behaviour). "yes but add a coke" therefore cancels the preview and adds.
- **"gene"** is one letter from "genie" and will wake it.
- **One extra model call per spoken sentence** (the intent decision) before Genie's own calls; on a
  free tier this counts against the rate limit. Consent phrases and plainly named payment options
  need no model call.
- **Saying a password aloud** while the account form is open (and the password box is not focused)
  sends that sentence to the model for understanding. It is not stored, echoed or forwarded, but it
  does leave the machine. The shield only guarantees silence while the password box has focus.
- **Genie's own voice is detected by the browser's `onstart` event.** A browser that plays audio
  without reporting the start would let the mic reopen after the 1.5 s grace.
- **Other modal dialogs** (dish details, Inspect Genie) make the floating orb unreachable until they
  close.
- **Spoken place names** resolve through free public geocoders (Photon / Nominatim); when they are
  slow or rate-limited the pin is not filled and Genie says so.
- Stress **Pillar 13** for voice is not added to `scripts/stress_test_5000.py`.

## 7. Voice mode screen and voice focus (added 26 Dec 2026)

**Voice mode** (`web/src/GenieStage.tsx`, mounted by `VoiceOrb.tsx`). When Genie is woken ("Hey
Genie", a bare "hello", or a tap) and no page needs to be looked at, a full-screen dialog opens over
a blurred page: Genie rises from the lamp (`GenieCharacter.tsx`), ribbons move with the microphone
(`VoiceWaves.tsx`), and the latest words, the steps Genie is taking (`shop.genieSteps`, the same
real tool steps the chat shows) and a typed fallback sit in one place. It is presentation only: it
knows nothing about the shop or the agent.

- It **steps aside** when a page opens (Cart, Orders, Profile, sign-in), so "place my order" ends on
  the cart with the review and the payment choice visible. The orb then docks in that page's header
  and keeps listening. "Voice mode" on the orb row brings the stage back.
- "Minimise" by voice leaves voice mode first; said again it closes the panel.
- Esc or a click on the blurred margin minimises. Reduced-motion settings stop the animation.

**Mic meter** (`web/src/voiceAudio.ts`). A second, read-only reader of the microphone, opened with
`echoCancellation`, `noiseSuppression` and `autoGainControl`. It only measures loudness and a few
speech bands for the waves. Nothing is recorded or sent. If the browser refuses a second reader the
waves move on their own and voice focus lets everything through.

**Voice focus** (`web/src/voiceFocus.js`, tested in `web/e2e/voiceFocus.test.js`). A near-field
loudness gate: it learns the room's noise floor and the level of the person at the microphone, and
reports `near` while the sound is loud enough to be that person. `VoiceOrb.tsx` gives the agent a
`near()` function; with focus on, `voiceAgentCore.js` ignores words that arrive when nobody has
been near the mic in the last 2.5 s (`onHeard`, tested in `voiceAgentCore.test.js`, "voice focus").
Turn it on with the Voice focus button or by saying "turn on voice focus".

**What it is not.** It is not speaker identification. A second person equally close and equally
loud is heard. Real "only my voice" needs a speaker-embedding model on a server and enrolment of
your voice; that is not built and not claimed.

**Not verified.** No real microphone or speaker was available where this was built. The stage, the
steps, the cart hand-over, the spoken payment choice and the spoken yes were watched in a browser
with scripted speech recognition against the real server and model. How the loudness gate feels with
real voices, and whether Chrome on your laptop allows the second microphone reader, must be checked
on Windows (see `docs/WINDOWS_INSTALL_AND_RUN.md`, section 6).

## Added 27 Dec 2026: self-repair, speech in pieces, the 3D genie

**Why.** On the deployed app the owner saw "voice wakes, then no answer". The server side was
measured and works, so the fault is in the browser between waking and the first result. It could
not be reproduced without a microphone; these are the two faults that fit, each now handled.

**Mic clash** (`voiceAgentCore.js`, `MIC_DEAF_MS`, `MIC_QUICK_ENDS`, `releaseShared`). The wave meter
is a second reader of the microphone and starts exactly when the voice screen opens. `VoiceOrb.tsx`
tells the agent every 120 ms whether the meter hears sound (`noteSound`). If there is sound for 2 s
and the recogniser produces no words, or the recogniser ends three times quickly without words, or
it reports `audio-capture`, the agent asks the host to stop the meter (`host.releaseMic`), starts a
fresh recogniser and shows "Live voice waves are off on this device so I can hear you. Please say that again." The choice is kept for the tab
(`sessionStorage`, `twiggy.micMeterOff`); turning Voice focus on asks for the meter again.
Before this, `audio-capture` switched the whole agent off.

**Speech in pieces** (`useVoiceGenie.ts`, `speechChunks` in the core). Chrome can stop a long
utterance after about 15 s and never report the end, and can drop the end event of an utterance
nothing refers to. Replies are now spoken in sentences of at most 170 characters, each with a time
limit of 4 s plus 110 ms per character, and the utterance is held in a variable. The mic reopens
when the last piece ends or its limit passes.

**Diagnostics.** `window.__genieVoice.diagnostics()` returns the state, whether the mic is open, the
number of recogniser results, milliseconds since the last one, the last recogniser error and the
last server call (path, ok, milliseconds). No words and no tokens are in it.

**The 3D genie** (`Genie3D.tsx`, loaded by `GenieStage.tsx` on first open). Built from three.js
shapes in code: no model file. It takes the same `state` the stage already had and changes colour,
pose and motion with it; `read()` (the mic level) drives the mouth while speaking. The thought
cloud is plain HTML over the canvas so screen readers get the text. WebGL2 missing or lost → the
SVG genie.

**Tests.** `web/e2e/voiceAgentCore.test.js`: "mic clash" ×3, "diagnostics", "speech: a long reply is
read in short pieces". **Not verified:** any of this with a real microphone, speaker or Windows
audio driver.

## Added 27 Dec 2026 (afternoon): the name wakes it; listening stays on

- **Name by sound** (`nameSound` in `voiceAgentCore.js`): "full" (genie, jini, jeannie, djinni) or
  "clipped" (jean, gin, jin, jinn, djinn). A clipped name counts only as the whole utterance or
  right after a greeting or lead-in word, so "gin and tonic" does not wake it. A first word that is
  a greeting syllable glued to the name ("hygiene" = "hey genie") also wakes it.
- **Other guesses** (`bestGuess`): the recogniser is asked for 4 alternatives; in standby the first
  one addressed to Genie is taken.
- **Quiet session watchdog** (`REC_QUIET_MS`, 45 s): a session with no result and no end is replaced.
- **Phones** (`tapToTalk`): after an answer the mic opens again by itself (`relisten`). It rests,
  waiting for a tap, only when a session ends with nothing said, or when the browser refuses a start
  that no tap asked for.
- Tests: four at the end of `web/e2e/voiceAgentCore.test.js`. **Not verified** with a real
  microphone or a real phone.
