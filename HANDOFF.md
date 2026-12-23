# Current checkpoint

P4 partial · 23 Dec 2026 · Windows, main

M1–M5 and G1–G3 local. Added checkout, orders, encrypted-review chat controls, opt-in usual meal and account-scoped SSE. npm run build and npm run test:e2e -- --workers=1 shop.spec.ts passed 4/4 on 390/1366. Keyboard decline left history empty. Approval stored ₹343, refresh retained one order, cancellation persisted. Live stream opened. tests.test_tracking and tests.test_genie passed 4/4. Changing a dish from ₹343 to ₹381 invalidated the previous suggestion, refreshed suggestion loaded without purchase. Verified owner isolation, event cursor, forget and 401. Model UI streaming, live reconnect and full public flow pending.

Next step — P5 deadline and suggestion service, isolated cases, then cross-phase regression and release prep.

See docs/VERIFICATION.md for prior phases. No remote or publication. Use the project .venv Python. Keep the original local.db and dataset private.
