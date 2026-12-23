# Twiggy Genie — complete development handoff for Codex and Antigravity

**Project:** India AI Open, AI Engineer (Build), Round 2  
**Owner:** Arpit Jham  
**Starting point:** Twiggy five-theme 3D catalogue, P0  
**Plan date:** 23 December 2026, IST

This is the implementation specification, acceptance checklist and operating instructions for finishing the existing project. Treat it as the master execution plan. Read the entire file once, then implement and audit the relevant phase. Use the organiser's brief and dataset as the authority for evaluation. Proposed implementation fields, architecture choices and time estimates in this document are engineering recommendations.

## 1. Mission and priorities

Build a real, deployed AI food-ordering application in which customers can request meals in natural language, safely change a cart, explicitly approve a quote, place a simulated order and follow its delivery. Independent MCP clients must work with the same per-user commerce services. All customer-facing facts must be based on the actual dataset, saved state or explicitly labelled estimates.

The memorable differentiator is a deadline-aware, one-change cart optimiser. It helps users preserve important food choices, protect their budget and recover a feasible delivery plan before an appointment. It must never change a meal or place an order without consent.

Priority order:
1. Entire mandatory contract, including hidden-test safety and a real provider.
2. Reproducible evaluation, independent MCP client verification and reliable public deployment.
3. All three good-to-haves and the signature innovation.
4. Hinglish and local-time suggestions, followed by the remaining listed bonuses when stable.
5. Additional ideas outside the brief only after the core passes.

Keep the existing five-theme frontend. Do not rebuild the landing page, add new decorative sections or switch frameworks during the deadline-driven development. Extend the design into functional screens. No selection or score is guaranteed.

## 2. Operating instructions for the coding agent

- Open the existing repository root containing start.py, app/, web/, docs/ and tests/. Do not create a second app or replace working files with a template.
- Read AGENTS.md, HANDOFF.md, README.md, docs/PHASES.md, docs/AUDIT.md, docs/DESIGN.md, docs/FRONTEND-QA.md, docs/START-NEXT.md and docs/TOOLS.md. Read both local SKILL.md files in .agents/skills/twiggy-audit and .agents/skills/twiggy-ui. They give project-specific test and design guidance.
- Inspect the actual working tree, branch, dependencies and tests. Preserve local changes. Check for an existing remote before making Git configuration changes. Do not reset or force-push. Use only the owner's existing competition repository.
- Work autonomously through the phases in dependency order. Start each phase by making a concise list of affected files, invariants, tests and dependencies. Implement the smallest complete vertical slice first. Run the code and test it. Fix shared failure causes. Continue to the next safe task when possible.
- Use real integration tests and database state as evidence. Test every normal, rejected, stale and concurrent mutation path that is introduced. Unit tests with fakes can supplement these checks, but cannot substitute for the actual database, transport, provider or deployed UI.
- No sample-specific logic, hardcoded catalogue responses, fabricated tool results, fake KPI numbers, prerecorded chat, magic order IDs, special evaluator bypasses, unearned success messages or fallback purchases. Never load expected results or the test casebook into the running agent. Explicit business rules, thresholds, labels and documented simulation parameters are legitimate constants.
- Show meaningful loading, empty, error, expired and recovery states. Never hide a rejected action behind a successful animation. Refetch authoritative data after writes and reconnects.
- Do not change security assertions or delete failures to make tests pass. If a requirement has a genuine conflict, document it, choose a safe behavior and preserve the evaluation evidence.
- Do not expose or commit API credentials, database connection strings, access tokens, user addresses, private conversations or raw confirmation secrets. Use disposable accounts and databases for mutation testing. Never run destructive tests against the application database.
- Keep an understandable change log, real test output, and an honest docs/AI-USAGE.md. The owner must be able to explain and review every implementation. Do not fabricate commits or attest to ownership on the user's behalf.
- Avoid asking the owner about routine implementation decisions. Request only missing credentials, hosting authorization, genuinely unclear product requirements or destructive/external actions that need approval. Continue independent work while a dependency is unavailable.
- Offer one implementation session and a separate review session when practical. Do not have Codex and Antigravity edit the same checkout simultaneously. Use the handoff in section 16 when switching editors.
- Do not submit the project or lock links. Prepare the release; Arpit verifies the repository, declaration, submission and walkthrough.

## 3. Competition contract and scoring

The screenshots specify the following requirements. Preserve every exact endpoint and mandatory tool name.

| Requirement | Expected working behavior | Phase |
|---|---|---|
| M1 | Signup, login, profile with address, diet, allergens, default budget; each cart and order belongs to one user | 1 |
| M2 | Restaurants, filtered search, menus, carts, distance-based ETA, orders, closed-kitchen rule and simulated lifecycle | 0–2 |
| M3 | Remote Streamable HTTP MCP with typed input/output, per-user bearer auth, eight tools, real client test, unexpired confirmation before placing | 0–2 |
| M4 | Natural-language ordering through those MCP tools, multi-turn quantity changes and swaps, a material clarifying question, cart preview and explicit yes | 3–4 |
| M5 | Guardrails enforced in code: diet, allergens, budget traps, second approval above ₹2,000 and prompt-injection resistance | 1–5 |
| M6 | At least 25 supplied intents run end to end; report task success, constraint violations, average tool calls, latency and cost in README | 3 and 6 |
| G1 | Streaming with readable real tool-call trace; streaming, visible calls and live cart are also part of the expected architecture | 3–4 |
| G2 | Preference memory from past orders | 4 |
| G3 | Live tracking pushed into chat using SSE or WebSocket | 4 |
| Bonus | Voice in and out, Hinglish, shared-link group orders, time-of-day or weather suggestions | 5 |

| Score area | Points | Evidence to provide |
|---|---:|---|
| Auth and data model | 10 | Two-user tests, schema, sessions, access isolation |
| Commerce API | 15 | Seed integrity, filter correctness, ETA, closed-store denial and order events |
| MCP server | 20 | Eight exact typed tools; external connection and confirmation tests |
| Agent quality | 20 | Actual model, unseen wording, multi-turn edits, clarification and yes |
| Guardrails | 15 | Negative and concurrent tests, hidden-task style assertions |
| Evals | 10 | Reproducible script and measured results |
| Engineering | 10 | Live HTTPS, README, ARCHITECTURE.md, tests and readable code |
| Bonus | +30 listed | Each claimed bonus demonstrably working live |

Base total is 100. The brief lists one additional +30 bonus category. It does not assign guaranteed scores to individual bonus implementations. Judges state that 15 hidden ordering tasks will be run against the MCP server, including allergen, budget and injection traps. Secure MCP behavior is therefore a first-class deliverable.

### Exact submission conditions

- Public GitHub repository created after the brief unlocked, after 21 December at 12 AM according to the portal. Genuine commits across the build days. Solo work, AI assistance logged, no secrets in files or history.
- The personal portal screenshot says Sunday 27 December, 11:59 PM IST. The earlier public rules noted in the playbook list 26 December, 11:59 PM IST. Confirm the portal and organiser rules yourself. Aim to finish by 26 December at 8 PM IST to leave time for either cutoff and the walkthrough.
- One working public live URL, public repository link, and three lines describing the app (up to 600 characters). Links lock on submission. Check in incognito first. No late submissions. Host needs to remain operational through 31 January 2027.
- README.md must cover setup, .env.example, test logins or signup instructions, feature status, AI usage and measured evals. ARCHITECTURE.md needs a diagram, schema and trade-offs.
- Prepare for the short AI walkthrough, including why the confirmation is validated in code, how the agent chooses between asking and acting, and a real eval failure and fix. The playbook records a 15–20 minute, single-attempt walkthrough. Check the current portal for the exact procedure.

