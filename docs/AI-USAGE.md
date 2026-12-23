# AI assistance log

- 23 December 2026 · OpenAI Codex · Reviewed the owner's production audit request against 614f86b. Implemented server-side chat constraints, scoped MCP proposals, quote invalidation, visible review and cart controls, usage coverage reporting and regression tests. An intermediate cart response mismatch and a misplaced stacking check were corrected before rerunning both database suites. Verified 49 tests on each database, 21 catalogue checks, independent SDK checkout, 59 isolated deadline cases, TypeScript, Vite and 34 Chromium scenarios. Replayed four refusal cases locally with the provider disabled and repriced existing metadata without changing the archived evidence. Wrote the audit report and handoff. No paid model run, production mutation, publication or Docker build.

This is a starting record. Add your own real decisions, commands, failures and changes. Do not claim that you personally ran tests until you do.

- 22 December 2026 • ChatGPT / Codex. Helped interpret the project brief, construct the playbook and design a read-only starter. Generated starter code for the menu, temporary tokens, two MCP tools, tests, React explorer, and shared guidance. Used an AI-created decorative food illustration. The starter intentionally omits purchasing and AI chat.
- Evidence in the build environment is distinct from testing on your machine and the live host. Reproduce it, inspect every file you keep, and document what you changed.

- 22 December 2026 • ChatGPT / Codex. Implemented a React frontend revision with Blender-generated food and delivery artwork, scroll-controlled frame selection, interactive catalogue views, price and delivery-time comparisons, accessibility controls, a Windows update script and Playwright regression tests. The build environment checks are in FRONTEND-QA.md. The owner should review, adapt and verify the result separately.

- 23 December 2026 • ChatGPT / Codex. Extended the existing frontend with five theme layouts, card tilt, custom Blender renders for the hero and base dishes, a zoomable full-menu viewer, browser tests and an upgrade utility. Reproduced a mobile page jump while switching themes and revised the picker positioning and animation. Rebuilt the frontend and reran the catalogue and UI checks. No new backend capability is claimed.

| Date | Tool and task | Suggestion kept or rejected | What I changed | Verification and result | Commit |
|---|---|---|---|---|---|



- 23 Dec 2026 · Codex · Read master, reproduced P0, fixed chooser CSS and enabled discovery. Inspector, HTTP, Python and browser results in VERIFICATION.md.


- 23 Dec 2026 · Codex · Implemented and tested transactional carts and identity. Added frontend controls, real MCP calls, disposable PostgreSQL checks and deployment scaffold. Failures retained in verification notes.


- 23 Dec 2026 · Codex · Implemented checkout, snapshot verification and timestamp-based reconciliation. SQLite, temporary PostgreSQL, real HTTP SDK and browser evidence recorded.


- 23 Dec 2026 · Codex · Built OpenAI Responses adapter from the official function-calling and streaming docs. Implemented consent checks and external scorer. Paid model runs deferred by owner.


- 23 Dec 2026 · Codex · Added P4 UI, opt-in memory, reconnectable event feed and browser checks. No model or remote claims.


- 23 Dec 2026 · Antigravity (Gemini) · Audited uncommitted P5 Guardian/time-ranking/guest-preview changes across SQLite, PostgreSQL 17, MCP SDK, and Playwright; fixed `shop.spec.ts` `Remove` button locator collision, `app/genie.py` `compact()` dropping time-of-day suggestions, `deadline_plan`/`accept_swap` gating, swap error handling and Hinglish decline punctuation, `app/auth.py` `is_https()` proxy check, `app/data.py` pre-seeded DB / `TWIGGY_SEED_URL` support, and `web/src/Guardian.tsx` delta formatting + deadline boundary timer; expanded `test_guardian.py`, `test_genie.py`, and `test_safety.py`; authored `ARCHITECTURE.md`, updated `README.md`, `.env.example`, `docs/VERIFICATION.md`, and `HANDOFF.md`. Verified 29/29 SQLite, 29/29 PostgreSQL 17, 59/59 synthetic deadline cases, 21/21 MCP `audit.py --require-eight`, `tests.live_checkout`, and 26/26 Playwright tests on 1366/390. Live model evals and public HTTPS deploy remain blocked on credentials/authorization.

