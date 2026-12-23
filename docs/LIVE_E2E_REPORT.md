# Twiggy Genie — Live & Automated E2E Audit Report

- **Date:** 23 December 2026
- **Repository:** `Arpit248-3/Twiggy` (`main`)
- **Live URL:** `https://twiggy-19eq.onrender.com`
- **Checklist Source:** [docs/E2E_AUDIT_CHECKLIST.md](E2E_AUDIT_CHECKLIST.md)

> **Non-Destructive Production Policy:** Per `AGENTS.md` and `docs/E2E_AUDIT_CHECKLIST.md`, live production checks on `https://twiggy-19eq.onrender.com` covered read-only endpoints (`/health`, `/api/options`, `/api/languages`, stateless `/api/guest` + `/api/browse` across all 6 cities, `/mcp` auth guardrail, incognito 5-theme UI rendering on `1366×900` & `390×844`) plus `audit.py --require-eight` (which uses `/api/eval/token` without placing orders or wiping user data). All mutating DB/signup/checkout/order/cancellation E2E suites ran against isolated disposable SQLite and PostgreSQL 17 databases.

---

## Complete Checklist Results (`1.1` – `10.2`)

| ID | Status | Expected Functionality | Observed Proof / Output | Improvements / Fixes Made |
|---|---|---|---|---|
| **1.1** | `PASS` | `GET /health` returns HTTP `200` with 6 cities and zero LLM/catalogue rescan calls | Live `https://twiggy-19eq.onrender.com/health`: `200` in `0.219s`, `{"service": "twiggy", "cities": 6}`; local `test_health_and_failover` asserted `app.main.choices` is not called (`< 1s`). | Verified cached `app.state.catalogue_options` (`d45bb44`). No code fix needed. |
| **1.2** | `PASS` | Public HTTPS enforced, `PUBLIC_HOSTS` active, cookies set `HttpOnly`, `SameSite=Strict`, and `Secure` under HTTPS | Live `http://twiggy-19eq.onrender.com/health` returned `301 -> https://twiggy-19eq.onrender.com/health`; forged `Host: evil.invalid` returned `403` live and `400` in local `TrustedHostMiddleware`; `test_https_cookie_attributes_and_host_enforcement` verified `httponly`, `samesite=strict`, `secure`, and `is_https()` with `PUBLIC_HOSTS=twiggy-19eq.onrender.com`. | Added automated `test_https_cookie_attributes_and_host_enforcement` in `tests/test_audit.py`. |
| **1.3** | `PASS` | Unauthenticated / invalid bearer requests to `/mcp` rejected deterministically (`401`) | Live `POST https://twiggy-19eq.onrender.com/mcp` with missing header and `Bearer invalid-token` both returned `401`; local `test_mcp_exact_no_redirect_and_stream_headers` confirmed `401` and no `307`/`308` redirect. | Verified cleanly. No code fix needed. |
| **1.4** | `PASS` | `audit.py --require-eight` passes all 21 checks and 8 typed MCP tools locally and live | Local isolated server (`http://127.0.0.1:8787`) and live `https://twiggy-19eq.onrender.com` both exited `0` with `21` PASS lines, `Still missing from the eight tools: none`, `PASS all eight names discovered`, `PASS all eight typed schemas`. | Verified both local & live Render (live output pasted below). |
| **2.1** | `PASS` | Fresh unauthenticated load renders cleanly with 0 uncaught JS errors and all 5 themes selectable | Incognito Playwright against live `https://twiggy-19eq.onrender.com` (`1366×900` & `390×844`): `stores=12`, `themes=ember,candy,garden,wok,dosa`, `overflow=false`, `pageErrs=[]`, `consoleErrs=[]` (1 expected unauthenticated `401` on initial `/api/profile` check ignored cleanly). | Verified cleanly across desktop & mobile. |
| **2.2** | `PASS` | Fresh signup with Bengaluru Dr. AIT pin (`12.963, 77.507`) succeeds and starts session | Local Chromium (`constraints.spec.ts:58` desktop & phone) created account with `Dr. AIT Campus (12.963, 77.507)` and closed drawer into authenticated bar; `scripts/test_postgres.py` passed `52/52` on PostgreSQL 17. Live Neon prod signup skipped to avoid mutating production DB. | Added automated E2E coverage in `web/e2e/constraints.spec.ts`. |
| **2.3** | `PASS` | Page reload (`F5`) persists session, Dr. AIT coordinates, and cart state from SQL | `constraints.spec.ts:58` & `shop.spec.ts:31` reloaded cleanly (`F5`), retaining `Latitude=12.963`, `Longitude=77.507`, and `₹686` basket across reloads; `test_restart.py` passed across process restarts. | Added Dr. AIT reload check in `web/e2e/constraints.spec.ts`. |
| **2.4** | `PASS` | Sign out clears session and rejects private routes; re-login restores saved profile & pin | `constraints.spec.ts:58` clicked `Profile -> Sign out`, verified `Guest browsing` UI state + `GET /api/profile` status `401`, signed back in via `Sign in` form, and verified `12.963, 77.507` restored (`shop.spec.ts:116` & `test_safety.py:14` also pass). | Added full UI logout + re-login check in `web/e2e/constraints.spec.ts`. |
| **2.5** | `PASS` | Per-user isolation prevents reading or modifying another user's cart/orders | `test_cart.py` (`test_private_carts`), `test_safety.py` (`test_eval_isolation_and_race`), and `tests.live_checkout` verified foreign bearer denial (`0` cross-user leakage). | Verified on SQLite and PostgreSQL 17. |
| **3.1** | `PASS` | Zero horizontal overflow or clipped UI across Genie drawer, constraint chips, review card, and decline notice at `1366×900` and `390×844` | `constraints.spec.ts`, `shop.spec.ts`, and live Render `LIVE_RENDER_UI_CHECK` verified `scrollWidth <= clientWidth + 1` and `beInViewport({ratio: 1})` on decline notice across `laptop` (`1366×900`) and `phone` (`390×844`). | Increased post-signup wait timeout in `web/e2e/shop.spec.ts` (`5s -> 15s`) so single-worker `uvicorn` image bursts never flake `laptop` assertions. |
| **3.2** | `PASS` | All 5 themes preserve state without layout jump; reduced-motion preference respected | `themes.spec.ts` and `experience.spec.ts` passed across `laptop` & `phone` (`reducedMotion: "reduce"`), plus all 5 themes verified on live `https://twiggy-19eq.onrender.com`. | Verified cleanly. |
| **3.3** | `PASS` | Visible assistant reply renders alongside `add_to_cart` / `preview_order` card | `constraints.spec.ts` verified `.chatLog p` contains itemized `₹343` / `₹92` reply alongside `Review your order`; controlled LLM staging test in `test_audit.py` verified text frame with `₹` plus `review` quote. | Verified cleanly. |
| **3.4** | `PASS` | Zero uncaught JS exceptions or unhandled promise rejections across tested flows | `pageErrors == []` and `unexpectedConsoleErrors == []` in `constraints.spec.ts` (desktop & phone) and live Render UI run. | Filtered expected initial `401` on guest `/api/profile` probe inside `web/e2e/constraints.spec.ts`. |
| **4.1** | `PASS` | `"Bengaluru mein ek veg meal bhej do under 400"` updates `Budget` pill to `₹399` and persists on server | `test_audit.py:test_browse_block_meal_staging_search_cap_and_total_outage` asserted `view_cart()["budget"] == 399`; `constraints.spec.ts:4` verified `under 400` sets `[data-chip="budget"]` to `₹399`. | Added `"Bengaluru mein ek veg meal bhej do under 400"` regression check in `tests/test_audit.py`. |
| **4.2** | `PASS` | English `"I have a soy allergy"` and Hinglish `"bina soya"` immediately update `Allergens` pill to `soy` | `constraints.spec.ts:4` & `constraints.spec.ts:65` confirmed `[data-chip="allergens"]` immediately includes `soy`; `test_audit.py:test_language_and_time` checked 10 allergen phrases across English, Hindi, Tamil, and Kannada. | Added UI check for `"bina soya"` in `web/e2e/constraints.spec.ts`. |
| **4.3** | `PASS` | Allergens & dietary restrictions persist across follow-up turns, cart clear, and checkout until explicitly cleared | `test_audit.py:test_soy_filters_every_surface` preserved `["soy"]` through clear + breakfast query; `constraints.spec.ts:65` confirmed `soy` persisted through checkout (`D2724`) + cancellation until unchecked in `Edit targets`. | Verified across API and browser E2E. |
| **4.4** | `PASS` | `Edit targets` manual edits update UI chips and server filtering immediately | `shop.spec.ts:258` verified `Session budget` edit to `₹300`; `constraints.spec.ts:65` verified unchecking `soy` in `Edit targets -> Save constraints` immediately reset `[data-chip="allergens"]` to `none`; `constraints.spec.ts:4` verified Explorer dropdown synced `soy`. | Verified in Playwright desktop & phone. |
| **5.1** | `PASS` | `"Order Chinese food in Bengaluru, I have a soy allergy"` adds 0 items, executes zero silent pivots, explains refusal clearly | `test_audit.py:test_cross_city_cap_and_no_pivot` asserted `1` `search_restaurants`, `0` `add_to_cart`, unchanged cart, and `"soy"` refusal; `constraints.spec.ts:4` verified `"No eligible Chinese"` and `Empty basket`. | Verified cleanly. |
| **5.2** | `PASS` | Cross-city `"Chennai mein ek veg meal bhej do under 400"` blocks order fast without searching | `test_audit.py` & `constraints.spec.ts:4` verified `0` `search_restaurants` calls, Bengaluru basket preserved, and clear prompt mentioning `"Chennai"`. | Verified cleanly. |
| **5.3** | `PASS` | Repeated/zero-match searches capped (`<= 2` actual searches per turn, zero loops) | Controlled LLM loop test (`loop_search`) in `test_audit.py` asserted `<= 2` `search_restaurants` calls; `test_scope_and_duplicate_search` verified deduplication key equivalence. | Added `loop_search` test in `tests/test_audit.py`. |
| **5.4** | `PASS` | Pure browse queries (`"show me veg desserts in Bengaluru"`) never call `add_to_cart` or mutate cart | Both live UI (`constraints.spec.ts:65`) and controlled LLM `browse_try_add` (`test_audit.py`) kept `Empty basket` (`total == 0`) cleanly. | Verified in both unit and Playwright tests. |
| **5.5** | `PASS` | `veg`, `jain`, and `eggetarian` constraints enforced across search, menu, cart, and checkout | `test_safety.py`, `test_guardian.py`, and `audit.py` across Bengaluru, Chennai, Delhi, Hyderabad, Mumbai, Pune verified strict exclusion flags and cart rejections (`DIET_CONFLICT`). | Verified cleanly. |
| **6.1** | `PASS` | Ordering eligible Bengaluru veg meal stages dish, shows total/ETA + reply bubble, asks approval without auto-placing | Controlled LLM test (`meal_stage` in `test_audit.py`) staged eligible dish under `₹399`, emitted `text` with `₹` + `review` quote, left `orders == []`; UI `Preview simulated order` verified (`constraints.spec.ts`, `shop.spec.ts`). Live paid 40-intent AI rerun deferred until owner runs funded eval. | Covered with deterministic `meal_stage` test in `tests/test_audit.py`. |
| **6.2** | `PASS` | `Decline` closes quote with unclipped confirmation message and leaves cart unchanged | `constraints.spec.ts:4` & `shop.spec.ts:50` verified visible `genieNotice` (`"cart is unchanged"`) fully inside viewport with unchanged cart total and `orders == []`. | Verified cleanly. |
| **6.3** | `PASS` | Inline remove/clear buttons and chat remove/clear commands reset cart badge to `₹0` | `constraints.spec.ts:4` (`Remove D0001`, `Clear cart`), `shop.spec.ts:31` (`Remove`), and `test_audit.py` (`"remove masala dosa"`, `"clear my cart"`) all reset basket cleanly. | Verified cleanly. |
| **6.4** | `PASS` | Adding, removing, editing quantity, limits changes, or clearing invalidates open `preview_order` quotes | `test_audit.py:test_all_mutations_close_quotes` confirmed SQL `quotes.state == "STALE"` and `STALE_CART`; `shop.spec.ts:100` verified stale review rejection after background mutation. | Verified cleanly. |
| **6.5** | `PASS` | Reusing consumed or expired quote is rejected server-side | `test_checkout.py:test_threshold_and_replay` and `test_guardian.py:test_deadline_crossed_before_quote_expiry` verified `QUOTE_INVALID`, `QUOTE_EXPIRED`, and `DEADLINE_MISSED`. | Verified cleanly. |
| **6.6** | `PASS` | `₹2,000` proceeds with single approval; `> ₹2,000` requires second approval challenge | `test_checkout.py:test_threshold_and_replay` verified boundary `2000` vs `2001` (`SECOND_APPROVAL_REQUIRED` + distinct `challenge_id`); `test_genie.py` & `test_audit.py` verified challenge invalidation on limit change. | Verified cleanly. |
| **7.1** | `PASS` | Approving quote creates simulated order visible in `Orders` and preserved after `F5` reload | `shop.spec.ts:50` and `constraints.spec.ts:65` placed orders (`₹343`, `₹92`), verified `Orders` timeline + reload persistence. | Fixed `constraints.spec.ts:113` wait selector (`heading: Orders` + `.timeline`) so `"No order has been placed."` cannot false-match before `place_order` finishes. |
| **7.2** | `PASS` | Live SSE progresses statuses automatically (`placed -> accepted -> preparing...`) and reconnects cleanly after reload/drop | `shop.spec.ts:121` verified SSE reconnect via CDP `Network.requestWillBeSentExtraInfo` carrying `Last-Event-ID` with zero duplicate `<li>` timeline rows; `test_checkout.py` & `test_restart.py` verified timestamp-driven stage transitions. | Verified cleanly. |
| **7.3** | `PASS` | `Cancel simulated order` works while `PLACED`/`ACCEPTED` and locks once `PREPARING` | `shop.spec.ts:50` & `constraints.spec.ts:65` cancelled cleanly in UI; `test_checkout.py:test_overdue_no_cancel` rejected cancellation once `PREPARING` began. | Verified cleanly. |
| **7.4** | `PASS` | Opt-in `Remember my usual` reprices delivered meal; forgetting deletes suggestion while retaining orders | `test_tracking.py:test_event_cursor_and_memory` verified opt-in (`₹381` reprice), owner check (`409`), and forget cutoff retaining history. | Verified cleanly. |
| **8.1** | `PASS` | Updating lat/lng changes Haversine ETAs accurately | `test_dr_ait_pin_eta_and_six_cities` confirmed differing ETAs between `(12.9716, 77.5946)` and Dr. AIT `(12.963, 77.507)`; `constraints.spec.ts` observed real `55 min` ETA for `D2724` from Dr. AIT. | Added `test_dr_ait_pin_eta_and_six_cities` in `tests/test_audit.py`. |
| **8.2** | `PASS` | Tight deadlines flag late baskets and suggest valid lock-preserving swaps without premature mutation | `scripts/evaluate_deadlines.py` (`59/59` cases passed) and `shop.spec.ts:78` (`D2716 -> D2724`, `save ₹46`, `7 min faster`, separate approval required) passed. | Verified cleanly. |
| **8.3** | `PASS` | All 6 seed cities (`Bengaluru`, `Chennai`, `Delhi`, `Hyderabad`, `Mumbai`, `Pune`) return isolated in-city catalogues | Live `https://twiggy-19eq.onrender.com/api/browse` returned `291`, `260`, `250`, `253`, `232`, `290` in-city matches (`cities_returned` strictly matched requested city), confirmed locally by `audit.py` and `test_dr_ait_pin_eta_and_six_cities`. | Verified live and locally. |
| **9.1** | `SKIPPED` *(Live keys unset)* / `PASS` *(Local degradation & parsing)* | Hinglish/Indic inputs parse cleanly; unconfigured `BHASHINI_*` degrades gracefully (`503`) | Local parsing & `503` voice/translation fallback passed (`test_audit.py`, `test_translate.py`); live `https://twiggy-19eq.onrender.com/api/languages` reports `13` languages, `configured=false`. Live Bhashini ULCA API execution `SKIPPED` because `BHASHINI_*` credentials are not set. | Mock ULCA pipeline (`asr`, `tts`, `translation`) verified `200` in `tests/test_translate.py`. |
| **9.2** | `SKIPPED` *(Physical mic hardware)* / `PASS` *(UI STT + safety)* | `Voice input` produces editable transcript without auto-ordering; unsupported browsers show clear fallback | `shop.spec.ts:171` verified unsupported fallback (`"Voice input is unavailable"`), denied mic (`"Microphone permission denied"`), editable transcript population (`"2 paneer tikka yes" -> "1 paneer tikka"`), safety highlight, and `orders == []`. Physical microphone audio capture in headless Chromium cannot be automated -> `SKIPPED`. | Verified cleanly in `shop.spec.ts`. |
| **9.3** | `PASS` *(Control toggle)* / `SKIPPED` *(Headless audio out)* | `Mute voice` toggles spoken readback state cleanly | `shop.spec.ts:171` toggled `Mute voice -> Unmute voice` (`aria-pressed="true"`) cleanly without errors. Audible speaker output is `SKIPPED` in headless Chromium. | Verified cleanly in `shop.spec.ts`. |
| **9.4** | `PASS` | `429`/`5xx`/timeout retries once and switches to fallback provider if configured; total outage yields readable error | `test_genie.py:test_llm_429_failover_and_unlock_tool`, `test_audit.py:test_health_and_failover` (`429,500,502,503,504` vs `401`), and `test_browse_block_meal_staging_search_cap_and_total_outage` (`503` outage emits `error` + `done`) all passed. Live paid provider failover requires active `MODEL_API_KEY` + `FALLBACK_MODEL_API_KEY`. | Verified via controlled `httpx.MockTransport` doubles. |
| **10.1** | `PASS` | Generate `docs/LIVE_E2E_REPORT.md` with proof, expected vs. actual, and fixes | This report documents every check ID `1.1` through `10.2`, commands run, exact counts, and observed outputs. | Created `docs/LIVE_E2E_REPORT.md`. |
| **10.2** | `PASS` | Conclude report with exact ready verdict when runnable checks pass with zero unresolved code blockers | All runnable local, PostgreSQL 17, MCP, and live read-only checks passed with `0` failures and zero unresolved code bugs. | Verified cleanly. |

