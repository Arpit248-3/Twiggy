# Twiggy Genie — Architecture & Design

## System Overview

Twiggy Genie is a modular monolith built with FastAPI, SQLAlchemy, the official Python MCP SDK (`FastMCP` + `ClientSession` over Streamable HTTP), and a React + TypeScript + Vite frontend. Both the web application and external MCP clients invoke the exact same authenticated `/mcp` endpoint and transactional commerce services.

```mermaid
flowchart TD
    WEB["React + Vite Frontend (web/src)"] --> API["FastAPI Auth, Gateway & Streaming (app/main.py, auth.py)"]
    API --> TR["Bhashini ULCA Translation (app/translate.py)"]
    API --> GENIE["Bounded Tool-Calling Agent (app/genie.py)"]
    GENIE <--> TR
    GENIE <--> MODEL["OpenAI Responses / Chat Completions LLM"]
    API --> MCP["Authenticated Streamable HTTP /mcp (FastMCP)"]
    GENIE --> MCP
    EXT["External MCP Client / Inspector"] --> MCP
    MCP --> CAT["Catalogue & Time Ranking (app/catalogue.py)"]
    MCP --> CART["Transactional Cart Service (app/commerce.py)"]
    MCP --> GUARD["Deadline Guardian Optimiser (app/guardian.py)"]
    MCP --> ORD["Quotes & Order Simulator (app/orders.py)"]
    CAT --> DB[("PostgreSQL / SQLite")]
    CART --> DB
    GUARD --> DB
    ORD --> DB
    ORD --> EVT["Durable order_events + SSE (app/tracking.py)"]
    EVT --> WEB
```

## Authentication, Ownership & Transport Isolation

All data access and mutations derive identity strictly from server-validated credentials — never from caller-supplied user IDs.

- **Registered browser users** (`POST /api/signup`, `POST /api/login`, `POST /api/logout`): Passwords are hashed with per-user random 16-byte salts via `hashlib.scrypt` (`n=32768, r=8, p=3`) and compared in constant time. Sessions store only SHA-256 token digests in `sessions` with a 2-hour lifetime (`LIFETIME = 7200`), delivered via `HttpOnly`, `SameSite=Strict` cookies (`path=/api`, `Secure` on HTTPS). State-changing browser requests enforce strict `Origin` header validation (`same_origin`).
- **Evaluation principals** (`POST /api/eval/token`): Creates an isolated user record, cart, and expiring bearer token per request (`users`, `carts`, `sessions`) for automated MCP evaluators and MCP Inspector. Tokens work immediately on `/mcp` with `Authorization: Bearer <token>`.
- **Read-only guest browsing** (`POST /api/guest`): Issues a process-local Fernet-encrypted `preview.<token>` carrying only the ephemeral filter profile (`id=None`), avoiding database writes on every guest filter adjustment. `owner_id(ctx)` and `/api/tools/*` reject `preview.` tokens on any cart, quote, order, or guardian operation.

## Data Model & Migrations

Schema revisions (`1`–`12`) are managed transactionally in [app/migrations.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/migrations.py) using `pg_advisory_xact_lock` on PostgreSQL and `BEGIN IMMEDIATE` on SQLite:

