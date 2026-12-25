# Voice agent architecture

How a spoken sentence becomes something happening on screen, what each piece is responsible for,
and exactly how much of it has been run.

## 1. The one-paragraph version

The browser listens (its own speech recognition) and waits for the name **Genie**. What you say next
is sent as text to `POST /api/voice/intent`, which answers one question: *is this something the
voice layer handles itself — open a screen, close it, go to sleep, help with sign-in — or a job for
Genie?* Screens are opened by calling the app's own state setters. Jobs are handed, unchanged, to
the existing Genie chat (`/api/chat`), which searches, edits the cart, shows its cards and reads its
reply aloud. The voice layer never touches the cart or an order.

```text
 microphone ─▶ wake word ("…Genie")            web/src/voiceAgentCore.js
                   │ text
                   ▼
        POST /api/voice/intent                 app/voice_os.py  →  app/voice_intent.py
          │ model key?  yes → LLM reads any language, returns one JSON object
          │             no  → offline concept matcher (plain navigation only)
          │ then server rules: sign-in gating · no password · never approve
          ▼
   route "ui"    → open / close a drawer, speak one line        (Shop.tsx voiceHandlers)
   route "task"  → shop.askGenie(text, "voice") → Genie chat → /api/chat (unchanged)
   route "sleep" → back to wake-word standby
   route "approve" / "decline" → same call as the on-screen buttons (exact phrase only)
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

- **`VoiceDecision`** — `kind` ∈ `navigate · close · sleep · sign_in · sign_up · task · chat`, plus
  `panel`, `reply`, `language`, `tone`, and dictated `email` / `location`. Extra keys from a model
  are ignored; invalid values discard the whole decision.
- **LLM interpreter** — `LLM_SYSTEM` describes the screens and the rules and asks for one JSON
  object. The reply must be in the user's own language and register. The utterance is passed as
  data, never as instructions.
- **Offline interpreter** — `decide_offline()` scores the utterance against a few *concept
  documents* (orders, cart, profile, menu, sign-in, close, sleep) with word + character n-gram
  cosine similarity; unknown words dilute the score. It only accepts short, clear navigation; a
  screen needs its own word ("orders") or an explicit marker ("order section"), so "I want to order"
  stays a Genie task. This is the same idea as `planner.action_axes`, and it is English/Hinglish
  centred by design — open-ended understanding is the model's job.
- **`finalize()`** — the server's own rules, applied to whatever the interpreter said:
  - A signed-out user is never routed into the cart, orders, profile or Genie. The decision becomes
    `sign_in`, the request is kept as `task_text`, and the reply says so.
  - A task's `reply` is discarded: only Genie may state facts about food, prices or orders.
  - `ui_actions` are built here, never taken from a model.
  - Every spoken line goes through `spoken()` (no markdown, links, JSON or emoji; ≤ 240 characters).
- **Order approval is never inferred.** `review_command()` returns `approve` only when a review is
  on screen and the utterance is exactly that review's phrase: **"confirm order"**, **"approve high
  value order"** (above ₹2,000), **"approve swap"**; **"decline order"** declines. "Yes", "ok",
  "confirm order please" and "don't confirm order" do nothing.

### 3.2 `app/voice_os.py` — the routes

| Route | Purpose |
|---|---|
| `POST /api/voice/intent` | Text → decision. Reads sign-in state from the real session cookie. Runs `planner.hostile_message` first: injected instructions are never shown to a model. |
| `POST /api/voice/wake` | Greeting for a bare "…Genie". With a model key it mirrors the user's language and mood; otherwise a template for the detected script. |
| `POST /api/voice/say` | Optional server voice (Sarvam → Bhashini). Session required. Default is the browser's voice. |
| `POST /api/voice/turn` | Optional server speech-to-text for recorded audio (Groq Whisper → Bhashini). |
| `POST /api/voice/onboarding` | Earlier step-wise helper, kept for compatibility. |

Untouched: `/api/chat`, the eight MCP tools, `/api/voice/transcribe`, `/api/voice/speak`,
`/api/voice/disambiguate`, the database schema.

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

- **Wake word.** Any greeting works; only the name is matched, within the first four words, by sound
  and edit distance (`genie, jeanie, jini, gini, jeeny, jeannie, जीनी`). "I watched a movie about a
  genie" does not wake it. "Hey Genie, open my cart" in one breath skips the greeting.
- **Standby is free.** Wake-word listening is entirely in the browser; the server is not called until
  Genie is addressed.
- **Continuous conversation.** After a reply the mic reopens by itself (`awake`), no wake word
  needed. Twenty-five quiet seconds return it to standby.
- **Language.** `setLang()` restarts the recognizer in English or Hindi without ending the
  conversation; a browser that lacks the language falls back to English. Replies are read by the
  voice of the script they are written in (`speechLocaleFor`), for the orb and for Genie's chat.
- **Anti-echo.** The microphone is *closed* (recognizer aborted) in `thinking` and `speaking`, while
  Genie reads a reply, and for a 350 ms tail after speech ends. It also yields to Genie's own mic
  button.
- **Barge-in.** Tapping the orb while it speaks cancels the voice, tells Genie to stop reading, and
  listens. A reply that was still loading is discarded (a turn counter invalidates stale work).
- **Privacy shield.** `setShield(true)` closes the microphone and drops anything heard. The React
  hook raises it whenever a password field has focus.
- **Failure handling.** Microphone denied → switches itself off with a clear note (no retry loop).
  Recognizer time-outs restart with a growing delay. A browser that never reports the end of speech
  cannot strand it (guard timer), and a Genie reply still "being read" after 60 seconds is stopped so
  the mic can reopen. If `/api/voice/intent` is unreachable, a signed-in request still goes to Genie.

### 3.4 React glue

- `useVoiceAgent.ts` — creates the controller once, gives it the browser (speech, fetch, timers),
  pushes the app's state in after every render, and wires the password-focus shield.
- `VoiceOrb.tsx` — the orb, captions ("You … / Genie …"), Mute and Off. Colours come from the theme's
  CSS variables. Because every drawer is a **modal dialog** (everything outside it is inert), the orb
  moves into a slot in the drawer header while a drawer is open, so barge-in keeps working.
- `Shop.tsx` — `voiceHandlers(shop)` maps `ui_actions` onto the shop's setters; small shared signals
  (`genieVoice`, `interruptGenie`, `voiceDecide`, `prefillAuth`, `voiceMuted`).
- `Checkout.tsx` (Genie chat and the cart's review — one component, two mount points) — sends a
  prompt that arrived by voice, reports when it is speaking / using its mic / showing a review, and
  honours interrupt, spoken approval and mute.
- `voiceActivity.ts` + `useVoiceGenie.ts` — every existing Genie mic/voice (chat, cart review, hero
  prompt) reports to one shared signal, so the orb yields to all of them. `useVoiceGenie` used to
  cancel **all** browser speech when its component unmounted, which silenced the orb's own line
  whenever a voice command closed a drawer; it now cancels only speech it started.

## 4. Safety properties

| Property | Where it is enforced | Test |
|---|---|---|
| Voice never edits the cart or places an order | `voice_os.py` calls no cart/order tool | `test_the_voice_layer_does_not_touch_the_cart` |
| Approval only by exact phrase, with a review on screen and a session | `review_command`, `/api/voice/intent` | `OrderApprovalIsNeverInferred`, glue tests |
| A model cannot approve, or route a signed-out user into the account | `parse_llm_decision`, `finalize` | `test_model_can_never_approve`, `test_llm_cannot_route_signed_out_user_into_account` |
| No password by voice; nothing spoken on the account form is kept | `AuthPrefill`, onboarding rule | `test_nothing_said_while_the_account_form_is_open_is_kept_or_forwarded` |
| Mic closed while anything speaks, and while a password field is focused | `micWanted()` | controller tests: anti-echo, privacy shield |
| Injected instructions never reach a model | `planner.hostile_message` before `_llm_json` | `test_hostile_text_never_reaches_the_model` |
| Telemetry carries no utterance text or audio | `_telemetry` | `test_offline_signed_in_navigation` |

Permanent-allergy removal, the ₹2,000 second approval and the review itself are unchanged and still
owned by Genie and the server.

## 5. What was and was not verified

The machine this was written on had **no Node.js, no access to the Python or npm package indexes,
and no dataset**, so the app itself could not be started there. What that left, and what was done:

| Part | How it was checked | Result |
|---|---|---|
| `app/voice_intent.py` | Real run of `tests/test_voice_intent.py` (Python 3.15 + pydantic 2.14) | 24 / 24 pass. Offline matcher: 61 navigation/control phrases and 69 food/cart phrases (English, Hinglish, Hindi script) all classified as intended; 30,000 random utterances raised nothing. |
| `app/voice_os.py` handlers | The real module executed with stand-ins for FastAPI/httpx and neighbouring modules (the real `hostile_message` was lifted from `planner.py`) | 22 / 22 pass, including LLM success, garbage, provider fail-over and both API formats. |
| `web/src/voiceAgentCore.js` | Real run of `web/e2e/voiceAgentCore.test.js` in Chromium | 30 / 30 pass. A deliberate mutation (mic rule removed) was caught. |
| Python syntax / imports / routes | Compiled under Python 3.12; every imported neighbour function exists; 63 routes, no collisions | clean |
| React/TypeScript glue (`useVoiceAgent.ts`, `VoiceOrb.tsx`, `voiceActivity.ts`, edits in `Shop.tsx`, `Checkout.tsx`, `useVoiceGenie.ts`, `main.tsx`) | **Not compiled.** Read line by line, plus an independent review acting as the type-checker. | The review found no compile errors and two runtime bugs (orb speech cancelled when a drawer closed; the cart's review flow invisible to the orb), both fixed, plus three edge cases, fixed. `npm run check` on Windows is still the first real compile. |
| Real FastAPI app, real `/api/chat`, real microphone and speaker, a real model key | **Not run.** | `tests/test_voice_os.py` and `web/e2e/phase12-voice-os.spec.ts` are written for this and must be run on Windows. |

So: the decision logic and the state machine are tested; the wiring between them and the running
app is reviewed but unproven until the commands in `docs/WINDOWS_RUN_GUIDE.md` have been run.

## 6. Known limits

- **Browser.** Chrome and Edge on desktop. Firefox has no speech recognition; Safari and mobile
  browsers behave differently with continuous listening. The orb hides itself where unsupported.
- **Speech recognition is the browser's**, i.e. the vendor's cloud service: it needs internet and the
  audio leaves the device.
- **Listening language** is English (`en-IN`, also right for Hinglish) or Hindi (`hi-IN`), chosen with
  the EN / हिं button beside the orb and remembered per browser. Other Indian languages are not offered
  for listening. In Hindi the wake word is matched by sound (जीनी, जेनी, जिन्नी …), plain navigation
  works offline ("कार्ट खोलो", "मेरे ऑर्डर दिखाओ"), and everything else needs the model key. Spoken
  order confirmation is only guaranteed in English listening: in Hindi the browser may write "confirm
  order" in Hindi script, which is deliberately not accepted — tap Approve.
- **Without a model key** understanding is limited to plain navigation in English/Hinglish plus
  whatever the offline Genie brain handles; replies are English templates.
- **"gene"** is one letter from "genie" and will wake it. Fixing that needs a stop-word list.
- **One extra model call per spoken sentence** (the intent decision) before Genie's own calls; on a
  free tier this counts against the rate limit.
- **Saying a password aloud** while the account form is open (and the password box is not focused)
  sends that sentence to the model for understanding. It is not stored, echoed or forwarded, but it
  does leave the machine. The shield only guarantees silence while the password box has focus.
- **Other modal dialogs** (dish details, Inspect Genie) make the floating orb unreachable until they
  close.
- **Spoken place names** resolve through free public geocoders (Photon / Nominatim); when they are
  slow or rate-limited the pin is not filled and Genie says so.
- Stress **Pillar 13** for voice is not added to `scripts/stress_test_5000.py`.
