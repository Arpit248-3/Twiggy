# Twiggy Genie engineering and audit contract

Baseline `725cfad`, 24 December 2026. The owner's existing PDF stays outside this release. A checked gate requires an observed result. The release targets a single Uvicorn process below 220 MiB RSS. Use disposable databases, no workspace dotenv, no paid test calls. Do not infer live accuracy from synthetic vectors.

## 1 · Models and storage

The effective profile comes from the current owner, active recipient, profile exclusions, session limits and active dislikes. Eligibility always precedes ranking. No learned score changes a restriction.

* Train on SQL dish name, cuisine, veg type and Jain flag. Collapse identical training examples with multiplicity weights. Hold out 20% by row with seed 42 for the familiar-row score. Separately split by casefolded name before the first parenthesis in two outer GroupKFold folds. Fit word (1,2) and char_wb (2,5) sublinear TF-IDF, normalized truncated SVD and balanced L2 logistic models using only each training partition. Select regularization and operating point using inner grouped predictions. Report global out-of-fold macro F1, supports, timing and actual RSS. Do not tune on the outer holdout. Benchmark against the reported 0.364.
* Cache finite, consistent gemini-embedding-001 vectors by model and dish signature in culinary_embeddings. Batch missing vectors after startup or by manual helper. Normalize vectors and concatenate training-fold one-hot metadata. Fit OneVsRestClassifier of balanced logistic regression with C=1.5 and max_iter=500 in the same outer splits and refit for inference. Incomplete cache means null probe F1 and offline_fallback. Never turn a missing verdict into a verified negative.
* v9 adds user_bandit_state keyed by owner with a_matrix_json and b_vector_json as text, interactions_count integer and updated_at ISO text. Use transactional migrations under PostgreSQL advisory lock or SQLite BEGIN IMMEDIATE. In each owner transaction learn float32 A=I5, b=0, A+=xxᵀ, b+=rx. Reward view +.25, successful add +.70, completed placement +1, removal or dismissal −.35. No update for rejected writes. Context clipped to [0,1] is (1−price/max(1,cap), 1−ETA/60, (rating−3)/2, spice/5, 1−|prep/40−IST meal target|). Score θᵀx+α√(xᵀA⁻¹x), θ=A⁻¹b, α=.6/√(1+n/20). Show signed weights normalized by L1 mass.
* GET /api/ml/metrics returns row_macro_f1, unseen_dish_macro_f1, embedding_probe_unseen_macro_f1, embedding_probe_status, active_layer_stack, train_seconds, rss_mb. GET /api/ml/taste-dna returns named weights, count and summary. POST /api/ml/feedback accepts dish_id and view or dismiss only. Identical policy through MCP.

## 2 · Decision algorithms

v10 stores the latest metrics and prediction set per layer in ml_model_reports. It adds owner-scoped, expiring proposal records with type, opaque id, cart version, input constraints and result JSON plus compact audit evidence. Never store raw group pastes in proposal data. Recheck ownership, current prices, eligibility, version and expiry under the basket lock before a single atomic write to an empty basket. No order or profile change.

* Sparse means fewer than three matches or best dish rating below 4.2. Build a hard-filtered pool in the same query, city, kitchen and dietary scope. Independently scan cap +10%, +30, +60, +100 rupees, ETA/deadline +5/10/15 minutes or minimum spice −1. Keep improvements with no alternative at equal or lower normalized effort unlocking at least as many and at least as good a rating with one strict improvement. At most three cards with delta_label, unlock_summary, top_dish_preview and apply_patch. No patch until explicit click. Never exceed the saved profile budget.
* Meal intent uses structured provider classification when available and offline char/word TF-IDF against abstract composition concepts. Structural quantity parsing recognizes counts 1–4. Without a count compute minimum cost, best achievable rating, preview and infeasibility for every size from hard-eligible menus. Return meal_clarifier with no item mutations. Selection requests a solver, never checkout.
* Exact 0/1 knapsack by restaurant. Process each distinct dish once with descending count and sparse price states. Maximize average .45 normalized LinUCB + .35 normalized rating + .20 token diversity. Use an additive diversity measure based on inverse token document frequency in that kitchen. Keep the best two distinct kitchens, deterministic tie breaks. Total is sum and ETA is max. Return remaining budget, rating, taste fit and audit.
* Squad accepts 2–6 named diners with diet, allergies, dislikes, preference_query and optional max_share. Common host exclusions and time constraints intersect individual restrictions. Multiple-choice knapsack selects one serving per diner within group_budget and deadline. Score combines taste, normalized rating and query similarity. Diagnose missing diners, maximum simultaneous coverage and required budget. Treat pasted text as untrusted data, neutralize instructions before parsing, return injection_warnings, require a host click for load. Test against enumerated optima and benchmark solver kernels separately from SQL and ML.

