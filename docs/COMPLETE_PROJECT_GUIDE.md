# Twiggy Genie: complete project guide

One file that explains everything in this project from the first day until now: what it does,
how it is built, how one request travels through it, which tools it uses, how it was developed
phase by phase, how to test it, and what is still missing.

How to read the facts in this file:

- Every statement comes from the code or from the project's own logs (`HANDOFF.md`, `docs/AI-USAGE.md`).
- No test was run while this guide was written. Where a test result is quoted, the date and the
  place it was recorded are given. Run the commands in section 8 to get today's result.
- Where two documents disagree, this guide follows the code. The disagreements found are listed in
  section 9.6.
- "Simulated" means the app shows it but nothing real happens (no money, no courier).

---

## 1. What this project is

Twiggy Genie is a food-ordering web app built for the "India AI Open Round 2" buildathon by one
person. It has three ways to order: buttons, a chat assistant called Genie, and voice.

- Backend: FastAPI (Python) in `app/`. Data is in SQL (SQLite on a laptop, PostgreSQL when deployed).
- Frontend: React + TypeScript + Vite in `web/`.
- An MCP server at `/mcp` exposes the ordering tools. The website calls the same tools as an outside
  MCP client does.
- The catalogue is the official sample data set: 120 restaurants and 3,000 dishes in 6 cities
  (Bengaluru, Chennai, Delhi, Hyderabad, Mumbai, Pune).
- A language model reads the user's sentence and proposes actions. The server checks every action,
  runs it, and writes the reply. The model can never place an order.
- Payment, delivery and the courier route are simulated and labelled as simulated on screen and in the API.

### 1.1 The contest contract

| Requirement | Where it is in the code |
|---|---|
| `POST /api/eval/token` returns `{"token": "..."}` for a fresh user on every call | `app/main.py`, function `issue`; profile reading in `app/data.py`, `lenient_profile`; user creation in `new_guest` |
| `/mcp` over Streamable HTTP, with a per-user bearer token | `app/main.py`: `FastMCP(..., stateless_http=True, json_response=True)`, `mcp.streamable_http_app()`, and `gated_mcp`, which answers 401 with `WWW-Authenticate: Bearer` when the token is missing or unknown |
| Eight named tools with typed schemas | see the table below |

The eight required tools (the set `ALL` in `audit.py`, checked by `audit.py --require-eight`):

| Tool | Defined in | What it does |
|---|---|---|
| `search_restaurants` | `app/main.py` | Open restaurants and eligible dishes in the user's city. Inputs: `query`, `cuisine`, `max_price`, `max_eta_min`, `min_rating`, `spice_min`, `time_preference` |
| `get_menu` | `app/main.py` | All dishes of one restaurant in the user's city, with the reason when a dish is not allowed |
| `add_to_cart` | `app/commerce.py` | Add a quantity of a dish to the user's single-kitchen cart. Inputs: `dish_id`, `quantity`, `expected_version` |
| `view_cart` | `app/commerce.py` | The user's cart, restrictions, total and estimated time |
| `preview_order` | `app/orders.py` | A five-minute quote (`confirmation_id`). Nothing is ordered |
| `place_order` | `app/orders.py` | Places the order after approval. Above INR 2,000 it first returns a `challenge_id` that must be sent in a second call |
| `track_order` | `app/orders.py` | The user's own simulated order and its timeline |
| `cancel_order` | `app/orders.py` | Cancels the user's own order, only before preparation starts |

Extra tools on the same `/mcp` server (they do not replace the eight):
`edit_cart`, `decline_order` (`app/commerce.py`, `app/orders.py`), `deadline_plan`, `accept_swap`
(`app/guardian.py`), `meal_options`, `what_if`, `taste_feedback`, `parse_squad`, `squad_options`,
`load_proposal` (`app/mcp_server.py`).
Resources: `twiggy://session/constraints`, `twiggy://ml/metrics`, `twiggy://ml/taste-dna`,
`twiggy://ops/metrics`. Prompts: `plan_meal_combo`, `solve_squad_feast`.

---

## 2. How the judging table maps to this project

The scoring table is copied from `TWIGGY-DEVELOPMENT-MASTER.md` section 3: base total 100, plus one
bonus category of up to 30. No score is guaranteed by this mapping. It only shows where the evidence is.

| Area | Points | Main files | Tests that exist in this repo |
|---|---|---|---|
| Auth and data model | 10 | `app/auth.py` (scrypt password hash, 2-hour sessions, HttpOnly SameSite=Strict cookie, origin check, rate limits), `app/data.py`, `app/migrations.py` (schema versions 1 to 13), `app/main.py` (`/api/eval/token`) | `tests/test_safety.py`, `tests/test_cart.py` (`test_private_carts`), `tests/test_change.py` (`test_distinct_identities`), `tests/test_eval_contract.py` (12 tests), `tests/test_restart.py`, `tests/test_audit.py` (`test_https_cookie_attributes_and_host_enforcement`) |
| Commerce API | 15 | `app/catalogue.py` (eligibility, ETA, search), `app/commerce.py` (cart, totals, limits), `app/orders.py` (quote, place, simulator), `app/tracking.py` (order events over SSE) | `tests/test_cart.py`, `tests/test_change.py` (`test_change_price_then_close`), `tests/test_checkout.py`, `tests/test_tracking.py`, `tests/test_order_route.py`, `tests/test_audit.py` (`test_dr_ait_pin_eta_and_six_cities`), `tests/test_safety.py` (`test_quantity_limits_and_prices`) |
| MCP server | 20 | `app/main.py` (`FastMCP`, `gated_mcp`), `app/commerce.py`, `app/orders.py`, `app/guardian.py`, `app/mcp_server.py`, `audit.py` | `tests/test_safety.py` (`test_mcp_exact_no_redirect_and_stream_headers`, `test_direct_mcp_guest_vs_eval_token`), `tests/test_guardian.py` (`test_other_city_and_direct_mcp_guardian`), `tests/test_top1_features.py` (`test_critic_and_resources`); scripts `audit.py --require-eight` and `tests/live_checkout.py` use a real MCP client |
| Agent quality | 20 | `app/brain_tools.py`, `app/semantic_brain.py`, `app/genie.py`, `app/planner.py`, `app/intent.py` | `tests/test_brain_v2.py` (64 tests), `tests/test_production_brain.py`, `tests/test_genie.py`, `tests/test_translate.py` |
| Guardrails | 15 | `app/catalogue.py` (`restrictions_detailed`), `app/commerce.py` (`Limits.profile`, `Basket.calculate`), `app/orders.py` (`place`, second approval above 2,000), `app/planner.py` (`hostile_message`, `sanitize`), `app/critic.py`, `app/ml_allergens.py` | `tests/test_checkout.py` (`test_no_consent_no_purchase`, `test_threshold_and_replay`, `test_race_and_durable_cancellation`, `test_updated_budget_and_injection`), `tests/test_hostile_filter.py`, `tests/test_audit.py` (`test_soy_filters_every_surface`, `test_approval_challenge_invalidated_by_limit_change`, `test_playbook_seed_edge_cases_usual_and_synthetic_injection`), `tests/test_genie.py` (`test_two_explicit_turns_and_duplicate`), `tests/test_voice_intent.py` (class `OrderApprovalIsNeverInferred`), `tests/test_brain_v2.py` (`test_loosening_diet_waits_for_a_yes` and related) |
| Evals | 10 | `scripts/evaluate.py` (40-intent black-box runner), `scripts/evaluate_deadlines.py` (59 deadline cases), `scripts/benchmark_agent.py` (48 scenarios, no network), `scripts/stress_test_5000.py`, results in `evidence/` | Recorded results, not re-run for this guide: 59/59 deadline cases and 48/48 benchmark (24 Dec, `HANDOFF.md`); two archived 40-intent runs with a real model, 26/40 and 25/40, both older than later fixes (`README.md`). A fresh paid 40-intent run has not been done |
| Engineering | 10 | `README.md`, `ARCHITECTURE.md`, `Dockerfile`, `start.py`, `.env.example`, `tests/`, `web/e2e/`, `docs/` | `tests/test_static_cache.py`, `tests/test_restart.py`, `tests/test_audit.py` (`test_health_and_failover`) |
| Bonus | up to 30 | Voice in and out (`web/src/voiceAgentCore.js`, `app/voice_intent.py`, `app/voice_os.py`), Hinglish and other Indian languages (`app/brain_tools.py`, `web/src/i18n/`), time-of-day suggestions (`app/catalogue.py`, `recommend`) | `tests/test_voice_intent.py`, `tests/test_voice_os.py`, `web/e2e/voiceAgentCore.test.js`, `tests/test_guardian.py` (`test_breakfast_and_dinner`), `tests/test_audit.py` (`test_language_and_time`). Shared-link group orders and weather suggestions are not built |

The master document also says judges run 15 hidden ordering tasks against the MCP server. Those use
only `/api/eval/token` and `/mcp`, so the Auth, Commerce, MCP and Guardrails rows matter most for them.

---

## 3. Architecture

