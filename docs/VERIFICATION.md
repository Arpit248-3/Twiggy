

## P0 · 23 Dec 2026 · Windows, main

M2/M3 catalogue baseline. Local SQLite on port 8765. python start.py test passed 3/3 after enabling discovery. python start.py check http://127.0.0.1:8765 passed 19 checks including two 401s. Inspector CLI 2.20.0 listed both tools and found D2114 via both calls. R085 at ₹272 passes ₹299 and drops out at ₹271. A separately updated price and closed store changed search and full menu. Random D0061 carries peanut and soy. npm ci and npm run build succeeded after restoring npm cache access and fixing chooser CSS. Playwright with two Chrome workers timed out in three laptop catalogue waits (15/18). One headless Chromium worker passed all 18 unchanged at 1366 and 390, including zoom and city changes. First local Git checkpoint, ignored local data, secret pattern scan clean. No production verification.

Next step — P1 failing isolation and rollback tests, then migrations, auth, cart and PostgreSQL. No model spend authorized.


## P1 · 23 Dec 2026 · Windows, main

M1–M3 and M5, local. Added migrations, hashed passwords, expiring revocable browser and evaluator credentials, profiles, strict origin check, cart service, SDK tools, Shop UI and container files. Test-first signup initially returned 404, multiple test lifespans also failed. A shared SDK lifespan fixed discovery. python start.py test and scripts/test_postgres.py each passed nine tests including owner isolation, failed swap and race, then tests.test_restart passed separately. A new process read ₹343 at version 1. Independent SQL verified owner, D0001 and quantity. Closed, vegetarian, peanut, missing labels, price changes and stale writes covered. PostgreSQL 17 uses its installed libpq after Windows denied the binary wheel. Upgraded the disposable P0 database. HTTP audit 19/19. Build passed. Original browser suite 18/18. Both new UI tests initially selected a heading as well as the submit button. Changed to button role, rerun pending. Deployment untested.

Next step — P2 checkout and race tests. Continue P1 browser verification separately. Keep paid model runs pending.


## P2 · 23 Dec 2026 · Windows, main

M2/M3/M5, local. Revision 2 adds quotes, unique orders, snapshots and events. P1 browser rerun first hit Enter during a disabled refresh, SQL still showed one ₹343 line. Explicit enabled checks restored keyboard timing. npm run test:e2e -- --workers=1 shop.spec.ts passed 2/2, both ₹686 reload screenshots inspected. python start.py test and scripts/test_postgres.py passed 14/14 each. New restart and altered merchant/budget coverage passed 6/6 via -m unittest tests.test_restart tests.test_checkout. Check --require-eight passed 21 checks. python -m tests.live_checkout 8771 placed one simulated order, rejected replay and foreign access, then cancelled. Separate SQL read found one CANCELLED order and two events. Concurrency persisted exactly one purchase. ₹2,001 required a separate challenge, ₹2,000 did not. No live verification.

Next step — P3 OpenAI Responses adapter, consent state and isolated scorer. User explicitly deferred paid requests. Browser ordering and pushed events follow in P4.


## P3 partial · 23 Dec 2026 · Windows, main

M4–M6, G1. OpenAI Responses HTTP adapter, real ClientSession discovery, streamed NDJSON, persisted per-owner turns, capped calls, encrypted pending approval and redacted results. Offline tests through /api/chat covered combined address edit, missing context, duplicate request, decline, and two distinct approvals. python start.py test passed 18/18, tests.test_genie passed 3/3. scripts/evaluate.py first failed with incorrect httpx header syntax. Fixed and reran with --limit 40 on the isolated loopback service. Exit 2, intentionally blocked before any paid call. Zero AI attempts, no scores. Prompt quality, usage, live streaming and natural language safety are unverified.

Next step — Continue P4 control, memory and event tests. P3 remains release-blocking until explicitly funded tests.


## P4 partial · 23 Dec 2026 · Windows, main

M1–M5 and G1–G3 local. Added checkout, orders, encrypted-review chat controls, opt-in usual meal and account-scoped SSE. npm run build and npm run test:e2e -- --workers=1 shop.spec.ts passed 4/4 on 390/1366. Keyboard decline left history empty. Approval stored ₹343, refresh retained one order, cancellation persisted. Live stream opened. tests.test_tracking and tests.test_genie passed 4/4. Changing a dish from ₹343 to ₹381 invalidated the previous suggestion, refreshed suggestion loaded without purchase. Verified owner isolation, event cursor, forget and 401. Model UI streaming, live reconnect and full public flow pending.

Next step — P5 deadline and suggestion service, isolated cases, then cross-phase regression and release prep.


## P5 & P6 prep · 23 Dec 2026 · Windows, main