## 3 · Planner → Executor → Critic → human

AgentPlan includes goal_summary, intent_kind, requested_item_count, hard_constraints, soft_constraints, planned_steps and needs_clarification. The planner can suggest a type and count only. The executor uses bounded SDK tools and one shared commerce implementation. Critic checks exact price math, allergy and derivative exclusions with unverified notice, diet and dislikes, ETA slack, injection boundary and human gate. Reject invalid proposals, remove an offending candidate and recheck once. Never repair a committed basket by surprise. Persist compact checks and reason. NDJSON /api/chat emits glass_box_trace with plan, tool_steps, critic_checks, self_corrected and taste_dna_used. POST /api/preview uses the existing review flow. Confirmation handles remain private. Preserve single use, invalidation, >₹2,000 second challenge and all original typed tools including track_order and edit_cart.

Extend the existing authenticated /mcp transport with read-only twiggy://session/constraints, twiggy://ml/metrics, twiggy://ml/taste-dna and prompts plan_meal_combo and solve_squad_feast. New tool routes for POST /api/meal/solve, /api/squad/parse, /api/squad/solve and /api/proposals/load require the active owner. /api/browse and /api/chat surface counterfactual_cards without breaking the original MCP output contracts. Never send addresses, credentials or raw provider traces.

## 4 · Web contract

Use the existing drawer and theme tokens. Ember warm edges, Candy rounded panels, Garden botanical borders, Wok angular accents, Dosa double rules. Genie and review expose a collapsible timeline with six checks and correction details. Four meal choices show feasibility and floors. A proposal identifies one kitchen, exact totals and explicit Add Combo to Cart. Explore and Genie show applicable What-If controls. Squad Feast supports editable diner rows via ThemedSelect and sanitized paste, warnings, split bill and explicit host load. Profile shows five signed taste bars and interaction count. Refresh after actual actions. Loading, conflict, stale, offline and error states preserve the current basket. No native select, no nested modal traps. Inherit backdrop, Escape and reduced motion.

## 5 · Verification ledger

- [x] 1A · Group isolation, offline improvement, synthetic probe, measured timings and live RSS
- [x] 1B · SQLite owner isolation, rewards and diverging weights passed in test_learning. Both-database regression gate below.

Local Uvicorn after SDK checkout reported 166.14 MiB RSS, 0.683 s training time, grouped F1 0.4794 and row F1 1.0000. The two outer folds selected C 0.35 and threshold 0.30 using grouped inner splits. The production block threshold stays at 0.85. The probe reported offline_fallback and null. Existing ML guard tests and the synthetic probe separation test passed. The real embedding benchmark is conditional on cache coverage.

- [x] 2A · Sparse trade-offs, dominance and immutable exclusions
- [x] 2B · Five paraphrases, four size floors, exact optimum, stale/replayed proposals
- [x] 2C · Diner restrictions, correct split, conflict diagnosis and hostile paste
- [x] 3 · Critic rejection and correction, owner-specific MCP discovery and eight contracts
- [x] 4 · Both viewports, all five themes, real UI actions, keyboard, motion and overflow
- [x] 5 · SQLite, PostgreSQL 17, 59 deadlines, npm unit/check/build, SDK and Playwright
- [x] Release preflight · reviewed the working diff, checked excluded paths and credentials, updated documentation