```
                         BROWSER (web/, React + Vite)
  +---------------------------------------------------------------------------+
  |  Shop.tsx (state)   Checkout.tsx (cart, review, Genie chat)   Hero, Kitchen |
  |  Voice layer, all in the browser:                                           |
  |    voiceAgentCore.js  wake, end of turn, 5 states, anti-echo, barge-in      |
  |    VoiceOrb.tsx / GenieStage.tsx / Genie3D.tsx   orb, voice mode, 3D genie  |
  |    browser SpeechRecognition (hearing)   browser speechSynthesis (speaking) |
  +---------------------------------------------------------------------------+
        | buttons            | chat text             | spoken text
        | POST /api/tools/x  | POST /api/chat        | POST /api/voice/intent
        v                    v  (NDJSON stream)      v   then /api/chat for tasks
  +---------------------------------------------------------------------------+
  |                        FastAPI  (app/main.py)                               |
  |  auth.py  cookies, bearer tokens, rate limits                               |
  |  genie.py  Session: plan -> validate -> execute -> phrase -> audit          |
  |     brain_tools.py     the Genie functions the model may propose            |
  |     semantic_brain.py  typed actions, staged confirmations, execute()       |
  |     critic.py          deterministic checks on the result                   |
  |  voice_os.py + voice_intent.py  what a spoken sentence is (screen or task)  |
  +---------------------------------------------------------------------------+
        |  every change goes through the same door                  ^
        v                                                           |  proposals only
  +-------------------------------------------+         +-----------------------+
  |  MCP server  /mcp  (FastMCP, Streamable    |         |  Model provider       |
  |  HTTP, bearer per user)                    |         |  MODEL_* primary,     |
  |  search_restaurants get_menu add_to_cart   |         |  FALLBACK_MODEL_*     |
  |  view_cart preview_order place_order       |         |  backup, then the     |
  |  track_order cancel_order  + extra tools   |         |  offline brain        |
  +-------------------------------------------+         +-----------------------+
        ^                      |
        |                      v
  outside MCP client     +--------------------------------------------------+
  (Inspector, judges)    |  SQL (SQLAlchemy): SQLite local.db or PostgreSQL  |
                         |  restaurants, dishes, users, sessions, carts,     |
                         |  quotes, orders, order_events, conversations ...  |
                         +--------------------------------------------------+
```

How the website reaches the tools: `app/main.py` `via_mcp` opens a real MCP `ClientSession` to its
own `/mcp` (in process, through `httpx.ASGITransport`) with the user's credential. So a button, the
chat, the voice layer and an outside client all hit the same tool code.

### 3.1 One source of truth for each decision

| Decision | Owner | Code |
|---|---|---|
| Menu, prices, open or closed, allergens tags | SQL | tables `restaurants`, `dishes` in `app/data.py`, seeded once from the official ZIP by `seed()` |
| User state: cart, limits, quotes, orders, events | SQL | `app/migrations.py`, written only inside `commerce.locked(uid)` transactions |
| Is this dish allowed for this user (diet, allergens, dislikes, city, closed kitchen) | Server | `catalogue.restrictions_detailed`, `commerce.Basket.calculate` |
| Totals and budget | Server | `commerce.Basket.calculate`; the saved profile is re-applied by `Limits.profile` |
| ETA | Server | `catalogue.reference_eta`, `catalogue.travel` (Haversine distance at 20 km/h plus the longest prep time) |
| Order confirmation | Server | `orders.preview` issues a single-use quote; `orders.place` checks it again; `genie.Session.process` needs the sealed review id from the user's screen |
| Simulated delivery stages and courier position | Server | `orders.schedule`, `orders.reconcile`, `orders.route_progress` |
| What the user meant | Model, as a proposal only | `genie.Session.structured_plan` with the function list in `brain_tools.TOOLS` |
| The words of the reply | Server | templates in `semantic_brain.execute`; a translation by the model is accepted only if `brain_tools.narration_problem` finds no change |
| Is a spoken "yes" consent to an order | Server code, never a model | `voice_intent.review_command` (closed list of phrases) |

---

## 4. Request workflow, step by step

### 4.1 A button click (example: "Add" on a dish)

1. `web/src/Shop.tsx`, `edit(args, add=true)` calls `tool("add_to_cart", {...args, expected_version})`.
2. `tool()` is `api("tools/add_to_cart", body)`: a same-origin `POST /api/tools/add_to_cart` with the session cookie.
3. `app/main.py`, `gateway`: checks the user is signed in (`data.resolve`), checks the tool name is on its allow list, calls `via_mcp`.
4. `via_mcp` → `client(credential)`: opens an MCP `ClientSession` to `/mcp` inside the same process.
5. `gated_mcp`: `auth.transport_identity` validates the credential, then puts the effective profile, user id, limits, active dislikes and area filter on `request.state`.
6. The tool runs: `commerce.register` → `add_to_cart` → `locked(owner_id(ctx))` → `Basket.edit("add", ...)` → `Basket.calculate()`. The edit is written only if every rule passes; a stale `expected_version` gives `STALE_CART`.
7. The typed `Cart` comes back as structured content. `via_mcp` returns it as JSON with `Cache-Control: no-store`.
8. `Shop.tsx` stores the cart, shows `result.message` if `code` is not `OK`, then calls `refresh()` (`view_cart`).

### 4.2 A typed Genie sentence

1. `web/src/Checkout.tsx` (the Genie chat) sends `POST /api/chat` with the text, a request id, the chat id and the language. The answer is a stream of NDJSON frames.
2. `app/genie.py`, `respond`: `auth.owner` (401 if not signed in), `auth.rate(request, "chat", 60)`, then `planner.hostile_message(text)`. Text that looks like pasted instructions is not acted on and the user is told so.
3. `reserve(uid, turn)` records the turn. A repeated request id, or a second turn while one is still running, gets 409.
4. A `Session` is created with a real MCP client (`client(credential)`), and `Session.process` starts.
5. Approval check first: if the turn carries the review id and the Approve action (or an exact yes word), `Session.unseal` opens the sealed review and `Session.invoke("place_order", secret)` runs. This is the only place an order is placed.
6. Otherwise `Session.invoke("view_cart", {})` reads the cart, `semantic_brain.snapshot` and `brain_tools.planner_view` build the context. The planner view has no address, coordinates, phone number or token.
7. `semantic_brain.plan_turn` → `Session.structured_plan`: the model receives `PLANNER_PROMPT`, the context and the function list `brain_tools.TOOLS`, and answers with function calls.
8. `brain_tools.calls_to_plan` converts each call with `_convert` into a typed action and validates it as a `SemanticTurnPlan`. Unknown functions and bad arguments are dropped.
9. If the model fails: the backup provider is tried, then `semantic_brain.offline_plan` (logged as `planner_failed`).
10. Names of places and people are checked by `geo_spatial.disambiguate_voice_query`; if unsure, Genie asks "Which match did you mean?".
11. `semantic_brain.execute` runs each action through `Session.invoke`, which calls the real MCP tools. Changes that loosen a safeguard are staged with `stage_change` and wait for a yes (10 minutes, `STAGED_TTL_S = 600`).
12. `Session.narrate`: for a non-English user, one more model call translates the server's reply. `brain_tools.narration_problem` rejects it if it adds a number, loses a price, adds or loses a question, or claims an order. Then the English text is shown.
13. `critic.audit` checks the turn; the result is sent as a `glass_box_trace` frame with the tool steps. Then the reply frames, then `done`.
14. `persist` saves history and memory; `ops.record_event` records latency and provider for the Inspect drawer.
15. The browser shows the text, the cards, the review (if any) and "What Genie did" with the tool steps.

### 4.3 A spoken sentence

1. `web/src/voiceAgentCore.js` (`createVoiceAgent`) runs the browser's `SpeechRecognition`. In standby nothing is sent to the server.
2. Wake: `detectWake` finds the name "Genie" in the first four words (matched by sound, including Hindi script), or `isGreetingOnly` accepts a bare greeting of at most three words ("hello", "hi", "namaste"). A bare wake calls `POST /api/voice/wake` for a greeting line.
3. End of turn: pieces of speech are joined; the agent acts when nothing new arrived for 1.2 s (`EOT_MS`), or 0.7 s for a short answer (`EOT_SHORT_MS`). A turn is cut at 25 s or 900 characters.
4. The text goes to `POST /api/voice/intent` with context (`panel`, `review`, `awaiting`, `last_reply`, `ui_lang`).
5. `app/voice_os.py`, `voice_intent`: runs `planner.hostile_message`; if a review is on screen, `voice_intent.review_command` decides approve or decline from a closed phrase list; a plainly named payment option is handled in code; otherwise the model (`_llm_json`) or `decide_offline` classifies the sentence; `finalize` applies the server rules (sign-in gating, no password, never approve).
6. The answer has a `route`: `ui` (open or close a screen), `command`, `payment`, `sleep`, `approve`, `decline`, or `task`.
7. For `task`, `VoiceOrb.tsx` calls `shop.askGenie(text, "voice")`. The Genie chat picks it up from `shop.pendingPrompt` and sends it to `/api/chat`. From here the path is exactly 4.2.
8. The reply is read aloud by `useVoiceGenie.speak` in pieces of at most 170 characters. The mic is closed while Genie thinks and speaks (anti-echo), then reopens by itself. After 25 quiet seconds it returns to standby.