- **Catalogue (`restaurants`, `dishes`)**: Seeded idempotently from `twiggy_genie_v1.zip` (`120` restaurants `R001`–`R120`, `3,000` dishes `D0001`–`D3000`, `25` per kitchen across `6` cities). Preserves immutable IDs, structured `veg_type`, `jain_friendly`, `spice_level`, `allergens`, `price`, `prep_minutes`, `is_open`, and coordinates.
- **Identity & Carts (`users`, `sessions`, `carts`, `cart_lines`, `user_preferences`, `saved_recipients`)**: One `carts` row per `users.id` with monotonic `version` and JSON `limits` (`budget`, `diet`, `allergens`, `custom_allergens`, `paused_dislikes`, `max_eta_min`, `spice_min`, `spice_max`, `deadline`). `user_preferences` stores toggleable `dietary_dislikes`, `exclusion_counts` (for 4x habit promotion), and `active_recipient`. `saved_recipients` enforces per-owner recipient address/preference profiles. `cart_lines` enforces `CHECK (quantity BETWEEN 1 AND 99)`.
- **Zero-Dictionary ML, Culinary & Geo Caches (`culinary_embeddings`, `culinary_inference_cache`, `city_resolution_cache`)**: Caches `gemini-embedding-001` vectors, structured Layer 3 LLM culinary derivation verdicts `(excluded_term, dish_signature, model_name)`, and resolved historical/colloquial/neighborhood city records `(raw_query -> canonical_city, relation, confidence, lat, lng, source)` so repeat Web, Voice, and `/mcp` calls reuse cached verdicts without extra API calls.
- **Checkout & Lifecycle (`quotes`, `orders`, `order_lines`, `order_events`)**: `quotes` stores SHA-256 token digests, 5-minute `expires`, full snapshot hash, `state` (`OPEN`, `SECOND`, `CONSUMED`, `DECLINED`, `INVALID`), and optional high-value `challenge` digest. `orders` enforces `UNIQUE (quote_id)` for one-order-per-quote idempotency and snapshots `recipient_name`, `recipient_label`, `delivery_city`, and recipient `delivery_address`. `order_events` enforces `UNIQUE (order_id, status)`.
- **Agent & Memory (`conversations`, `turns`, `memory`)**: Per-owner conversation state, request-id idempotency (`turns` primary key `(user_id, request_id)`), and opt-in meal memory with revocation `cutoff` timestamp.

- **Personal ranker (v9)** stores a 5×5 float32 matrix, five-element reward vector, count and timestamp in `user_bandit_state`. Writers lock the owner before updating. The bandit uses prep time and IST as a meal-time proxy. It reranks filtered search results after the first interaction. The optimizer uses a sigmoid to map the confidence score to a bounded term.
- **Decision records (v10)** include `ml_model_reports` for per-layer fit metrics and inference snapshots. `decision_proposals` holds a random identifier, owner, version, five-minute expiry and JSON payload. Expired records fail immediately and are pruned on the owner's next save. No raw WhatsApp messages are stored in these records.
- **Geo-Spatial & Voice State (v11)** in `geo_locality_cache`, `restaurant_geo_cache`, `saved_spot_nicknames`, and `user_geo_session` caches city-locked OSM locality lookups and restaurant reverse-geocodes, persists owner-isolated informal spot pins, and tracks active `area_fence`, `selected_outlet`, and `voice_retry_count` cleanly across sessions (`app/geo_spatial.py`). Per-city `sklearn.neighbors.BallTree(metric="haversine")` powers radius fences, landmark checks, wrong-locality guards, and spherical corridor projections, verified by `critic.verify_geo_grounding()` (`geo_grounding_verified`). See [docs/GEO_VOICE_ARCHITECTURE.md](docs/GEO_VOICE_ARCHITECTURE.md).
- **Live AgentOps Telemetry (v12)** adds `agent_ops_events` (`app/ops.py`), instrumenting cold/cached latency, cache hit rates, Critic verdicts, injection blocks, and estimated cost without PII/address storage, alongside `GET /api/ops/metrics`, strictly read-only `POST /api/ops/probe`, and read-only MCP resource `twiggy://ops/metrics` (`app/mcp_server.py`).
- **Probabilistic Conformal ETA, Reorder Memory & Proportional Split-Bill** adds split-conformal calibration (`app/ml_eta.py`, exposed on `GET /api/ml/metrics` alongside live `measure_rss_mb()` and fold-safe `TruncatedSVD(<=32)+liblinear` embedding probing in `app/ml_allergens.py`), counterfactual `"Beat My Last Order"` reorder diffs (`app/reorder_memory.py`, `POST /api/orders/beat-last`), and Hamilton / Largest Remainder bill apportionment + strict NPCI `upi://pay` URI generation (`app/solvers.py::compute_squad_split_bill`, `POST /api/squad/split-bill`). See [docs/TOP05_ARCHITECTURE_AND_PLAN.md](docs/TOP05_ARCHITECTURE_AND_PLAN.md).

## Decision and review flow

```mermaid
flowchart LR
  P["Planner · AgentPlan"] --> E["Executor · authenticated MCP"]
  E --> M["SQL eligibility and ML guards"]
  M --> R["LinUCB and exact solvers"]
  R --> C["Critic · six checks"]
  C -->|reject and filter once| R
  C -->|verified proposal| U["Human selects basket"]
  U --> L["Owner lock and fresh calculation"]
  L --> Q["Preview and separate confirmation"]
```

