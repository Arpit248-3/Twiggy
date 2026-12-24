# Twiggy Genie — Top-0.5% Differentiator Sprint Architecture & Phase Plan

**Baseline HEAD:** `57ed710` (`origin/main` · 81/81 SQLite & PostgreSQL 17, 59/59 Deadline Guardian, 48/48 Playwright, 21/21 MCP audit, `< 220 MB` RSS, untouched seed `C05D33D4...68F`).  
**Database Migrations:** Highest pre-existing version in `app/migrations.py` is **11**; this sprint adds sequential **Version 12** (`agent_ops_events`), idempotent across SQLite and PostgreSQL 17.

---

## 1. System Architecture Diagram

```mermaid
flowchart TD
    UI["5-Theme React Frontend (Turn 2: Risk Badge, AgentOps, Beat-Last, Split-Bill)"] --> API["FastAPI Gateway & Streamable HTTP /mcp"]
    API --> ETA["F1: Split-Conformal ETA & Risk Guardian (app/ml_eta.py, guardian.py, catalogue.py)"]
    API --> OPS["F2: Live AgentOps Telemetry & Zero-Mutation Probes (app/ops.py, v12 DB)"]
    API --> MEM["F3: Beat-My-Last-Order Counterfactual Reorder (app/reorder_memory.py, genie.py)"]
    API --> SPLIT["F4: Hamilton Proportional Split-Bill & NPCI UPI (app/solvers.py, decisions.py)"]
    API --> ML["Polish: Live VmRSS/WorkingSet + Fold-Safe SVD<=32 Probe (app/ml_allergens.py)"]
    MCP["Authenticated /mcp (8 Tools + twiggy://ops/metrics)"] --> ETA
    MCP --> SPLIT
    API --> GENIE["Bounded Genie Agent & Critic (app/genie.py, critic.py)"]
    GENIE --> OPS
    GENIE --> MEM
    OPS --> DB[("SQLite / PostgreSQL 17 (Migration v12)")]
    BENCH["F5: 45+ Case Adversarial Harness (scripts/benchmark_agent.py)"] --> SCORECARD["docs/BENCHMARK_SCORECARD.md & evidence/agent_benchmark.json"]
```

---

## 2. Production Polish Addendum (`app/ml_allergens.py`)

1. **Live Process `rss_mb` Everywhere:**
   - Upgrade `measure_rss_mb()` to read `psutil.Process().memory_info().rss` when available, Linux `/proc/self/status` `VmRSS:` (KiB -> MiB) with `/proc/self/statm` and `resource.getrusage` fallback, and Windows `K32GetProcessMemoryInfo` (`WorkingSetSize`).
   - Return `"rss_mb": measure_rss_mb()` directly in `get_ml_metrics()` as well as `GET /api/ml/metrics` and MCP `twiggy://ml/metrics`.
2. **Fold-Safe `TruncatedSVD` + `liblinear` Embedding Probe (`< 3s` CPU):**
   - Inside each `GroupKFold(2)` split `run(tr, te)` in `fit_probe()`: when embedding dimensionality exceeds 32, fit `TruncatedSVD(n_components=min(32, max(2, len(tr) - 1)), random_state=0)` strictly on `dense[tr]` (**zero test fold leakage**), L2-normalize projected vectors, concatenate fold-local `OneHotEncoder` metadata features, and train `OneVsRestClassifier(LogisticRegression(class_weight="balanced", C=1.5, solver="liblinear", max_iter=300))`.
   - Vectors with `dim <= 32` (e.g., synthetic low-dim validation unit tests) remain exact without truncation.

---

## 3. Feature Specifications & Mathematical Formulations