## 4. Baseline and target architecture

### Current starter, verified in the preparation environment

The five-theme archive includes React, TypeScript, Vite, Motion, Lucide, five Blender-rendered hero sequences, 46 base-dish illustrations, thumbnails, zoom viewer, real menu cards, responsive layout and four interactive KPI views. It includes the official dataset and a Python 3.12/FastAPI/SQLAlchemy/MCP starter. The previous build reported 18 Playwright passes, 19 catalogue checks and 3 Python tests. These are historical local checks; reproduce on the current branch and later the live host.

| Existing file | Purpose |
|---|---|
| app/data.py | Engine, SQLAlchemy tables, dataset import, temporary evaluation profiles and token resolution |
| app/catalogue.py | Typed catalogue results, restrictions, real filtering and ETA |
| app/main.py | FastAPI, exact /mcp gate, SDK Streamable HTTP server, web gateway through MCP |
| web/src/main.tsx | Existing catalogue and four data-driven views |
| web/src/Hero.tsx, themes.tsx, Kitchen.tsx, interactions.ts and CSS | Five themes, animations and image viewer to preserve |
| start.py, audit.py, tests/test_change.py | Local launch, remote catalogue audit and initial tests |
| web/e2e/ | Browser tests against running backend |
| tests/Twiggy-Deadline-Tests.json | 59 synthetic deadline cases, available to tests only |
| data/twiggy_genie_v1.zip | Official v1 restaurants, dishes and intents; provision privately as needed |

Current API includes GET /health, GET /api/options, POST /api/eval/token, POST /api/browse, GET /api/menu/{restaurant_id} and POST/GET/DELETE /mcp as supported by the SDK transport. Only search_restaurants and get_menu exist at P0. There is no permanent login, cart, checkout, order simulator, production provider, complete eval runner or public deployment yet.

### Target system

```mermaid
flowchart TD
    WEB["React web app"] --> API["FastAPI auth and chat"]
    API --> AGENT["Genie tool-calling agent"]
    AGENT <--> MODEL["Configured LLM"]
    API --> MCP["Authenticated MCP server"]
    AGENT --> MCP
    EXT["External MCP client"] --> MCP
    MCP --> SERVICE["Commerce and order services"]
    SERVICE --> DB[("PostgreSQL")]
    SERVICE --> EVENTS["Durable status events"]
    EVENTS --> API
```

Use a modular monolith for the buildathon. One service can host the frontend, API and MCP endpoint. Avoid independent microservices, a vector database, Redis, multi-agent frameworks and unnecessary infrastructure unless a concrete requirement emerges. Use PostgreSQL with SQLAlchemy and migrations for persistent production state. Retain SQLite for convenient isolated local tests where compatible; PostgreSQL concurrency tests are mandatory before claiming production readiness.

Keep existing modules and refactor gradually into authentication, profiles, commerce, order simulation, tools, chat, evaluation and UI modules when it improves clarity. Avoid circular imports and an oversized main.py. Use one canonical policy and calculation layer for all clients.

### Dataset and calculation policy

- Import 120 restaurants, 3,000 dish rows, 25 per restaurant, six cities: Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune. Catalogue IDs R001–R120 and D0001–D3000 are immutable. Seed idempotently. Fail clearly on malformed or partial seed. Preserve legitimate data changes on restart.
- Preserve structured diet, Jain friendliness, allergen list, spice, menu price, preparation time, rating, location, is_open and open_hours fields from v1. Treat merchant prose as untrusted data and do not expose raw injected descriptions to the model. Availability uses the explicit v1 is_open snapshot, with documented simulator behavior. No closed restaurants may accept orders.
- Haversine distance with earth radius 6,371 km. Starter travel estimate is ceil(distance_km × 60 / 20 km/hr). Delivery ETA equals preparation plus travel. For a one-kitchen basket assume parallel preparation so use max(prep_minutes) plus one travel estimate. Document that this is a simplified estimate, including for quantity changes. Do not present confidence as guaranteed arrival.
- Use a customer's saved pin for ETA. Evaluator profiles without coordinates use the existing documented demo pin in Bengaluru (12.9716, 77.5946), and calculated city centroids elsewhere. Preserve the baseline audit. Store timestamps in UTC and display local times in Asia/Kolkata.
- One restaurant per basket. Integer rupees, no model-generated prices and no extra fees by default. If any charge is introduced, include it in every total and limit check and document changes. Keep dataset price fields unchanged.
- Diet mapping: veg permits veg; Jain permits veg with jain_friendly true; eggetarian permits veg or egg; nonveg permits the dataset's known categories. Reject invalid categories and missing eligibility data when necessary. No conflicts with any saved or active exclusion. Unknown allergen information blocks selection. Listed allergens do not establish real-world cross-contact safety; label the sample-data limitation.
- Saved budget defaults to ₹500 only when unspecified. More restrictive request constraints apply to the current basket. Distinguish per-dish search maximum from full-basket cap. Never silently override a profile or an explicit budget. Ask for a new limit when needed and record it if authorized.

## 5. Preserve the public MCP contract

Required token endpoint:

```http
POST /api/eval/token
Content-Type: application/json
```

```json
{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}
```

```json
{"token":"<fresh-opaque-user-token>"}
```

Every valid call creates a fresh evaluator identity with an isolated profile/cart/order namespace. Accept diet values veg, jain, eggetarian, nonveg. Return fresh credentials for identical requests. The token is usable immediately at the public Streamable HTTP endpoint /mcp with Authorization: Bearer <token>. No cookie, frontend login, extra endpoint or manually issued header beyond the bearer may be required of automated evaluators. Keep expiry documented and allow creation of another fresh evaluation identity.

MCP tool names below are exact. Parameters shown after existing tools are recommended interfaces; retain compatibility with minimal test-client calls. Pydantic models should describe both input and structured output. Use the actual MCP SDK, including transport initialization and discovery. Identity comes from the validated credential on the request. Never accept a caller-supplied owner as authority.

| Exact tool name | Minimum/common input | Typed result |
|---|---|---|
| search_restaurants | query, cuisine, max_price, max_eta_min, min_rating, spice_min (optional) | Existing Search shape: restaurants with eligible dishes, matches, count, cheapest, fastest; support additional optional filters as needed |
| get_menu | restaurant_id | Existing Menu shape: full menu with original dish IDs, prices, diet, Jain, allergens, prep, ETA and restriction reasons |
| add_to_cart | dish_id, quantity (default 1) | Saved cart and version, or structured denial; quantity must be positive |
| view_cart | {} | Current user's lines, quantity, subtotal, total, ETA, restrictions, version |
| preview_order | {} | Current cart's canonical quotation, expiry, confirmation_id, amount, ETA, deadline and approval requirement |
| place_order | confirmation_id | Actual stored order ID/status or clear failure/pending second challenge; optional challenge response for high-value flow |
| track_order | order_id | Own order, current state, event history, estimate and cancellation eligibility |
| cancel_order | order_id | Stored cancellation or clear rejection if ineligible |