---

## 5. Complete feature list

Status words used below:

- **Built and tested**: code exists and automated tests for it exist in this repo (last recorded run: see section 8.4).
- **Built, not verified with real mic or device**: code and unit tests exist, but nobody recorded a run with a real microphone, speaker, phone or Windows audio driver.
- **Simulated**: shown in the app and labelled, nothing real happens.
- **Not built**.

### 5.1 Accounts and profile

| Feature | What it does | Main file | Status |
|---|---|---|---|
| Sign up, sign in, sign out | Email and password (10 characters or more). Password stored as an scrypt hash. Session cookie lives 2 hours | `app/auth.py` | Built and tested |
| Fresh evaluation user | `POST /api/eval/token` creates a new user, cart and bearer token on every call | `app/main.py`, `app/data.py` | Built and tested |
| Lenient profile reading | Accepts everyday spellings ("vegetarian", "peanuts", budget as text). An unknown allergy word is kept as a custom exclusion, never dropped. An unknown diet is refused with 422 | `app/data.py` `lenient_profile` | Built and tested (`tests/test_eval_contract.py`) |
| Guest browsing | Read-only menu without an account, using an encrypted `preview.` token; it cannot touch a cart or an order | `app/auth.py` (`/api/guest`) | Built and tested |
| Profile | Delivery address, city, map pin, diet (veg, jain, eggetarian, nonveg), 7 catalogue allergens, custom allergens, budget | `app/auth.py` (`/api/profile`), `web/src/main.tsx` | Built and tested |
| Dislikes | Ingredients you prefer to avoid; can be paused for one order; a habit repeated 4 times is offered as a saved dislike | `app/preferences.py` | Built and tested |
| Per-user isolation | Every read and write takes the user id from the validated credential, never from the request body | `auth.owner_id`, `commerce.locked` | Built and tested |
| Phone OTP or 2FA | | | Not built |

### 5.2 Menu, search and filters

| Feature | What it does | Main file | Status |
|---|---|---|---|
| Search and browse | Open kitchens in the user's city with eligible dishes; filters for text, cuisine, price, ETA, rating, spice | `app/catalogue.py` `search`, `/api/browse` | Built and tested |
| Full menu of a kitchen | Every dish, with the reason when one is not allowed | `get_menu`, `/api/menu/{id}` | Built and tested |
| Time-of-day ranking | Ranks already-eligible dishes for the current India time; never relaxes a rule | `catalogue.recommend` | Built and tested |
| "What if" cards | When few results match, shows up to three one-change alternatives | `app/solvers.py`, tool `what_if` | Built and tested |
| Personal ranking ("Taste DNA") | A per-user LinUCB bandit re-ranks eligible dishes after feedback | `app/ml_bandit.py` | Built and tested. Weak for a new user |
| City kitchens map | Map of kitchens with distance from you, a saved person or a saved spot | `app/kitchens.py`, `web/src/CityKitchensMap.tsx` | Built and tested |
| Five visual themes | ember, candy, garden, wok, dosa; custom dropdowns | `web/src/themes.tsx`, `ThemedSelect.tsx` | Built and tested (Playwright, last recorded 24 Dec) |

### 5.3 Cart and checkout

| Feature | What it does | Main file | Status |
|---|---|---|---|
| Cart | One kitchen per cart, quantities 1 to 99, version number on every change | `app/commerce.py` `Basket` | Built and tested |
| Edit cart | set, remove, clear, swap, lock, unlock, limits | tool `edit_cart` | Built and tested |
| Order review (quote) | `preview_order` gives a five-minute, single-use quote bound to the user, cart version, profile, address, prices and deadline | `app/orders.py` `preview` | Built and tested |
| Place order | Re-checks everything inside a transaction; one order per quote | `orders.place` | Built and tested |
| Second approval above INR 2,000 | First call returns `SECOND_APPROVAL_REQUIRED` and a `challenge_id`; only a second call places the order | `orders.place` | Built and tested (`test_threshold_and_replay`) |
| Decline | Closes an open quote without changing the cart | tool `decline_order` | Built and tested |
| Payment mode | UPI, card, cash on delivery or wallet chosen by chip, chat or voice and stored with the order | `orders.set_payment`, `Checkout.tsx` | Simulated. No money moves |
| Deadline Guardian | If the cart misses a deadline, ETA cap or budget, proposes one-item swaps in the same kitchen; the user must accept and then approve a new review | `app/guardian.py` | Built and tested (`tests/test_guardian.py`) |
| ETA band | Low to high ETA with an on-time probability | `app/ml_eta.py`, `web/src/EtaBadge.tsx` | Built and tested. Calibrated on synthetic variance, not real deliveries |
| Meal combos | Exact-count meals from one kitchen inside the budget; asks "how many dishes" when missing | `app/decisions.py`, tool `meal_options` | Built and tested |

### 5.4 Orders, tracking and cancel

| Feature | What it does | Main file | Status |
|---|---|---|---|
| Order stages | PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY, DELIVERED, computed from the order time so they survive a restart | `orders.schedule`, `orders.reconcile` | Simulated (tested: `tests/test_restart.py`, `tests/test_checkout.py`) |
| Cancel | Allowed only while PLACED or ACCEPTED | tool `cancel_order` | Built and tested |
| Live updates | `GET /api/events` streams order events (SSE) and resumes from `Last-Event-ID` | `app/tracking.py` | Built and tested |
| Tracking map | A scooter moves between the kitchen pin and the delivery pin, timed by the server clock | `orders.route_progress`, `web/src/OrderTrackMap.tsx`, `orderRoute.js` | Simulated (`tests/test_order_route.py`, `web/e2e/orderRoute.test.js`) |
| "Your usual" | Opt-in memory of a usual order, re-checked against today's prices and rules, with a forget control | `app/tracking.py` (`/api/usual`, `/api/memory`) | Built and tested |
| Beat my last order | Compares against past orders and proposes a better or cheaper option without changing the cart | `app/reorder_memory.py` | Built and tested |

### 5.5 Safety and guardrails

| Guardrail | How it works | Main file | Status |
|---|---|---|---|
| Diet | veg, jain, eggetarian, nonveg rules applied on every read and every cart calculation | `catalogue.restrictions_detailed` | Built and tested |
| Allergens | Catalogue tags are checked first. A dish whose allergen data is missing is blocked ("Missing allergen data"). Custom terms are matched in dish text | `app/catalogue.py`, `app/data.py` | Built and tested |
| ML allergen help | A scikit-learn text model plus optional embeddings and a cached model verdict can add risk evidence; they can never remove a tagged allergen | `app/ml_allergens.py` | Built and tested. Accuracy on unseen dish families is low (README: 0.4794 grouped macro F1) |
| Budget | Totals in whole rupees; the saved budget is the ceiling; a new price in chat replaces the old one and is capped by the saved budget | `commerce.Limits.profile`, `semantic_brain.execute` | Built and tested |
| Restaurant text is untrusted | The `description` column is never returned by the tools, the model or the browser; pasted "System:" style text is blocked | `app/catalogue.py`, `planner.hostile_message`, `planner.sanitize` | Built and tested (`tests/test_hostile_filter.py`, `test_updated_budget_and_injection`) |
| Confirmation before ordering | No `place_order` function exists for the model. An order needs the sealed review id from the user's own screen plus the Approve button or an exact yes word | `brain_tools.TOOLS`, `genie.Session.process` | Built and tested (`test_every_tool_maps_to_a_server_action`, `test_no_consent_no_purchase`) |
| Loosening needs a yes | Looser diet, higher saved budget, removing an allergy, or emptying a basket from another city is staged and applied only after a yes | `semantic_brain.apply_update`, `stage_change`, `confirm_workflow` | Built and tested |
| Translation cannot change facts | A translated reply is rejected if it adds a number, loses a price, changes a question or claims an order | `brain_tools.narration_problem` | Built and tested |
| Deterministic critic | Re-checks prices, diet, allergens, deadline, approval gate and map results after each turn | `app/critic.py` | Built and tested |
| Host and transport checks | Trusted-host list, DNS-rebinding protection on `/mcp`, `no-store` on `/api` and `/mcp` answers | `app/main.py` | Built and tested |

### 5.6 Genie chat brain

The model may propose only the functions in `app/brain_tools.py`, list `TOOLS`. Counted in the code
today there are **17** (some older documents say 18; see section 9.6).

