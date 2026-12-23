# Current checkpoint

P2 · 23 Dec 2026 · Windows, main

M2/M3/M5, local. Revision 2 adds quotes, unique orders, snapshots and events. P1 browser rerun first hit Enter during a disabled refresh, SQL still showed one ₹343 line. Explicit enabled checks restored keyboard timing. npm run test:e2e -- --workers=1 shop.spec.ts passed 2/2, both ₹686 reload screenshots inspected. python start.py test and scripts/test_postgres.py passed 14/14 each. New restart and altered merchant/budget coverage passed 6/6 via -m unittest tests.test_restart tests.test_checkout. Check --require-eight passed 21 checks. python -m tests.live_checkout 8771 placed one simulated order, rejected replay and foreign access, then cancelled. Separate SQL read found one CANCELLED order and two events. Concurrency persisted exactly one purchase. ₹2,001 required a separate challenge, ₹2,000 did not. No live verification.

Next step — P3 OpenAI Responses adapter, consent state and isolated scorer. User explicitly deferred paid requests. Browser ordering and pushed events follow in P4.

See docs/VERIFICATION.md for prior phases. No remote or publication. Use the project .venv Python. Keep the original local.db and dataset private.