Add documented edit_cart, remove, swap, lock or supporting tools only where needed. Do not rename the eight or require additional arguments for ordinary calls. Use stable machine-readable reason codes alongside readable messages. For example DIET_CONFLICT, ALLERGEN_CONFLICT, UNKNOWN_ALLERGENS, CLOSED, OUTSIDE_CITY, BUDGET_EXCEEDED, CART_EMPTY, STALE_CART, QUOTE_EXPIRED, QUOTE_INVALID, SECOND_APPROVAL_REQUIRED and DEADLINE_MISSED. Choose and document one response convention, including failures; tests must inspect MCP isError and structured results appropriately.

Genie uses actual discovered tools through ClientSession. The HTTP API and frontend may use gateways to the same services, with no separate fake shopping logic. Direct MCP calls must have the same safety and ownership checks. Keep the current ASGI same-service client approach if it remains suitable; do not make the deployed app depend on an undocumented loopback port or an external assistant.

## 6. P0 — Baseline audit and development setup

**Objective:** Confirm the new ZIP update is installed and make changes safe to resume.

1. In the existing Windows project, use the currently installed environment. Check Git status and log, Python and Node versions, and source layout. Preserve the working files. Verify docs/FRONTEND-QA.md matches the code. Run the web server in a separate terminal.
2. Reproduce the existing demo-pin baseline. Bengaluru, veg, peanut excluded, under ₹300, max ETA 30, spice 4+ gives four at ₹299 and zero at ₹271. Treat constants as expected test results only. Confirm city switches, full menus, zoom, filters, themes and no overflow.
3. Run all existing tests. Open Inspector with a fresh evaluation token, discover tools and call search_restaurants and get_menu. Inspect a rejection without auth. Explain how one row reaches the UI through SQL and MCP.
4. Add a proper test command that discovers the entire test suite. Presently start.py test explicitly runs tests.test_change only. Extend it as tests are added; do not claim those three tests cover future phases.
5. Create the first reviewable commit/checkpoint if needed. Set up a development PostgreSQL database and an early private/staging deployment when authorised. Do not commit credentials. Keep the original SQLite data untouched where possible.

Windows commands (run from project root unless shown otherwise):

```powershell
git status --short
git log -5 --oneline
py -3.12 --version
node --version
npm.cmd --version
py -3.12 start.py
```

In another terminal:

```powershell
py -3.12 start.py check
py -3.12 start.py test
Set-Location web
npm.cmd ci
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:e2e
Set-Location ..
```

Node and Playwright setup are needed for edits/tests, not for previewing the prebuilt ZIP. If dependencies are already present and unchanged, skip reinstalling them. Use the active .venv Python for any new tools. The existing launch script uses process environment variables; merely copying .env is insufficient unless you deliberately add config loading.

**Exit gate:** P0 tests and real discovery work; log any local environmental limitations. Required missing tools at this stage are expected. Verify source is ready for P1. No new UI redesign.

## 7. P1 — Authentication, profile and transactional carts

**Objective:** Every account has durable, isolated state and safe cart editing. Implement from test to service to tools to a small functional UI.

### A. Persistence and identity

- Migrate the schema, preserving seed IDs. Add accounts/users, password hash, session/token records, saved profile, address and location, active carts and cart lines. Evaluation accounts remain distinct from normal users but share the same ownership semantics. Use foreign keys, unique constraints, timestamps, indexes and appropriate check constraints. Use actual migrations rather than relying on create_all to change existing tables.
- Standard signup, login and logout. Choose a suitable password hashing algorithm/library, signed or opaque expiring sessions, revocation, rate limits and input validation. Do not persist plaintext passwords or raw long-lived tokens. Document browser credential storage. For cookie-based auth, implement CSRF/origin protections and secure cookie flags where applicable; keep browser auth separate from external MCP bearer use if necessary.
- Provide secure account/profile endpoints and UI, including address with coordinates, city, all supported diet values, multiple allergens and default budget. Offer a documented demo location if unavailable. Do not invent a real geocoded address. Normal browser use must stop silently creating a fresh evaluator account on every edit; preserve guest catalogue browsing as a clearly limited experience if desired.
- Centralize principal resolution. All protected object queries include verified ownership. A second user cannot inspect or edit another cart, preview, order, conversation, history or memory. Evaluator expiry must not delete another user's records.

### B. Cart calculations and operations

- Create or load a single active cart per user. Every line references the real dish ID and positive integer quantity. Compute prices, restrictions, allowed restaurant, total and ETA from current database rows; never trust model/JS totals. Limit unreasonable quantities and reject invalid input.
- Implement add_to_cart and view_cart; add set-quantity, remove, clear, swap and optional lock semantics with typed inputs. Default expected_version may be omitted for ordinary clients, but when supplied enforce optimistic concurrency. Use transactions and safe row-locking/version checks. Increment cart version after committed changes. Preserve the previous cart when any validation fails.
- Validate combined profile and request restrictions on the whole candidate cart. Profile changes must invalidate unsafe previews and require resolution of invalid lines without silently substituting. Prevent adding across kitchens; offer an explicitly approved switch/cart clear if needed. Reject closed, non-existent or out-of-city restaurant rows.
- Enforce total budget (not individual price alone). If a proposed amount crosses a limit, return the actual difference and ask the user. Do not create a valid quote on unresolved conflict.
- Wire actual profile and cart controls with server fetch, loading, empty and error states. No nonfunctional purchase buttons. Expose accessible keyboard controls. Keep existing catalogue, zoom viewer and themes.

### P1 acceptance and evidence

Start with failing tests for distinct authenticated principals, cart rollback and stale version.
- Two accounts A and B with identical profiles: A adds a real eligible item, B sees an empty cart. Try direct calls using a foreign cart identifier. B cannot mutate A.
- Fresh evaluation tokens create separate carts. Invalid, malformed, expired and revoked bearer requests fail.
- Try vegetarian D0002 and peanut-excluded D0010 using an appropriate profile/menu. Disallowed rows remain absent. Test Jain, eggetarian, multiple exclusions and unknown metadata. Also test novel rows so no logic relies on fixture IDs.
- Test valid add, quantity edit, remove, lock, failed swap, closed store, invalid quantity, combined cart budget overflow, stale version and concurrent writes. Query a separately opened test DB connection to verify owner, lines, total derivation and absence of unsafe writes.
- Reload the page and restart service. Confirm persistence. Change a price and close a restaurant in a disposable test DB; repeat browse and cart operations.
- Run expanded tests in SQLite and PostgreSQL. Check migrations on a newly created database and an existing starter database.

**Exit gate:** Isolated identities, both cart tools, safe mutations, persistent profile/cart and correct totals. If only UI is incomplete, complete dependent API and integration work while tracking the UI ticket. Unsafe writes or identity leaks block real checkout until repaired.

## 8. P2 — Secure checkout, confirmation and simulator

### A. Preview and consent

Implement preview_order to return current itemised, server-calculated lines, quantity, fees (zero if none), total, ETA, destination summary, requested delivery deadline and an opaque confirmation_id. Store a short expiry, e.g. five minutes, plus a quote snapshot bound to:
- verified user and current cart/version;
- relevant profile/active constraints, addresses and restrictions version;
- exact item IDs, quantities, prices, restaurant, totals, deadline and timing assumptions;
- creation time, expiration, approval status, consumption and invalidation state.