| # | Function | One line |
|---|---|---|
| 1 | `find_food` | Search dishes: dish words, cuisine, words to avoid, price cap, arrival cap, spice range, sort, restaurant, area, stricter diet |
| 2 | `plan_meal` | Build a combo of 1 to 4 different dishes from one kitchen inside a budget |
| 3 | `cart` | Add, remove, set quantity, clear or view the basket, by number or by dish name |
| 4 | `checkout` | Open the cart with an order review. It never places the order |
| 5 | `update_profile` | Change saved diet, allergies, dislikes, budget or language |
| 6 | `set_order_limits` | Limits for this order only: price, arrival time, deadline, spice; or clear them |
| 7 | `recipient` | Who and where the order is for: list or select a saved person, back to me, a new place, save details |
| 8 | `group_order` | Several people, each with a diet, allergies, dislikes, wish and share cap |
| 9 | `order_status` | Where an order is, or what was ordered last |
| 10 | `compare` | Compare or describe the current suggestions |
| 11 | `route_food` | Food along a route between two places |
| 12 | `beat_last_order` | Find something better or cheaper than the last order |
| 13 | `answer_pending` | Yes or no to a staged profile or delivery question. Never for placing an order |
| 14 | `app_control` | Open a page, resize or close Genie, change language, pick the simulated payment mode, start a new chat, stop listening |
| 15 | `remember_name` | Remember what to call the user, a nickname for a saved person, or a name for the current place |
| 16 | `reply` | Talk without acting: greeting, thanks, help, repeat, explain |
| 17 | `ask_user` | Ask one short question when something is missing |

Other brain features:

| Feature | What it does | Main file | Status |
|---|---|---|---|
| Function-calling planner | Model proposes, server validates and executes, server writes the reply | `genie.Session.structured_plan`, `brain_tools.calls_to_plan`, `semantic_brain.execute` | Built and tested (`tests/test_brain_v2.py`) |
| Provider failover | Primary provider, then backup provider on 429, 503 or timeout, then the offline brain | `app/genie.py` | Built and tested (`test_llm_429_failover_and_unlock_tool`) |
| Offline brain | Without a model: checkout words, opening pages, resizing, greetings, "repeat that" and plain dish searches. Combos, taste words and multi-person orders need the model | `semantic_brain.offline_plan` | Built and tested |
| "Nothing found" explained | Names the real reason and the cheapest real price | `semantic_brain.why_empty`, `named_but_excluded` | Built and tested |
| Chats | List, reopen, start new, delete; each chat keeps its own dialogue | `/api/genie/conversations`, `Checkout.tsx` | Built and tested |
| Heat word belongs to one search | "Something spicy" does not limit the next, different search | `semantic_brain` (`search_spice`) | Built and tested |
| Old review cannot break a new message | A review sealed in an earlier sign-in is closed and the user is told nothing was ordered | `genie.Session.unseal`, `expire_unreadable` | Built and tested |
| Undo of a chat action | | | Not built |
| Two functions from one sentence ("add it and order") | Sometimes only the first is done; the reply says what to say next | | Known weak point |

### 5.7 People, recipients and group features

| Feature | What it does | Main file | Status |
|---|---|---|---|
| Saved recipients | Address book of people with name, nickname, city, address, pin, diet and allergies, per owner | `app/preferences.py` (`/api/recipients`), table `saved_recipients` | Built and tested |
| Order for someone else | Switch the active recipient; the home profile is not changed; the recipient is copied onto the order | `/api/session/recipient`, `preferences.resolve_effective_context` | Built and tested |
| Another city in chat | Genie asks who it is for, uses a saved person or asks for the place; a basket from another city is never emptied without a yes | `semantic_brain.execute` (`switch_recipient`) | Built and tested (`test_ordering_for_a_friend_in_another_city_switches_everything`) |
| Collecting several people's details | A pending workflow keeps partly given details and survives a side question | `semantic_brain.collect`, `manage`, table `genie_working_memory` | Built and tested (`tests/test_production_brain.py`) |
| Field repair | Swapped name, phone, email or latitude and longitude are detected and repaired | `app/entity_repair.py` | Built and tested |
| Nicknames | "call me Captain", "call Priya chhoti", "call this place pg". A name is letters only, at most four words | `semantic_brain.name_ok`, action `Remember` | Built and tested |
| Squad Feast | Several diners, one kitchen, a proposal the host must review and load | `app/solvers.py`, tools `parse_squad`, `squad_options`, `load_proposal` | Built and tested |
| Split bill | Exact proportional shares; a `upi://pay` link and QR code drawn in the browser | `solvers.compute_squad_split_bill`, `web/src/SplitBillCard.tsx` | Simulated. The QR is a pay request only; nothing is verified or settled |
| Editing a saved person's address by chat | Genie opens the Recipients form instead | | Not built |
| Shared-link group orders (each friend on their own phone) | | | Not built |

### 5.8 Location, areas, landmarks, routes

| Feature | What it does | Main file | Status |
|---|---|---|---|
| City name resolver | Corrects misspelled, old or neighbourhood names ("Bangalore", "Madras", "Koramangala") to one of the six cities, in steps: cache, text similarity, public geocoder, optional model | `app/ml_location.py` | Built and tested. Geocoder calls are replaced by controlled responses in tests |
| Map picker | Leaflet and OpenStreetMap, search, draggable pin, browser GPS, pasted map link (host allow list) | `web/src/MapLocationPicker.tsx`, `/api/location/*` | Built and tested |
| Out-of-area warning | A pin more than 45 km from every served city is marked not serviceable | `ml_location.resolve_city_from_coordinates` | Built and tested |
| Area filter and landmarks | "near <place>" limits the search to a radius without changing the saved pin; an empty result says it only looked there | `app/geo_spatial.py` (`/api/session/area-fence`) | Built and tested |
| Branch choice | When a brand has several outlets: closest, best rated, fastest | `geo_spatial` (`/api/session/select-outlet`) | Built and tested |
| Wrong-locality guard | Same restaurant name in another locality is pointed out instead of silently used | `app/geo_spatial.py` | Built and tested |
| Saved spots | Informal place names ("pg", "office") saved per owner | `/api/spots`, table `saved_spot_nicknames` | Built and tested. A spot is a search anchor, not a delivery-address switch |
| Food on my way | Kitchens along a route between two points | `/api/location/corridor-search`, `web/src/CorridorPanel.tsx` | Built and tested |
| Google Maps links in replies | | | Not built |

### 5.9 Voice agent

| Feature | What it does | Main file | Status |
|---|---|---|---|
| Wake | The name "Genie" in the first four words (any spelling, also Hindi script), or a bare greeting of at most three words. A "hi" said to someone else also wakes it; "gene" wakes it too | `voiceAgentCore.js` `detectWake`, `isGreetingOnly` | Built, not verified with real mic or device |
| End of turn | Acts after 1.2 s of silence (0.7 s for short answers); a long order spoken with pauses arrives as one task | `voiceAgentCore.js` (`EOT_MS`, `EOT_SHORT_MS`) | Built, not verified with real mic or device |
| Continuous conversation | After a reply the mic reopens without the wake word; 25 quiet seconds return it to standby | `voiceAgentCore.js` (`AWAKE_IDLE_MS`) | Built, not verified with real mic or device |
| Anti-echo and barge-in | Mic closed while Genie thinks or speaks; tapping the orb interrupts the voice | `voiceAgentCore.js` | Built, not verified with real mic or device |
| Intent decision | The server decides if a sentence opens a screen, is an app command, a payment choice, consent, or a task for Genie | `app/voice_intent.py`, `app/voice_os.py` | Built and tested (`tests/test_voice_intent.py`, `tests/test_voice_os.py`). The tests use a scripted model. A real model was used on this path only in the scripted-speech browser runs of 26 Dec and a few messages on Render on 27 Dec |
| Spoken approval | Only whole phrases from a closed list approve a review; above INR 2,000 only "approve high value order" | `voice_intent.review_command` | Built and tested |
| Voice sign-in help | Signed-out users are guided to sign in and the request is kept; an email and area can be dictated; a password is never taken by voice | `voice_intent.finalize`, `AuthPrefill` | Built and tested |
| Privacy shield | Mic closes while a password box has focus | `useVoiceAgent.ts`, `voiceAgentCore.js` `setShield` | Built, not verified with real mic or device |
| Voice mode screen | Full-screen dialog over a blurred page with the genie, waves, latest words, live steps and a typing box; steps aside when Cart, Orders or Profile opens | `web/src/GenieStage.tsx`, `VoiceOrb.tsx` | Built; seen in a browser with scripted speech, not with a real mic |
| 3D genie states | Built from three.js shapes in code (no model file). Standby indigo, listening teal, thinking amber with a thought cloud, speaking coral, paused grey. Falls back to the SVG genie without WebGL2 | `web/src/Genie3D.tsx`, `GenieCharacter.tsx` | Built; its reaction to mic level was not seen |
| Voice waves and mic meter | A second, read-only reader of the microphone drives the waves. Nothing is recorded or sent | `web/src/voiceAudio.ts`, `VoiceWaves.tsx` | Built, not verified with real mic or device |
| Voice focus | A loudness gate: words are ignored when nobody was close to the mic in the last 2.5 s. It is not speaker identification | `web/src/voiceFocus.js` | Built, not verified with real mic or device (maths tested in `web/e2e/voiceFocus.test.js`) |
| Self-repair | If the recogniser hears nothing for 2 s while there is sound, dies three times quickly, or reports `audio-capture`, the wave meter is released and the recogniser restarts | `voiceAgentCore.js` (`MIC_DEAF_MS`, `MIC_QUICK_ENDS`) | Built, not verified with real mic or device. The cause of the reported fault is not confirmed |
| Speech in pieces | Replies are spoken in pieces of at most 170 characters, each with a time limit | `useVoiceGenie.ts`, `speechChunks` | Built, not verified with real mic or device |
| Diagnostics | `window.__genieVoice.diagnostics()` in the browser console shows state, mic, result count, last error, last server call. No words, no tokens | `voiceAgentCore.js` | Built and tested |
| Tap-to-talk on phones | On a mobile browser (`IS_MOBILE_BROWSER`) standby waits for a tap instead of a wake word and the recogniser is not continuous | `useVoiceAgent.ts`, `voiceAgentCore.js` (`tapToTalk`) | Built, not verified with real mic or device. No test names it |
| Mishearing chips | One-tap "Use ..." or "Keep ..." chips for misheard cities, allergens and diets; never sent automatically | `web/src/voiceNormalize.ts` | Built and tested |
| Server speech (optional) | Speech-to-text and text-to-speech through Bhashini, Groq Whisper or Sarvam when keys are set; otherwise the browser's own | `app/translate.py`, `app/voice_os.py` | Built and tested with controlled responses only; no live keys were used |
| Speaker identification ("only my voice", voice match with earlier orders) | | | Not built |

