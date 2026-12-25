# Voice & Troubleshooting Runbook

Operational guide for the voice stack and common failures: the Genie drawer's mic button (Bhashini
or browser speech) and the hands-free voice agent (the orb). Design and verification status of the
agent are in `docs/VOICE_OS_ARCHITECTURE.md`; first-run steps are in `docs/WINDOWS_RUN_GUIDE.md`.

---

## 1. Voice stack at a glance

| Layer | Component | Config | Fails to… |
|-------|-----------|--------|-----------|
| Server STT | `transcribe_audio` (`app/translate.py:273`), `POST /api/voice/transcribe` | `BHASHINI_*` env | browser `SpeechRecognition` |
| Server TTS | `synthesize_speech` (`app/translate.py:301`), `POST /api/voice/speak` | `BHASHINI_*` env | `window.speechSynthesis` |
| Browser STT/TTS | `web/src/useVoiceGenie.ts` | none (₹0) | typing input |
| Normalization | `web/src/voiceNormalize.ts` | live catalogue cities/allergens | default labels |
| Geo rescue | `disambiguate_voice_query` (`app/geo_spatial.py:1467`) | spatial index | neutral clarification |

Rate limit: `auth.rate(request,"voice",30)` → **30 voice calls/min per identity** (both
transcribe and speak). A 429-style rejection means slow down, not a bug.

---

## 2. Troubleshooting matrix

| Symptom | Likely cause | Check | Fix |
|---------|--------------|-------|-----|
| "Session expired" on voice call | not signed in / cookie dropped | `GET /api/session` returns null | sign in / refresh guest preview |
| 422 "Invalid base64 audio payload" | malformed/empty recording | client `MediaRecorder` output | re-record; ensure `data:`-prefix stripping matches `translate.py:276` |
| 503 "No speech detected" / "unexpected response" | Bhashini empty/error, or not configured | `GET /api/languages` → `configured:false` | configure `BHASHINI_*`, or rely on browser STT |
| No voice at all in Firefox | no `webkitSpeechRecognition` | browser console | use Chrome, or server (Bhashini) path, or typing |
| Recognition stops after a few minutes | Chrome ~5-min `SpeechRecognition` idle cap | console "aborted"/"no-speech" | the orb restarts its recognizer by itself with a growing delay (`voiceAgentCore.js`); the Genie drawer's mic button is tap-to-talk, so re-tap it |
| Poor accuracy in noise | café/street ambient | — | move to quieter spot; use typing fallback (2-retry then typing is the designed path) |
| Mic keeps hearing itself ("Genie" loops) | echo during playback | — | the orb closes its microphone while anything speaks and for 350 ms after. If it still loops, lower the speaker volume or use headphones, and report it |
| Wake word doesn't trigger | orb is off, mic blocked, or "Genie" was not among the first four words | orb label; F12 console `__genieVoice.getState()` | click the orb (label must read *Say "Hey Genie"*), allow the microphone, say the name early: "Hey Genie, …" |
| Orb hears you but nothing happens | old server or old build | F12 → Network → `voice/intent` (404 = old server, no request = old `web/dist`) | restart `py -3.12 start.py`; rebuild with `npm run build` |
| Password field spoken aloud | — | orb turns red: *Privacy shield · mic paused* | the mic is closed while a password box has focus, and nothing said on the account form is kept. Still: type passwords, never say them |

---

## 3. Provider configuration quick reference
See `docs/API_KEYS_ENV_AND_RENDER_GUIDE.md` for the full table. Minimum for **server** voice:
`BHASHINI_CONFIG_URL`, `BHASHINI_INFERENCE_URL`, `BHASHINI_PIPELINE_ID`, `BHASHINI_USER_ID`,
`BHASHINI_ULCA_API_KEY`, `BHASHINI_INFERENCE_API_KEY`. With **none** of these set, voice still
works via the browser (₹0) on Chrome.

Optional extras for the voice agent: `SARVAM_API_KEY` (server voice via `POST /api/voice/say`) and
`GROQ_API_KEY` (Whisper transcription via `POST /api/voice/turn`). Both fall back to Bhashini and then
to the browser on a missing key, a 429 or a timeout. The orb's default needs none of them.

---

## 4. Privacy & logging rules (enforce in any voice work)
- **No audio bytes persisted or logged** — transcribe works on in-memory base64 only.
- **No PII in telemetry** — `agent_ops_events` gets provider/language/tone/action-count only.
- **Redact** addresses, phones, emails, coordinates, raw private traces from any log.
- Treat all restaurant/landmark text as untrusted; it must never mutate profile/limits.

## 5. Escalation checklist (owner, before a live demo)
1. `GET /api/languages` → confirm expected provider/config state.
2. One `POST /api/voice/transcribe` round-trip with a known clip → expect clean transcript.
3. One `POST /api/voice/speak` → expect base64 audio.
4. If server voice is down, confirm the browser fallback works in Chrome (the demo-safe path).
5. Keep the typing fallback visible — it is the guaranteed path and the designed last resort.