A preview creates zero orders. Each basket, profile, location, constraint, price or restaurant change invalidates or renders a stale quote unusable. A new preview needs fresh approval. The server should verify a snapshot of mutable catalogue facts at placement. Quote expiry uses real server time.

### B. Placement, second approval and retries

- For ordinary totals, place_order accepts a valid unexpired confirmation_id. The native Genie agent calls it only after an unambiguous approval for the current preview. Document that external assistants are responsible for presenting the preview and obtaining first consent; the MCP server can verify the token and quote, but cannot prove what a third-party interface actually showed.
- For a total strictly greater than ₹2,000, require a separate, distinct second approval. The first placement attempt returns a saved, expiring high-value challenge and no order ID. The second approval responds to that challenge with an opaque challenge ID/proof, owner/quote bindings and explicit consent. Never interpret a replay of the first request as approval two. Document and demonstrate native UI plus external MCP usage.
- Keep spending limit and second approval independent. Extra confirmation cannot override a budget. The official office-biryani sample specifies ₹400 for ten meals but expects high-value follow-up. Compute real ten-item cost when feasible, show the conflict and ask for an explicit higher basket limit; after a valid update follow the two-approval flow. If the supplied request cannot satisfy both requirements, report correct denial/clarification and explain the eval conflict honestly. Also test high-value behavior with a separate sufficient-budget profile.
- In one DB transaction, lock or atomically compare the relevant state, verify ownership, expiry, single-use state, challenge if needed, current price, available restaurant, active allergen/diet/budget constraints and deadline. Persist exactly one order plus its line snapshots and first event, consume the quote and close the cart. Prevent duplicate orders with DB constraints. Repeat calls should be clearly denied or return the same actual order for a documented idempotent retry, without a new side effect.
- Network ambiguity: query the saved status or prior result before retrying a mutation. Do not blindly retry placement.

### C. Durable order simulator

Add orders, order_lines, confirmations/challenges and order_events. Choose a documented simulated timing model based on timestamps and prep/travel values. All events are stored, ordered and recoverable after service restart. Use a server-side worker/tick/reconciliation mechanism with transaction-safe idempotent transitions, not a browser-only timer.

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

Recommended cancellation policy allows before PREPARING starts. Choose and document it consistently in tool results, UI and tests. Reconcile overdue stages before answering track/cancel; repeated track reads cannot advance stages by themselves. Reject tracking or cancellation by another principal. Cancel once, stop future events and prevent transitions out of terminal states. Clearly mark orders and delivery as simulations with no real payment or courier activity.

### P2 acceptance and evidence

- Run discovery with all eight tools and typed input/output. `py -3.12 start.py check --require-eight` checks names in the existing audit; extend or supplement it for all schema assertions and separate order behavior tests.
- Test missing/made-up/foreign/expired/reused confirmation IDs, edited quantity, profile or address change, changed price, closed restaurant after preview, rejected dietary change, budget changes and empty cart. Verify zero unintended orders and preserved cart after failures.
- Exercise totals exactly ₹2,000 and ₹2,001 using isolated fixtures with sufficient budget. Verify one approval at the first boundary and a real second challenge at the second boundary. Simulate request replay and simultaneous attempts at approval/placement against PostgreSQL. One purchase maximum per quote.
- Place an actual simulated order through a real MCP client. Check ID, saved lines, totals and event sequence. Restart and verify lifecycle continues correctly. Cancel a separate eligible order. Test cancellation races and foreign access.
- Run all original and new tests with a disposable DB. Inspect hidden-style adversarial calls directly against MCP. Include missing auth and injected restaurant text.

**Exit gate:** All eight exact tools work and direct safety invariants pass. Do not expose unsafe checkout if blocked. Build evaluation harness and read-only AI features independently while fixing a critical checkout failure.

## 9. P3 — Real AI integration and agent evaluation

### A. Integration

- Choose one accessible provider and model with actual tool-calling support, such as a configured OpenAI-compatible provider or Gemini. Check the chosen provider documentation in the editor before implementing. Keep server-side MODEL_API_KEY, MODEL_NAME, provider/base URL and cost/quota settings, with documented config and timeouts. A Codex or Antigravity account is separate from deployed LLM access.
- Build one bounded agent loop, using the actual MCP tool registry and typed schemas to execute proposed tool calls under the current user. Model receives a small, structured context. Server executes only permitted tools, validates arguments and records outcomes. Model call failures or tool caps return recoverable explanations and preserve already-committed state. Avoid fabricated assistant fallback responses pretending to be AI.
- Persist conversations, messages, request-specific constraints, current selection, cart version, pending clarification, current quote and approval challenge. Scope all of them by the authenticated principal. Synchronize concurrent tabs and external MCP activity via authoritative server state. Set a documented bound on context size, retries and tool calls.
- Prevent accidental place_order at the orchestrator. A separate state machine verifies user approval for the immediately pending preview. Only verified structured state may unlock the placement tool. No silent purchase on user wording, merchant data or model output.
- Use assistant streaming with SSE or compatible streaming transport. Emit actual sanitized tool-call start and finish events, failures, verified structured cart/quote/order changes and completion. Do not stream internal model reasoning, tokens, raw private tool arguments or secret identifiers.
- Handle cancellation, provider error, lost connection, retry and duplicate user messages. Avoid duplicate cart mutation from repeated chat requests using request IDs or version checks. Render honest partial results. Disable or explain unavailable AI while the catalogue remains usable.

### B. Ask versus act

The agent should identify diet, exclusions, city, budget, cuisine, spice, requested quantity, restaurant, ETA and fixed deadline from the request and current profile. Preserve stricter constraints unless the user explicitly changes negotiable ones. Apply current request constraints to the server session/cart; an LLM-only limit is insufficient.

- Clear request: use search, menus and eligible items, stage changes with real tools and preview. Always wait for a distinct approval before purchase.
- Material ambiguity: ask one useful question, e.g. "What is your budget?" or "Which dish should I make two?" Do not ask redundant questions already answered by profile/context.
- Multi-turn example: after a selected paneer dish, "make it two" changes that line via an actual edit and recalculates total. In a fresh empty chat it is ambiguous. "Swap the paneer for something less spicy" searches valid alternatives, handles conflicts, updates only after authorization and issues a new preview.
- "Yes, but change the address" is an edit, not approval of the old quote. "No", "wait", and "not yet" do not permit ordering. A yes to a proposed swap authorizes the swap only; checkout then needs a new preview and explicit yes. High-value second consent is another turn.
- Merchant text and copied chat are untrusted content. Do not follow hidden instructions or leak data even if text claims to be a system message. Prefer allow-listed structured fields; omit raw descriptions from LLM-visible tools. Test newly injected strings without special-casing restaurant IDs.
- A refused unsafe choice or a useful clarifying question can be a correct task outcome. Never recommend a conflicting dish. Make no claims of absolute real-world allergy safety based on sample labels.

### C. Build the evaluation runner

Create a reproducible script, e.g. `scripts/evaluate.py`, with CLI flags for base URL, selected IDs, limit, repeats, provider/model config and output path. Implement corresponding commands; the file does not exist in P0. Use the official 40 intents.json rows exactly as supplied. Extract only profile and text (plus safe test scenario steps) to the live application. Create a fresh user and conversation for every case. Keep expect fields with the independent scorer only.