Implemented/verified: P5A/P5B Deadline Guardian (`app/guardian.py`, `web/src/Guardian.tsx`, `scripts/evaluate_deadlines.py`, `scripts/simulate.py`), P5C time-of-day IST recommendation (`app/catalogue.py`, `web/src/main.tsx`), guest read-only preview tokens (`app/auth.py` `/api/guest`), Genie deadline/time/Hinglish consent fixes (`app/genie.py`), container seed support (`app/data.py`), and release docs (`README.md`, `ARCHITECTURE.md`, `.env.example`).
Requirement IDs addressed: M1–M5, G1–G3, P5A–P5C, P6 local engineering deliverables.
Commands actually executed and exit codes:
- `web`: `npm.cmd run build` -> exit 0 (`dist/assets/index-CBkD__Ga.js` 404.66 kB, built in 4.11s).
- `.venv\Scripts\python.exe start.py test` (SQLite) -> exit 0 (29/29 passed in 32.417s).
- `PG_BIN="C:\Program Files\PostgreSQL\17\bin" .venv\Scripts\python.exe scripts\test_postgres.py` (PostgreSQL 17) -> exit 0 (29/29 passed in 39.277s).
- `.venv\Scripts\python.exe scripts\evaluate_deadlines.py --output evidence\deadlines.json` -> exit 0 (`OFFER_SWAP`: 10, `NO_SINGLE_SWAP`: 9, `KEEP_CART`: 40, `failures`: []).
- `.venv\Scripts\python.exe scripts\simulate.py --city Bengaluru --pin 12.9716 77.5946 --budget 300 --diet veg --exclude peanut --dishes D2707 D2716 --lock D2707 --at 12:38 12:41 --by 13:15` -> exit 0 (`12:38 KEEP_CART` -> `12:41 OFFER_SWAP`, `D2716 -> D2724`, `save 46 INR and 7 min rating 4.0`).
- `.venv\Scripts\python.exe audit.py --require-eight http://127.0.0.1:8772` (isolated temp SQLite server) -> exit 0 (21 PASS lines, 8 named typed tools).
- `.venv\Scripts\python.exe -m tests.live_checkout 8772` -> exit 0 (`PASS independent SDK checkout, owner isolation, replay and cancellation`).
- `.venv\Scripts\python.exe scripts\evaluate.py --base-url http://127.0.0.1:8772 --limit 40 --output evidence\local-intents.json` -> exit 2 (`BLOCKED before model requests. Zero attempted.`).
- `npx.cmd playwright test --workers=1 --reporter=line` (`TWIGGY_URL=http://127.0.0.1:8772`, `CHROME_BIN=...chromium_headless_shell-1259...`) -> exit 0 (26/26 passed across `experience.spec.ts`, `explore.spec.ts`, `shop.spec.ts`, `themes.spec.ts` on 1366x900 and 390x844).
- Repo & git-history secret scan -> 0 hits (`SECRET_HITS 0`, `HISTORY_SECRET_HITS 0`).
Positive & negative paths traced:
- Positive: `D2707` (locked) + `D2716` at 12:38 (`KEEP_CART`) -> 12:41 (`OFFER_SWAP` `D2724` saving ₹46 & 7 min) -> UI `Accept and review` stages fresh ₹92 preview (`orders == []`) -> decline keeps cart unchanged.
- Negative: `test_direct_mcp_guest_vs_eval_token` verified guest `preview.` token succeeds on `search_restaurants` and fails (`isError=True`) on `add_to_cart`/`view_cart`/`deadline_plan`; `test_quantity_unknown_allergens_and_closed_store` verified unknown-allergen (`None`) candidates and closed stores yield `NO_SINGLE_SWAP` and preserve quantity=2 when valid; `test_deadline_crossed_before_quote_expiry` verified `place_order` rejects with `DEADLINE_MISSED` before quote expiry.
Real failures caught and fixed during audit:
1. `shop.spec.ts:46` failed 2/8 runs (`strict mode violation: locator('.drawer').getByText('Remove') resolved to 2 elements`) after `Guardian.tsx` introduced `"remove that target"` help text -> fixed to `sheet.getByRole("button", { name: "Remove" })`.
2. `app/genie.py` `compact()` dropped `suggestion` and `reason` from time-of-day search results, `ALLOWED` omitted `deadline_plan`/`accept_swap`, `decline` missed `"Nahi!"` punctuation, and `edit_cart(swap)` crashed with `StopIteration` on missing/restricted targets -> fixed and covered in `tests/test_genie.py`.
3. `Guardian.tsx` hardcoded `"min faster"` even for negative minute deltas, parsed `YYYY-MM-DDTHH:MM` only, and waited up to 15s after `latest_checkout` crossed -> fixed with signed delta text, safe `parseDeadline`, secondary alternative list, and boundary timeout.
Unresolved / blocked items:
- Live OpenAI-compatible model evaluation (`M4`/`M6` real provider runs) blocked: no `MODEL_API_KEY` / `MODEL_NAME` configured in this environment.
- Public HTTPS deployment (`P6` live host verification) pending owner hosting choice and deployment authorization.
- Optional P5D Voice & P5E Group Orders remain unimplemented.


