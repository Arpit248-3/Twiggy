# Current checkpoint

P5 verified locally · P6 release prep ready · 23 Dec 2026 · Windows, main

Verified locally: M1–M3, M5, G1–G3, P5A/P5B Deadline Guardian (`59/59` synthetic cases + `R109` 12:38→12:41 simulation), P5C IST time-of-day ranking & Hinglish consent paths, and offline Genie orchestrator guardrails.
Checks run on final code: `npm run build` (0), SQLite `start.py test` (29/29), PostgreSQL 17 `scripts/test_postgres.py` (29/29), `audit.py --require-eight` (21/21), `tests.live_checkout` (PASS), `scripts/evaluate_deadlines.py` (59/59), `scripts/simulate.py` (0), `scripts/evaluate.py --limit 40` (exit 2, cleanly blocked with 0/40 attempted), Playwright `test:e2e -- --workers=1` (26/26 across 1366×900 and 390×844), and repo/history secret scan (0 hits).
Documentation ready: `README.md`, `ARCHITECTURE.md`, `.env.example`, `docs/VERIFICATION.md`, `docs/AI-USAGE.md` (including 553-char 3-line submission draft).

Blocked / pending owner action:
1. Supply funded `MODEL_API_KEY` and `MODEL_NAME` (optional `MODEL_BASE_URL`) and run `scripts/evaluate.py --allow-paid --limit 40 --output evidence/local-intents.json` to unlock live M4/M6/Hinglish LLM metrics.
2. Deploy container/app to a persistent HTTPS host with PostgreSQL + `PUBLIC_HOSTS` + `data/twiggy_genie_v1.zip` (or `TWIGGY_SEED_URL`), then run `audit.py --require-eight <https-url>`, `scripts/evaluate.py --base-url <https-url> --allow-paid`, and incognito/Inspector verification before competition submission.