`app/planner.py` combines abstract word and character features with optional typed provider output. A missing count produces four feasibility records and an owner-bound draft. Choosing a count starts an exact per-kitchen dynamic program. A budget delta comes from a stored price floor and can only raise the draft within the current session and profile limits. The diversity term rewards tokens rare in that menu. It does not guarantee nutritional balance or specific courses.

`app/solvers.py` scans one soft axis at a time and discards dominated patches. The group solver picks one serving per guest. It prunes only partial sums with a cheaper or equal, equally good or better alternative. A shared dish can serve several people, with a separate share charged for each serving. A conflict returns the best coverage and missed diners. Pasted instructions are filtered before inference. The provider has no tools in the parser and cannot subtract deterministic restrictions. Hosts must review parsed preferences before loading.

`app/critic.py` checks prices, allergy and derivative restrictions, diet and dislikes, arrival slack, the intent boundary and human approval. It removes unsafe recommendations, checks the remainder once and records the reason. A stale or invalid basket fails closed. Loading rechecks the owner, cart version, menu and restrictions under lock. The commerce service independently issues and consumes quotes. A scorecard cannot authorize an order. The last audit is available with conversation history, and the per-turn outcome contains the tool timeline.

`app/mcp_server.py` registers meal_options, what_if, taste_feedback, parse_squad, squad_options and load_proposal. Signed-in clients can discover `twiggy://session/constraints`, `twiggy://ml/metrics`, `twiggy://ml/taste-dna`, `plan_meal_combo` and `solve_squad_feast`. All reuse the original Streamable HTTP transport. The UI continues to send same-origin requests. No browser code computes eligibility, rewards or prices.

## Commerce Calculations & Guardrails

Single calculation authority in [app/catalogue.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/catalogue.py) and [app/commerce.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/commerce.py):

- **Eligibility**:
  - `veg`: only `veg`
  - `jain`: `veg` with `jain_friendly == True`
  - `eggetarian`: `veg` or `egg`
  - `nonveg`: `veg`, `egg`, or `nonveg`
  - **Allergens, Zero-Dictionary ML Guard & Dislikes ([app/ml_allergens.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/ml_allergens.py), [app/preferences.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/preferences.py))**: Authoritative dataset labels always run first (`UNKNOWN_ALLERGENS`, `ALLERGEN_CONFLICT`). On untagged or custom terms, Layer 1 (`scikit-learn` `FeatureUnion` + `TruncatedSVD(16)` + weighted `LogisticRegression`, nested grouped selection, optional balanced embedding probe and [measured validation](docs/TOP1_ENGINEERING_SPEC.md)), Layer 2 (`gemini-embedding-001` or offline TF-IDF cosine + word-boundary anti-substring guard), Layer 3 (`culinary_inference_cache` zero-shot LLM verdicts), and `clarify_out_of_catalogue_query()` enforce permanent allergies (`ml_classifier`, `semantic_culinary_cache`) and active toggleable dislikes across both Web and `/mcp` while emitting `preference_prompt` on 4x repeats.
  - **Zero-Dictionary 4-Signal ML+Geo City Resolver & Interactive Map ([app/ml_location.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/ml_location.py), [web/src/MapLocationPicker.tsx](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/web/src/MapLocationPicker.tsx))**: Derives all 6 canonical city centroids and metro serviceability boundaries dynamically from `restaurants`; resolves historical, colloquial, and neighborhood tokens via `city_resolution_cache`, offline `char_wb` TF-IDF + consonant-skeleton matching, Photon/Nominatim geocoding + Haversine centroid distance (`<= 45 km`), and optional `gemini-embedding-001` + LLM geographic reasoning; exposes rate-limited location search/reverse/parse-link endpoints (`422` SSRF allowlist on pasted map URLs) powering the Leaflet + OpenStreetMap picker across Profile and Recipient Mode (with optional `VITE_GOOGLE_MAPS_API_KEY` awareness).
  - **Playbook-Safe Recipient Mode**: `resolve_effective_context()` in [app/preferences.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/preferences.py) swaps delivery city/address/coordinates and optional recipient diet/allergies across Web + `/mcp` via explicit `POST /api/session/recipient` while keeping the saved Home `users.profile` intact.
  - **Kitchen & City**: Closed kitchens (`CLOSED`), out-of-city dishes (`OUTSIDE_CITY`), and multi-kitchen carts (`MIXED_KITCHENS`) are rejected before persistence.
