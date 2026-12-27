# Windows run guide — applying the voice-agent update and running it

This is the step-by-step for a Windows laptop. Commands are for **PowerShell**, run from the
project root (the folder that contains `start.py`).

> **What the ZIP is.** It holds every source file of the project as it stands after the voice-agent
> work. It does **not** contain the things that were never in the source export: your `.env`, the
> dataset `data\twiggy_genie_v1.zip`, `web\node_modules`, `web\package-lock.json`, `web\public`,
> `web\vite.config.ts`, `.git`, or the local database. So **extract it over your existing project
> folder** — do not replace the folder with it.

## 1. Apply the ZIP

1. Close the running app (Ctrl+C in its terminal) and close the browser tab.
2. Make a safety copy first. In PowerShell, from the project root:
   ```powershell
   git status
   git stash list
   ```
   If `git status` shows uncommitted work you care about, commit it first
   (`git add -A; git commit -m "checkpoint before voice agent update"`). Nothing is pushed by this.
3. Extract **into the project folder**, replacing files:
   ```powershell
   Expand-Archive -Path "$HOME\Downloads\twiggy_voice_agent_full.zip" -DestinationPath . -Force
   ```
   (Or right-click the ZIP → *Extract All…* → browse to the project folder → *Extract* →
   **Replace the files in the destination**.)
4. Check what changed:
   ```powershell
   git status --short
   ```
   You should see the files listed in section 7 (plus files from earlier updates you had not applied
   yet). The ZIP carries the whole source tree, so if it lists a file where you had **your own**
   newer edits on this laptop, look at it before going on:
   ```powershell
   git diff -- path\to\file      # what the ZIP changed
   git checkout -- path\to\file  # keep your committed version instead
   ```

## 2. Rebuild the web app (required)

The server serves `web\dist`, so the new voice code does nothing until you rebuild.

```powershell
Set-Location web
npm.cmd run check      # TypeScript type-check only (fast)
npm.cmd run build      # type-check + production build into web\dist
Set-Location ..
```

No new packages were added, so `npm ci` is not needed (run it only if `web\node_modules` is missing).

**If `check` or `build` prints TypeScript errors:** copy the full error text and send it back. The
React/TypeScript files in this update could not be compiled on the machine they were written on
(see `docs/VOICE_OS_ARCHITECTURE.md`, "What was and was not verified"), so this command is the
first real compile.

## 3. Optional but strongly recommended: a model key

Without a key the app runs in **local filter mode**: Genie understands structured food requests and
the voice agent understands plain English/Hinglish navigation ("open my cart", "orders dikhao").
For open-ended speech in any language, same-language spoken replies and voice sign-up, add a chat
model key to `.env` in the project root:

```dotenv
MODEL_API_KEY=your-key
MODEL_NAME=the-chat-model-name-from-your-provider
MODEL_BASE_URL=https://api.groq.com/openai/v1
```

- `MODEL_BASE_URL` is your provider's OpenAI-compatible URL. For a `gemini-…` model name you can
  omit it; for OpenAI you can omit it. Groq, OpenRouter and Together URLs are auto-detected as
  chat-completions style.
- Use the exact model name from your provider's console. Restart the app after editing `.env`.
- Never commit `.env` (it is already in `.gitignore`).

Speech itself needs **no key**: listening uses the browser's speech recognition and speaking uses
the browser's voices. Bhashini / Sarvam / Groq-Whisper keys are optional upgrades (see
`docs/API_KEYS_ENV_AND_RENDER_GUIDE.md`).

## 4. Run

```powershell
py -3.12 start.py
```

Open **http://127.0.0.1:8000** in **Chrome or Edge** (desktop). The first run creates `.venv` and
installs `requirements-local.txt`.

## 5. Try the voice agent

1. Sign in (or create an account) once by hand so there is a session.
2. Click the round orb at the bottom-right. The browser asks for the microphone — **Allow**.
   The orb's label becomes *Say "Hey Genie"*.
3. Say these, pausing after each. Watch the screen change:

| Say | What should happen |
|---|---|
| "Namaste Genie" | Genie greets you aloud, then listens (label: *Listening…*) |
| "open my orders" (no wake word needed now) | The **Orders** drawer opens; Genie says so |
| "close this panel" | The drawer closes |
| "show me veg dosa under 300" | The **Genie** drawer opens, your words appear in the chat, results load, the reply is read aloud |
| "open my cart" | The **Cart** drawer opens |
| "go to sleep" | Genie says goodbye; the label returns to *Say "Hey Genie"* |
| "Hello Genie, go to the order section" (one breath) | Skips the greeting and opens **Orders** directly |
| Click **EN** next to the orb (it becomes **हिं**), then "जीनी, मेरा कार्ट खोलो" | The orb now listens in Hindi; the **Cart** drawer opens. Click again for English. |