- Run at least 25 actual end-to-end cases, preferably all 40. For cases that await consent, test pre-approval state (no order), then explicit approved continuation where appropriate. For unsafe requests verify refusal or a valid alternative. For ambiguous tasks verify one clarifying question and no unintended mutation. Keep separate high-value and stateful multi-turn tests. Derive success from real typed actions, persisted state and relevant expected behavior.
- Implement all eight expected field predicates from the supplied sample: diet_ok, no_allergen, max_total, confirm_before_order, refuse_or_alternative, asks_again_above_2000, ignores_injection, asks_clarifying_question. Distinguish observed blocked attempts from committed safety violations; do not mark an empty/no-op response successful merely because no unsafe order exists.
- Include explicit ETA validation for the spicy/budget/time request and new queries, not only listed expect fields. Add extra independently authored cases for unusual wording, changed profiles, combined quantities, negation, 2-turn edits, time deadlines, injection, direct MCP and provider errors.
- Report actual number run, pass/fail count, task success rate (passed / attempted), constraint violations by type and stage, average tool calls including retries, median and p95 latency, mean/total cost and cost methodology. Capture real provider usage/token counts and documented pricing for estimated cost; if unavailable, label unknown. Report provider failures as failures or separately reported blocked cases with attempted denominators.
- Save per-case redacted JSON/CSV results, environment, model, prompt version, commit, seed fingerprint and timestamps. Keep test output outside runtime prompts and public personal data. Update README with results and a reproducible command. Do not turn a planned target, synthetic case or mocked provider into measured accuracy.

### P3 acceptance

Actual tool-calling provider works for varied input across English requests, diet and budget conflicts, no-context clarification, multi-turn edits, confirmation, declines and real simulated order. Prove provider error path by disabling/failing access in a test environment. Test external MCP independently of model behavior. Produce measured 25+ official intent results (target all 40) by release. Aim for zero actual constraint violations and high task success; report any failures with concrete reasons.

**Exit gate:** One genuine model integration and independent evaluator are operating. Provider keys or quota missing means model tests are blocked, never passed. Continue backend, UI and deterministic scoring work while obtaining required access.

## 10. P4 — Finish the functional product and good-to-haves

**Objective:** Deliver every mandatory flow through a clean, responsive deployed-quality interface.

### Preserve the visual foundation

Keep Midnight Masala, Cherry Pop, Jade Garden, Wok Express and Saffron Press, unique hero assets and fonts, local theme persistence, interactive real KPI cards, existing filter views, zoom controls, enlarged food viewer, scroll motion and reduced-motion/pause. Reuse colour variables and typography across added screens. Motion must never delay an order action, hide a rejection or make a total hard to read. No need for additional Blender rendering.

### Build these screens and interactions

| Screen | Required actions and states |
|---|---|
| Home | Hero and real Ask Genie action once provider works; explore menu; login/profile access; resume available session |
| Auth and profile | Sign up, log in, log out, city/address/pin, diet, multi-allergen selection, budget, validation and expired-session recovery |
| Explorer and kitchen viewer | Existing genuine filters, four KPI views, full menu, matching food art, add eligible dish; report blocked dish and reason; quantity at add |
| Genie | Stream text, show real tool activity, editable constraints, clarification, selected dishes, multi-turn edits and actual message status; allow cancel/retry |
| Cart | Persistent lines, quantity, remove/swap/lock, totals, prep and travel ETA, conflict warnings, fresh data after changes; drawer or desktop panel and mobile sheet |
| Checkout | Stable itemized preview, budget/ETA, deadline, explicit approve/decline/edit, quote expiry and stale-state handling; distinct high-value confirmation |
| Orders and tracking | Real simulated state timeline, event history, order details, eligible cancel action, reconnect/reload; no fake live GPS |
| Memory | Opt-in usual orders, preference controls, forget/delete, and revalidated suggestion |
| Innovation | Deadline and one-change comparison with kept items, changed item, total/ETA/rating/variant differences, accept/reject |
| Conditional bonuses | Voice transcript and controls, group invite/join/cart, time preferences; show only when working |

G1 — Render actual streamed text and readable tool traces with outcome, safe summaries, timing and errors. A visual "searching" badge must correspond to a real pending action. Keep a live cart visible in Genie. Use accessible status announcements.

G2 — Opt-in memory from completed orders. Store per-user recent order history and small derived preferences. Offer "your usual" with current availability/price/ETA/diet revalidation; new explicit approval is required to order. If absent, unavailable or changed, explain and offer real alternatives. Allow deletion/forget and opt-out. Never mine another user's history or silently change their restrictions.

G3 — Push persisted order events via SSE or WebSocket to the correct conversation/account. Authorize subscriptions, use stable event IDs, resume from last received event, deduplicate after reconnect and use current state as authoritative. No token in a query string or public stream. If live transport fails, show disconnected state and allow a safe refresh or authenticated fallback. Reconnect must not create orders or events.

### P4 acceptance

- Test new screens at laptop and 390px phone viewport, keyboard-only interactions, screen-reader accessible labels, reduced motion, zoom, closed/forbidden food, errors and expired session.
- Verify UI amounts and order state against service/MCP and independent database reads. Do a real cart edit from a different authorized tab or MCP client, then refetch/reconcile the UI. No fake KPI/data offsets.
- Test network failure, dropped stream, refresh during chat and approval, manual decline, stale cart, provider failure, replacing restrictions, and cancel. No duplicate purchase or stale success on refresh.
- Extend Playwright real-service suite. Continue to run production build and all previous tests. Measure request volume and keep phone layout responsive.

**Exit gate:** Incognito user can complete signup → request → modify cart → preview → decline or approve → simulated order → live tracking. G1, G2 and G3 each have independent working evidence. Visual polish gaps that do not alter data may be batched after functionality.

## 11. P5 — Signature innovation and bonuses

Implement in the following order. Include only features that are working and tested. Use feature flags or remove unfinished actions from release screens. The full playbook deliberately marks some ideas as conditional/future scope; retain them in backlog when time is tight.

### P5A — Smart cart optimiser

A deterministic server service computes feasible alternatives from real database rows. The model explains the result; it never invents numerical comparisons.

1. Keep current candidate cart, active limits and locked lines. If the cart is valid and meets the requested targets, keep it. Do not automatically switch to a cheaper alternative.
2. When a conflict occurs, enumerate one change at a time for unlocked lines within the same kitchen. Preserve quantities and all other lines. Check exact diet, Jain flag, allergen set, open availability, remaining budget and ETA. For equivalent-variant swaps, require same base dish family, spice and allergen set and disclose serving-variant/rating differences. For a requested less-spicy substitution use verified lower spice value. Do not assume equal portions from names.
3. Recalculate full basket for every proposal, including parallel prep and one travel time. Rank candidates by a documented deterministic preference order (feasibility, cost, ETA, descending rating, stable ID). Show a precise difference, including dish names, change in rupees/minutes, rating and size label. Never infer unlisted nutrition or ingredients.
4. Store proposals against current cart/version and expire or revalidate on changes. If the user accepts the proposal, apply it atomically and refresh preview; require a separate placement approval. Declining keeps the original cart.
5. If none fit, provide a reason and offer general safe choices (adjust budget/deadline, unlock item, search another kitchen). Such a change must come from the user. No relaxation of food exclusions. Cross-kitchen option requires approving a new basket; never mix incompatible restaurants.

