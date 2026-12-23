# Current checkpoint

P5D Voice Agent, Failover, UX & Proxy Streaming verified locally · 23 Dec 2026 · Windows, main

Verified locally:
- Deliverable 1: `python-dotenv==1.2.4` in `requirements.txt`/`.venv`, `load_dotenv(..., override=False)` in `start.py` and `app/main.py`, deterministic Fernet `preview_cipher` from `PREVIEW_SECRET` (or SHA-256 fallback from `SESSION_SECRET`) in `app/auth.py`, complete `.env.example` placeholders, and clean test isolation in `tests/support.py`.
- Deliverable 2: Multi-provider failover (`FALLBACK_MODEL_API_KEY`, `FALLBACK_MODEL_BASE_URL`, `FALLBACK_MODEL_NAME`) on HTTP 429/503/timeout/connect error in `app/genie.py` (1 short backoff retry before failing over with preserved MCP tool schemas & normalized conversation history), refined general `SYSTEM` prompt rules, and `--delay` CLI flag on `scripts/evaluate.py`.
- Deliverable 3: Proxy-safe `{"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"}` headers on `/api/events` and `/api/chat` (with `private` middleware in `app/main.py` using `setdefault` so streaming `no-cache` is preserved), SSE `retry: 500`, and exact non-redirecting `/mcp` ASGI routing before static/root mounts.
- Deliverable 4: Theme-aware Hero **"Ask Genie"** prompt bar + mic button in `web/src/Hero.tsx` (with secondary `Explore menus`), pre-cart **Interpreted Constraints Bar** (City, Diet, Allergens, Budget, Deadline, Language) in `web/src/Checkout.tsx`, and chat `edit_cart(action="unlock")` routing in `app/genie.py`.
- Deliverable 5: Bidirectional voice hook `web/src/useVoiceGenie.ts` (Web Speech API STT mapped to Indian locales, `speechSynthesis` TTS reply/total/ETA/approval readback with Mute/Stop toggle, editable transcript safety review highlight with zero auto-ordering, unsupported/denied mic fallback), plus Bhashini `POST /api/voice/transcribe` (`asr`) and `POST /api/voice/speak` (`tts`) endpoints in `app/translate.py` returning `503` when unconfigured.

Checks run on final code:
- `cd web && npm.cmd run build` -> exit `0` (`dist/assets/index-WIVz9O0B.js` 419.53 kB, `dist/assets/index-soVykXXQ.css` 73.89 kB)
- `.\.venv\Scripts\python.exe start.py test` (SQLite) -> exit `0` (`38/38` passed in `43.023s`)
- `$env:PG_BIN="C:\Program Files\PostgreSQL\17\bin"; .\.venv\Scripts\python.exe scripts\test_postgres.py` (PostgreSQL 17) -> exit `0` (`38/38` passed in `45.640s`)
- `.\.venv\Scripts\python.exe scripts\evaluate_deadlines.py` -> exit `0` (`59/59`: `{'OFFER_SWAP': 10, 'NO_SINGLE_SWAP': 9, 'KEEP_CART': 40}`, `failures []`)
- `.\.venv\Scripts\python.exe audit.py --require-eight http://127.0.0.1:8772` (isolated temp DB server) -> exit `0` (`21/21` PASS checks, 8 typed tools)
- `cd web && npx.cmd playwright test --workers=1 --reporter=line` (`TWIGGY_URL=http://127.0.0.1:8772`) -> exit `0` (`32/32` passed across `laptop` 1366×900 and `phone` 390×844)
- Secret scan -> `0` hits; `.env` not committed (`Test-Path .env` -> `False`).

Blocked / pending owner action:
1. Supply funded LLM credentials (`MODEL_API_KEY` and `MODEL_NAME`, plus optional `FALLBACK_MODEL_*` / `BHASHINI_*`) in `.env` or hosting env vars, then run `.\.venv\Scripts\python.exe scripts\evaluate.py --allow-paid --limit 40 --delay 1.5 --output evidence/local-intents.json`.
2. Deploy to a persistent HTTPS host with PostgreSQL + `PUBLIC_HOSTS` + `SESSION_SECRET` / `PREVIEW_SECRET` + `TWIGGY_SEED_URL`, then verify `audit.py --require-eight <https-url>`.