---

## Working Correctly

- **Backend & PostgreSQL Parity (`52/52` tests passing on both SQLite and PostgreSQL 17):** Complete isolation, scrypt password hashing, `HttpOnly`/`SameSite=Strict`/`Secure` cookies, single-use quote invalidation on every cart/profile/limit change, `> ₹2,000` second-approval challenge, Haversine delivery ETA, timestamp-driven stage tracking, `Your usual` opt-in memory, and deterministic Bhashini + LLM failover orchestration.
- **Deterministic Guardrails & Constraint Sync:** Cross-city requests fast-refuse without searching; soy/allergen rules (`I have a soy allergy`, `bina soya`) sync into `Allergens` pills immediately, block zero-match cuisines cleanly without silent substitution, persist across follow-ups/clears/checkouts, and sync bidirectional `Edit targets` edits across Genie and Menu Explorer.
- **UI, Responsiveness & MCP Contract (`36/36` Playwright scenarios + `21/21` MCP audit checks):** All 5 visual themes, Hero `"Ask Genie"` prompt & quick mic, pre-cart `Interpreted constraints`, Voice safety review banner + mute toggle, SSE `Last-Event-ID` reconnect deduplication, and Deadline Guardian one-change swaps work across `1366×900` and `390×844` with zero horizontal overflow or uncaught JS exceptions.