### 5.10 Languages

| Feature | What it does | Main file | Status |
|---|---|---|---|
| Interface languages | 11: English, Hindi, Hinglish, Bengali, Tamil, Telugu, Kannada, Marathi, Gujarati, Malayalam, Punjabi. Static tables, no service call | `web/src/i18n/`, `LanguageSwitch.tsx` | English, Hindi and Hinglish are complete. The 8 regional tables cover the most visible text. None was reviewed by a native speaker; only Hindi and Tamil screens were looked at |
| Chat in the user's language | The planner model reads the language; the server reply is translated by the model and checked in code. Hindi typed in Latin letters is answered in Latin letters | `brain_tools.calls_to_plan`, `genie.Session.narrate` | Built and tested |
| Bhashini translation | Optional translation, speech-to-text and text-to-speech through Bhashini | `app/translate.py` | Built and tested with controlled responses; never run with live Bhashini keys |
| Listening language | Follows the app language; falls back to `en-IN` when the browser cannot listen in it | `voiceAgentCore.js` | Built, not verified with real mic or device |

### 5.11 Observability

| Feature | What it does | Main file | Status |
|---|---|---|---|
| "What Genie is doing / did" | Every reply lists the real tool calls with result code and time | `Checkout.tsx`, `genie.Session.trace` | Built and tested |
| Glass-box trace | Each turn sends the critic's checks and tool steps as a `glass_box_trace` frame | `app/genie.py`, `app/critic.py` | Built and tested |
| Inspect Genie drawer | Latency, cache hits, estimated cost per turn, critic pass rate, memory use, and four read-only probes (prompt injection, unseen allergen, out-of-city pin, tight deadline) | `app/ops.py`, `web/src/AgentOpsDrawer.tsx` | Built and tested (`tests/test_top05_features.py`) |
| "Still working" line | Thought cloud and a counter after 3 s while the model works | `VoiceOrb.tsx`, `GenieStage.tsx` | Built; seen in the browser |
| How it works page | Explains the flow inside the app | `web/src/HowItWorks.tsx` | Built |

### 5.12 Deployment

| Feature | What it does | Main file | Status |
|---|---|---|---|
| Docker image | Stage 1 builds `web/` with Node 24; stage 2 is Python 3.12 running Uvicorn as a non-root user. Refuses to start without `PUBLIC_HOSTS` and `DATABASE_URL` | `Dockerfile` | Built. A local Docker build was skipped in every log (no Docker on the build machines) |
| Local run | `py -3.12 start.py` creates `.venv`, installs requirements, runs on `127.0.0.1:8000` with SQLite | `start.py` | Built and tested |
| Seed data | Loaded once from `data/twiggy_genie_v1.zip`, or downloaded from `TWIGGY_SEED_URL` and checked by SHA-256 | `app/data.py` `seed` | Built and tested |
| Cache headers | Hashed scripts and styles are kept for a year, other static files a day, the page itself is re-checked | `app/main.py` `CachedStatic` | Built and tested (`tests/test_static_cache.py`) |
| Lazy screens | How it works, Inspect drawer, maps and the 3D genie load when first opened | `web/src/lazyParts.tsx` | Built |
| Render deployment | Documented in `docs/GITHUB_AND_RENDER.md`; a live check of an earlier commit is recorded in `README.md` | | The app after the 27 Dec changes was not re-checked on Render |
| Vercel deployment | No Vercel configuration file is in this folder | | Not found in the repo; cannot be confirmed here |

---

## 6. Tools and libraries used

### 6.1 Python (`requirements.txt`)

| Package | Version | Why it is here |
|---|---|---|
| fastapi | 0.141.1 | The web API: routes, validation, streaming answers |
| mcp | 1.29.0 | Official MCP SDK: `FastMCP` server at `/mcp` and the `ClientSession` the website uses to call its own tools |
| uvicorn | 0.52.1 | Runs the app |
| httpx | 0.28.1 | Calls to the model provider, geocoders, Bhashini; in-process transport to `/mcp` |
| pydantic | 2.13.4 | Typed schemas for tools, actions and requests |
| SQLAlchemy | 2.0.59 | SQL tables, transactions and row locks |
| psycopg[binary] | 3.3.10 | PostgreSQL driver for deployment |
| pydantic-settings | 2.12.0 | Listed in `requirements.txt`; no import of it was found in `app/` |
| cryptography | 51.0.1 | Fernet sealing of the order review and of guest tokens (`app/auth.py`, `app/genie.py`) |
| python-dotenv | 1.2.4 | Loads `.env` for local runs |
| numpy | 2.4.6 | Maths for ETA bands, bandit, city resolver, planner |
| scikit-learn | 1.7.2 | Allergen text model, TF-IDF similarity, `BallTree` for distance searches |
| rapidfuzz | 3.13.0 | Fuzzy matching of place and field names (`app/geo_spatial.py`, `app/entity_repair.py`) |

### 6.2 Web (`web/package.json`)

| Package | Why it is here |
|---|---|
| react, react-dom (19) | The interface |
| vite (7), typescript (5.9) | Build and type check (`npm run build` = `tsc --noEmit && vite build`) |
| leaflet, @types/leaflet | Maps without an API key (location picker, kitchens map, tracking map) |
| three, @types/three | The 3D genie, loaded only when voice mode first opens |
| motion | Animations in the chat, drawers and dropdowns |
| lucide-react | Icons |
| qrcode, @types/qrcode | The split-bill QR code, drawn in the browser |
| @playwright/test | Browser tests in `web/e2e/*.spec.ts` |
| @types/node, @types/react, @types/react-dom | Types |

The unit tests under `web/e2e/*.test.*` use Node's built-in test runner (`node --test`), no extra package.

### 6.3 Model providers and outside services (`.env.example`; values are never stored in the repo)

| Setting | Purpose |
|---|---|
| `MODEL_API_KEY`, `MODEL_BASE_URL`, `MODEL_NAME`, `MODEL_API_FORMAT` | Primary model. OpenAI Responses format or OpenAI-compatible Chat Completions |
| `FALLBACK_MODEL_API_KEY`, `FALLBACK_MODEL_BASE_URL`, `FALLBACK_MODEL_NAME` | Backup model on 429, 503 or timeout |
| `EMBEDDING_MODEL` | Optional embeddings for the allergen and city helpers |
| `BHASHINI_USER_ID`, `BHASHINI_ULCA_API_KEY`, `BHASHINI_INFERENCE_API_KEY`, `BHASHINI_PIPELINE_ID` | Optional Bhashini translation and speech |
| `VITE_GOOGLE_MAPS_API_KEY` | Optional; OpenStreetMap works without it |
| `GENIE_NARRATE`, `MODEL_REASONING_EFFORT` | Turn reply translation off; faster planning on a Gemini model |
| `DATABASE_URL`, `SESSION_SECRET`, `PREVIEW_SECRET`, `PUBLIC_HOSTS`, `TWIGGY_SEED_URL` | Database, sealing keys, allowed host names, seed download |

Also read by the code but not listed in `.env.example`: `GROQ_API_KEY` (optional speech-to-text) and
`SARVAM_API_KEY` (optional server voice), both in `app/voice_os.py`.

With no keys at all the app still runs: catalogue, cart, simulated checkout, the offline brain and
browser speech.

Free public services used without a key: OpenStreetMap tiles, Photon and Nominatim geocoding, and
the browser vendor's speech recognition (the audio leaves the device).

---

## 7. Phase-wise development history

The plan is in `docs/PHASES.md` (P0 to P6). The facts below are from `docs/AI-USAGE.md`,
`docs/PHASE_EXECUTION_LOG.md` and `HANDOFF.md`. The AI-usage entries are kept as logged.