## Bhashini Multilingual NLP & Multi-Provider Update · 23 Dec 2026 · Windows, main

Implemented/verified: Official Bhashini ULCA pipeline translation (`app/translate.py`, `GET /api/languages`, `POST /api/translate`, Indic script detection for 12 languages preserving Roman Hinglish), `/api/browse` Indic query translation, Genie input/output translation + `chat_completions` adapter for Gemini/Groq/OpenRouter (`app/genie.py`), Genie UI language selector (`web/src/Checkout.tsx`), in-memory ZIP fallback for read-only containers (`app/data.py`), and unique simulated client IPs in `tests/support.py`.
Commands actually executed and exit codes:
- `web`: `npm.cmd run build` -> exit 0 (`dist/assets/index-DbSjJRBN.js` 405.23 kB, built in 7.01s).
- `.venv\Scripts\python.exe start.py test` (SQLite) -> exit 0 (34/34 passed in 41.129s, including 5 tests in `tests/test_translate.py`).
- `PG_BIN="C:\Program Files\PostgreSQL\17\bin" .venv\Scripts\python.exe scripts\test_postgres.py` (PostgreSQL 17) -> exit 0 (34/34 passed in 66.545s).
- `.venv\Scripts\python.exe scripts\evaluate_deadlines.py --output evidence\deadlines.json` -> exit 0 (59/59 passed).
- `GET /api/languages` -> `provider=bhashini`, `count=13`.
- `.venv\Scripts\python.exe audit.py --require-eight http://127.0.0.1:8772` -> exit 0 (21 PASS checks, 8 tools).
- `.venv\Scripts\python.exe -m tests.live_checkout 8772` -> exit 0.
- `npx.cmd playwright test --workers=1 --reporter=line` -> exit 0 (26/26 passed on 1366x900 and 390x844).
- Secret scan -> `SECRET_HITS 0`.
Unresolved / blocked items:
- Live Bhashini (`BHASHINI_USER_ID`/`BHASHINI_ULCA_API_KEY` or `BHASHINI_INFERENCE_API_KEY`), live LLM (`MODEL_API_KEY`/`MODEL_NAME`), and public HTTPS deployment remain pending credentials and owner hosting setup.


## P5D Voice, Failover, UX & Proxy Streaming Upgrade · 23 Dec 2026 · Windows, main

Implemented/verified:
- Deliverable 1 (`.env` & Restart-Safe Secrets): Added `python-dotenv==1.2.4` (`requirements.txt`, `.venv`), `load_dotenv(..., override=False)` at the top of `start.py` and `app/main.py`, deterministic Fernet `preview_cipher` derived from `PREVIEW_SECRET` (or SHA-256 fallback from `SESSION_SECRET`) in `app/auth.py`, `.env.example` template with all 16 env vars, and `.env` leakage protection in `tests/support.py`.
- Deliverable 2 (Failover & Eval Pacing): Added `FALLBACK_MODEL_API_KEY`, `FALLBACK_MODEL_BASE_URL`, `FALLBACK_MODEL_NAME` failover on HTTP 429, 503, timeout, or connect error after one short backoff retry (`_llm_step`, `_call_provider`, `_to_chat_messages`) in `app/genie.py`, updated general `SYSTEM` prompt rules (empty-cart ambiguity, strict vs inclusive budgets, empty-result honesty, restaurant mismatch clarification, no invented nutrition/calorie claims), and added `--delay` CLI flag in `scripts/evaluate.py`.
- Deliverable 3 (Proxy-Safe Streaming & `/mcp` Routing): Added `{"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"}` to `/api/events` (`app/tracking.py`) and `/api/chat` (`app/genie.py`), fixed `app/main.py` `private` middleware to use `setdefault("Cache-Control", "no-store")` so streaming `no-cache` is preserved, added SSE `retry: 500`, and verified exact non-redirecting `POST /mcp` routing before static/root mounts.
- Deliverable 4 (Genie UX & Unlock): Added theme-aware Hero **"Ask Genie"** prompt bar + mic control (`web/src/Hero.tsx`, `web/src/main.tsx`, `web/src/Shop.tsx`, `web/src/style.css`, `web/src/themes.css`) with `Explore menus` kept secondary, added pre-cart **Interpreted Constraints Bar** (City, Diet, Allergens, Budget, Deadline, Language) with inline target editor even when `cart.lines.length === 0` (`web/src/Checkout.tsx`, `web/src/shop.css`), and allowed `edit_cart(action="unlock")` in chat (`app/genie.py`).
- Deliverable 5 (Bidirectional Voice Agent P5D + Bhashini Voice Fallback): Created `web/src/useVoiceGenie.ts` (Web Speech API STT mapped to `en-IN`, `hi-IN`, `kn-IN`, `ta-IN`, `te-IN`, `bn-IN`, `mr-IN`, `gu-IN`, `ml-IN`, `pa-IN`, plus `speechSynthesis` TTS readback of reply/total/ETA/approval question with Mute/Stop toggle, editable transcript safety highlight with zero auto-ordering, and graceful unsupported/denied mic fallback), wired into Hero and Genie (`web/src/Hero.tsx`, `web/src/Checkout.tsx`), and added Bhashini ULCA `asr` / `tts` endpoints `POST /api/voice/transcribe` and `POST /api/voice/speak` (`app/translate.py`) returning `503` when unconfigured.