### Feature 1 — Probabilistic ETA Bands & Risk-Aware Deadline Guardian (`app/ml_eta.py`)
- **Deterministic Point Estimate Preservation:** `eta_min = prep_minutes + ceil(km * 60 / 20)` remains the exact canonical checkout ETA (`59/59` `scripts/evaluate_deadlines.py` unchanged).
- **Heteroscedastic Driver Model & Split-Conformal Calibration (`90%` / `80%` target):**
  For a dish/basket with operational features $\mathbf{x} = (\text{prep\_minutes}, \text{distance\_km}, p_{\text{peak}}, c_{\text{kitchen}})$:
  1. **Expected Drift $\hat{\mu}(\mathbf{x})$ & Scale $\hat{\sigma}(\mathbf{x})$:**
     $$\hat{\sigma}(\mathbf{x}) = \max\Bigl(2.0,\; 1.6 + 0.14\,\text{prep} + 0.42\,\text{distance\_km} + p_{\text{peak}}(2.4 + 0.20\,\text{distance\_km}) + 0.75\,c_{\text{kitchen}}\Bigr)$$
     where peak IST traffic factor $p_{\text{peak}} = 1.0$ during lunch (`12:00–14:59`) and dinner (`19:00–22:59`), `0.4` shoulder (`11:00`, `18:00`), and `0.0` off-peak.
  2. **Split-Conformal Calibration on Catalogue Geometry (Seeded Fixed Seed, `< 20 ms`, `< 1 MB` RAM):**
     Using the 120 seeded restaurants' real coordinate span and dish prep distribution, generate realistic positive/negative delivery delay calibration residuals $R_i = \frac{|Y_i - \eta_i|}{\hat{\sigma}(\mathbf{x}_i)}$ split 50/50 (calibration fold vs. holdout empirical verification fold).
     Let $\hat{q}_{0.90}$ be the $(1-\alpha)(1 + 1/n_{\text{cal}})$ quantile of calibration residuals and $\hat{s}_k$ the empirical standardized residual scale. For any candidate dish/cart:
     - `uncertainty_min = round(q_90 * sigma_x)` (at least `2` min)
     - `eta_low = max(5, eta_min - round(0.45 * uncertainty_min))`
     - `eta_high = eta_min + uncertainty_min`
     - When a deadline $\Delta_{\text{min}} = (\text{deadline} - \text{now})/60$ is active, compute standardized margin $z = \frac{\Delta_{\text{min}} - \eta_{\min}}{\hat{\sigma}(\mathbf{x})}$ and evaluate the smoothed empirical residual CDF $P(\text{ETA} \le \Delta_{\min}) \in [0.01, 0.99]$ (`on_time_prob`).
     - Risk tiers: `"safe"` ($P \ge 0.85$), `"tight"` ($0.60 \le P < 0.85$), `"high_risk"` ($P < 0.60$).
  3. **Metrics Exposed in `GET /api/ml/metrics`:** `eta_conformal_target: 0.90`, `eta_conformal_empirical_coverage`, `eta_mean_interval_width_min`.
- **Proactive Tight-Margin Advisory:** When `eta_min <= deadline_min` (`KEEP_CART`) **yet** `on_time_prob < 0.75`, attach non-blocking `deadline_risk_advisory` listing safer `>= 0.90` open swaps from the same city/kitchen without blocking deterministic `KEEP_CART` contracts.

### Feature 2 — Live AgentOps Telemetry & Sandboxed Judge Probes (`app/ops.py` + Migration v12)
- **Migration v12 Schema (`agent_ops_events`):**
  ```sql
  CREATE TABLE agent_ops_events (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    event_type TEXT NOT NULL,
    route TEXT,
    latency_ms REAL,
    llm_provider TEXT,
    est_cost_inr REAL,
    cache_hit INTEGER,
    critic_passed INTEGER,
    self_corrected INTEGER,
    injection_blocked INTEGER,
    meta_json TEXT,
    created_at TEXT
  );
  ```
- **API & MCP Contracts:**
  - `GET /api/ops/metrics`: Aggregated real stats (`total_turns`, `avg_cold_latency_ms`, `avg_cached_latency_ms`, `cache_hit_rates` across `culinary_embeddings`, `culinary_inference_cache`, `city_resolution_cache`, `geo_locality_cache`, `est_avg_cost_per_checkout_inr`, `active_llm_route`, `critic_pass_rate`, `critic_self_corrections`, `injections_blocked`, `recent_traces` scoped strictly to the authenticated user, zero PII/addresses).
  - `POST /api/ops/probe`: `{probe_id: "prompt_injection" | "unseen_allergen" | "out_of_city_pin" | "tight_deadline_prob"}` executes real backend safety/ML/geo/ETA engines in a strictly read-only sandbox (verified 0 changes to user cart/profile/orders/spots/recipients), returning `{probe_id, passed, latency_ms, summary, glass_box_trace, proof_details}`.
  - MCP Resource `twiggy://ops/metrics` on `/mcp` returning read-only operational telemetry (zero changes to the 8 mandatory tool names or typed schemas).

