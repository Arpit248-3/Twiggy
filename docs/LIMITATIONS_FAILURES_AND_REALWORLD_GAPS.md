# Limitations, Failure Modes & Real-World Gaps

**Audience:** a hostile technical due-diligence reviewer asking "can Twiggy Genie launch
tomorrow to 10,000 paying Indian users?" **Answer: no — it is a strong, honest *demo* and a
sound architecture, not a revenue-ready product.** This document is the brutal version: no
marketing. Every gap has a severity, a concrete `file:line` or subsystem pointer, and a
remedy.

**Provenance of this document.** Written by reading the source in this checkout. The audit
host had **Python 3.9, no installed dependencies, no Node, no PostgreSQL, no browser/mic**, so
nothing here was executed end-to-end. Claims are **source-grounded but runtime-unverified**
unless they cite a recorded artifact (`evidence/stress_test_5000.json`). Line numbers were
current at the time of writing; re-confirm before quoting them in a live defense.

**Severity scale**
- `CRITICAL_LAUNCH_BLOCKER` — would cause wrong charges, safety harm, or data loss at launch.
- `HIGH_UX_DEGRADATION` — frequent, visible failure that erodes trust.
- `MEDIUM_SCALE_LIMIT` — fine for a demo, breaks under real concurrency/volume.
- `KNOWN_SCOPE_BOUNDARY` — deliberately out of scope; documented so it isn't mistaken for done.

---

## 0. Carried forward from the Milestone-1 code audit (Part A)

These were found during the hostile M1 audit. The two that were *bugs* are fixed; the rest are
accepted limitations, left unfixed on purpose to keep that pass minimal and scoped.

| # | Item | Severity | Pointer | Status / remedy |
|---|------|----------|---------|-----------------|
| 0.1 | `repair_fields` early-returned on malformed coordinates, silently dropping budget coercion and other broken-field detection | was a bug | `app/entity_repair.py` (coord `except` branch) | **FIXED** — accumulates `coord_broken` and continues; verified by a behavioral smoke test. |
| 0.2 | `kitchens.project()` could raise `UnboundLocalError` on `prep` when called with a provided payload and a dishless restaurant | was a latent bug | `app/kitchens.py` (`prep` binding) | **FIXED** — `prep` now computed unconditionally. |
| 0.3 | **Synchronous DB I/O inside `async` handlers blocks the event loop** | `MEDIUM_SCALE_LIMIT` | `app/geo_spatial.py` `get_restaurant_locality_labels` (~953), `resolve_locality_in_city` (~833/866/888), `disambiguate_voice_query` (~1490+); `app/genie.py` `preview()` (~441–445) and the `transaction()`/`with_for_update()` blocks at ~628/688/707/921/945 | **OPEN.** Correct results, but each sync round-trip stalls all other requests on that worker. With Render's `--workers 1` (below) this directly caps concurrency. Remedy: wrap DB blocks in `run_in_threadpool` (the file already does this in `select_outlet._apply`), or move to an async engine. Invasive; deferred. |
| 0.4 | `with_for_update()` row lock is a **no-op on SQLite** | `KNOWN_SCOPE_BOUNDARY` | `app/genie.py` `reserve()` (~229) | **OPEN.** The busy-turn guard serializes via SQLite's database-level write lock locally, and takes real effect only on PostgreSQL. Not wrong, but a portability footnote: load-test the guard on Postgres, not SQLite. |
| 0.5 | Cosmetic: dead `… if False else None` debug line; underscored-allergen (`tree_nut`) summary chip not populated from the spoken surface form | `KNOWN_SCOPE_BOUNDARY` | `app/geo_spatial.py` (~1674); `web/src/voiceNormalize.ts` (allergen summary) | **OPEN, intentionally.** Harmless; left to avoid touching an un-`tsc`/un-`pytest`-able file for cosmetics. |

---

## 1. Commerce & fulfillment — the product sells food it cannot actually deliver

