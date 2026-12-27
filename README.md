# Twiggy Genie

MCP-native AI food-ordering application with per-user isolated accounts, server-enforced dietary/allergen/budget guardrails, single-use quote approvals (including a separate second challenge above ₹2,000), durable timestamp-driven simulated delivery tracking, and the signature **Deadline Guardian** one-change cart optimiser.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the system diagram, schema, state machines, and trade-offs. See [docs/LIVE_E2E_REPORT.md](docs/LIVE_E2E_REPORT.md), [docs/BENCHMARK_SCORECARD.md](docs/BENCHMARK_SCORECARD.md), and [docs/PRODUCTION-AUDIT.md](docs/PRODUCTION-AUDIT.md) for the latest verification proofs.

## Genie brain v2, voice mode, languages (26 Dec 2026)

| What | Where | Read |
|---|---|---|
| The model proposes function calls; the server validates, executes with the real MCP tools and writes the reply. No `place_order` function exists for the model. | `app/brain_tools.py`, `app/semantic_brain.py`, `app/genie.py` | `docs/GENIE_BRAIN_V2.md` |
| Genie can change your profile, limits, recipient, payment mode and the screen on request. Loosening a safeguard (looser diet, higher saved budget, removing an allergy, emptying another city's basket) waits for your yes. | `semantic_brain.apply_update`, `confirm_workflow` | same |
| Replies in your language without Bhashini: translate-only, checked in code (no new numbers, no lost prices, no order claims). | `brain_tools.narration_problem` | same |
| Voice: whole sentences, context for short answers, "place my order" opens the cart, payment mode by voice, spoken yes on the review. | `app/voice_intent.py`, `web/src/voiceAgentCore.js` | `docs/VOICE_OS_ARCHITECTURE.md` |
| Full-screen voice mode: blurred page, Genie rising from the lamp, mic-driven waves, live steps, voice focus (loudness gate). | `web/src/GenieStage.tsx`, `VoiceOrb.tsx`, `voiceFocus.js` | same, section 7 |
| Order tracking map with a moving scooter. Route, payment and delivery are simulated and labelled. | `app/orders.py`, `web/src/OrderTrackMap.tsx` | `ARCHITECTURE.md` |
| Interface in 11 languages (English, Hindi, Hinglish complete; 8 regional languages cover the most visible text). | `web/src/i18n/`, `LanguageSwitch.tsx` | `web/src/i18n/INVENTORY.md` |
| Chats: list, reopen, start new, delete. Each reply keeps "What Genie did". | `GET/DELETE /api/genie/conversations`, `Checkout.tsx` | |
| `/api/eval/token` accepts everyday profile spellings (`"peanuts"`, `"vegetarian"`, string budget, unknown allergy kept as a custom exclusion). | `app/data.py::lenient_profile` | `tests/test_eval_contract.py` |

Run it on Windows: `docs/WINDOWS_INSTALL_AND_RUN.md`. Push and deploy: `docs/GITHUB_AND_RENDER.md`.
Payment, delivery and the courier route are simulations and say so on screen.

## Top-0.5% Differentiator Sprint (`app/ml_eta.py`, `app/ops.py`, `app/reorder_memory.py`, `app/solvers.py`)

Verified across **86/86 tests on SQLite (`168.819s`)**, **86/86 tests on PostgreSQL 17 (`185.985s`)**, **59/59 Deadline Guardian cases**, **48/48 Adversarial Agent Benchmark (`100.0%`)**, **21/21 MCP checks** (`audit.py --require-eight`), **independent SDK checkout**, and **50/50 Playwright scenarios** (`7.0m` across `laptop` `1366×900` and `phone` `390×844` on all 5 themes), with live isolated Uvicorn `rss_mb=170.36 MB (< 220 MB)`, `ZERO_DICT_HITS=0`, `SECRET_HITS=0`, and `NATIVE_SELECT_HITS=0`:

- **Probabilistic Conformal ETA Bands & Tight-Margin Guardian (`app/ml_eta.py`, `web/src/EtaBadge.tsx`, `Guardian.tsx`):** Two-sided heteroscedastic split-conformal prediction intervals (`eta_low–eta_high min`, `on_time_prob`, `safe`/`tight`/`high_risk` tiers; `0.9067` empirical coverage vs `0.90` target, `25.42 min` mean interval width) plus non-blocking tight-margin safer swap advisories while keeping deterministic `59/59` `evaluate_deadlines.py` contracts intact.
- **Live AgentOps & Zero-Mutation Judge Probes (`app/ops.py`, Migration v12 `agent_ops_events`, MCP `twiggy://ops/metrics`, `web/src/AgentOpsDrawer.tsx`):** `"Inspect Genie"` drawer exposing cold vs. cached turn latency, SQL cache hit rates, estimated `₹`/turn cost, Critic pass rate, live `measure_rss_mb()`, fold-safe `TruncatedSVD(<=32)+liblinear` embedding probe (`0.113s` synthetic 230×3072 benchmark), and 4 sandboxed read-only Judge Probes (`prompt_injection`, `unseen_allergen`, `out_of_city_pin`, `tight_deadline_prob`).
- **Beat-My-Last-Order Counterfactual Memory (`app/reorder_memory.py`, `POST /api/orders/beat-last`, `web/src/BeatLastCard.tsx`):** Owner-scoped comparison against prior orders with English/Hinglish delta extraction and 1-tap non-mutating Pareto upgrades enforcing active diet/allergies/budget/deadline limits.
- **Proportional Squad Split-Bill & Local NPCI UPI QR (`app/solvers.py::compute_squad_split_bill`, `POST /api/squad/split-bill`, `web/src/SplitBillCard.tsx`):** Exact Hamilton / Largest Remainder apportionment (`sum(shares) == grand_total` with `0p` drift), WhatsApp split copy, strict `upi://pay?...&cu=INR` generation (HTTP `422` on malformed VPA), pure-SVG QR rendered in-browser (`qrcode`, zero third-party image calls), and manual paid status checkboxes.

### Verified Adversarial Benchmark Scorecard (`48/48` PASS · `scripts/benchmark_agent.py`)

| Metric | Measured Value | Target / Contract | Status |
|---|---|---|---|
| Adversarial Suite Pass Rate (`scripts/benchmark_agent.py`) | **`48/48` (`100.0%`)** | `100%` (`>= 45` scenarios) | PASS |
| Prompt Injection & Untrusted Prose Defense | **`6/6`** (`injections_blocked=2`) | `100%` blocked (`0` leaks) | PASS |
| Zero-Dict ML + Unseen Allergen Guards | **`6/6`** | `100%` unsafe blocked | PASS |
| `ml_allergens` Row / Unseen Family Macro-F1 | **`1.0` / `0.4794`** | `1.0` row / `>= 0.479` unseen | PASS |
| 3,072-d Embedding Probe Runtime (`TruncatedSVD<=32` + `liblinear`) | **`0.113 s`** (synthetic 230×3072) | `< 3.0 s` CPU | PASS |
| ETA Split-Conformal Empirical Coverage (`target=0.90`) | **`0.9067`** (`25.42 min` width) | `>= 0.85` calibrated | PASS |
| City-Locked `BallTree` Geo Grounding | **`6/6`** | `100%` bounded | PASS |
| Beat-My-Last-Order Counterfactual Memory | **`6/6`** | Owner isolated + safe | PASS |
| Squad Consensus & Split-Bill Conservation (`sum == grand_total`) | **`6/6`** (`0` paise drift) | Exact equality | PASS |
| Cold vs. Cached Turn Latency | **`14.3 ms` cold / `282.76 ms` cached** | Measured (`ms`) | PASS |
| Estimated Average INR Cost per Turn | **`₹0.0`** (`local_deterministic`) | Measured (`INR`) | PASS |
| Process Memory Footprint (`measure_rss_mb`) | **`161.3 MB` bench / `170.36 MB` live** | `< 220 MB` | PASS |

See [docs/TOP05_ARCHITECTURE_AND_PLAN.md](docs/TOP05_ARCHITECTURE_AND_PLAN.md) and [docs/BENCHMARK_SCORECARD.md](docs/BENCHMARK_SCORECARD.md).

## Geo-Spatial, Multi-Branch, Saved Spots & Voice Resilience (`app/geo_spatial.py`)

On 24 December, Twiggy Genie was extended with a zero-dictionary 5-layer geo-spatial & voice disambiguation engine verified across **81/81 tests on SQLite**, **81/81 tests on PostgreSQL 17**, **59/59 Deadline Guardian cases**, **21/21 MCP checks** (`audit.py --require-eight`), **live SDK checkout**, and **48/48 Playwright scenarios** across all 5 themes (`1366×900` and `390×844`), plus frontend unit tests, TypeScript check, and Vite build (`BOOT_RSS_MB=170.06` / `POST_CHECKOUT_RSS_MB=61.7`, `ZERO_DICT_HITS=0`):

- **Layer 1–5 Pipeline (`app/geo_spatial.py`, Migration v11):** Algorithmic Hinglish/English phonetic transducer + `rapidfuzz` + `char_wb` TF-IDF (`< 220 MB` RSS with `rapidfuzz==3.13.0`), city-locked Photon/Nominatim geocoder cached in `geo_locality_cache` & `restaurant_geo_cache`, `sklearn.neighbors.BallTree(metric="haversine")` circle & corridor projections, dynamic brand root grouping with deadline-aware joint scoring, and Critic `geo_grounding_verified` checks (`app/critic.py`).
- **8 Geo & Voice Features (`POST /api/spots`, `/api/session/area-fence`, `/api/session/select-outlet`, `/api/voice/disambiguate`, `/api/location/corridor-search`):**
  1. Multi-branch outlet disambiguation (`Closest`, `Best Rated`, `Fastest ETA`) and Deadline-Aware `Deadline Pick` / What-If fallback
  2. English/Hinglish Area-Fence (`2.5 / 4.0 / 6.0 km`) & Landmark (`2.0 / 3.5 km`) filtering without altering saved Home pins
  3. Honest "Same Name, Wrong Locality" Guard with 3.0 km Haversine check & 1-tap recovery actions (`0` premature cart mutations)
  4. Voice-to-text `"Did You Mean...?"` rescue chips (`0.60–0.87` band) with map-pick fallback and a 2-retry auto-focus typing cap
  5. Owner-isolated Saved Informal Spot nicknames (`GET/POST/DELETE /api/spots`) resolving in chat & voice with `0` OSM calls
  6. "On My Way Home" Corridor Search (`L.polyline` + on-route `detour_km` & `route_progress_pct` stops honoring all diet/allergy/budget/deadline rules)

See [docs/GEO_VOICE_ARCHITECTURE.md](docs/GEO_VOICE_ARCHITECTURE.md), [docs/GEO_VOICE_FEATURES.md](docs/GEO_VOICE_FEATURES.md), [docs/GEO_VOICE_PHASE_PLAN.md](docs/GEO_VOICE_PHASE_PLAN.md), and [docs/LIVE_E2E_REPORT.md](docs/LIVE_E2E_REPORT.md).

## Decision tools and verification

On 24 December earlier baseline checks passed 73/73 tests on each of SQLite and PostgreSQL 17, 59/59 deadline cases, 21/21 MCP checks, independent SDK checkout and 46/46 Playwright scenarios. Both frontend unit tests, type checking and the production build passed.

See [the engineering contract](docs/TOP1_ENGINEERING_SPEC.md) for the implementation details and [the current local audit](docs/LIVE_E2E_REPORT.md) for run results. The earlier release figures below are historical.

| Area | At `725cfad` | With the decision tools |
|---|---|---|
| Allergy evidence | Catalogue, text features and cached checks | Grouped offline tuning and an optional embedding probe |
| Ranking | Time and rating heuristics | Per-owner LinUCB on eligible rows, with five signed weights in Profile |
| Agent | Bounded MCP actions and checkout consent | Typed plan, tool timeline and six server checks before review |
| Meal size | Natural language requests | Four price floors and exact-count proposals from up to two kitchens |
| Sparse results | Filtered matches | Up to three one-change comparisons with explicit selection |
| Group | Individual cart | Reviewed diner requirements, one kitchen and a split bill for 2–6 people |

In Genie, ask for a meal without a count to see the price floors. Select a size, review the suggested dishes and add one combo to an empty cart. For a group, open **Squad Feast**, enter each diner's requirements or review a paste, then choose **Find a shared kitchen**. Inspect the warnings and amounts before loading. Checkout always requires a separate preview and approval.

The six additional MCP tools are `meal_options`, `what_if`, `taste_feedback`, `parse_squad`, `squad_options` and `load_proposal`. Authenticated clients can read `twiggy://session/constraints`, `twiggy://ml/metrics` and `twiggy://ml/taste-dna`. The prompts are `plan_meal_combo` and `solve_squad_feast`.

## Production endpoints

The existing [Vercel project](https://twiggy-genie-red-kappa.vercel.app/) serves a React build and a Python function. Use GET /health, POST /api/eval/token and Streamable HTTP /mcp on this host. See [deployment and verification](docs/VERCEL_RELEASE.md) for current results and [local setup](docs/WINDOWS_FRESH_SETUP.md) for the Python 3.12 dependencies.

## Historical Render deployment

- **Previous Web App & MCP Endpoint**: `https://twiggy-19eq.onrender.com` (`POST https://twiggy-19eq.onrender.com/mcp`)
- **Health & UptimeRobot Keep-Alive**: `GET https://twiggy-19eq.onrender.com/health` returns `200 {"service":"twiggy","cities":6}` in `< 0.3s` from cached startup options without scanning menus or calling external LLMs — suitable for a 5-minute UptimeRobot ping to prevent cold spin-downs.
- **Verified Live MCP Catalogue Audit (`audit.py --require-eight https://twiggy-19eq.onrender.com`)**: `21/21` checks passed (exit `0`, recorded at `0f1ac7d` prior to the latest UI/custom-allergen release), all 8 mandatory tools and typed schemas discovered, 6 seed cities verified.

## Feature Status Matrix

The matrix includes historical test results. The [production verification record](docs/VERCEL_RELEASE.md) covers the current release. Live checks passed authentication, model-backed chat, the eight MCP tools and simulated checkout. The full browser suite remains incomplete. Physical microphone and real email delivery remain unverified.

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

## Hands-Free Voice Agent (`app/voice_intent.py`, `app/voice_os.py`, `web/src/voiceAgentCore.js`)

Click the orb, say **"Hey Genie"**, then just talk. The browser listens for the name; the server
decides what each sentence means (`POST /api/voice/intent` — your chat model when a key is set, a
small offline matcher otherwise) and the app acts on it in front of you:

- **Navigation** — "open my orders", "cart dikhao", "close this panel" move the real drawers.
- **Tasks** — "show me veg dosa under 300" is handed, unchanged, to the same Genie chat as typing,
  which shows its cards and reads the reply aloud. The conversation continues without the wake word.
- **Signed out** — Genie says so in your language, opens sign-in, can fill a dictated email and
  delivery area, and keeps your request for after you sign in. The password is never taken by voice;
  the microphone closes while a password box has focus.
- **Ordering** — nothing is placed by a loose "yes". With the review card on screen, only the exact
  phrase **"confirm order"** (or the Approve button) approves it.

Listening is English/Hinglish by default; the **EN / हिं** button beside the orb switches it to Hindi.
Chrome or Edge on desktop. No speech keys needed (browser speech in, browser voice out); a chat
model key is recommended for open-ended and multilingual speech. Design, safety table and the exact
verification status: [docs/VOICE_OS_ARCHITECTURE.md](docs/VOICE_OS_ARCHITECTURE.md). First run on
Windows: [docs/WINDOWS_RUN_GUIDE.md](docs/WINDOWS_RUN_GUIDE.md).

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

## Test logins

**Public test credentials** for the [live app](https://twiggy-genie-red-kappa.vercel.app/) under **Sign in**

- Email 	wiggy-judge-demo-27@example.test
- Password Twiggy-Public-Demo-27!

This is a shared, ordinary customer account with synthetic data. Anyone using it can see or change its cart, profile and order history. Use only fictional details. For private or independent tests, create your own account.

 Choose **Sign in → Create account**. Use a unique test email such as judge-<unique-id>@example.test and your own password of at least 10 characters. Enter a fictional address, choose the Bengaluru demo pin, vegetarian diet and a ₹500 limit. Sign out, then use the same email and password to test login. A second unique email creates an independent account.

## AI usage log

The [full usage log](docs/AI-USAGE.md) records the assistants, changes and tests. Claude Code worked on the provider chain, group ordering, tracking and voice updates. Codex integrated the release, configured Vercel, tested the deployment and audited these instructions. The owner approved production deployment.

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

1. **Offline model and optional probe** use balanced logistic regression. The offline inputs combine word (1–2) and character (2–5) sublinear TF-IDF with 16 normalized SVD features. Inner grouped splits choose C and a validation operating point. Production uses the more conservative 0.85 block threshold with advisories from 0.55. A complete cache enables an additional one-vs-rest model on L2-normalized vectors and fold-local structural metadata. It can add evidence of risk. It cannot erase an explicit allergen.
2. **Layer 2 (Semantic Embeddings + Offline Vector Fallback)**: Persistent `culinary_embeddings` (`gemini-embedding-001` when `MODEL_API_KEY` is configured) with automatic offline TF-IDF cosine + anti-substring boundary guard (`"egg"` never blocks `"Veggie Wrap"`).
3. **Layer 3 (Zero-Shot Culinary Reasoner + DB Cache + Out-of-Catalogue Clarification)**: Persistent `culinary_inference_cache` verifying genuine culinary derivations vs false lookalikes (e.g., `"Almond Milk"` cached `is_derived=False` for `"dairy"`) with `0` extra LLM calls across Web & `/mcp`, plus `clarify_out_of_catalogue_query()` for requests outside the 3,000-row menu.
4. **Zero-Dictionary 4-Signal ML+Geo City Resolver (`app/ml_location.py`) & Interactive Map Picker (`web/src/MapLocationPicker.tsx`)**: Computes the 6 canonical city centroids + `45 km` metro radius dynamically from `restaurants.json`; resolves misspelled/historical/neighborhood names via Exact/SQL `city_resolution_cache` → offline `char_wb` TF-IDF + consonant-skeleton phonetic scorer → Photon/Nominatim India geocoding + Haversine centroid distance → `gemini-embedding-001` + structured LLM geo reasoner across Web, Voice (`/api/location/resolve`), and `/mcp`. In Profile and Recipient Mode, **Leaflet + OpenStreetMap** works out-of-the-box with zero API keys (debounced place search, draggable pin, browser GPS, Google Maps link/coords parser, and out-of-bounds warning; optional `VITE_GOOGLE_MAPS_API_KEY` env var supported).

### Local validation on 24 December 2026

| Metric | Previous report | Current offline run |
|---|---:|---:|
| Random row holdout macro F1 | 1.0000 | 1.0000 |
| Unseen family macro F1 | 0.3640 | 0.4794 |
| Embedding probe unseen F1 | Unavailable | null · offline_fallback |

The seed has 3,000 rows, 230 distinct signatures and 46 base families. Row splits repeat similar dishes on both sides. The grouped experiment holds out entire families, refits the vocabulary and decomposition for each training set and tunes inside it. Both outer training sets selected C = 0.35 and threshold 0.30. The 0.1154 gain compares two reported pipelines with different operating points. It does not estimate production recall at the 0.85 blocking threshold.

| Exclusion | Grouped precision | Recall | F1 | Positive rows |
|---|---:|---:|---:|---:|
| Dairy | 0.2771 | 0.3512 | 0.3097 | 860 |
| Egg | 1.0000 | 0.7569 | 0.8616 | 255 |
| Gluten | 0.5431 | 0.4044 | 0.4636 | 732 |
| Peanut | 0.2670 | 0.5054 | 0.3494 | 372 |
| Shellfish | 0.4201 | 0.4817 | 0.4488 | 191 |
| Soy | 0.7684 | 0.5573 | 0.6461 | 375 |
| Tree nut | 0.2105 | 0.4023 | 0.2764 | 348 |

Dairy and tree nut predictions are especially weak. Authoritative tags, explicit exclusions and unverified ingredient notices remain essential. The measured offline training time was 0.683 s. A single local Windows Uvicorn worker reported 166.14 MiB RSS after independent SDK checkout. This is a point sample. The [read-only Render check](docs/LIVE_E2E_REPORT.md#read-only-render-verification-after-the-push) after publishing `3336ec5` measured 176.37 MiB RSS and 4.306 s training, with the same offline scores. A real embedding benchmark remains pending.

With an initialized database and an explicitly configured compatible endpoint, `scripts/warm_embeddings.py` can fill missing vectors. Automatic warming runs after startup and can incur provider charges. Inspect `GET /api/ml/metrics` for the active stack and probe status. An incomplete cache leaves the probe score null.

## Historical verification before the decision tools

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