### Feature 3 — "Beat My Last Order" Counterfactual Reorder Memory (`app/reorder_memory.py`)
- Reads the authenticated user's latest placed order from `orders` (`WHERE user_id == uid`); returns `{has_history: False, message: ...}` honestly when no order history exists.
- Computes baseline profile (`order_id`, `restaurant_name`, `items`, `total_price`, `eta_min`, `avg_spice`, `avg_rating`, `cuisine`, `diet`).
- **Zero-Hardcoding Reorder-Diff Intent Extraction:** Uses TF-IDF semantic reference concept axes (`previous / last / repeat / beat / better / faster / cheaper / sasta / pichle / pehle`) combined with numeric delta extraction (`cheaper_by`, `faster_by`, `max_spice_delta`, `min_rating_delta`, `same_cuisine`) and structured `SemanticConstraints` when an LLM key is configured.
- Evaluates current open in-city kitchens via `catalogue.read` (enforcing ALL hard diet, permanent + ML allergies, dislikes, budget, and deadline limits), selecting up to `3` non-dominated Pareto upgrades with exact deltas (`price_delta`, `eta_delta`, `rating_delta`, `spice_delta`, `why_better`, `eta_band`) and explicit 1-tap `dish_id` add action (never auto-adding or auto-ordering).
- Exposed via `POST /api/orders/beat-last` and seamlessly triggered inside `/api/chat`.

### Feature 4 — Squad Feast Proportional Split-Bill & NPCI UPI Share Engine (`app/solvers.py`)
- **Hamilton / Largest Remainder Apportionment:**
  Given diner subtotals $s_1, \dots, s_m$, shared charges (delivery fee $F$, GST $T$), discount $D$, and $G = \sum s_k + F + T - D$:
  - Compute exact integer paise (or 1/100 rupee) proportional shares per diner $k$:
    $$w_k = \frac{s_k}{\sum_{j=1}^m s_j}, \qquad a_k = \text{paise}(G) \cdot w_k$$
  - Allocate $\lfloor a_k \rfloor$ paise to each diner; distribute the exact remaining $R = \text{paise}(G) - \sum \lfloor a_k \rfloor$ single paise (or integer rupee remainders for integer-rupee mode) strictly to the diners with largest fractional remainders $(a_k - \lfloor a_k \rfloor, -s_k, -\text{idx})$ so **`sum(diner.exact_share) == grand_total` holds with zero drift on every input**.
  - Formats copyable **WhatsApp Split Summary** with per-diner dishes, itemized base, shared fee/tax share, discount share, and final payable amount.
- **Strict NPCI `upi://pay` URI Builder (`build_upi_share_uri`):**
  - Validates VPA regex `^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$`.
  - Sets `pa`, URL-encoded `pn`, 2-decimal `am` (`> 0`), fixed `cu=INR`, and URL-encoded `tn` (`<= 80` chars); explicitly disclaims simulated order / manual payment settlement.
- Attached automatically to `POST /api/squad/solve` and exposed via `POST /api/squad/split-bill`.

### Feature 5 — Automated Adversarial Agent Scorecard (`scripts/benchmark_agent.py`)
- Zero external network dependencies (`TWIGGY_SKIP_DOTENV=1`, disposable SQLite DB, mocked OSM HTTP only for external POI checks).
- Executes **`45+` scenarios** spanning all 8 domain pillars (`injection_defense`, `ml_allergen_guards`, `geo_spatial_balltree`, `probabilistic_eta`, `reorder_memory`, `squad_consensus_split`, `voice_rescue`, `checkout_and_mcp_integrity`).
- Outputs raw metrics JSON to `evidence/agent_benchmark.json` and overwrites `docs/BENCHMARK_SCORECARD.md` cleanly.

---

## 4. Phase Checklist (Turns 1 & 2)

### Step 0 — Baseline Inspection & Living Specs (Turn 1)
- [x] Inspect `app/migrations.py` (highest version `11`), `app/ml_allergens.py`, `app/guardian.py`, `app/catalogue.py`, `app/orders.py`, `app/solvers.py`, `app/critic.py`, `app/ml_bandit.py`, `app/geo_spatial.py`, `app/genie.py`, `app/main.py`, `app/preferences.py`, `app/decisions.py`, and `scripts/evaluate_deadlines.py`
- [x] Verify `scikit-learn` (`PCA`/`TruncatedSVD`/`LogisticRegression`) and Python signatures directly from `.venv`
- [x] Create `docs/TOP05_ARCHITECTURE_AND_PLAN.md` and `docs/BENCHMARK_SCORECARD.md`

