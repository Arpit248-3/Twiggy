# Complete Features Catalog

Every user-facing capability, grounded in the code, with an honest **status**:
**BUILT** (implemented on this branch), **PARTIAL** (core exists, agentic/polish layer missing),
**PLANNED** (not yet implemented). Unless a row says otherwise, status is from reading the code, not from a run on this branch.

---

## 1. MCP tool contract

**The 8 official (mandatory) tools** — `audit.py --require-eight` checks these:
`get_menu`, `search_restaurants`, `view_cart`, `add_to_cart`, `preview_order`, `place_order`,
`track_order`, `cancel_order`. (Defined across `app/main.py:47/62`, `app/commerce.py:277+`,
`app/orders.py:192+`.)

**Extended toolset** (same `/mcp` server): `edit_cart`, `deadline_plan`, `accept_swap`,
`decline_order`, `load_proposal`, `meal_options`, `parse_squad`, `squad_options`,
`taste_feedback`, `what_if`.

**Model's `ALLOWED` subset** (`app/genie.py:33`) — what the LLM may call:
`view_cart, search_restaurants, get_menu, add_to_cart, edit_cart, preview_order, deadline_plan,
accept_swap`. **`place_order` is deliberately excluded** — only the deterministic human-approval
path can place an order.

---

## 2. Feature matrix