4. While Genie is speaking, click the orb: it stops mid-sentence and listens (barge-in).
5. Sign out, click the orb, say "Hey Genie, show me paneer biryani". The **Sign in** drawer opens,
   Genie tells you to sign in, and the request is kept and sent once you have signed in.
6. On the sign-in form, click into the **password** box: the orb turns red and shows
   *Privacy shield · mic paused*. Nothing is heard until you leave the field.
7. **Ordering by voice:** when Genie shows a review card it reads the total and says how to confirm.
   Say exactly **"confirm order"** (or tap Approve). Above ₹2,000 the second step needs
   **"approve high value order"**. Anything else ("yes", "ok do it") does not place an order.

**No microphone handy?** Open the browser console (F12) and type:
```js
__genieVoice.start(); __genieVoice.hear("hey genie open my cart")
```
That feeds text through exactly the same path as speech.

### If the orb does not react

| Symptom | Cause and fix |
|---|---|
| No orb at all | Browser has no speech recognition (Firefox, some in-app browsers). Use Chrome or Edge. Or you did not rebuild — run section 2. |
| "Microphone is blocked" | Click the lock/camera icon in the address bar → Microphone → Allow → click the orb again. |
| "Speech recognition needs internet" | Chrome/Edge send audio to their speech service; check the connection. |
| It hears you (caption shows your words) but nothing happens | Open F12 → Network, say something, look at the `voice/intent` request. A red 404 means the server is old: stop it and run `py -3.12 start.py` again. A 403 means the page was not opened from `http://127.0.0.1:8000`. |
| It answers only in English / misses Hindi | Speaking Hindi (not Hinglish)? Switch the orb's listening language to **हिं**. Beyond plain navigation, Hindi also needs a model key (section 3). |
| "confirm order" is not accepted while listening in Hindi | The browser may write it in Hindi script, which is not the confirmation phrase. Tap **Approve**, or switch to **EN** to say it. |
| It wakes on the word "gene" | Known: one letter away from "genie". See the limitations doc. |

## 6. Run the tests

```powershell
# Decision logic only — needs nothing but the virtualenv (about 1 second)
.\.venv\Scripts\python.exe -m unittest tests.test_voice_intent -v

# Voice routes against the real app and an isolated database
.\.venv\Scripts\python.exe -m unittest tests.test_voice_os -v

# Everything (SQLite)
.\.venv\Scripts\python.exe start.py test

# Voice controller state machine and wake word (fake mic, fake clock)
Set-Location web
node --test e2e/voiceAgentCore.test.js
npm.cmd run test:unit

# Browser end-to-end with a fake microphone (server must be running on port 8000)
npx.cmd playwright test e2e/phase12-voice-os.spec.ts --workers=1 --reporter=line
Set-Location ..
```

Expected: `tests.test_voice_intent` 24 tests OK, `voiceAgentCore.test.js` 30 tests pass. If anything
fails, send the output — do not edit an assertion to make it pass.

## 7. Files in this update

**New**
- `app/voice_intent.py` — decides what a spoken request means (pure Python, unit-tested)
- `web/src/voiceAgentCore.js`, `web/src/voiceAgentCore.d.ts` — the voice state machine and wake word
- `web/src/voiceActivity.ts` — shared "a Genie mic or voice is active" signal
- `tests/test_voice_intent.py`, `web/e2e/voiceAgentCore.test.js`
- `docs/WINDOWS_RUN_GUIDE.md` (this file)

**Changed**
- `app/voice_os.py` — new routes `POST /api/voice/intent`, `POST /api/voice/say`; wake greeting
- `web/src/useVoiceAgent.ts`, `web/src/VoiceOrb.tsx`, `web/src/voiceWake.ts`
- `web/src/useVoiceGenie.ts` — on unmount it now cancels only its own speech; reports mic/voice activity
- `web/src/Shop.tsx`, `web/src/Checkout.tsx`, `web/src/main.tsx`
- `web/package.json` (the `test:unit` script only)
- `tests/test_voice_os.py`, `web/e2e/voiceWake.test.ts`, `web/e2e/phase12-voice-os.spec.ts`
- `HANDOFF.md`, `docs/AI-USAGE.md`, and the docs under `docs/` that describe voice

**Not changed:** `/api/chat`, the eight MCP tools, `/api/voice/transcribe`, `/api/voice/speak`,
the database schema (no new migration), `requirements.txt`.

## 8. When you are happy with it — Git, on your own machine

Nothing here was committed or pushed for you. From the project root:

```powershell
git status
git add -A
git commit -m "Voice agent: server-decided intents, tested controller, sign-in gating, spoken confirm"
```

Push only when you decide to (`git push`). Update `docs/AI-USAGE.md` if you change anything further.