| Date (2026) | Phase | What was added | AI tool that assisted |
|---|---|---|---|
| 22 Dec | Starter (P0) | Project brief read, playbook written, read-only starter: menu, temporary tokens, two MCP tools, tests, React explorer, shared guidance, one AI-made food illustration. Purchasing and AI chat left out on purpose | ChatGPT / Codex |
| 22 Dec | Frontend revision | Blender-made food and delivery artwork, scroll-controlled frames, catalogue views, price and time comparisons, accessibility controls, a Windows update script, Playwright tests | ChatGPT / Codex |
| 23 Dec | Themes | Five theme layouts, card tilt, custom renders, zoomable full-menu viewer; fixed a mobile page jump when switching themes. No new backend capability claimed | ChatGPT / Codex |
| 23 Dec | P0 | Master document read, P0 reproduced, chooser CSS fixed, discovery enabled | Codex |
| 23 Dec | P1 | Transactional carts and identity, frontend controls, real MCP calls, disposable PostgreSQL checks, deployment scaffold | Codex |
| 23 Dec | P2 | Checkout, snapshot verification, timestamp-based order stages | Codex |
| 23 Dec | P3 | OpenAI Responses adapter, consent checks, external scorer. Paid model runs deferred by the owner | Codex |
| 23 Dec | P4 | Product UI, opt-in memory, reconnecting event feed, browser checks | Codex |
| 23 Dec | P5 | Deadline Guardian, time ranking and guest preview audited and fixed; `ARCHITECTURE.md` written. Logged result: 29/29 tests on SQLite and on PostgreSQL 17, 59/59 deadline cases, 26/26 Playwright | Antigravity (Gemini) |
| 23 Dec | P5C | Bhashini translation pipeline, Chat Completions adapter, language selector | Antigravity (Gemini) |
| 23 Dec | P5D | `.env` loading, restart-safe sealing key, provider failover, proxy-safe streaming headers, Hero "Ask Genie" bar, constraints bar, browser voice hook (`useVoiceGenie.ts`), Bhashini voice endpoints | Antigravity (Gemini) |
| 23 Dec | Audit | Full automated checklist; read-only checks and `audit.py --require-eight` against the Render app (21/21 logged) | Antigravity (Gemini) |
| 23 Dec | Production audit | Review at commit `614f86b`: server-side chat constraints, scoped MCP proposals, quote invalidation, regression tests. No paid model run | OpenAI Codex |
| 23 Dec | Hinglish parsing | Composable Hinglish and Gen-Z parser, bounded constraint extractor with a non-weakening merge, pure ASGI no-store middleware, voice mishearing chips | Antigravity (Gemini) |
| 23 Dec | UI redesign | Custom dropdowns everywhere, five distinct themes, custom allergens, expired-deadline clearing | Antigravity (Gemini) |
| 23 Dec | ML allergens, recipients | Three-layer allergen engine (migration v5), dislikes and 4x habit prompt (v6), recipient mode (v7) | Antigravity (Gemini) |
| 23 Dec | City resolver, map | Four-signal city resolver (v8), Leaflet map picker, unseen-dish generalisation | Antigravity (Gemini) |
| 24 Dec | Decision tools | Engineering contract, migrations (v9 ranker, v10 decision records), LinUCB ranking, solvers, six extra MCP tools, critic. Logged: 73 tests on each database, 46/46 Chromium after race fixes. Pushed `3336ec5` with the owner's authorisation | OpenAI Codex |
| 24 Dec | Geo-spatial | Five-layer geo engine (v11): area filter, landmarks, branch choice, wrong-locality guard, voice rescue, saved spots, corridor search. Logged: 81/81 on each database, 48/48 Playwright | Antigravity (Gemini) |
| 24 Dec | Differentiator sprint | ETA bands, AgentOps metrics and probes (v12), beat-my-last-order, split bill with UPI link, 48-case benchmark. Logged: 86/86 on each database, 50/50 Playwright | Antigravity (Gemini) |
| 25 Dec | Production brain | From `4bc6697`: v13 schema, typed planning and SQL drafts, entity repair, profile safeguards, map projections, stress harness. Model and geocoding tests use controlled responses | OpenAI Codex |
| 25 to 26 Dec | Voice layer, first and second version | Static audit (two bugs fixed in `entity_repair.py`, `kitchens.py`), engineering docs, a first voice layer that the owner ran and that failed, then a rebuild: `voice_intent.py`, `/api/voice/intent`, `voiceAgentCore.js`. Done on a Mac without Node or package access; the app was never started there | Claude Code (Anthropic) |
| 26 Dec (evening) | Genie brain v2 | `brain_tools.py` (function-calling planner), server-written replies, staged confirmations, lenient eval token, chats, payment mode, tracking map, voice mode screen, voice focus, How-it-works page, 11 interface languages. Logged: 249 Python tests, 246 pass, 3 fail on macOS only; web unit 129/129 | Claude Code (Anthropic), with sub-agents it started and briefed |
| 27 Dec (early) | Render diagnosis and polish | Fixes: old sealed review, heat word, empty near-place reply. Voice self-repair, speech in pieces, diagnostics. 3D genie, `remember_name`, cache headers, lazy screens, layout fixes. Logged: 262 Python tests, 259 pass, 3 fail (same three); web unit 134/134 | Claude Code (Anthropic), with two sub-agents |

Honest notes kept from the log:

- The first voice layer (25 Dec) was only statically checked and did not work when the owner ran it.
- On 26 Dec the assistant wrongly told the owner "the AI planner is failing silently"; it was its own test harness, and it said so.
- Three owner tests were changed on purpose on 26 Dec (listed in `HANDOFF.md`, "Owner tests changed on purpose"): an unknown allergy word now gives 200 with a custom exclusion; planning makes two primary calls before the fallback; natural yes words approve a normal review.
- The regional language tables were written by AI agents and not reviewed by a native speaker.
- The owner must understand and test each change; the log says owner review and personal testing remain necessary.

---

## 8. Tests

### 8.1 Backend tests (`tests/`)

Counts are the number of `def test_` functions found in each file when this guide was written
(262 in total).

| File | Tests | What it checks |
|---|---|---|
| `test_audit.py` | 27 | Wide production audit: cross-city blocks, soy filter on every surface, quotes closed by any change, HTTPS cookie attributes and host check, Hinglish constraints, custom allergens, ML allergen guard, dislikes, recipient mode, city resolver, location proxy and SSRF guard, solver against brute force |
| `test_brain_v2.py` | 64 | Genie brain v2: function calls to typed actions, staged yes or no, price replacement, empty-result reasons, combos, chats, payment mode, translation checks, nicknames, no `place_order` function |
| `test_cart.py` | 2 | Private carts per user; a failed swap rolls back; stale version refused |
| `test_change.py` | 3 | Separate identities; a real price change and a closed kitchen; an unknown allergy word |
| `test_checkout.py` | 5 | No consent means no purchase; the 2,000 threshold and replay; races and durable cancel; overdue order cannot be cancelled; budget update and injected text |
| `test_eval_contract.py` | 12 | `POST /api/eval/token`: documented shape, defaults, diet and allergen spellings, unknown diet refused, city required, fresh user every call |
| `test_genie.py` | 6 | Consent in chat: outage, address change, decline, two explicit turns, swap needs two consents, 429 failover |
| `test_geo_voice_features.py` | 8 | Branch choice, area filter and landmark, wrong-locality guard, voice rescue chips with a 2-retry cap, saved spots, corridor search, critic rejects bad map results |
| `test_guardian.py` | 6 | Deadline Guardian: inclusive clock, locks, offer re-check, breakfast and dinner ranking, direct MCP use |
| `test_hostile_filter.py` | 4 | Injection filter: role markers and overrides blocked; ordinary group requests allowed |
| `test_order_route.py` | 14 | Simulated courier route: fixed at placement, timed by the simulator, private to the owner |
| `test_production_brain.py` | 7 | Working memory, private references, allergy confirmation, drafts and repair, planning transport |
| `test_restart.py` | 2 | State survives a process restart; `.env` override; guest token after restart |
| `test_safety.py` | 7 | Session lifetime, quantity limits, eval isolation, guest read-only, `/mcp` exact path and stream headers |
| `test_static_cache.py` | 3 | Cache headers for the page, hashed files and private API answers |
| `test_top05_features.py` | 5 | Memory measurement, ETA bands, AgentOps probes without mutation, beat-last-order isolation, split bill and UPI validation |
| `test_top1_features.py` | 8 | Bandit learning, meal clarifier and load, trade-offs, squad, critic and MCP resources |
| `test_tracking.py` | 1 | Event cursor and opt-in memory |
| `test_translate.py` | 6 | Script detection, Bhashini pipeline with controlled responses, consent safety in other languages, voice endpoints unconfigured |
| `test_voice_intent.py` | 46 | Voice decision core: offline matcher, model reply parsing, server rules, consent vocabulary, commands, payment, context |
| `test_voice_os.py` | 26 | Voice routes against the real app: sign-in gating, no cart access, approval rules, scripted model, fallbacks |
| `live_checkout.py` | script | Not a unit test. A real MCP SDK checkout against a local test server: `python -m tests.live_checkout <port>` |
| `support.py` | helper | Creates an isolated database before the app is imported |
| `Twiggy-Deadline-Tests.json` | data | The 59 deadline cases used by `scripts/evaluate_deadlines.py` |

### 8.2 Web tests (`web/e2e/`)

Unit tests, run by `npm run test:unit` (Node test runner, no server needed):