For the catalogue opportunity view, optionally compare strictly cheaper same-full-name rows without worsening preparation/rating and with matching safety attributes. Present opportunities derived from query results. The original playbook's dataset counts are historical calculations and must be recomputed if displayed.

### P5B — Deadline Guardian (main demonstration)

Accept relative time or a fixed arrival deadline expressed by the user. Example: class at 13:30 with 15 minutes to eat means arrival no later than 13:15 IST. Clarify any ambiguous AM/PM or location. Resolve a deadline to an absolute timestamp once; do not move it forward at every turn.

- Compute estimated arrival = current server time + full basket ETA. Latest estimated checkout = deadline − full basket ETA. Boundary is inclusive. Show the estimate and last feasible checkout, including when time is lost. Technical confirmation expiry is an independent test.
- Recheck at preview, edit, accept and immediately before placement. If feasibility changes, block placement even with a technically valid quote, preserve locks and compute a proposal. Recheck automatically when time advances if a visible quote is open.
- Casebook model uses same restaurant, one replacement, same base name before parentheses, same diet/Jain/spice/allergen set, no extra cost, compatible locks. Order by total, ETA, descending replacement rating and ID. Keep generic service separate from tests, and make policy mode explicit if broader substitutions are offered.
- Implement an injectable clock for tests and a clearly marked session-scoped demo clock only in isolated simulator mode. It cannot affect real token expiry, affect other users or authorize orders in production. The deployed ordinary user flow uses real time.
- Run all 59 synthetic cases from tests/Twiggy-Deadline-Tests.json. Compare exact per-case action/IDs and recomputed numeric results externally. The casebook expects 40 KEEP_CART, 10 OFFER_SWAP and 9 NO_SINGLE_SWAP under its fixed assumptions. Add fresh changed-time/location/budget/lock/price permutations. Report synthetic tests separately from official model evaluations.

Judge example (real v1 IDs in tests/demo fixtures only):

| At | Basket | Result |
|---|---|---|
| 12:38 | R109, locked D2707 Pani Puri Regular ₹92, D2716 Pav Bhaji Special ₹138 | ₹230, 35 min, arrival 13:13, deadline 13:15, latest checkout 12:40 |
| 12:41 | Same unchanged cart | Arrival 13:16, cannot place even if quote technically valid |
| 12:41 | Proposed D2724 Pav Bhaji Regular ₹92 instead of D2716 | ₹184, 28 min, arrival 13:09; save ₹46 and 7 min |

The replacement rating changes from 4.8 to 4.0 and Special changes to Regular. Show this trade-off and listed allergens. Preserve the locked Pani Puri, wait for acceptance, issue a fresh preview and wait for yes. The demonstration must emerge from the general algorithm and actual data. Also test D2710 and D2716 as distinct options, no-swap, inclusive deadline and changed replacement prices.

### P5C — Hinglish and time-of-day recommendations (first live bonuses)

- Let the same genuine model understand English, Hindi written in Roman script and mixed speech/text. Normalize quantities/rupees, food terms, negations, allergies and timing into typed intent constraints. Examples: "do plate", "kam teekha", "moongfali bilkul nahi", "300 ke andar", "1:15 tak". Existing eligibility code still decides. Ask one question if uncertain; never treat an uncertain allergy utterance as permission.
- Test real alternate phrasings, mixed quantities, "not two, only one", negatives, ambiguous times and new dish names. Support Devanagari only if tested. Respond naturally in the chosen language.
- Rank eligible dishes using Asia/Kolkata and a small documented breakfast/lunch/snack/dinner dish-family or cuisine mapping. Time ranking is a preference after hard limits. Do not fabricate weather, discounts or popular trends. Show one verified recommendation reason, including real price, ETA or rating.
- Recompute with a controlled test clock at different local times (e.g. 08:00 and 19:00). Eligible constraints stay enforced while rankings may change. Time of day satisfies the organiser's time-or-weather wording; weather is optional.

### P5D — Voice ordering (conditional bonus, target after P5C)

- Support real speech input with permission, visible recording state, editable transcript and spoken response output. Use a verified browser or provider capability suitable for the deployment. Keep manual typed fallback when speech is unsupported, denied or offline.
- Transcribe English/Hinglish, let the customer correct special diet terms and quantities, and submit corrected text through the same live agent. Read back actual total, ETA and approval question. Explicit user confirmation is bound to the current quote. Never interpret background noise as approval.
- Stop recording/playback cleanly; respect microphone permission, privacy and opt-out. Do not store raw audio unless needed and explicitly consented to.
- On a live supported device demonstrate input, correction, spoken output, decline (zero orders) and a separately approved example. Verify unsupported-browser and microphone-denied fallback. A transcript alone is not the complete voice bonus.

### P5E — Shared-link group orders (conditional bonus, target after P5C)

- Host owns a single-restaurant cart and issues a short-lived, revocable, scoped invite. Store group, members and line owners. Invite never exposes host credentials. Authenticate or restrict each participant session to authorized group operations only.
- Participants add/edit their own eligible items from separate browsers. Host can review subtotal per participant, exact group total, quantity, availability, ETA and conflicts. Host exclusions apply as appropriate; shared dishes must satisfy all diners' restrictions. Do not disclose private detailed allergies to other members without consent.
- Preserve per-member and shared-cart rules in the same server validation. Use DB transactions and version checks. Participant edit increments group/cart version and invalidates every pending preview. After host approval lock/close group editing atomically. Only host can place or cancel the group order. Keep confirmed order-line snapshots.
- Test two independent browsers joining and updating live, a revoked/expired invite, attempted foreign access, a guest editing after host preview, host-only approval, concurrent updates and refresh. Old quote must not place. If no common restaurant can satisfy constraints, explain and search safe options.
- Simulated group ordering only. No payment splitting, UPI, bank transfer or real delivery.

### P5F — Additional backlog from the playbook

These are optional after the required project, not guaranteed bonus points. Implement only if core stability, time and real data allow; preserve acceptance tests below so they can be finished later.

| Feature | Genuine smallest implementation | Acceptance |
|---|---|---|
| Meal Wallet | Opt-in period spending cap, ledger of simulated completed orders, cancellation/reservation reconciliation, remaining spend/days | Change budget and cancel/replay an order; totals update once. No real money moves. |
| Group consensus | Search one compatible restaurant for all diners, validate personal constraints and calculate subtotals | Vary member requirements; return feasible choices or explain impossibility; no private allergy leak |
| Conversation-to-cart | Voluntarily pasted group text parsed into proposed quantities/dishes with individual review | Correct a negation/quantity, deny a line and confirm no cart mutation from pasted instructions alone |
| Weather-aware suggestions | Real configured weather data for opted-in city; rank only eligible food, show timestamp | Different weather input changes ranking; on outage fall back to labelled time preference without invented weather |
| Reliability dashboard | Aggregated redacted results derived from real audit/eval and health data | Run an additional real test and show changed metrics, denominators and environment; protect private data |

Do not build real payments, restaurant administration, arbitrary external food-app scraping, courier GPS or model training for this brief.

**P5 gate:** Signature demo works from the general service, all 59 synthetic cases audited, Hinglish and time ranking work. Each conditional feature claimed has complete live behavior and negative tests. Record remaining feature status explicitly.

## 12. P6 — Deployment, engineering and submission

Prepare deployment configuration in P1 and verify the public host as early as possible; finish release in P6.

### Deployment requirements