| # | Gap | Severity | Pointer | Reality |
|---|-----|----------|---------|---------|
| 1.1 | **Static catalogue.** 120 restaurants / ~3,000 dishes are seeded from a fixed dataset; prices, open/closed state and prep minutes are frozen snapshots. | `CRITICAL_LAUNCH_BLOCKER` | `app/data.py` seed; `data/twiggy_genie_v1.zip` (not in this checkout) | No live POS inventory, no sold-out handling, no surge/price changes. A real order could be placed against a dish that is unavailable or repriced. Remedy: a POS/aggregator inventory feed with per-dish availability + price webhooks before any real money moves. |
| 1.2 | **No real payment settlement.** "UPI QR / split-bill" produces a pay-*intent* URI plus manual "Paid" checkboxes. | `CRITICAL_LAUNCH_BLOCKER` | `app/solvers.py` split-bill; `POST /api/squad/split-bill`; `web/src/SplitBillCard.tsx` | Nothing is bank-verified. There is no Razorpay/NPCI capture, no webhook reconciliation, no settlement ledger, no refund rail. A user can mark "paid" without paying. Remedy: Razorpay orders + payment-capture webhooks + an idempotent reconciliation ledger; treat the order as unpaid until the webhook confirms. |
| 1.3 | **Simulated fulfillment.** Order lifecycle `PLACED→ACCEPTED→PREPARING→OUT_FOR_DELIVERY→DELIVERED` is a server-driven state machine with a test clock. | `KNOWN_SCOPE_BOUNDARY` (clearly labeled in-app) | `app/orders.py`, `app/tracking.py`; `order_events` table (`migrations.py:52`) | No live rider GPS, no dispatch, no kitchen-accept signal. ETA is a model estimate, not a courier position. Remedy: dispatch integration + rider location stream. |
| 1.4 | **ETA is an estimate, not a promise.** Split-conformal band is calibrated on synthetic variance. | `HIGH_UX_DEGRADATION` | `app/ml_eta.py` (`predict_eta_band`, `ensure_calibrated`) | Real Indian last-mile variance (traffic, rain, rider batching) is not in the training signal. The on-time probability will be over-confident in the field. Remedy: recalibrate on real delivery outcomes. |

---

## 2. ML & AI accuracy ceilings

| # | Gap | Severity | Pointer | Reality |
|---|-----|----------|---------|---------|
| 2.1 | **Offline allergen F1 is low.** Without the Layer-3 LLM, Layer-1/Layer-2 unseen-dish macro-F1 is well below a safety-grade threshold. | `CRITICAL_LAUNCH_BLOCKER` (for an allergy-safety claim) | `app/ml_allergens.py:236–248` (`unseen_dish_macro_f1`), stored in the `ml_model_reports` table at runtime | Exact figures are emitted into the DB at train time (not checked into this repo), so no frozen number is quoted here — but the design assumes Layer-3 LLM adjudication for unseen dishes, and that layer is **off** in CI/offline mode. An allergy guarantee that silently degrades when the LLM is unreachable is unsafe. Remedy: a hard "cannot verify this dish's allergens offline — do not claim safe" path, plus an FSSAI-backed ingredient source (see §5). |
| 2.2 | **Cold-start Taste DNA.** LinUCB bandit has no signal for a brand-new user. | `MEDIUM_SCALE_LIMIT` | `app/ml_bandit.py` (`Bandit.dna`) | Early recommendations are essentially priors; personalization only emerges after interactions. Remedy: onboarding preference capture + popularity fallback (partly present via time-of-day ranking). |
| 2.3 | **Offline brain is weaker than LLM-first.** When both providers are unreachable, planning falls back to TF-IDF cosine over action prototypes. | `HIGH_UX_DEGRADATION` | `app/semantic_brain.py` `offline_plan`; `app/planner.py` `action_axes` (14 concept axes) | Compound/colloquial turns that the LLM handles will be mis-routed offline. This is honest and bounded (no hallucinated orders), but visibly less capable. Remedy: expand prototype coverage; make the degraded mode explicit in the UI. |

---

## 3. Voice & browser physics — hard limits no code can remove

**Current voice reality (important, and not what the Milestone-2 brief assumes):** STT/TTS
already exist but run on **Bhashini** (`app/translate.py:273 transcribe_audio`,
`:301 synthesize_speech`, endpoints `POST /api/voice/transcribe` and `/api/voice/speak`,
identity-gated, rate-limited 30/min). The browser `SpeechRecognition`/`speechSynthesis` path
in `web/src/useVoiceGenie.ts` is the ₹0 fallback. The **hands-free voice agent**
(wake word, navigation, continuous conversation, barge-in, privacy shield) is built; its decision
logic and state machine are unit-tested, but its wiring into the running app has not been run yet —
see `docs/VOICE_OS_ARCHITECTURE.md` §5–6 for the exact status and the agent's own limits.

