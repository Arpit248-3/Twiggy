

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
