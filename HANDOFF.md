# Current checkpoint

P3 partial · 23 Dec 2026 · Windows, main

M4–M6, G1. OpenAI Responses HTTP adapter, real ClientSession discovery, streamed NDJSON, persisted per-owner turns, capped calls, encrypted pending approval and redacted results. Offline tests through /api/chat covered combined address edit, missing context, duplicate request, decline, and two distinct approvals. python start.py test passed 18/18, tests.test_genie passed 3/3. scripts/evaluate.py first failed with incorrect httpx header syntax. Fixed and reran with --limit 40 on the isolated loopback service. Exit 2, intentionally blocked before any paid call. Zero AI attempts, no scores. Prompt quality, usage, live streaming and natural language safety are unverified.

Next step — Continue P4 control, memory and event tests. P3 remains release-blocking until explicitly funded tests.

See docs/VERIFICATION.md for prior phases. No remote or publication. Use the project .venv Python. Keep the original local.db and dataset private.