- 23 Dec 2026 · Antigravity (Gemini) · Added genuine Bhashini ULCA translation pipeline (`app/translate.py`) supporting 12 Indic languages + English, Unicode script detection preserving Roman Hinglish, multilingual `/api/browse` query translation, Genie `chat_completions` adapter (`MODEL_API_FORMAT`) alongside `/responses`, language selector in `web/src/Checkout.tsx`, in-memory `TWIGGY_SEED_URL` ZIP reading in `app/data.py`, and 5 tests in `tests/test_translate.py` (fixing `TestClient` per-account loopback IP in `tests/support.py` after 31 signups/min hit the real 30/min signup limit). Rebuilt frontend and verified 34/34 SQLite, 34/34 PostgreSQL 17, 59/59 deadlines, 21/21 MCP `audit.py --require-eight`, `tests.live_checkout`, and 26/26 Playwright tests.

- 23 Dec 2026 · Antigravity (Gemini) · Implemented Deliverables 1–6: `python-dotenv` `.env` loading (`start.py`, `app/main.py`) with `PREVIEW_SECRET`/`SESSION_SECRET` restart-safe `preview_cipher` (`app/auth.py`), multi-provider LLM 429/503/timeout failover + `unlock` chat routing + general prompt hardening (`app/genie.py`), `evaluate.py --delay`, proxy-safe streaming headers (`Cache-Control: no-cache`, `Connection: keep-alive`, `X-Accel-Buffering: no`) without middleware overwrite + SSE `retry: 500` (`app/tracking.py`, `app/main.py`), Hero Ask Genie bar + pre-cart Interpreted Constraints Bar (`web/src/Hero.tsx`, `web/src/Checkout.tsx`, `web/src/Shop.tsx`, `web/src/main.tsx`, CSS), bidirectional Web Speech STT/TTS hook (`web/src/useVoiceGenie.ts`) with editable safety highlight + Bhashini `asr`/`tts` `/api/voice/*` endpoints (`app/translate.py`). Verified `npm run build` (0), 38/38 SQLite (`start.py test`), 38/38 PostgreSQL 17 (`scripts/test_postgres.py`), 59/59 `evaluate_deadlines.py`, 21/21 `audit.py --require-eight`, and 32/32 Playwright tests across 1366×900 and 390×844.

- 23 Dec 2026 · Antigravity (Gemini) · Executed full automated E2E audit checklist (`docs/E2E_AUDIT_CHECKLIST.md`) across isolated SQLite/PostgreSQL 17/Playwright (`1366×900` & `390×844`) and read-only checks + `audit.py --require-eight` against live `https://twiggy-19eq.onrender.com`; expanded `tests/test_audit.py` (HTTPS cookie attributes/`TrustedHostMiddleware`, browse block, loop cap, meal staging, outage recovery, Dr. AIT Haversine ETAs, 6-city isolation) and `web/e2e/constraints.spec.ts` / `shop.spec.ts` (Dr. AIT signup/reload/logout/re-login, `bina soya`, checkout allergen persistence, `Edit targets` sync, 15s post-signup timeouts). Verified `52/52` SQLite, `52/52` PostgreSQL 17, `59/59` deadlines, `36/36` Playwright scenarios, and `21/21` live Render MCP checks; wrote `docs/LIVE_E2E_REPORT.md` and finalized `README.md` & `HANDOFF.md`.

- 23 Dec 2026 · Antigravity (Gemini) · Implemented zero-hardcoding Layer 1 composable Hinglish/Gen-Z/Indic parser (`app/intent.py`) + Layer 2 bounded `SemanticConstraints` extractor and deterministic non-weakening safety merge (`app/genie.py`), explicit chat budget relaxation and spice polarity switching with immediate UI chip sync (`web/src/Checkout.tsx`), pure ASGI `PrivateNoStoreMiddleware` (`app/main.py`) fixing Starlette `BaseHTTPMiddleware` cancel-scope 500 errors on aborted streams, and algorithmic Damerau-Levenshtein + consonant-skeleton voice mishearing one-tap correction chips (`web/src/voiceNormalize.ts`, `web/src/useVoiceGenie.ts`, `web/src/shop.css`). Added generalized Hinglish/Gen-Z, false-positive guard, Playbook seed/closure/`make it two`/egg-allergy/synthetic-injection/usual-allergy tests (`tests/test_audit.py`), unit tests (`web/e2e/voiceNormalize.test.ts`), and voice/budget E2E tests (`web/e2e/constraints.spec.ts`). Verified post-edit `2/2` unit + Vite build, `55/55` SQLite, `55/55` PostgreSQL 17, `59/59` deadlines, `21/21` local MCP audit, `tests.live_checkout`, and `38/38` Playwright scenarios across `1366×900` and `390×844`.