| Feature | Status | Where | Notes |
|---------|--------|-------|-------|
| Signup / login / logout | BUILT | `app/auth.py`; `POST /api/signup\|login\|logout` | email+password; **no OTP** (Limitations §5.1) |
| Fresh eval token per user | BUILT | `POST /api/eval/token` (`app/main.py:195`) | independent of web sessions; `{"token":...}` |
| Profile (diet, allergens, dislikes, budget, city, pin) | BUILT | `app/preferences.py`; `GET/POST /api/profile` | permanent allergens re-unioned server-side |
| Transactional cart (add/view/edit/set/remove/lock) | BUILT | `app/commerce.py`; `add_to_cart/view_cart/edit_cart` | per-cart version, one restaurant/cart, authoritative totals+ETA |
| Preview → place → track → cancel | BUILT | `app/orders.py`, `app/tracking.py` | single-use quote; **>₹2,000 second approval**; lifecycle PLACED→…→DELIVERED (simulated) |
| LLM-first semantic planning | BUILT | `app/semantic_brain.py plan_turn` | Gemini→failover; strict `SemanticTurnPlan` |
| Offline brain (no keys) | BUILT | `offline_plan`, `app/planner.py` | TF-IDF over 14 action axes; weaker but safe |
| Compound multi-action turns | BUILT | `app/semantic_brain.py:137 priority`, `:492 execute` | profile→recipients→distance→search/cart→critic |
| Self-correction / delta constraints | BUILT | `restrict()`, limits merge | "400 nahi 250 max" overrides only that constraint |
| Entity auto-repair (swapped fields) | BUILT | `app/entity_repair.py` | name↔phone/email, lat/lng swap; lossless (Part A fix) |
| K-of-N recipient intake + side-questions | BUILT | `collect`, `manage`, `genie_working_memory` | pending workflow survives side questions |
| Saved recipients + nicknames + landmarks | BUILT | `saved_recipients`, `saved_spot_nicknames` | owner-isolated |
| City Kitchens Map + "Distance from" switcher | BUILT | `app/kitchens.py`; `GET /api/kitchens/map`, `/api/browse` | ref_type current/recipient/spot; 403/404 on foreign id |
| Locality labels / landmark hints | BUILT | `geo_spatial.get_restaurant_locality_labels` | 3-tier; coordinate fallback; opt-in street tiles |
| Area fence / landmark / corridor search | BUILT | `app/geo_spatial.py`; `/api/session/area-fence`, `/api/location/corridor-search` | BallTree radius queries |
| 3-layer ML allergen engine | BUILT (L1/L2); L3 needs LLM | `app/ml_allergens.py` | unseen-dish F1 low offline (Limitations §2.1) |
| Probabilistic ETA band + Deadline Guardian | BUILT | `app/ml_eta.py`, `app/guardian.py` | split-conformal; synthetic variance |
| LinUCB Taste DNA | BUILT | `app/ml_bandit.py` | cold-start weak (Limitations §2.2) |
| Beat-My-Last-Order | BUILT | `app/reorder_memory.py`; `/api/orders/beat-last` | diff in ₹/min/rating |
| Squad Feast + Hamilton split-bill | BUILT (intent only) | `app/solvers.py`; `/api/squad/*`, `/api/squad/split-bill` | UPI QR is pay-intent, **not settlement** (Limitations §1.2) |
| AgentOps probes / metrics | BUILT | `app/ops.py`; `/api/ops/probe`, `/api/ops/metrics` | prompt_injection, unseen_allergen, out_of_city_pin, tight_deadline |
| Critic verification | BUILT | `app/critic.py` | deterministic re-audit of price/allergy/diet/deadline/geo |
| Translation (multi-Indic) | BUILT | `app/translate.py`; `/api/translate`, `/api/languages` | Bhashini |
| Voice STT/TTS (server) | BUILT | `app/translate.py:273/301`; `/api/voice/transcribe\|speak` | Bhashini; identity-gated; 30/min |
| Voice STT/TTS (browser ₹0) | BUILT | `web/src/useVoiceGenie.ts` | Chrome `SpeechRecognition`/`speechSynthesis` |
| Voice transcript normalization | BUILT | `web/src/voiceNormalize.ts` | phonetic correction, zero dictionaries |
| Voice geo disambiguation | BUILT | `app/geo_spatial.py:1467`; `/api/voice/disambiguate` | domain-scoped |
| 5-theme UI + ThemedSelect | BUILT | `web/src/`; `0` native `<select>` | ember/candy/garden/wok/dosa |
| **Voice agent (hands-free)** | **BUILT** — decision logic and state machine unit-tested; the wiring into the running app is reviewed but not yet run (see `docs/VOICE_OS_ARCHITECTURE.md` §5 and `docs/WINDOWS_RUN_GUIDE.md`) | `voice_intent.py`, `voice_os.py`, `voiceAgentCore.js`, `useVoiceAgent.ts`, `VoiceOrb.tsx` | wake on any greeting + "Genie"; opens/closes real drawers; hands food requests to Genie; continuous follow-ups; barge-in; anti-echo; privacy shield on password fields; voice sign-up prefill (email + map pin, never password); spoken "confirm order" by exact phrase only |

---

## 3. REST surface (current)
Auth/profile: `/api/signup`, `/api/login`, `/api/logout`, `/api/session`, `/api/profile`,
`/api/profile/dislikes/*`, `/api/profile/preference-decision`, `/api/guest`.
Catalogue/cart: `/api/options`, `/api/browse` (GET/POST), `/api/menu/{id}`, `/api/kitchens/map`,
`/api/tools/{name}`, `/api/preview`, `/api/orders`, `/api/orders/beat-last`, `/api/usual`.
Genie: `/api/chat`, `/api/genie`, `/api/memory`.
Geo/voice: `/api/location/resolve\|reverse\|search\|corridor-search\|parse-link`,
`/api/session/area-fence\|recipient\|select-outlet`, `/api/spots`, `/api/recipients`,
`/api/voice/transcribe\|speak\|disambiguate`, `/api/translate`, `/api/languages`.
ML/ops: `/api/ml/taste-dna\|feedback\|metrics`, `/api/ops/metrics\|probe`, `/api/events`.
Squad/meal: `/api/squad/parse\|solve\|split-bill`, `/api/meal/solve`, `/api/proposals/load`.
Infra: `/health`, `/`, `/mcp` (bearer-gated).
