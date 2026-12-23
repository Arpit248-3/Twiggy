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

Schema revisions (`1`–`4`) are managed transactionally in [app/migrations.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/migrations.py) using `pg_advisory_xact_lock` on PostgreSQL and `BEGIN IMMEDIATE` on SQLite:

- **Catalogue (`restaurants`, `dishes`)**: Seeded idempotently from `twiggy_genie_v1.zip` (`120` restaurants `R001`–`R120`, `3,000` dishes `D0001`–`D3000`, `25` per kitchen across `6` cities). Preserves immutable IDs, structured `veg_type`, `jain_friendly`, `spice_level`, `allergens`, `price`, `prep_minutes`, `is_open`, and coordinates.
- **Identity & Carts (`users`, `sessions`, `carts`, `cart_lines`)**: One `carts` row per `users.id` with monotonic `version` and JSON `limits` (`budget`, `diet`, `allergens`, `max_eta_min`, `spice_min`, `spice_max`, `deadline`). `cart_lines` enforces `CHECK (quantity BETWEEN 1 AND 99)`.
- **Checkout & Lifecycle (`quotes`, `orders`, `order_lines`, `order_events`)**: `quotes` stores SHA-256 token digests, 5-minute `expires`, full snapshot hash, `state` (`OPEN`, `SECOND`, `CONSUMED`, `DECLINED`, `INVALID`), and optional high-value `challenge` digest. `orders` enforces `UNIQUE (quote_id)` for one-order-per-quote idempotency. `order_events` enforces `UNIQUE (order_id, status)`.
- **Agent & Memory (`conversations`, `turns`, `memory`)**: Per-owner conversation state, request-id idempotency (`turns` primary key `(user_id, request_id)`), and opt-in meal memory with revocation `cutoff` timestamp.

## Commerce Calculations & Guardrails

Single calculation authority in [app/catalogue.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/catalogue.py) and [app/commerce.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/commerce.py):

- **Eligibility**:
  - `veg`: only `veg`
  - `jain`: `veg` with `jain_friendly == True`
  - `eggetarian`: `veg` or `egg`
  - `nonveg`: `veg`, `egg`, or `nonveg`
  - **Allergens**: Unknown/null allergen lists fail closed (`UNKNOWN_ALLERGENS`). Any overlap with profile or active request exclusions fails (`ALLERGEN_CONFLICT`).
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

## Multilingual NLP & Bhashini Pipeline

Implemented in [app/translate.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/translate.py):

- **Official Two-Step ULCA Integration**: Discovers `serviceId`, `callbackUrl`, and `inferenceApiKey` via `POST /ulca/apis/v0/model/getModelsPipeline` (cached 15 minutes per language pair) and invokes the Dhruva inference compute endpoint (`pipelineTasks: [{taskType: "translation"}]`), or uses direct `BHASHINI_INFERENCE_API_KEY` if configured.
- **Script Isolation**: Unicode-block detection identifies Indic scripts (`hi`, `bn`, `ta`, `te`, `kn`, `ml`, `gu`, `pa`, `or`, `ur`, plus explicit `mr`/`as`) while leaving Latin-script English and Roman Hinglish untranslated so NMT never corrupts Hinglish phrases.
- **Safety & Browse Support**: Non-English Indic messages in `/api/chat` are translated to English before strict `approval()`/decline checks (conditional replies like *"Yes, but change the address"* remain rejected for order approval), and Genie's final reply is translated back to the target Indic language. `POST /api/browse` also translates Indic menu search keywords when Bhashini is configured.
- **Multi-Provider LLM Adapter**: [app/genie.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/genie.py) supports both OpenAI `/responses` (default) and OpenAI-compatible `/chat/completions` (`MODEL_API_FORMAT=chat_completions`, auto-selected for Gemini, Groq, and OpenRouter base URLs).

## Deadline Guardian & Time-of-Day Ranking

- **Deadline Guardian ([app/guardian.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/guardian.py))**: Evaluates `arrival = now + eta_min * 60` and `latest_checkout = deadline - eta_min * 60` (inclusive). When `DEADLINE_MISSED`, `ETA_EXCEEDED`, or `BUDGET_EXCEEDED`, it searches unlocked lines in the same kitchen for same-base-family (`name.partition("(")[0]`), same-diet, same-Jain, same-spice, exact-allergen-set, non-higher-price replacements that satisfy the full recalculated basket (`candidate.code == "OK"`). Proposals are sorted deterministically by `(total, eta_min, -replacement.rating, replacement.id, replace_id)` and bound to a basket/candidate `fingerprint` revalidated on `accept_swap`.
- **Clock Separation**: `orders.delivery_time` supports test injection and `scripts/simulate.py` runs an isolated read-only test clock (`SIMULATION ONLY`), completely separate from `time.time()` used for security token and quote expiry.
- **Time-of-Day Ranking ([app/catalogue.py](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/app/catalogue.py))**: `recommend()` ranks already-eligible filtered dishes using `Asia/Kolkata` breakfast/lunch/snack/dinner dish families without ever relaxing hard constraints.

## Key Trade-Offs

- **Single-process modular monolith vs separate worker/microservices**: Simplifies deployment, eliminates cross-service drift in price/ETA/safety math, and uses database transactions (`FOR UPDATE` / `BEGIN IMMEDIATE`) rather than distributed locks.
- **Ephemeral guest `preview.` tokens vs DB-backed guest rows**: Eliminates orphaned user/cart row churn during public catalogue browsing while keeping `/api/eval/token` isolated and writable for automated MCP clients.
- **Timestamp reconciliation vs background cron timers**: Guarantees simulated order progression survives restarts or serverless idle periods without background thread drift.
