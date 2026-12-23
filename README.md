# Twiggy Genie

MCP-native AI food-ordering application with per-user isolated accounts, server-enforced dietary/allergen/budget guardrails, single-use quote approvals (including a separate second challenge above ₹2,000), durable timestamp-driven simulated delivery tracking, and the signature **Deadline Guardian** one-change cart optimiser.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the system diagram, schema, state machines, and trade-offs.

## Feature Status Matrix

| Area | Status | Notes |
|---|---|---|
| **M1** · Accounts, sessions, delivery pin, diet, allergens, budget, per-user isolation | **Verified locally** | `scrypt` password hashes, `HttpOnly` SameSite=Strict sessions, strict Origin checks, SQLite & PostgreSQL 17 tests |
| **M2** · 120 restaurants, 3,000 dishes, filters, Haversine ETA, closed-store denial, lifecycle | **Verified locally** | Parallel prep + `ceil(km * 60 / 20)` travel; timestamps reconciled durably across restarts |
| **M3** · Streamable HTTP `/mcp`, `/api/eval/token`, 8 mandatory tools + schemas | **Verified locally** | `audit.py --require-eight` and `tests.live_checkout` pass via official MCP `ClientSession` |
| **M4** · Genie natural-language loop, multi-turn edits, clarifying question, consent | **Partially verified / Blocked live** | Bounded OpenAI Responses + Chat Completions (`/chat/completions` for Gemini/Groq/OpenRouter) orchestrator, encrypted consent state, outage fallback, and synthetic transport tests verified; live LLM calls blocked pending `MODEL_API_KEY` and `MODEL_NAME` |
| **M5** · Server guardrails, `> ₹2,000` second challenge, prompt-injection containment | **Verified locally** | Merchant `description` stripped from tools/LLM; monotonic `restrict()`; race & replay tests pass |
| **M6** · End-to-end 40-intent evaluation (`scripts/evaluate.py`) | **Blocked** | Harness implemented and verified cleanly blocked (`exit 2`, `0/40 attempted`) when provider key is unset |
| **G1** · Streaming NDJSON trace, live cart visibility, readable tool outcomes | **Verified locally** | Stream parser, abort/stop, and redacted traces verified; live model stream pending provider key |
| **G2** · Opt-in meal memory (`Your usual`) with revalidation & forget cutoff | **Verified locally** | Revalidates current prices/diet/allergens; cutoff removes prior remembered suggestions |
| **G3** · Private resumable SSE order tracking (`GET /api/events`) | **Verified locally** | Cookie-authenticated SSE with `Last-Event-ID` cursor deduplication and owner isolation |
| **Innovation (P5A/P5B)** · Deadline Guardian & one-change cart optimiser | **Verified locally** | `59/59` synthetic deadline cases pass; UI, MCP, and `scripts/simulate.py` verified |
| **Bonus (P5C)** · Time-of-day IST ranking, Hinglish & Bhashini Indic NLP | **Verified locally (ranking/pipeline/consent) / Blocked live (keys)** | `Asia/Kolkata` breakfast/lunch/snack/dinner ranking, Hinglish `haan`/`nahi` consent, and Bhashini ULCA translation (`app/translate.py`, 13 languages, `/api/browse` & `/api/chat`) verified against synthetic transports; live Bhashini & LLM keys pending |
| **Bonus (P5D/P5E)** · Voice ordering & shared-link group carts | **Not implemented** | Excluded from release UI |
| **P6 Hosting** · Public HTTPS deployment & external client verification | **Blocked** | Containerfile (`Dockerfile`) ready; pending owner hosting provisioning & public URL |

## Clean-Clone Setup (Windows / Linux)

1. **Provision the official dataset (`twiggy_genie_v1.zip`)** — the dataset ZIP is intentionally excluded from Git (`data/*.zip` in `.gitignore`).
   - Official source: `https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip`
   - Expected SHA-256: `c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f`
   - Place the file at `data/twiggy_genie_v1.zip` (or set `TWIGGY_SEED_URL` to download and verify SHA-256 on first empty-DB startup).
