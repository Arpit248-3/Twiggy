# Current checkpoint

## 23 December 2026 · Complete Automated Audit, Render Live Verification & README Finalized

See [docs/LIVE_E2E_REPORT.md](docs/LIVE_E2E_REPORT.md) and [docs/PRODUCTION-AUDIT.md](docs/PRODUCTION-AUDIT.md) for the full checklist (`1.1`–`10.2`), exact commands, and proofs.

- Verified locally after final code/test updates:
  - `npm run check` (`tsc --noEmit`) and `npm run build` (`vite build`): exit `0`
  - `start.py test` (SQLite): `52/52` passed (`81.991s`, exit `0`)
  - `scripts/test_postgres.py` (PostgreSQL 17): `52/52` passed (`73.266s`, exit `0`)
  - `scripts/evaluate_deadlines.py`: `59/59` passed (`OFFER_SWAP=10`, `NO_SINGLE_SWAP=9`, `KEEP_CART=40`, exit `0`)
  - `audit.py --require-eight http://127.0.0.1:8787`: `21/21` PASS checks, all 8 typed MCP tools (exit `0`)
  - `python -m tests.live_checkout 8787`: `PASS` (exit `0`)
  - `npx playwright test --workers=1` (`1366×900` & `390×844`): `36/36` passed (`3.4m`, exit `0`)
- Verified live on `https://twiggy-19eq.onrender.com`:
  - `GET /health`: `200 {"service":"twiggy","cities":6}` in `0.219s`; HTTP -> HTTPS `301`; forged `Host` rejected (`403`); `/mcp` without/invalid bearer rejected (`401`)
  - `audit.py --require-eight https://twiggy-19eq.onrender.com`: `21/21` PASS checks, all 8 typed tools (exit `0`)
  - Stateless guest `/api/browse` across all 6 cities (`Bengaluru` `291`, `Chennai` `260`, `Delhi` `250`, `Hyderabad` `253`, `Mumbai` `232`, `Pune` `290`) and incognito Chromium 5-theme UI check (`1366×900` & `390×844`, `overflow=false`, `pageErrs=[]`, `consoleErrs=[]`)
- External/hardware boundaries accurately marked `SKIPPED` in [docs/LIVE_E2E_REPORT.md](docs/LIVE_E2E_REPORT.md): hardware mic/speaker capture in headless CI, unconfigured `BHASHINI_*` live keys, and post-patch paid 40-intent AI rerun (archived pre-patch runs: `26/40`, `25/40`, 5 known v1 seed mismatches).

## 23 December 2026 · Production audit of main at 614f86b

Local changes and the proposed README update are documented in [the production audit](docs/PRODUCTION-AUDIT.md). No commit or deployment was made. The recorded Render health response applies to the previous deployment.

- P0–P2 rechecked with real SDK calls, disposable SQLite and PostgreSQL 17. Both suites passed 49/49. Catalogue audit passed 21/21. Independent checkout, isolation, replay rejection and cancellation passed.
- P3 chat now persists explicit restrictions through MCP, blocks cross-city and unrequested substitutions, bounds searches and presents server-backed review explanations. Four Chinese and soy cases refused after one real search each with the provider disabled. OpenAI Responses and Chat Completions paths remain configured through server environment settings. Paid runs are deferred by owner request. The archived 26/40 and 25/40 results are unchanged.
- P4 and P5 passed type-check, production web build, 34/34 Chromium tests and 59/59 synthetic deadline checks. All five themes remain. See the audit for language, voice and provider coverage limits.
- P6 remains open. Docker was unavailable. Verify the image, live provider behavior, clean startup with a test PostgreSQL database, proxy cookies, public MCP and SSE on an authorized test deployment. Do not run mutation tests against production. No secrets or provider credentials are needed to reproduce the local tests.

## Earlier checkpoint before the production audit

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