- **ETA & Pricing**: Integer-rupee totals with zero fees. Distance uses Haversine (`R = 6,371 km`) at `20 km/h` (`ceil(km * 60 / 20)`). Single-kitchen parallel preparation uses `max(prep_minutes) + travel_min`. Evaluator profiles without coordinates use the Bengaluru demo pin `(12.9716, 77.5946)` and city restaurant centroids elsewhere.
- **Concurrency**: `locked(uid)` acquires `BEGIN IMMEDIATE` (SQLite) or `SELECT ... FOR UPDATE` on `users` and `carts` (PostgreSQL), plus `FOR SHARE` reads on `restaurants`/`dishes` and optional optimistic `expected_version` checks (`STALE_CART`). Failed edits leave prior state intact.

## Checkout, High-Value Approval & Order Simulation

```mermaid
stateDiagram-v2
    [*] --> PLACED
    PLACED --> ACCEPTED
    ACCEPTED --> PREPARING
    PREPARING --> OUT_FOR_DELIVERY
    OUT_FOR_DELIVERY --> DELIVERED
    PLACED --> CANCELLED
    ACCEPTED --> CANCELLED
    DELIVERED --> [*]
    CANCELLED --> [*]
```

- **Quote Binding (`preview_order` / `place_order`)**: `preview_order` creates a 5-minute quote bound to `user_id`, `cart.version`, profile/address/coordinates hash, restaurant status/coordinates, item prices, and active limits. Any profile edit (`POST /api/profile`), cart mutation, price change, store closure, or deadline expiration invalidates placement (`STALE_CART`, `QUOTE_CHANGED`, `CLOSED`, `DEADLINE_MISSED`).
- **Second Approval (`> ₹2,000`)**: First `place_order` on a cart with `total > 2000` transitions the quote from `OPEN` to `SECOND` and returns `SECOND_APPROVAL_REQUIRED` with a separate `challenge_id` (zero orders created). Replaying the first call fails; only a second explicit call with the matching `challenge_id` places the order.
- **Timestamp-Driven Simulator**: `reconcile()` computes deterministic stage transitions from `orders.created` (`prep = (eta_min - travel_min) * 60`; `ACCEPTED` at `min(30, prep//4)`, `PREPARING` at `min(90, prep//2)`, `OUT_FOR_DELIVERY` at `prep`, `DELIVERED` at `eta_min * 60`) inside row-locked transactions, making state durable across restarts. Cancellation is permitted only before `PREPARING` (`PLACED` or `ACCEPTED`). `GET /api/events` streams new `order_events` over SSE with `Last-Event-ID` cursor deduplication.

## Genie Bounded Agent & Prompt-Injection Defense

Implemented in [app/genie.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/genie.py):

- **Untrusted Merchant Data**: `restaurants.description` is never returned by `get_menu`, `search_restaurants`, or any tool output visible to the LLM or browser.
- **Monotonic Constraint Narrowing**: `restrict()` ensures Genie's `edit_cart(action="limits")` can only tighten constraints (minimum budget/ETA/deadline, maximum spice_min, union of allergens, strictest diet); `Basket.calculate()` independently re-enforces the saved profile.
- **Encrypted Human-in-the-Loop Consent**: `place_order` is excluded from LLM-callable `ALLOWED` tools (`view_cart`, `search_restaurants`, `get_menu`, `add_to_cart`, `edit_cart`, `preview_order`, `deadline_plan`, `accept_swap`). `preview_order`, `edit_cart(action="swap")`, and `accept_swap` pause the loop and return a Fernet-sealed `review` token to the client (`confirmation_id` and `challenge_id` never enter chat text or SSE). Only an explicit UI button or explicit confirmation turn (`yes`/`confirm`/`approve`/`haan`/`ha`) with the matching `review_id` unlocks the next step.

## Genie brain v2 (26 Dec 2026): propose, validate, execute, phrase

Supersedes the single strict-JSON planner described above for chat turns; the eight MCP tools, the
review seal and the order transaction are unchanged. Full description with the test that pins each
rule: `docs/GENIE_BRAIN_V2.md`.

1. **Propose.** `genie.Session.structured_plan` sends the model the 18 Genie functions
   (`brain_tools.TOOLS`) with `tool_choice: required` and an address-free view of the session
   (`brain_tools.planner_view`). There is no order-placing function.