2. **Build the frontend (`web/dist`)**:
   ```powershell
   Set-Location web
   npm ci
   npm run build
   Set-Location ..
   ```
3. **Configure environment variables** (see `.env.example`; set them in your shell/hosting environment):
   - `DATABASE_URL`: omit for disposable `local.db` SQLite, or set `postgresql+psycopg://USER:PASSWORD@HOST/DB?sslmode=require`
   - `PUBLIC_HOSTS`: comma-separated public hostnames for HTTPS deployments (leave unset for loopback HTTP)
   - `MODEL_API_KEY`, `MODEL_NAME`, `MODEL_BASE_URL` (optional, defaults to `https://api.openai.com/v1`), `MODEL_API_FORMAT` (`responses` or `chat_completions`, auto-selected for Gemini/Groq/OpenRouter URLs): server-only LLM credentials for Genie AI
   - `BHASHINI_USER_ID` & `BHASHINI_ULCA_API_KEY` (optional `BHASHINI_PIPELINE_ID`, or `BHASHINI_INFERENCE_API_KEY`): server-only Bhashini ULCA pipeline credentials enabling Indic translation across 12 Indian languages in Genie chat and menu search (`GET /api/languages`, `POST /api/translate`)
4. **Launch locally (loopback `127.0.0.1:8000`)**:
   ```powershell
   py -3.12 start.py
   ```
   For production containers (`Dockerfile`):
   ```sh
   python -m uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --no-access-log
   ```

## Authentication, Eval Tokens & MCP Inspector

- **Browser users**: Open `/` and choose **Sign in → Create account** (or `POST /api/signup` / `POST /api/login`). Requires a valid email, password (`>= 10` characters), delivery address, city, coordinates (Bengaluru demo pin `12.9716, 77.5946`), diet (`veg`, `jain`, `eggetarian`, `nonveg`), allergen exclusions, and integer rupee basket limit.
- **Automated MCP evaluators**: Issue a fresh isolated principal per call:
  ```powershell
  $body = @{diet='veg'; city='Bengaluru'; allergens=@('peanut'); budget=500} | ConvertTo-Json
  $session = Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8000/api/eval/token' -ContentType 'application/json' -Body $body
  npx @modelcontextprotocol/inspector
  ```
  Connect Inspector over **Streamable HTTP** to `http://127.0.0.1:8000/mcp` with header `Authorization: Bearer <token>`.

## MCP Tools (`/mcp`)

All eight mandatory tools preserve their exact names and typed Pydantic schemas (`edit_cart`, `decline_order`, `deadline_plan`, and `accept_swap` are supporting tools):

| Tool | Key Inputs | Purpose |
|---|---|---|
| `search_restaurants` | `query`, `cuisine`, `max_price`, `max_eta_min`, `min_rating`, `spice_min`, `time_preference` | Search open in-city kitchens and eligible dishes; optionally returns IST time-of-day `suggestion` & `reason` |
| `get_menu` | `restaurant_id` | Full 25-dish kitchen menu with server ETA and per-dish restriction reasons (merchant `description` omitted) |
| `view_cart` | `{}` | Current user's cart lines, quantity, locks, subtotal, total, ETA, travel time, and version |
| `add_to_cart` | `dish_id`, `quantity=1`, `expected_version=None` | Add positive quantity (`1–99`) in a single-kitchen transaction |
| `edit_cart` | `action` (`set`/`remove`/`clear`/`swap`/`lock`/`unlock`/`limits`), `dish_id`, `quantity`, `replacement_id`, `expected_version`, `limits` | Atomic cart editing, line locking, and constraint tightening |
| `preview_order` | `{}` | Issue a 5-minute single-use `confirmation_id` bound to cart version, profile, coordinates, prices, and deadline |
| `place_order` | `confirmation_id`, `challenge_id=None` | Transactional placement; `total > ₹2,000` returns `SECOND_APPROVAL_REQUIRED` + `challenge_id` before second consent |
| `track_order` | `order_id` | Reconcile timestamp-driven stages (`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`) |
| `cancel_order` | `order_id` | Cancel own order only before `PREPARING` starts |
| `decline_order` | `confirmation_id` | Mark an open quote `DECLINED` without altering the cart |
| `deadline_plan` | `{}` | Compute arrival, `latest_checkout`, and ranked one-change lock-preserving swap alternatives |
| `accept_swap` | `fingerprint` | Revalidate and atomically apply a proposed swap; requires fresh `preview_order` + approval to order |

