# Twiggy Genie

MCP-native AI food-ordering application with per-user isolated accounts, server-enforced dietary/allergen/budget guardrails, single-use quote approvals (including a separate second challenge above ₹2,000), durable timestamp-driven simulated delivery tracking, and the signature **Deadline Guardian** one-change cart optimiser.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the system diagram, schema, state machines, and trade-offs. See [docs/LIVE_E2E_REPORT.md](docs/LIVE_E2E_REPORT.md) and [docs/PRODUCTION-AUDIT.md](docs/PRODUCTION-AUDIT.md) for the latest verification proofs.

## Live Deployment

- **Live Web App & MCP Endpoint**: `https://twiggy-19eq.onrender.com` (`POST https://twiggy-19eq.onrender.com/mcp`)
- **Health & UptimeRobot Keep-Alive**: `GET https://twiggy-19eq.onrender.com/health` returns `200 {"service":"twiggy","cities":6}` in `< 0.3s` from cached startup options without scanning menus or calling external LLMs — suitable for a 5-minute UptimeRobot ping to prevent cold spin-downs.
- **Verified Live MCP Catalogue Audit (`audit.py --require-eight https://twiggy-19eq.onrender.com`)**: `21/21` checks passed (exit `0`, recorded at `0f1ac7d` prior to the latest UI/custom-allergen release), all 8 mandatory tools and typed schemas discovered, 6 seed cities verified.

## Feature Status Matrix