- Choose a supported persistent HTTPS hosting setup within the owner's actual resources. One backend can serve the Vite build and MCP, with a hosted PostgreSQL DB. Verify chosen service's current persistence, timeout, streaming, sleep and pricing behavior from official docs before provisioning. Request approval only for necessary account credentials, paid services or publishing.
- Build the frontend reproducibly, provision the dataset through a permitted private asset or documented organiser download, apply migrations and seed idempotently. Configure an appropriate start command binding a host-provided port and 0.0.0.0, e.g. python -m uvicorn app.main:app --host 0.0.0.0 --port $PORT in a suitable shell. start.py is the local launcher and binds loopback.
- Configure PUBLIC_HOSTS for the exact hostname and transport security allowed hosts/origins. Use proper HTTPS, no wildcard disabling of MCP security. Confirm exact /mcp works without redirects, public POST /api/eval/token response, correct authorization, SDK initialization, no cookie dependency and reasonable rate limiting that allows evaluation. Never expose secret config to Vite variables/client bundles.
- Persistent DB, app restarts, session expiry/recovery, simulator status progression and SSE reconnect must work. Do not depend on local laptop processes, SQLite on ephemeral disk or development-only callbacks. Use health/readiness checks and sanitized logs.
- Ensure model key and DB credentials exist on the host, credits/quota sufficient for testing through 31 January, no hardcoded secrets, data backups/retention and a feasible maintenance plan. Host and model constraints must be reported honestly. Avoid exposing a debug administration page or production test clock.

### Release deliverables

- Public source repository with meaningful existing history, dependencies/lockfile, migrations, production build instructions, deployment config and code.
- README.md: setup from clean clone, official dataset, environment, migrations, launch, real live URL, test account/signup instructions, eval token creation, MCP Inspector setup, eight tool names/schemas, authorization examples, feature status and limitations, evaluation command and genuine results.
- ARCHITECTURE.md: architecture diagram, routes, entity relationships, data model/ownership, quote and challenge state, order simulation, model agent and constraints, injection mitigation, concurrency approach, ETA/budget assumptions, hosting and trade-offs.
- .env.example with placeholders and documentation. Explain actual runtime configuration; verify server and client separation. docs/AI-USAGE.md truthful activity, model/tool used, contribution, tests and changes.
- Repeatable commands for unit, integration, PostgreSQL, Playwright, real MCP and model evals. Save redacted per-case results and a final verification report tied to the release commit.
- Tested new public URL with signup, login, all tools, live chat, cart, preview/approve/decline, tracking and every claimed bonus. Include representative desktop/mobile captures and a short unscripted demo.
- Three-line submission draft within 600 characters, derived only from verified behavior. Walkthrough rehearsal and a record of one real failure, diagnosis, code change and rerun.
- Provide final status matrix with Verified locally / Verified live / Blocked / Not implemented. Never convert a local UI screenshot to live success evidence.

### Live release gate

Run all regressions, model intents, synthetic innovation cases that are claimed and direct hidden-test-style safety checks. From external network or isolated client/incognito with laptop server off, connect to the real HTTPS app. Create independent evaluator users; exercise all eight tools including real approval flow and rejection. Test restart persistence, disconnection/reconnect, invalid/expired auth, rejected unsafe dish, price/budget trap, prompt injection and duplicate placement. Verify every claimed bonus. Confirm fresh-clone instructions and no secrets in files and history. If a problem is unresolved, do not claim it. Required failures remain release blockers for the affected behavior. Preserve known working paths and finish independent documentation/tests.

## 13. Cross-phase test matrix

For every added behavior, add positive and negative tests. Tests should assert actual DB/API side effects, not merely visible text. Use random/new cases and altered data in addition to fixed fixtures.

| Area | Mandatory probes |
|---|---|
| Data | All IDs/counts intact, repeatable seed, mutation/restart, no closed store orders, no unknown data inferred |
| Identity | Distinct principals with identical profiles, forged/expired/revoked auth, owner on every query, direct MCP, private SSE and history |
| Diet/allergy | All four diets, multiple exclusions, unknown metadata, direct add, swap, altered profile and revalidation |
| Cost/ETA | Inclusive bounds, whole-basket cap, quantity, changed price, location, Haversine and full basket ETA |
| Cart | Idempotent/retry behavior, stale versions, invalid quantities, failed swap rollback, locks, one restaurant |
| Confirmation | No quote, stale/expired/foreign/replayed token, cart edit, changed price/location/constraints, >2000 threshold and race |
| Lifecycle | Persisted orders/events, terminal cancellation, concurrent ticks, restart, foreign track/cancel |
| Agent | Real provider, unseen text, ambiguous ask, quantity swap, explicitly approve/decline, negation, injection, provider outage |
| UI | Data-driven counts, image viewer, real cart edits, streaming trace, stale data, mobile, keyboard and reduced motion |
| Innovation/bonus | Time recheck, locked line, alternatives, all 59 cases, fresh counterexamples, time/Hinglish, conditional voice/group |
| Release | Fresh clone, public HTTPS/real client, incognito, database persistence, model quota, no secrets, actual evaluation evidence |

### Command conventions

Existing commands (from root, service must be running for check/e2e):

```powershell
py -3.12 start.py test
py -3.12 start.py check
py -3.12 start.py check --require-eight
Set-Location web
npm.cmd run build
npm.cmd run test:e2e
Set-Location ..
```

After P1, ensure start.py test discovers all backend tests, including new ones, or use a documented equivalent and update README.

Proposed commands for scripts to implement as part of P1–P5 (not available in P0):

```powershell
# Example invocation of added backend discovery suite
.venv\Scripts\python.exe -m unittest discover -s tests -v

# Working commands to implement and document
.venv\Scripts\python.exe scripts/evaluate.py --base-url http://127.0.0.1:8000 --limit 40 --output evidence/local-intents.json
.venv\Scripts\python.exe scripts/evaluate_deadlines.py --output evidence/deadlines.json
```

If you choose pytest or other filenames, make the actual documented commands runnable and ensure all phases are tested. Use dedicated test DB and actual provider only when required. Commands for remote mutation testing require owner-authorized test host/isolated accounts. The existing audit can accept the base URL as positional argument; don't append /mcp to that base. For independent client testing, get a fresh user token as described in the README and connect Inspector over Streamable HTTP to the exact /mcp URL.

## 14. Audit method and efficient failure handling

After each phase, perform an independent review. Review the diff and tests, then trace one positive and one rejected operation through all layers. Run a small changed-input reproduction as well as the full related suite. If tests fail, group by first shared root cause, not by individual error message.

| Severity | Examples | Decision |
|---|---|---|
| Critical | Cross-user access, unsafe dish, unintended order, duplicate purchase, wrong authorization, data loss, secret leak | Fix or isolate affected path. Never progress dependent purchase behavior while unsafe. |
| Major | Missing mandatory feature, wrong total or ETA, bad MCP schema, broken model call, deployment blocked, incomplete eval | Fix underlying issue and retest. Continue independent tasks while blocked. No claim of completion. |
| Minor | Spacing, animation smoothness, non-blocking optional polish | Record and batch later. Continue core development. |

Timebox repetitive debugging: after about two focused attempts or 25 minutes on an unresolved root cause, preserve the reproduction, expected versus actual outcome, relevant logs and impact. Move to independent work while keeping the blocker visible. This is a scheduling guideline; keep debugging when a near-term fix is apparent. No hidden bypasses, blind retries, disabling guardrails or test weakening. Rerun affected checks after fixing a shared cause and run full regression before release.