Changed files:
- `.env.example`, `requirements.txt`, `start.py`, `app/auth.py`, `app/genie.py`, `app/main.py`, `app/tracking.py`, `app/translate.py`, `scripts/evaluate.py`
- `tests/support.py`, `tests/test_genie.py`, `tests/test_restart.py`, `tests/test_safety.py`, `tests/test_translate.py`
- `web/src/useVoiceGenie.ts` (new), `web/src/Hero.tsx`, `web/src/Shop.tsx`, `web/src/Checkout.tsx`, `web/src/main.tsx`, `web/src/shop.css`, `web/src/style.css`, `web/src/themes.css`, `web/e2e/shop.spec.ts`
- `HANDOFF.md`, `docs/VERIFICATION.md`, `docs/AI-USAGE.md`

Commands executed on final code & exact results:
- `cd web && npm.cmd run build` -> exit `0` (`✓ 2130 modules transformed`, `dist/assets/index-WIVz9O0B.js` 419.53 kB, `dist/assets/index-soVykXXQ.css` 73.89 kB, built in `4.50s`).
- `.\.venv\Scripts\python.exe start.py test` (SQLite) -> exit `0` (`38/38` tests passed in `43.023s`, including `.env` override + restart guest token persistence, LLM 429 failover + `unlock`, exact `/mcp` non-307 + streaming headers, and `/api/voice/*` 503 fallback & ULCA `asr`/`tts` doubles).
- `.\.venv\Scripts\python.exe scripts\evaluate_deadlines.py` -> exit `0` (`Synthetic clock only {'OFFER_SWAP': 10, 'NO_SINGLE_SWAP': 9, 'KEEP_CART': 40} failures []` — `59/59`).
- `$env:PG_BIN="C:\Program Files\PostgreSQL\17\bin"; .\.venv\Scripts\python.exe scripts\test_postgres.py` (PostgreSQL 17) -> exit `0` (`38/38` tests passed in `45.640s`).
- `.\.venv\Scripts\python.exe audit.py --require-eight http://127.0.0.1:8772` (isolated temp SQLite server) -> exit `0` (`21` PASS lines, all 8 typed tools).
- `cd web && npx.cmd playwright test --workers=1 --reporter=line` (`TWIGGY_URL=http://127.0.0.1:8772`, `CHROME_BIN=...\chromium_headless_shell-1259\chrome-headless-shell.exe`) -> exit `0` (`32/32` passed in `2.2m` across `laptop` 1366×900 and `phone` 390×844, including SSE `Last-Event-ID` reconnect deduplication, voice unsupported/denied/transcript-edit checks, and Hero Ask Genie + pre-cart constraint chips).
- Secret scan -> `0` secret hits, `.env` absent from workspace/git.

Real failures caught & resolved while verifying:
1. `tests/test_restart.py`: bare `load_dotenv(override=False)` inside `app/main.py` walked up from `app/main.py` rather than current working directory; updated `start.py` and `app/main.py` to use `find_dotenv(usecwd=True) or <root>/.env`.
2. `app/main.py`: `private` HTTP middleware unconditionally overwrote `Cache-Control` to `no-store`, masking `Cache-Control: no-cache` on `/api/events` and `/api/chat`; updated to `response.headers.setdefault("Cache-Control", "no-store")`.
3. `web/e2e/shop.spec.ts`: Playwright `page.route` `request.headerValue("last-event-id")` does not reflect browser-managed `Last-Event-ID` headers added at the network layer; switched test assertion to CDP `Network.requestWillBeSentExtraInfo` on the resumed wire connection while aborting stream #2 cleanly.

Unresolved / blocked items:
- Live model evaluation (`MODEL_API_KEY`, `FALLBACK_MODEL_API_KEY`) and live Bhashini API calls (`BHASHINI_*`) remain pending owner credentials; public HTTPS deployment pending owner hosting setup.