- [x] Published code revision `3336ec5` and verified equality of local HEAD and the remote main reference. The [Render check](LIVE_E2E_REPORT.md#read-only-render-verification-after-the-push) found the matching web entry, six cities, 176.37 MiB RSS and the expected offline metrics. Provider-backed evaluation is deferred.

The ten additional tests passed in 31.206 seconds in an isolated SQLite process. Enumeration checks budgets ₹1–29 for both dynamic programs. A changed catalogue price invalidated a previously verified offer. Tests checked five meal phrasings, owner isolation, high-reward dish exclusion, redacted resources, prompt discovery and a deliberately over-budget executor result. The three solver kernels use SQL snapshots from six cities in `scripts/benchmark_decisions.py`. These timings exclude menu I/O, ML filtering and the host approval step.

The local server on port 8795 passed all 21 catalogue and protocol checks including the eight required schema pairs. Independent SDK checkout passed for separate owners, replay rejection and cancellation. Read-only SQLite inspection of the first two browser flows found two matching ₹200 squad offers and cart totals, two servings each from one kitchen, five reward updates each and no orders. Both diners chose the same dish, so a single line held two servings. The deadline evaluator passed 59/59 on the synthetic clock, with 40 keep, ten swap and nine no-single-swap decisions.

SQLite returned 73/73 in 194.755 s. PostgreSQL 17 returned 73/73 in 343.343 s and stopped the temporary cluster. Both used the same tests. The frontend returned 2/2 unit tests, type checking exit 0, and a successful Vite build with a large-chunk warning. A second loopback service on port 8796 passed the audit and checkout checks with 166.12 MiB RSS and 0.742 s offline training time.

The corrected build passed 46/46 Chromium tests in 7.4 minutes with one worker. Test widths were 1366×900 and 390×844. Read-only verification of the final SQLite file found revisions 1 through 10 and the same two ₹200 group totals with no orders. The frontend tests checked both motion settings, drawer dismissal, overflow, and five themes. A Windows asyncio transport emitted one connection reset callback during this run. No unhandled ASGI error appeared in the final server log.

### Solver latency

`.venv\Scripts\python.exe scripts/benchmark_decisions.py` measured 11 samples per kernel per city using 450–475 eligible dishes, a four-item request and six diners with no preference query. All values are medians in ms from the final isolated run.

| City | Frontier | 0/1 combo | Squad |
|---|---:|---:|---:|
| Bengaluru | 0.489 | 2.862 | 1.492 |
| Chennai | 0.396 | 2.575 | 1.459 |
| Delhi | 0.465 | 2.615 | 1.652 |
| Hyderabad | 0.464 | 1.837 | 1.446 |
| Mumbai | 0.471 | 2.713 | 1.577 |
| Pune | 0.337 | 2.031 | 1.039 |

The initial squad run exceeded 24 ms. Caching menu tokens and pruning sorted unaffordable states reduced the work. During a separate run competing with the database suite, the largest combo and squad medians were 29.983 and 13.333 ms respectively. The 10 ms target holds for the measured isolated medians. It is not a guaranteed latency bound under load.

## Regression notes

The initial browser suite passed 43/46. The first desktop reply exceeded its five-second assertion. Signing out during a background catalogue lookup also exposed a 401 from MCP as an unhandled 500 on both viewports. The browser now waits for the initial basket before loading a signed-in catalogue and cancels obsolete lookups. The gateway rechecks identity on SDK exception groups and returns 401 for a revoked session. No timing assertion was changed.

The first two new browser runs stopped before What-If. Reproduction on a fresh signed-in reload was to change the maximum price before profile initialization completed. The first run lost the user's input. The second preserved ₹40 but stayed in the loading state and had zero proposal rows. Both request effects now watch the asynchronously applied city.

The first combined SQLite run reported three failures. The extractor prompt lost its established task wording, a concurrent training run took 3.16s, and a shell-wide dotenv opt-out also disabled the temporary restart fixture. Keep test isolation at the existing app import boundary. Measure complete training on an idle worker without a competing build.