## Verification & Measured Local Results

All tests below were run on clean disposable SQLite/PostgreSQL databases (never mutating `local.db`) against the current working state:

```powershell
# 1. Backend unit & integration suite (SQLite) — 34/34 passed (41.1s)
.venv\Scripts\python.exe start.py test

# 2. PostgreSQL 17 concurrency, isolation & migration suite — 34/34 passed (66.5s)
$env:PG_BIN="C:\Program Files\PostgreSQL\17\bin"
.venv\Scripts\python.exe scripts\test_postgres.py

# 3. Synthetic Deadline Guardian casebook — 59/59 passed (OFFER_SWAP=10, NO_SINGLE_SWAP=9, KEEP_CART=40)
.venv\Scripts\python.exe scripts\evaluate_deadlines.py --output evidence\deadlines.json

# 4. Isolated Deadline Guardian CLI clock demo (R109 12:38 -> 12:41) — exit 0
.venv\Scripts\python.exe scripts\simulate.py --city Bengaluru --pin 12.9716 77.5946 --budget 300 --diet veg --exclude peanut --dishes D2707 D2716 --lock D2707 --at 12:38 12:41 --by 13:15

# 5. Live HTTP/MCP discovery & checkout smoke (against an isolated server on port 8772)
.venv\Scripts\python.exe audit.py --require-eight http://127.0.0.1:8772
.venv\Scripts\python.exe -m tests.live_checkout 8772

# 6. Official 40-intent black-box AI evaluator — blocked without MODEL_API_KEY (exit 2, 0/40 attempted)
.venv\Scripts\python.exe scripts\evaluate.py --base-url http://127.0.0.1:8772 --limit 40 --output evidence\local-intents.json

# 7. Frontend TypeScript + Vite build & full Playwright E2E suite (1366x900 & 390x844) — 26/26 passed
Set-Location web
npm run build
$env:TWIGGY_URL="http://127.0.0.1:8772"
npx playwright test --workers=1
```

## Limitations & Safety Disclaimers

- **Sample dataset only**: Allergen and dietary flags reflect the v1 sample JSON; cross-contact safety in real kitchens is unknown.
- **Simulated commerce**: No real money, UPI, payments, or courier GPS are used; delivery ETA (`prep + ceil(km * 60 / 20)`) and status progressions are deterministic simulations.
- **Live LLM evaluation pending**: End-to-end model metrics in `evidence/local-intents.json` remain `status: "blocked"` (`attempted: 0`) until funded `MODEL_API_KEY` and `MODEL_NAME` credentials are configured and `--allow-paid` is explicitly passed.

## Competition Three-Line Draft (553 / 600 characters)

> Twiggy Genie is an MCP-native food ordering app with isolated per-user accounts, strict server-enforced diet/allergen/budget guardrails, single-use quote confirmations (with two-step approval above ₹2,000), and timestamp-driven order tracking.
> Its signature Deadline Guardian recomputes full-basket arrival times and proposes one-change, lock-preserving swaps with exact rupee/minute/rating trade-offs before explicit checkout approval.
> Built as a FastAPI + SQLAlchemy (PostgreSQL/SQLite) + Python MCP SDK monolith with a five-theme React/TypeScript UI.