### Polish Addendum & Phase 1 — Backend Engines & Benchmark (Turn 1)
- [x] Fix `measure_rss_mb()` + `get_ml_metrics()` (`rss_mb=170.34 MB` live on isolated Uvicorn, `< 220 MB` cap) and fold-safe `TruncatedSVD <= 32` + `liblinear` in `fit_probe()` (`0.11 s` on 230×3072 synthetic vectors CPU)
- [x] Add Migration v12 (`agent_ops_events`) in `app/migrations.py` (verified SQLite + PostgreSQL 17)
- [x] Feature 1: Implement `app/ml_eta.py` (`eta_band` split-conformal calibration `0.9067` empirical coverage / `25.42 min` mean width + risk-aware `app/guardian.py`, `catalogue.py`, `commerce.py`, `decisions.py`, `genie.py`, `/api/ml/metrics`) while preserving `59/59` `evaluate_deadlines.py`
- [x] Feature 2: Implement `app/ops.py` (`GET /api/ops/metrics`, read-only zero-mutation `POST /api/ops/probe` 4/4, MCP resource `twiggy://ops/metrics`, and non-PII telemetry hooks across chat/ML/geo/critic)
- [x] Feature 3: Implement `app/reorder_memory.py` (`POST /api/orders/beat-last` + Genie reorder-diff chat flow with relative rupee/spice delta parsing)
- [x] Feature 4: Implement Hamilton proportional `compute_squad_split_bill`, WhatsApp summary, `build_upi_share_uri`, and `POST /api/squad/split-bill` (HTTP 422 on invalid VPA, 0 paise drift)
- [x] Feature 5: Create `scripts/benchmark_agent.py` (`48/48` scenarios = `100.0%` PASS) and generate real measured `docs/BENCHMARK_SCORECARD.md` + `evidence/agent_benchmark.json`
- [x] Create `tests/test_top05_features.py` & verify full Turn 1 gate (`benchmark_agent.py` `48/48`, `start.py test` SQLite `86/86 OK` in `177.79s`, `scripts/test_postgres.py` PG17 `86/86 OK` in `230.51s`, `evaluate_deadlines.py` `59/59`, isolated Uvicorn `rss_mb=170.34 MB` + `audit.py --require-eight` `21/21 PASS`, zero-hardcoding/secret audit cleanly verified)

### Phase 2 — 5-Theme Frontend UI, Playwright E2E, MCP Visual QA & Push (Turn 2)
- [x] Turn 2: 5-theme UI components across `ember`, `candy`, `garden`, `wok`, `dosa` ([EtaBadge.tsx](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/web/src/EtaBadge.tsx), [AgentOpsDrawer.tsx](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/web/src/AgentOpsDrawer.tsx), [BeatLastCard.tsx](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/web/src/BeatLastCard.tsx), [SplitBillCard.tsx](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/web/src/SplitBillCard.tsx), [Guardian.tsx](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/web/src/Guardian.tsx), [Shop.tsx](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/web/src/Shop.tsx), [Checkout.tsx](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/web/src/Checkout.tsx), [Decisions.tsx](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/web/src/Decisions.tsx), [shop.css](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/web/src/shop.css); `qrcode` local pure-SVG QR; `0` native `<select>`; `@types/node` + `web/e2e/tsconfig.json`)
- [x] Turn 2: Automated Playwright E2E ([phase9-top05.spec.ts](file:///c:/Users/arpit/Downloads/Twiggy-Genie-Starter/twiggy/web/e2e/phase9-top05.spec.ts) & full **50/50** Playwright suite in `7.0m` across `1366×900` & `390×844` and all 5 themes), live `playwright` MCP visual inspection, full post-final-edit suite (`48/48` benchmark, `86/86` SQLite in `168.819s`, `86/86` PG17 in `185.985s`, `59/59` Deadline Guardian, `rss_mb=170.36 MB`, `21/21` `audit.py --require-eight`, `tests.live_checkout`), docs sync & git push
