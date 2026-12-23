# Current checkpoint

P5 verified locally · Bhashini multilingual NLP + P6 release prep ready · 23 Dec 2026 · Windows, main

Verified locally: M1–M3, M5, G1–G3, P5A/P5B Deadline Guardian (`59/59` synthetic cases + `R109` 12:38→12:41 simulation), P5C IST time-of-day ranking & Hinglish consent paths, Bhashini ULCA 13-language translation integration (`app/translate.py` with synthetic pipeline/transport verification), and both OpenAI `/responses` + OpenAI-compatible `/chat/completions` orchestrator modes.
Checks run on final code: `npm run build` (0), SQLite `start.py test` (34/34), PostgreSQL 17 `scripts/test_postgres.py` (34/34), `audit.py --require-eight` (21/21), `tests.live_checkout` (PASS), `scripts/evaluate_deadlines.py` (59/59), Playwright `test:e2e -- --workers=1` (26/26 across 1366×900 and 390×844), and secret scan (0 hits).

Blocked / pending owner action:
1. Supply funded LLM credentials (`MODEL_API_KEY` and `MODEL_NAME`, plus optional `MODEL_BASE_URL` / `MODEL_API_FORMAT`) and optionally Bhashini credentials (`BHASHINI_USER_ID` + `BHASHINI_ULCA_API_KEY` or `BHASHINI_INFERENCE_API_KEY`), then run `scripts/evaluate.py --allow-paid --limit 40 --output evidence/local-intents.json`.
2. Deploy to a persistent HTTPS host with PostgreSQL + `PUBLIC_HOSTS` + `TWIGGY_SEED_URL`, then run `audit.py --require-eight <https-url>`, `scripts/evaluate.py --base-url <https-url> --allow-paid`, and incognito/Inspector verification before competition submission.