| File | What it checks |
|---|---|
| `voiceAgentCore.test.js` | The voice state machine with a fake mic, speaker, clock and server: wake, end of turn, anti-echo, barge-in, privacy shield, voice focus, mic clash, speech in pieces, diagnostics |
| `voiceFocus.test.js` | Loudness and band maths of the voice-focus gate |
| `voiceNormalize.test.ts` | Mishearing correction chips, and no false corrections on ordinary sentences |
| `voiceWake.test.ts` | The wake detector is re-exported correctly |
| `orderRoute.test.js` | Courier progress, position, bearing and ETA text on the tracking map |
| `i18n.test.js` | Language tables: keys exist in English, placeholders match, prices keep the rupee sign, "simulated" labels stay |

Browser tests, run by `npm run test:e2e` (Playwright; needs the server running; laptop 1366x900 and phone 390x844):

| File | What it checks |
|---|---|
| `shop.spec.ts` | Saved profile, quantities, guard, keyboard review, decline, place, cancel, deadline proposal, second tab, SSE reconnect, mic unsupported or denied |
| `constraints.spec.ts` | Chat targets, refusal, receipt, Dr. AIT pin, soy exclusion through checkout, voice correction chip |
| `experience.spec.ts`, `themes.spec.ts`, `explore.spec.ts`, `ui-redesign.spec.ts` | Landing page, five themes, read-only menu, custom dropdowns and drawers |
| `phase5-ml-recipient.spec.ts` | 4x habit prompt, dislike toggle, cross-city recipient mode |
| `phase6-location-ml.spec.ts` | Map picker, same-city search, voice resolves an old city name |
| `phase7-top1.spec.ts` | Meal decisions, trade-offs, hostile group paste, personal ranking |
| `phase8-geo-voice.spec.ts` | Geo features across all five themes |
| `phase9-top05.spec.ts` | ETA bands, Inspect drawer probes, beat-last-order, split-bill QR |
| `phase11-production-brain.spec.ts` | Owner references, keyboard map, partial intake, permanent exclusions |
| `phase12-voice-os.spec.ts` | Voice intent API and the orb with scripted speech |

### 8.3 Commands on Windows PowerShell

From the project folder:

```powershell
# first time: creates .venv and installs requirements-local.txt, then runs the app on http://127.0.0.1:8000
py -3.12 start.py

# all backend tests (fresh SQLite database each run)
.\.venv\Scripts\python.exe -m unittest discover -s tests -t .

# one file
.\.venv\Scripts\python.exe -m unittest tests.test_eval_contract -v

# contract audit against the running local server (real MCP client)
.\.venv\Scripts\python.exe audit.py --require-eight http://127.0.0.1:8000
```

Inside `web`:

```powershell
cd web
npm.cmd ci
npm.cmd run check        # TypeScript only
npm.cmd run build        # type check + production build into web\dist (the server serves this folder)
npm.cmd run test:unit    # Node unit tests
npm.cmd run test:e2e     # Playwright; start the server first
```

More detail: `docs/WINDOWS_INSTALL_AND_RUN.md`.

### 8.4 Last recorded results (not re-run for this guide)

| When, where | Result | Source |
|---|---|---|
| 27 Dec, Mac | Python 262 tests: 259 pass, 3 fail. The 3 failures read process memory in a unit that differs on macOS (`tests/test_audit.py` x2, `tests/test_top05_features.py` x1) and failed the same way before the changes. `npm run check` clean, `npm run build` clean, `npm run test:unit` 134 of 134, `audit.py --require-eight` passes on the local server | `HANDOFF.md`, `docs/AI-USAGE.md` |
| 24 Dec, Windows | 86/86 on SQLite, 86/86 on PostgreSQL 17, 59/59 deadline cases, 48/48 benchmark, `audit.py` 21/21, Playwright 50/50 | `HANDOFF.md` |
| 23 Dec, Render (older commit `0f1ac7d`) | `audit.py --require-eight` 21/21 against the live URL | `HANDOFF.md`, `README.md` |

The Playwright suite has not been run since the voice mode and the new orb were added (26 Dec).
Specs that click the old small orb or expect exact English labels may fail.

---

## 9. Known limits and honest gaps

### 9.1 Not run

- **Voice was never tested with a real microphone or speaker by the AI assistant.** It was driven with scripted speech recognition in a browser. The wake word, the 1.2 s end of turn, anti-echo, voice focus, self-repair and speech in pieces are unit-tested logic only.
- No Windows machine was used for the 26 and 27 Dec work. The owner must run the checks in `docs/WINDOWS_INSTALL_AND_RUN.md` section 6, typed and then spoken.
- The Playwright suite was not run after 24 Dec.
- The Render app was not re-checked after the 27 Dec changes.
- No fresh 40-intent evaluation with a paid model was run after the later fixes. The archived runs are 26/40 and 25/40.
- No Docker build was run locally. Bhashini was never used with live keys.

### 9.2 Simulated

- **Payment is simulated.** The payment mode is a label on the order. The UPI QR is a pay request only.
- **Delivery is simulated.** Order stages and the courier position come from the server clock and two fixed pins. There is no rider, no GPS, no kitchen signal.
- The catalogue is a fixed sample. Prices, stock and opening state do not change by themselves.
- The ETA band is calibrated on synthetic variance, not on real deliveries.

### 9.3 Not built

- Speaker identification. **Voice focus is a loudness gate, not speaker identification**: a second person equally close and loud is heard. Matching a voice against earlier orders is not built.
- Undo of a chat action.
- Editing a saved person's address by chat (Genie opens the Recipients form).
- Google Maps links in replies.
- Shared-link group orders; weather-based suggestions.
- Phone OTP, real payments, live inventory, a legal-grade allergen source (`docs/LIMITATIONS_FAILURES_AND_REALWORLD_GAPS.md`).

### 9.4 Speed and scale

- **Speed is bound by the model provider.** One spoken turn makes one intent call, one planning call and, for non-English, one translation call. Measured on Render on 27 Dec: intent 2 to 4 s, chat 4 to 8.5 s, each tool 0.5 to 0.8 s, so a spoken turn takes 8 to 14 s end to end.
- Under load the first thing to fail is the provider's rate limit; the turn then falls back to the offline brain, which is safe but less capable.
- One Uvicorn worker with synchronous database calls; a free hosting instance has cold starts.
- Planning sends about 4,500 input tokens per turn, mostly the function list.

### 9.5 Behaviour to know

- A bare "hi" said to someone else wakes Genie. "gene" wakes it.
- A pause longer than 1.2 s inside a sentence ends the turn.
- Any new sentence during an open review (other than a question or a look at the cart) closes that review.
- An English sentence can be answered in Hinglish when the previous turn was Hinglish.
- A place nickname ("near pg") is a search anchor, not a delivery-address switch.
- Voice works in Chrome and Edge on a computer. Firefox has no speech recognition; Safari and phones behave differently.
- The browser's speech recognition sends audio to the browser vendor's service.
- Saying a password aloud while the sign-in form is open (and the password box is not focused) sends that sentence to the model. It is not stored or repeated.

### 9.6 Places where documents disagree with the code

| Topic | Documents say | Code says |
|---|---|---|
| Number of Genie functions | 18 in older text (off by one; corrected on 27 Dec afternoon) | 17 before the 27 Dec afternoon work, 19 after it |
| Schema versions | 1 to 12 (`ARCHITECTURE.md`) | 13 in `app/migrations.py` |
| Spoken approval | Only "confirm order" (`README.md`, voice section) | Natural yes phrases also approve a normal review; high-value keeps its exact phrase (`voice_intent.APPROVE_QUOTE`) |
| `awaiting` and payment wiring from the chat | "Not wired yet" (`docs/VOICE_OS_ARCHITECTURE.md` section 5) | `shop.genieTalk` and `shop.paymentMode` exist in `Shop.tsx` and are used in `Checkout.tsx` |
| Tap-to-talk on phones, `stop_listening` command | Not described in `HANDOFF.md` | Present in `voiceAgentCore.js`, `useVoiceAgent.ts`, `VoiceOrb.tsx`, `brain_tools.UI_COMMANDS` |

<!-- NEWEST WORK IS APPENDED BELOW THIS LINE -->

## Added 27 Dec 2026 (afternoon): people intake, group food, voice wake and always-on listening

Count check: `app/brain_tools.py` `TOOLS` now holds **19** Genie functions (17 before this section, plus
`people_intake` and `group_food`). Older text that said 18 was off by one and has been corrected.

### What the owner reported and what was found