| # | Gap | Severity | Reality |
|---|-----|----------|---------|
| 3.1 | **A web tab cannot listen OS-wide.** When the tab is backgrounded, the phone is locked, or the screen is off, there is no microphone. | `KNOWN_SCOPE_BOUNDARY` | Unlike native Siri/Google Assistant, a browser has no always-on wake service. "Hands-free" means hands-free *while the tab is foreground and unlocked*. |
| 3.2 | **Chrome `SpeechRecognition` ~5-minute idle cap.** The recognizer silently stops. | `HIGH_UX_DEGRADATION` | The voice agent restarts its recognizer with a growing delay (`voiceAgentCore.js`, unit-tested with a fake recognizer; not yet observed against real Chrome). The Genie drawer's own mic button is still tap-to-talk. |
| 3.3 | **Noisy Indian café/street audio.** Accuracy drops hard in real ambient noise. | `HIGH_UX_DEGRADATION` | No server-side denoise; relies on provider ASR. The 2-retry + typing fallback mitigates but does not solve. |
| 3.4 | **Non-Chrome gaps.** Firefox lacks `webkitSpeechRecognition`; Safari is partial. | `MEDIUM_SCALE_LIMIT` | Browser-STT fallback is Chrome-centric; other browsers must use the server (Bhashini) path or typing. |
| 3.5 | **HTTP turn latency, not full-duplex.** Each turn is request/response, not sub-300 ms streaming. | `MEDIUM_SCALE_LIMIT` | No WebRTC streaming voice; conversational latency is visibly higher than a native assistant. |

---

## 4. Free-tier infrastructure & quota bottlenecks

| # | Gap | Severity | Pointer | Reality |
|---|-----|----------|---------|---------|
| 4.1 | **Render Free: 512 MB RAM, ~0.1 CPU, `--workers 1`, cold starts.** | `MEDIUM_SCALE_LIMIT` | `Dockerfile` (`uvicorn … ` single process); boot `seed()` + index build in `app/main.py` lifespan | One worker + synchronous DB blocks (§0.3) means true concurrency is low. Cold start rebuilds the spatial index and ML calibration (the stress run peaks at ~179 MB RSS — see `evidence/stress_test_5000.json` — leaving little headroom). First request after idle is slow. Remedy: paid instance, multiple workers, warm pool, async DB. |
| 4.2 | **Single replica, in-memory caches.** Spatial index, locality labels, ML models are per-process. | `MEDIUM_SCALE_LIMIT` | `app/geo_spatial.ensure_spatial_index` (process-global), label cache | Horizontal scaling would give each replica its own unsynchronized cache and working memory. Remedy: shared cache/queue (Redis) + stateless workers. |
| 4.3 | **LLM/ASR/TTS free-tier quotas.** Groq (~10 RPM / 100 RPD / limited audio-min), Gemini RPM spikes, Bhashini limits, OSM Nominatim/Photon rate limits. | `HIGH_UX_DEGRADATION` | provider configs via env (see `docs/API_KEYS_ENV_AND_RENDER_GUIDE.md`) | Under real traffic these throttle quickly, pushing users into degraded offline/browser paths. Remedy: paid tiers, caching, request coalescing, backoff. |
| 4.4 | **Neon/Postgres free tier** has connection and compute ceilings; the sync engine holds connections during blocking work. | `MEDIUM_SCALE_LIMIT` | `app/data.py` `create_engine`; `app/migrations.py` | Remedy: pooled async connections; move heavy reads off the request path. |

---

## 5. Security, legal & production compliance