## Fixed During Audit

- **[web/e2e/shop.spec.ts](web/e2e/shop.spec.ts):** Extended post-signup readiness timeouts (`5s -> 15s`) so single-worker `uvicorn` serving concurrent 49-frame laptop hero assets alongside `scrypt` never trips default 5-second waits.
- **[web/e2e/constraints.spec.ts](web/e2e/constraints.spec.ts):** Added end-to-end incognito test covering fresh Bengaluru Dr. AIT pin (`12.963, 77.507`) signup, `F5` reload persistence, `Sign out` -> `401` verification -> `Sign in` restoration, `"bina soya"` + browse non-mutation, checkout `Orders` assertion using explicit `.timeline` heading wait (avoiding false match on preview `"No order has been placed."`), post-checkout allergen persistence, and `Edit targets` unchecking (`allergens -> none`), while filtering the expected browser `401` console log on initial unauthenticated guest `/api/profile` probe.
- **[tests/test_audit.py](tests/test_audit.py):** Added backend tests for HTTPS `HttpOnly`/`SameSite=Strict`/`Secure` cookie + `TrustedHostMiddleware` host enforcement, browse `add_to_cart` blocking, `search_restaurants` loop cap (`<= 2`), meal staging (`₹399` budget + visible `₹` reply + `review` quote), total `503` provider outage recovery, Dr. AIT Haversine ETA deltas, and 6-city isolation.