2. **Validate.** `brain_tools.calls_to_plan` turns the calls into a typed `SemanticTurnPlan`.
   Unknown functions and bad arguments are dropped.
3. **Execute.** `semantic_brain.execute` runs each action through the real MCP tools. Changes that
   loosen a safeguard are staged as a pending question with a 10-minute life and applied only on a
   yes; a new price replaces the old one and is capped by the saved budget.
4. **Phrase.** The server writes the reply from tool results. For a non-English user one more model
   call translates that text; `brain_tools.narration_problem` rejects a translation that adds a
   number, loses a price, adds a question or claims an order, and the English text is shown.

Fallbacks: backup provider, then the offline brain (`offline_plan`), logged as `planner_failed`.
Simulated payment mode is stored with the order (`orders.set_payment`) only after `place_order`
succeeded. The courier route is derived from the two real pins and the server clock
(`orders.route_progress`) and is marked `simulated`.

## Multilingual NLP & Bhashini Pipeline

Implemented in [app/translate.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/translate.py):

- **Official Two-Step ULCA Integration**: Discovers `serviceId`, `callbackUrl`, and `inferenceApiKey` via `POST /ulca/apis/v0/model/getModelsPipeline` (cached 15 minutes per language pair) and invokes the Dhruva inference compute endpoint (`pipelineTasks: [{taskType: "translation"}]`), or uses direct `BHASHINI_INFERENCE_API_KEY` if configured.
- **Script Isolation**: Unicode-block detection identifies Indic scripts (`hi`, `bn`, `ta`, `te`, `kn`, `ml`, `gu`, `pa`, `or`, `ur`, plus explicit `mr`/`as`) while leaving Latin-script English and Roman Hinglish untranslated so NMT never corrupts Hinglish phrases.
- **Safety & Browse Support**: Non-English Indic messages in `/api/chat` are translated to English before strict `approval()`/decline checks (conditional replies like *"Yes, but change the address"* remain rejected for order approval), and Genie's final reply is translated back to the target Indic language. `POST /api/browse` also translates Indic menu search keywords when Bhashini is configured.
- **Multi-Provider LLM Adapter**: [app/genie.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/genie.py) supports both OpenAI `/responses` (default) and OpenAI-compatible `/chat/completions` (`MODEL_API_FORMAT=chat_completions`, auto-selected for Gemini, Groq, and OpenRouter base URLs).

## Deadline Guardian & Time-of-Day Ranking

- **Deadline Guardian ([app/guardian.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/guardian.py))**: Evaluates `arrival = now + eta_min * 60` and `latest_checkout = deadline - eta_min * 60` (inclusive). When `DEADLINE_MISSED`, `ETA_EXCEEDED`, or `BUDGET_EXCEEDED`, it searches unlocked lines in the same kitchen for same-base-family (`name.partition("(")[0]`), same-diet, same-Jain, same-spice, exact-allergen-set, non-higher-price replacements that satisfy the full recalculated basket (`candidate.code == "OK"`). Proposals are sorted deterministically by `(total, eta_min, -replacement.rating, replacement.id, replace_id)` and bound to a basket/candidate `fingerprint` revalidated on `accept_swap`.
- **Clock Separation**: `orders.delivery_time` supports test injection and `scripts/simulate.py` runs an isolated read-only test clock (`SIMULATION ONLY`), completely separate from `time.time()` used for security token and quote expiry.
- **Time-of-Day Ranking ([app/catalogue.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/catalogue.py))**: `recommend()` ranks already-eligible filtered dishes using `Asia/Kolkata` prep-time fit and learned scores without ever relaxing hard constraints.

## Key Trade-Offs

- **Single-process modular monolith vs separate worker/microservices**: Simplifies deployment, eliminates cross-service drift in price/ETA/safety math, and uses database transactions (`FOR UPDATE` / `BEGIN IMMEDIATE`) rather than distributed locks.
- **Ephemeral guest `preview.` tokens vs DB-backed guest rows**: Eliminates orphaned user/cart row churn during public catalogue browsing while keeping `/api/eval/token` isolated and writable for automated MCP clients.
- **Timestamp reconciliation vs background cron timers**: Guarantees simulated order progression survives restarts or serverless idle periods without background thread drift.