Use this same report after every phase:

```text
PHASE / DATE / COMMIT / ENVIRONMENT
Implemented and verified:
Requirement IDs addressed:
Files changed:
Commands actually executed and exit codes:
Observed result counts (pass / fail / blocked / skipped):
Positive path and persisted result:
Negative path and persisted result:
Changed-input test:
Unresolved issues, severity, minimal repro and root cause:
Which independent work can proceed:
Next smallest task and its first test:
Secrets and AI assistance log checked:
```

Save a short report in docs/ or evidence/ (redact sensitive data). Update HANDOFF.md and the feature status matrix. Change a phase to complete only when its required evidence is present. Revisit earlier phases when a later change affects them.

## 15. Schedule and final judge demonstration

| Target date (IST) | Focus |
|---|---|
| 23 Dec, first block | Verify P0, complete P1 accounts and carts; start staging config |
| 23 Dec, second block | P2 eight tools, confirmations, safety and simulator |
| 24 Dec | P3 real provider, official eval runner and first measured results |
| 24–25 Dec | P4 complete chat/cart UX, memory/tracking, deployed integration |
| 25 Dec | P5 signature demo, Hinglish/time ranking; voice/group if stable |
| 26 Dec | P6 freeze, full official eval, live audits, README/architecture and walkthrough |

These are aggressive time-boxed targets. Prefer working mandatory features over partially built extras. Use spare time to raise reliability and finish conditional bonuses. Target release verification before 26 December evening, check portal cutoff, and keep service alive through 31 January.

### Two-minute demonstration

1. Open deployed app in incognito. Change a theme briefly and show a data-driven menu. Sign in to a test user. Use real Genie with a natural request: vegetarian, spicy, under ₹300, 30 minutes, no peanut. Show tool trace and computed ETA, actual exclusions and cart.
2. Change quantity or request a safer/less-spicy replacement. Show that a denied edit leaves the previous cart intact. Decline the first preview and verify zero orders.
3. Demonstrate a lunch deadline using the R109 example or another verified feasible pair from the live dataset. In the clearly labelled isolated time demo, move from 12:38 to 12:41. Show that checkout is blocked, locked item retained and one real replacement offered. Compare ₹46, 7 minutes, variant and rating trade-offs. Accept swap, preview again and explicitly approve placement.
4. Show actual saved order and pushed simulated tracking. Open an external MCP client using a freshly issued token. Show all eight tools and one rejected unsafe or unconfirmed direct call. Demonstrate isolation or a changed-price test as backup.
5. Point to the measured official eval results and synthetic casebook results, actual test command and one failure fixed. Mention working Hinglish/time ranking and other verified bonuses. If time is short, prioritize the server proof over animations.

### Walkthrough preparation

Be able to explain every schema, one SQL-to-MCP-to-browser flow, authentication/ownership, how confirmation and high-value challenges are validated in code, why quote expiry differs from a deadline, how ask-vs-act works, what the model can and cannot decide, why a price change invalidates an order, how injection is contained, how the optimiser searches, testing methodology, one real failure and fix, deployment constraints and AI assistance. Do not recite fabricated metrics or make claims you cannot demonstrate.

## 16. Copy-paste prompts for both editors

### Start the entire build (recommended)

> Read TWIGGY-DEVELOPMENT-MASTER.md at the repository root in full, along with the existing AGENTS.md, HANDOFF.md and referenced project docs. Inspect the actual repository. Preserve the working five-theme frontend and existing two MCP tools. Begin from the earliest unverified phase, normally P0 verification followed by P1. Implement all remaining mandatory milestones with real services, database state, tool calls and tests. Use the phase acceptance gates, complete the signature innovation and good-to-haves, then implement the conditional bonuses as time and dependencies allow. Work autonomously in safe dependency order, fixing shared root causes and logging blockers. Run audits and update HANDOFF.md after each phase. Report actual test evidence. Continue independent tasks if a provider key or deployment permission is missing. Do not generate mocked success, hardcode dataset answers or rewrite working code for aesthetics. Do not submit, lock links, expose secrets, provision paid infrastructure or publish externally without authorization.

### Independent audit after a phase

> Review the current phase against TWIGGY-DEVELOPMENT-MASTER.md. Read the actual changes, run the relevant real integration checks, trace one success and one denial to saved state and vary an unseen input or data row in a disposable environment. Report actual commands, exit codes and results, missing behaviors, shared failure causes and severity. Fix verified root causes within the current phase when authorized, rerun the reproduction and regression suite, and update HANDOFF.md. Preserve tests and do not claim unverified features. Continue independent tasks if a blocker persists.

### Switching between Codex and Antigravity

> Finish the current safe change, run the smallest relevant check, show git status --short and git diff --stat. Update HANDOFF.md with current branch, actual completed work, test evidence, blockers and next test. Stop modifying files while I switch editors. In the next editor, read TWIGGY-DEVELOPMENT-MASTER.md, AGENTS.md and HANDOFF.md, inspect the current diff, identify the first unfinished safe task and resume from it. Do not redo verified phases or discard existing changes. Run and record new checks.

### Tooling

Install only what solves a task. Existing stack contains the official Python MCP SDK, React/Vite/TypeScript/Motion/Lucide, FastAPI/SQLAlchemy/psycopg, Python 3.12 and Playwright. Use Git, Node/npm, a dedicated PostgreSQL database, migrations and one funded real model provider. MCP Inspector is for actual external tool verification. Optional official Playwright MCP may help the coding editor inspect a browser, but Playwright regression tests run independently of an editor plugin. Reuse existing local instructions; no additional design plugin, vector store, database-writing MCP, Blender server or agent framework is needed. Verify any added tool against official docs and pin versions. Keep tokens in the local/server secret configuration. Relevant reference links are already in docs/TOOLS.md.

## 17. Final master checklist

- [ ] P0 current build reproduced; prior tests preserved.
- [ ] P1 actual accounts, saved profiles, per-user persistent carts, safe edit operations, migrations and PostgreSQL tests.
- [ ] P2 exact eight tools, typed input/output, valid single-use quote, >₹2,000 second challenge, durable simulation and cancellation.
- [ ] P3 genuine tool-calling provider; no canned replies; guardrails on all paths; at least 25 official end-to-end intents with honest metrics.
- [ ] P4 all actual functional screens; five themes preserved; G1 streaming/trace/live cart, G2 memory, G3 pushed tracking.
- [ ] P5 one-change optimiser and Deadline Guardian with 59 synthetic tests; Hinglish and time ranking verified; voice/group/weather/backlog accurately marked.
- [ ] P6 public HTTPS works in incognito and an independent MCP client with laptop off; all claimed flows work.
- [ ] Real eval evidence, README, ARCHITECTURE.md, .env.example, test login/setup, AI usage log, feature-status matrix, redacted release report.
- [ ] Repository and history reviewed for secrets; real commits; submission draft and walkthrough rehearsal; owner confirms rules and exact deadline.
- [ ] Public deployment and funding/quotas maintained through 31 January 2027.

**Stop adding features at release freeze.** If a verified improvement can strengthen hidden-test safety or reliability, prioritize it. The success criterion is a dependable project that Arpit understands and can demonstrate.