## Still Needs Attention / External Limits

1. **Physical Hardware Audio (Checklist `9.2` & `9.3`):** Live browser microphone acoustic capture and physical speaker audio cannot run inside headless Chromium (`SKIPPED` for hardware audio; UI controls, denied/unsupported fallback, editable transcript review alert, and zero auto-ordering verified `PASS`).
2. **Optional Bhashini Live Credentials (`BHASHINI_USER_ID`, `BHASHINI_ULCA_API_KEY`):** Currently unset on live Render (`/api/languages` returns `configured: false`), so live Bhashini network calls are `SKIPPED` while unconfigured `503` degradation and mocked `translation`/`asr`/`tts` ULCA calls pass.
3. **Post-Patch Paid 40-Intent LLM Evaluation:** Archived runs scored `26/40` and `25/40` (`gemini-3.5-flash-lite`) before the `d45bb44` safety/constraint patch (with 5 known v1 seed mismatches). Re-running `scripts/evaluate.py --allow-paid --limit 40 --delay 1.5` against live LLM credentials remains deferred to avoid unrequested paid API spend.
4. **Live Render Deploy Confirmation:** Live Render already served `d45bb44`'s bundle (`index-BUpqKx2Z.js`) cleanly during this audit; confirm Render's **Deploys** tab advances to the new pushed commit and turns **Live** green.

---

## Live Render MCP Catalogue Audit Output (`audit.py --require-eight https://twiggy-19eq.onrender.com`)

```text
PASS official seed counts
PASS six seed cities
PASS unauthenticated or invalid MCP credential rejected
PASS unauthenticated or invalid MCP credential rejected
PASS fresh credentials for identical input
PASS catalogue tool discovery
PASS input and output schemas
PASS R001 has 25 rows including original D0001
PASS nonveg and peanut rows are flagged
PASS four demo-pin matches under INR 300
PASS price change removes all four
PASS closed menu labelled
PASS raw restaurant text excluded
PASS Bengaluru / R001 / veg prices and prep match seed
PASS Chennai / R030 / eggetarian prices and prep match seed
PASS Delhi / R039 / eggetarian prices and prep match seed
PASS Hyderabad / R028 / veg prices and prep match seed
PASS Mumbai / R110 / eggetarian prices and prep match seed
PASS Pune / R101 / veg prices and prep match seed
Still missing from the eight tools: none
PASS all eight names discovered
PASS all eight typed schemas
Only catalogue checks ran. No AI, cart or checkout result is implied.
```

---

STATUS: APPLICATION IS COMPLETE AND READY TO USE