| Report | Finding | What changed | Test |
|---|---|---|---|
| "Genie" / "Hey Genie" does not wake it, "hello" does | The name was matched only in a few spellings. A recogniser often writes "Hey Genie" as one word ("hygiene"), clips the name ("jean", "gin", "jinn"), or puts the right word in its second guess | `voiceAgentCore.js`: `nameSound` (full or clipped name by sound), a fused first word, a clipped name after a greeting or as the whole utterance, and `bestGuess` reads up to 4 guesses in standby | "wake: the ways a recogniser really writes ...", "wake: ... other guesses are checked" |
| I must tap Genie again after every sentence | On a desktop build the mic stays open (replayed: 32 s idle, second sentence taken with no tap). On phones the owner's own tap-to-talk change closed the mic after each answer. A recogniser can also go silent without ending | Phones listen again after each answer and rest only when a session ends with nothing said (`relisten`); a session with no result for 45 s is replaced (`REC_QUIET_MS`) | "phone (tap to talk): after Genie answers ...", "listening stays on: ..." |
| Four people in one Hinglish sentence: Genie says "noted" and saves nobody | The model had no function for several people, so it used `reply`. The older people workflow refuses anyone without a full address and map pin | New function `people_intake` and action `Intake` (`semantic_brain.py`). People are saved at once with name, relation, nickname and city; the address is marked as not given yet | `PeopleIntake` (6 tests) |
| Another city gets a confusing answer | The reply asked "where in Delhi" without saying Delhi is not the user's city | "Delhi is not your delivery city; you are in Bengaluru. Are you ordering for someone else in Delhi?" plus saved people there | `test_food_in_another_city_asks_whether_it_is_for_someone_else` |
| Wrong answers that look "not intelligent" | Seen live: when the model provider is slow or refuses (30 to 40 s turns), the offline brain answers. It understands only simple English commands | A notice is shown first: "The language model did not answer just now ..." | `ModelOutage` |

### People intake (`people_intake` → `Intake`)

One entry per person. Everything except the name is optional.

1. **City.** The model is told to use the served spelling; the server then checks with the existing
   city resolver (`ml_location.resolve_city_name_async`). A city it had to correct is said back
   ("I read "punaa" as Pune; tell me if that is wrong"). A city that is not served is not saved; the
   reply lists the served cities. A new person with no city is not saved; Genie asks which city.
2. **Address or landmark.** Resolved with the existing landmark resolver
   (`geo_spatial.resolve_locality_in_city`). With none given, the person is saved at the centre of
   their city with the address text "<City> (address not given yet)" and listed as incomplete.
3. **Phone.** Ten digits after a leading +91 or 0 is dropped (`clean_phone`). Anything else is not
   stored and Genie says how many digits it heard. **Email** must look like one.
   A phone given as the email and an email given as the phone are swapped back, and Genie says so.
4. **Diet, allergies, price limit.** Diet and allergies go to the same columns the People form uses,
   so the server's eligibility rules apply to that person. The price limit lives in Genie's memory
   for this group. "No allergies" must be said; silence is not taken as none.
5. **What is still missing** is recomputed after every turn and listed, grouped so people who lack
   the same things are named together. The planner sees the same list (`group` in `planner_view`,
   without phone or address), so a later sentence such as "rahul veg hai, 300 tak" is another
   `people_intake` for the same person, not a new person.
6. The People section of the Profile page opens and scrolls into view when someone new is saved.
7. `drop` leaves someone out of this order; they stay in the saved people.

### Food for the group (`group_food` → `GroupSuggest`, `GroupPick`, `GroupBill`)

- **suggest**: for each person, the order is switched to that saved person (their city, diet and
  allergies), the price limit is applied, and the real `search_restaurants` tool runs. Up to three
  dishes per person are kept, different dishes first (sizes of one dish count as one idea). The
  order is then switched back to the account holder. A veg person can only be shown veg dishes
  because the server's diet rule does the filtering, not the model.
- **pick**: "the first one for Mumma" selects that person, applies their limit and calls the real
  `add_to_cart`. A basket holds one kitchen in one city, so people are ordered one at a time; the
  normal review and approval then places that order.
- **bill**: for each person, the simulated orders placed for them since the group started (matched
  by the recipient name the order carries), their status and the total; people with a dish chosen
  but not ordered, and people with nothing chosen, are listed as such.

### Other additions

- **Repeated refusals.** After the same ingredient is excluded in 4 searches (`AVOID_ASK_AFTER`),
  Genie asks once whether to always avoid it. Nothing changes until the user says yes; then it is
  added to the saved allergies through the same staged-confirmation path as other profile changes.
  Test: `test_an_ingredient_refused_again_and_again_is_offered_as_a_permanent_rule_once`.
- **App commands** `open_chat` ("chat section mein chalo") and `go_back` ("back karo"), handled in
  `Shop.tsx` with a short trail of visited screens. Test: `AppControls`.
- The docked status card no longer covers a page header, and is hidden on the chat page where the
  chat already shows the same text.
- `call_dropped name=... args=[...]` is logged (function and argument names only) when a proposed
  call cannot be converted, to diagnose a model that answers in an unexpected shape.

### Asked for, NOT built (say this if asked)

| Asked | Status | Why / what exists instead |
|---|---|---|
| Email each person their slip, a split bill and a tracking link | Not built | Needs an email provider, a key, and sends real mail to real people. The group bill is spoken and shown in chat |
| Recognise the owner's voice and ask "is this you?" | Not built | Real speaker verification needs a trained model and enrolment. Voice focus is a loudness gate only |
| Genie visibly typing into forms and clicking buttons | Partly | Genie opens the page and the saved rows appear; there is no typing animation |
| A combo that must contain a named item ("paneer with plain roti") | Not built | The request runs as a paneer search without onion and butter; `plan_meal` cannot force an item |
| One order for people in several cities | By design not possible | One basket is one kitchen; the group is ordered person by person |
| Training an ML model for intent | Not needed now | Intent comes from the model's function calls; the bottleneck seen is provider speed and rate limits, not accuracy |

### What was run for this section (on a Mac; see `docs/AI-USAGE.md` for exact counts)

- Unit tests written first and seen failing, then passing: 4 voice tests, 6 people-intake tests,
  refusals, other-city, app commands, model outage.
- With the owner's real model key against a local scratch database: the owner's exact four-person
  sentence (typed, and through the scripted voice path woken by "hygiene" and "hey jean"), a
  follow-up with a 5-digit phone and "connaught place", diets and limits with two people left out,
  suggestions for both, and a pick. Later in the session the provider slowed to 30 to 40 s per turn
  and the offline fallback answered; that is where the outage notice came from.
- **Not run:** a real microphone, a real phone, Windows, the Vercel deployment, the Playwright suite,
  a group order approved end to end with the live model, the group bill with real placed orders
  (only the "not ordered yet" path is unit-tested).

## Added 27 Dec 2026 (evening): provider chain, mail and tracking links, named combos, on-screen writing, voice check

The owner asked for the items listed as "not built" in the section above. What was built, and how far each goes:

| Asked | Built | Limits to state honestly | Test |
|---|---|---|---|
| Many fallback providers for when tokens run out | `provider_chain()` in `app/genie.py`: primary → fallback → `LLM1_` … `LLM8_`. One try each; a provider that refuses (quota, outage, wrong key) is left alone for `LLM_COOLDOWN_S` (45 s), so later turns do not wait on it. `scripts/check_providers.py` tests every key | Only OpenAI-compatible chat endpoints. A model without function calling is useless here; the script says so | `ProviderChain` (3 tests) |
| Email slips, split bill, tracking links | `app/sharing.py`: SMTP mail, `GET /api/track/<order>.<signature>` (JSON, or a small page for a browser). `group_food` gained `share` ("send the slips") | Mail needs SMTP settings; without them nothing is sent and Genie says so and gives the links. Sending is on request, not automatic at approval | `tests/test_sharing.py` (4 tests) |
| Mail to a person when they are saved, and to the account holder | In `people_intake`: the turn an email is first stored, that person is told once; the account holder gets a list | Same SMTP condition | `test_with_mail_settings_...` |
| A combo that must contain named items | `plan_meal` gained `must_have` and `without`; `named_combo` finds kitchens that have every named item inside the limits; `cart` gained `add_combo` | The contest menu has **no roti or naan** in any city (46 distinct dishes). "Paneer with plain roti" therefore answers "roti is not on the menu" and lists paneer dishes without the excluded words | `NamedCombo` (2 tests) |
| Genie visibly writing on screen | A `people_saved` frame; the Profile page opens at Saved Recipients and the new rows are written in one after another with a "Genie" mark | An animation of the saved rows, not Genie operating form fields | seen in the browser |
| Recognising the owner's voice | `web/src/voicePrint.js`: median pitch per utterance, a per-browser profile after 5 utterances, and a question before a **spoken** yes approves a review when the pitch differs by more than about 25 % | A pitch comparison, **not** speaker identification and not security. Unit-tested on synthetic tones only; never run with a microphone. Off on phones and when the wave meter is off. A tapped Approve is never blocked | `web/e2e/voicePrint.test.js` (11 tests) |
| Model training | Not done | Not needed: understanding comes from function calling; the failures seen were provider outages |
| Past-winner research | Not done | The contest site could not be read from outside and shows no winners in the pasted text |
| Friends adding items from a shared link (contest bonus wording) | **Not built** | Group ordering here is by conversation with per-person tracking links |

Counts after this section: 19 Genie functions (unchanged: `group_food`, `plan_meal` and `cart` gained
options). New files: `app/sharing.py`, `scripts/check_providers.py`, `tests/test_sharing.py`,
`web/src/voicePrint.js`, `web/src/voicePrint.d.ts`, `web/e2e/voicePrint.test.js`,
`docs/FREE_API_KEYS_AND_FALLBACKS.md`, `docs/CONTEST_RULES_CHECKLIST.md`.
