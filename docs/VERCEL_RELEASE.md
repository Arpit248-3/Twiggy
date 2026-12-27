# Vercel release

The current production deployment came from the Vercel CLI. Its deployed configuration builds the React site into web/dist and routes /api/* and /mcp to api/index.py. The release adds /health to the same function. The existing project uses bom1 and Fluid Compute. GitHub main is the baseline for this candidate.

## Configuration

Use Python 3.12 and Node 24. The function installs requirements.txt. The build packages requirements-ml.txt in a compressed archive and the worker extracts native libraries to temporary storage. Local and Docker installs use requirements-local.txt. The function uses the official seed URL on an empty database and verifies its SHA-256. The local audit needs the official ZIP in data/.

Use a separate empty Neon database for Preview. Set DATABASE_URL and a stable, independent SESSION_SECRET. Preview uses the exact VERCEL_URL for host validation and tracking links. Production requires PUBLIC_HOSTS with the public hostnames and retains its existing database and session secret. The optional PREVIEW_SECRET overrides the session-derived key. Provider, voice and SMTP configuration is described in .env.example. Never use production credentials in a preview test.

## Verification on 27 December 2026

Windows Python 3.12 and Node 26.13.0. The seed hash matched. TypeScript and Vite passed with a large chunk warning. All 149 frontend unit tests passed. The isolated Uvicorn service reported 174.02 MB at startup. The catalogue audit passed with all eight typed tools and rejected missing and invalid bearers. The separate SDK check passed diet rejection, two-user isolation, checkout, replay rejection, tracking and cancellation.

The Playwright run exceeded the 1,100 second limit. Failures included missing menu metrics and signup drawers that stayed open. The focused laptop rerun stopped after two failures in constraints.spec.ts. The chat response and soy exclusion chip each missed the five-second assertion. The focused Python suite reported 19 passing assertions for sharing, evaluator tokens and provider failover, but the process hit the 150-second watchdog during shutdown. The full SQLite run passed 279 of 281 tests. The restart subprocess lacked FastAPI because it reset PYTHONPATH, and ML training took 2.254 seconds against a two-second threshold. A fresh virtual environment reported 21 passing tests including both failures. The full suite has yet to be repeated in that environment. The release requires further testing. The local checks used SQLite. The deployed function, live provider calls, real mail, physical microphone and Neon migrations require separate verification.

## Before promotion

Run the catalogue audit against the exact preview URL. Verify two fresh identities, account creation, login and logout, a simulated order, a private tracking link and cancellation using only a disposable database. Check cold starts and repeat after a fresh instance. Recheck the public health route and read-only catalogue after owner approval and promotion. Keep the previous deployment available for rollback.
