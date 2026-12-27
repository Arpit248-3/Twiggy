# Vercel release

The current production deployment came from the Vercel CLI. Its deployed configuration builds the React site into web/dist and routes /api/* and /mcp to api/index.py. The release adds /health to the same function. The original deployment uses bom1 and Fluid Compute. The release config now uses sin1 to colocate the function with the verified Preview Neon region ap-southeast-1. GitHub main is the baseline for this candidate.

## Configuration

Use Python 3.12 and Node 24. The function installs requirements.txt. The build packages requirements-ml.txt in a compressed archive and the worker extracts native libraries to temporary storage. Local and Docker installs use requirements-local.txt. The function uses the official seed URL on an empty database and verifies its SHA-256. The local audit needs the official ZIP in data/.

Use a separate empty Neon database for Preview. Set DATABASE_URL and a stable, independent SESSION_SECRET. Preview uses the exact VERCEL_URL for host validation and tracking links. Production requires PUBLIC_HOSTS with the public hostnames and retains its existing database and session secret. The optional PREVIEW_SECRET overrides the session-derived key. Provider, voice and SMTP configuration is described in .env.example. Never use production credentials in a preview test.

## Verification on 27 December 2026

Windows Python 3.12 and Node 26.13.0. The seed hash matched. TypeScript and Vite passed with a large chunk warning. All 149 frontend unit tests passed. The isolated Uvicorn service reported 174.02 MB at startup. The catalogue audit passed with all eight typed tools and rejected missing and invalid bearers. The separate SDK check passed diet rejection, two-user isolation, checkout, replay rejection, tracking and cancellation.

The Playwright run exceeded the 1,100 second limit. Failures included missing menu metrics and signup drawers that stayed open. The focused laptop rerun stopped after two failures in constraints.spec.ts. The chat response and soy exclusion chip each missed the five-second assertion. The focused Python suite reported 19 passing assertions for sharing, evaluator tokens and provider failover, but the process hit the 150-second watchdog during shutdown. The full SQLite run passed 279 of 281 tests. The restart subprocess lacked FastAPI because it reset PYTHONPATH, and ML training took 2.254 seconds against a two-second threshold. A fresh virtual environment reported 21 passing tests including both failures. The full suite has yet to be repeated in that environment. The release requires further testing. The local checks used SQLite. The deployed function, live provider calls, real mail, physical microphone and Neon migrations require separate verification.

## Preview verification on 27 December 2026

The Vercel plugin created a separate Preview deployment using the release branch. Before starting the app, a read-only PostgreSQL check verified an empty Neon schema with restaurants, dishes, users, sessions, orders and schema_versions. The schema-only branch required idempotent table creation. A local repeat-seed check returned 120 restaurants, 3,000 dishes and 13 revisions. The live catalogue audit passed on the first preview, including the six-city sample, eight typed tools and bearer rejection. The SDK checkout verified two-user isolation, diet denial, confirmation, replay rejection, tracking and cancellation.

Separate Preview secrets protect sessions and quotes. Gemini 3.1 Flash-Lite, Groq GPT-OSS 20B and OpenRouter Free each returned a function call in direct probes. Groq rejected the initial Llama model. Only the Preview fallback model was changed. No mail server was configured. Vercel Authentication protects these previews.

The first live chat missed a soy exclusion. Commit 5705f52 routes isolated exclusions through version-checked MCP cart edits and a live repeat confirmed that soy persisted. The same preview produced a named combo and a people_saved event. The browser still missed the five-second soy-chip deadline on that build. Commit 7038e34 reduced SQL round trips. Nine local regression tests covering reviews, exclusions, sharing and combos passed.

The Preview PostgreSQL read-only check confirmed 120 restaurants, 3,000 dishes and 13 revisions. Commit 7038e34 passed the 21-check catalogue audit, two-owner checkout and auth. The browser signed up in 1.76 seconds. It displayed the soy exclusion 6.73 seconds after the click and retained it on reload. That exceeded the five-second target. The [Singapore preview](https://twiggy-genie-a7k34n5kp-arpit248-3s-projects.vercel.app) built from d6f8b8e passed homepage, health, fresh evaluator tokens, missing bearer rejection, all eight typed MCP tools and isolated checkout with tracking, cancellation and replay rejection. Laptop Chrome signup took 907 ms. From the start of the click, the soy chip appeared in 1,271 ms and the chat reply in 1,290 ms. The exclusion persisted after reload. The temporary automation credential was revoked. Vercel authentication remains enabled. The production alias still points to the original deployment and production environment metadata was unchanged.

## Before promotion

Run the catalogue audit against the exact preview URL. Verify two fresh identities, account creation, login and logout, a simulated order, a private tracking link and cancellation using only a disposable database. Check cold starts and repeat after a fresh instance. Recheck the public health route and read-only catalogue after owner approval and promotion. Keep the previous deployment available for rollback.

## Production verification on 27 December 2026

Vercel deployment dpl_q9FSosPJY7mpLCVAw487NCP4PhvN built main at 6ddfce7. Verified the public domain without Vercel login or a protection bypass. Homepage, health, two fresh evaluator tokens, missing bearer rejection, all eight typed tools, signup, logout, login, soy exclusion and model-backed chat passed. Two-user SDK checkout passed diet rejection, quote ownership, order placement, replay rejection, tracking and cancellation. The release used the original production database and session secret. Production provider keys were configured. Individual provider probes ran in Preview.

The public Git history scan covered tracked paths and common credential patterns. Matches were documentation and example placeholders. The full browser suite remains incomplete.