| # | Gap | Severity | Reality / remedy |
|---|-----|----------|------------------|
| 5.1 | **No OTP/2FA.** Signup/login is email + password only. | `CRITICAL_LAUNCH_BLOCKER` | `app/auth.py`. Real Indian commerce needs phone-OTP verification. Add before launch. |
| 5.2 | **No FSSAI / allergen legal layer.** No verified ingredient source, no legal disclaimer, no restaurant onboarding/verification. | `CRITICAL_LAUNCH_BLOCKER` | Allergen inference (§2.1) is ML, not a declared-ingredient contract. For a safety claim you need source-of-truth ingredient data + disclaimers + liability review. |
| 5.3 | **No PCI-DSS / NPCI reconciliation.** Tied to §1.2 — no settlement means no reconciliation, chargeback, or dispute flow. | `CRITICAL_LAUNCH_BLOCKER` | Build on a PCI-compliant PSP (Razorpay) and never handle card data directly. |
| 5.4 | **Audio/LLM endpoints lack abuse controls beyond basic rate-limits.** | `HIGH_UX_DEGRADATION` | `auth.rate(request,"voice",30)` is per-identity but there is no WAF/bot throttle on the public surface. A scripted client can burn provider quota. Remedy: WAF, per-IP + per-account quotas, captcha on anomaly. |
| 5.5 | **Prompt-injection surface is defended but not infinitely.** Untrusted restaurant prose is sanitized and cannot reach limits/profile (verified: `commerce.Limits.profile` re-unions permanent allergens; model is blocked from `edit_cart action=limits`; `place_order` is excluded from the model's `ALLOWED` toolset in `app/genie.py:33`). | `KNOWN_SCOPE_BOUNDARY` | The invariants hold in the audited scope, but injection defense is a moving target; keep adversarial tests (stress pillar 10) running and expand them. |

---

## 6. What *is* solid (so the limitations are read in context)

- **No auto-orders.** The model cannot place an order — `place_order` is not in its toolset
  (`app/genie.py:33`); placement requires an explicit human "yes" + matching review id, and a
  second distinct approval above ₹2,000.
- **No silent dietary relaxation.** Permanent allergens are re-unioned server-side
  (`app/commerce.py` `Limits.profile`); removing a permanent allergy requires an
  `allergen_removal_confirm` workflow.
- **Owner isolation** on orders, recipients, saved spots and working memory (foreign ids → 403/404).
- **Dual-DB parity** verified static-clean (SQLite + PostgreSQL); SQLite-only PRAGMAs are dialect-guarded.
- **Combinatorial harness**: 5,100 unique fingerprinted cases + 750 HTTP cases, 100% assertions
  passing locally, ~179 MB peak RSS (`evidence/stress_test_5000.json`). *Local, offline — not a
  throughput or production-accuracy claim.*

---

## 7. Prioritized real-world launch roadmap

**Week 1–2 (quick wins, mostly honesty + hardening)**
1. Resolve §0.3 async-DB blocking on the hot paths (`run_in_threadpool`) — unblocks concurrency on `--workers 1`.
2. Add the "cannot verify allergens offline → refuse to claim safe" guard (§2.1).
3. Phone-OTP on signup/login (§5.1).
4. Per-IP + per-account quotas and backoff on `/api/voice/*` and `/api/chat` (§5.4, §4.3).
5. Label simulated fulfillment and the test clock even more prominently (already labeled).

**Month 1 (make money movement real)**
6. Razorpay orders + capture webhooks + reconciliation ledger; order stays unpaid until webhook (§1.2, §5.3).
7. Live inventory/price feed with sold-out + reprice handling (§1.1).
8. Move to a paid Render/host + Postgres pool; multiple workers; async engine (§4.1, §4.4).

**Month 2–3 (partner integrations)**
9. Rider dispatch + GPS stream; recalibrate ETA on real outcomes (§1.3, §1.4).
10. FSSAI-grade ingredient source + allergen legal/disclaimer + restaurant verification (§5.2).
11. Redis-backed shared cache/queue for multi-replica; WAF (§4.2, §5.4).
12. Run the voice agent end-to-end on a real machine (`docs/WINDOWS_RUN_GUIDE.md`), then close its listed limits (`docs/VOICE_OS_ARCHITECTURE.md` §6): server-side speech for non-Chrome browsers, a wake-word false-positive guard, and a language picker for recognition.

**Bottom line:** the architecture is honest and the safety invariants are real, but **money
movement, live inventory, allergen legal-grade data, and OTP are launch blockers.** Treat this
as a credible prototype and a 2–3 month integration runway, not a shippable consumer app.