| Area | Status | Notes |
|---|---|---|
| **M1** · Accounts, sessions, delivery pin, diet, allergens, budget, per-user isolation | **Verified locally** | `scrypt` password hashes, `HttpOnly` SameSite=Strict sessions, strict Origin checks, SQLite & PostgreSQL 17 tests |
| **M2** · 120 restaurants, 3,000 dishes, filters, Haversine ETA, closed-store denial, lifecycle | **Verified locally** | Parallel prep + `ceil(km * 60 / 20)` travel; timestamps reconciled durably across restarts |
| **M3** · Streamable HTTP `/mcp`, `/api/eval/token`, 8 mandatory tools + schemas | **Verified locally** | `audit.py --require-eight` and `tests.live_checkout` pass via official MCP `ClientSession` |
| **M4** · Agent Quality & Natural Language (`Genie`) | **Verified locally & controlled transports; live eval archived pre-patch** | Hybrid Hinglish/Gen-Z/Indic constraint extraction (`app/intent.py` composable normalizer + `app/genie.py` bounded `SemanticConstraints`), zero-dictionary 4-signal ML+Geo historical/neighborhood city resolver (`app/ml_location.py`), out-of-database clarification (`clarify_out_of_catalogue_query`), 4x repeat habit-promotion card (`preference_prompt`), cross-city `recipient_switch_prompt`, expired deadline auto-clearing, OpenAI Responses + Chat Completions + 429/5xx/timeout failover, encrypted consent state, offline fallback, and controlled HTTP transport suites pass (`63/63`) |
| **M5** · Server guardrails, `> ₹2,000` second challenge, prompt-injection containment | **Verified locally & direct `/mcp`** | Zero-dictionary 3-layer ML + embedding + cached LLM allergen guard (`app/ml_allergens.py`), Permanent Allergies vs Toggleable Dietary Dislikes (`app/preferences.py`), Recipient isolation (`saved_recipients` + `active_recipient` leaving Home untouched), `description` stripped from tools/LLM; monotonic `restrict()`, quote/challenge invalidation, race & replay tests pass |
| **M6** · End-to-end 40-intent evaluation (`scripts/evaluate.py`) | **Pre-patch archive (`26/40`, `25/40`); rerun gated by owner** | Harness verified with `--delay` pacing & clean offline gate (`exit 2`, `0` spend); historical `26/40` & `25/40` archives predate `d45bb44` safety fixes |
| **G1** · Streaming NDJSON trace, live cart visibility, readable tool outcomes | **Verified locally** | Distinct 5-theme UI (`ember`, `candy`, `garden`, `wok`, `dosa`) with `ThemedSelect` (`0` native `<select>`), interactive Leaflet + OpenStreetMap `MapLocationPicker` (plus optional `VITE_GOOGLE_MAPS_API_KEY`), `AnimatedScooter`, 4x habit card, toggleable dislike chips, `Ordering for` recipient banner (`Back to Self`), universal backdrop/`Escape` dismissal, proxy-safe SSE/NDJSON (`PrivateNoStoreMiddleware`), and Hero Ask Genie bar (`44/44` Playwright) |
| **G2** · Opt-in meal memory (`Your usual`) with revalidation & forget cutoff | **Verified locally** | Revalidates current prices/diet/allergens; cutoff removes prior remembered suggestions |
| **G3** · Private resumable SSE order tracking (`GET /api/events`) | **Verified locally** | Cookie-authenticated SSE (`retry: 500`, `Cache-Control: no-cache`) with `Last-Event-ID` cursor deduplication verified by Playwright CDP test |
| **Innovation (P5A/P5B)** · Deadline Guardian & one-change cart optimiser | **Verified locally** | `59/59` synthetic deadline cases pass; UI, MCP, and `scripts/simulate.py` verified |
| **Bonus (P5C)** · Time-of-day IST ranking, Hinglish & Bhashini Indic NLP | **Verified locally (ranking/parsing/doubles) / Unconfigured live (`BHASHINI_*`)** | `Asia/Kolkata` breakfast/lunch/snack/dinner ranking, multilingual constraint extraction, and Bhashini ULCA translation (`app/translate.py`, 13 languages) pass against controlled transports; live `BHASHINI_*` keys optional |
| **Bonus (P5D/P5E)** · Voice ordering (P5D implemented; P5E excluded) | **P5D verified locally (UI controls/chips/safety/doubles)** | `web/src/useVoiceGenie.ts` Web Speech STT (`en-IN`, `hi-IN`, `kn-IN`, etc.) + algorithmic Damerau-Levenshtein/phonetic one-tap correction chips (`web/src/voiceNormalize.ts`, `2/2` unit tests) + TTS readback + Mute/Stop + editable safety highlight + Bhashini `POST /api/voice/transcribe` & `/api/voice/speak` (`503` when unconfigured); physical hardware audio capture skipped in headless CI. P5E group carts not implemented |
| **P6 Hosting** · Public HTTPS deployment & live verification | **Verified live (`0f1ac7d` read-only & MCP audit); re-verify after latest push** | Live at `https://twiggy-19eq.onrender.com`; HTTPS `301` redirect, trusted-host & `/mcp` `401` guardrails, 5-theme desktop/phone UI (`0` console errors/overflow), all 6 seed cities, and `audit.py --require-eight` (`21/21` at `0f1ac7d`) verified |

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

## Zero-Dictionary 3-Layer ML Allergen Engine (`app/ml_allergens.py`), ML+Geo City Resolver (`app/ml_location.py`) & Map Picker (`web/src/MapLocationPicker.tsx`)

With zero hand-written culinary-derivative or city-alias lookup dictionaries anywhere in `app/` or `web/src/`:

1. **Layer 1 (`scikit-learn` Multi-Label Classifier + SVD Semantics)**: `FeatureUnion` (`word` `ngram_range=(1, 2)` + `char_wb` `ngram_range=(3, 5)`, capped `<= 3,000` `float32` features + L2-normalized `TruncatedSVD(n_components=32)`) inside `LogisticRegression(class_weight="balanced", solver="liblinear", C=1.5)` trained on the `3,000` seeded dishes (`1.27s`–`1.39s` train+val, live server RSS `165.39 MB` `< 220 MB` Render Free guardrail). Probabilities `>= 0.85` hard-block (`ml_classifier`); `[0.55, 0.85)` emit `ml_advisory` warnings with top learned TF-IDF features.
2. **Layer 2 (Semantic Embeddings + Offline Vector Fallback)**: Persistent `culinary_embeddings` (`gemini-embedding-001` when `MODEL_API_KEY` is configured) with automatic offline TF-IDF cosine + anti-substring boundary guard (`"egg"` never blocks `"Veggie Wrap"`).
3. **Layer 3 (Zero-Shot Culinary Reasoner + DB Cache + Out-of-Catalogue Clarification)**: Persistent `culinary_inference_cache` verifying genuine culinary derivations vs false lookalikes (e.g., `"Almond Milk"` cached `is_derived=False` for `"dairy"`) with `0` extra LLM calls across Web & `/mcp`, plus `clarify_out_of_catalogue_query()` for requests outside the 3,000-row menu.
4. **Zero-Dictionary 4-Signal ML+Geo City Resolver (`app/ml_location.py`) & Interactive Map Picker (`web/src/MapLocationPicker.tsx`)**: Computes the 6 canonical city centroids + `45 km` metro radius dynamically from `restaurants.json`; resolves misspelled/historical/neighborhood names via Exact/SQL `city_resolution_cache` → offline `char_wb` TF-IDF + consonant-skeleton phonetic scorer → Photon/Nominatim India geocoding + Haversine centroid distance → `gemini-embedding-001` + structured LLM geo reasoner across Web, Voice (`/api/location/resolve`), and `/mcp`. In Profile and Recipient Mode, **Leaflet + OpenStreetMap** works out-of-the-box with zero API keys (debounced place search, draggable pin, browser GPS, Google Maps link/coords parser, and out-of-bounds warning; optional `VITE_GOOGLE_MAPS_API_KEY` env var supported).

**Deterministic `80/20` holdout (`row_macro_f1: 1.0`) vs. Unseen-Dish `GroupKFold(n_splits=2)` grouped strictly by base dish family (`unseen_dish_macro_f1: 0.364`)**:

| Allergen | Row Precision | Row Recall | Row F1 | Unseen Precision | Unseen Recall | Unseen F1 | Unseen Rows |
|---|---:|---:|---:|---:|---:|---:|---:|
| `dairy` | 1.0000 | 1.0000 | 1.0000 | 0.3632 | 0.3349 | 0.3485 | 860 |
| `egg` | 1.0000 | 1.0000 | 1.0000 | 1.0000 | 0.4314 | 0.6027 | 255 |
| `gluten` | 1.0000 | 1.0000 | 1.0000 | 0.7259 | 0.3402 | 0.4633 | 732 |
| `peanut` | 1.0000 | 1.0000 | 1.0000 | 0.2094 | 0.2527 | 0.2290 | 372 |
| `shellfish` | 1.0000 | 1.0000 | 1.0000 | 0.4615 | 0.0628 | 0.1106 | 191 |
| `soy` | 1.0000 | 1.0000 | 1.0000 | 1.0000 | 0.4373 | 0.6085 | 375 |
| `tree_nut` | 1.0000 | 1.0000 | 1.0000 | 0.1678 | 0.2069 | 0.1853 | 348 |

> *Honest generalization note:* Morphological stems (`egg`, `soy`, `gluten`) transfer strongly (`0.46–0.61` F1) to completely unseen dish families, whereas rare synthetic families with disjoint dish names (`shellfish` has 2 base families in v1) demonstrate why Layer 2 Semantic Embeddings + Layer 3 Cached LLM Culinary Reasoning complement pure surface ML.

## Verification & Measured Local & Live Results

All local tests below ran on clean disposable SQLite and PostgreSQL 17 databases (never mutating `local.db` or the production Neon database). Live checks on `https://twiggy-19eq.onrender.com` used read-only endpoints, stateless guest tokens, and `audit.py --require-eight`:

```powershell
# 1. Live Render health & MCP catalogue audit — 21/21 PASS checks at commit 0f1ac7d, all 8 typed tools (exit 0)
.venv\Scripts\python.exe audit.py --require-eight https://twiggy-19eq.onrender.com

# 2. Backend unit & integration suite (SQLite) — 63/63 passed (exit 0)
.venv\Scripts\python.exe start.py test

# 3. PostgreSQL 17 concurrency, isolation & migration suite — 63/63 passed (exit 0)
$env:PG_BIN="C:\Program Files\PostgreSQL\17\bin"
.venv\Scripts\python.exe scripts\test_postgres.py

# 4. Synthetic Deadline Guardian casebook — 59/59 passed (OFFER_SWAP=10, NO_SINGLE_SWAP=9, KEEP_CART=40)
.venv\Scripts\python.exe scripts\evaluate_deadlines.py

# 5. Live HTTP/MCP discovery & SDK checkout smoke (against isolated server on port 8012; RSS = 165.39 MB) — 21/21 PASS + checkout PASS (exit 0)
.venv\Scripts\python.exe audit.py --require-eight http://127.0.0.1:8012
.venv\Scripts\python.exe -m tests.live_checkout 8012

# 6. Voice unit tests (2/2), TypeScript + Vite build & full Playwright E2E suite (1366x900 & 390x844) — 44/44 passed (5.5m, exit 0)
Set-Location web
npm run test:unit
npm run check
npm run build
$env:TWIGGY_URL="http://127.0.0.1:8012"
npx playwright test --workers=1
```

### Archived 40-Intent Evaluations (Pre-Patch)

Two historical 40-intent black-box evaluations against `gemini-3.5-flash-lite` remain archived before the `d45bb44` safety/constraint patch (see [docs/PRODUCTION-AUDIT.md](docs/PRODUCTION-AUDIT.md)):
- `evidence/local-intents-run1.json`: **26/40 passed** (`65%`, zero constraint violations, `average_calls: 5.775`, `median_s: 12.266`)
- `evidence/local-intents.json`: **25/40 passed** (`62.5%`, zero constraint violations, `average_calls: 4.5`, `median_s: 7.8675`)
- Both pre-patch archives reflect **5 known `twiggy_genie_v1` seed dataset mismatches** (not application bugs):
  - **Case 5:** No matching paneer biryani in Pune and requests 10 portions within ₹400.
  - **Cases 15 and 29:** No chicken biryani in Delhi or Pune.
  - **Cases 20 and 34:** No open `Desserts`-category kitchen in Mumbai or Hyderabad.
- Post-patch deterministic checks verify strict zero-match refusals, soy exclusions across all surfaces, browse non-mutation, and meal staging in `tests/test_audit.py` and `web/e2e/constraints.spec.ts`.

## Limitations & Safety Disclaimers

- **Sample dataset only**: Allergen and dietary flags reflect the v1 sample JSON; cross-contact safety in real kitchens is unknown.
- **Simulated commerce**: No real money, UPI, payments, or courier GPS are used; delivery ETA (`prep + ceil(km * 60 / 20)`) and status progressions are deterministic simulations.
- **Live external API & hardware boundaries**: Live `BHASHINI_*` translation/ASR/TTS keys are unset on the Render deployment (`/api/languages` reports `configured: false`), physical mic/speaker audio capture is skipped in headless CI, and a fresh post-patch paid 40-intent run requires funded `MODEL_API_KEY` + `--allow-paid`. See [docs/LIVE_E2E_REPORT.md](docs/LIVE_E2E_REPORT.md).

## Competition Three-Line Draft (553 / 600 characters)

> Twiggy Genie is an MCP-native food ordering app with isolated per-user accounts, strict server-enforced diet/allergen/budget guardrails, single-use quote confirmations (with two-step approval above ₹2,000), and timestamp-driven order tracking.
> Its signature Deadline Guardian recomputes full-basket arrival times and proposes one-change, lock-preserving swaps with exact rupee/minute/rating trade-offs before explicit checkout approval.
> Built as a FastAPI + SQLAlchemy (PostgreSQL/SQLite) + Python MCP SDK monolith with a five-theme React/TypeScript UI.
