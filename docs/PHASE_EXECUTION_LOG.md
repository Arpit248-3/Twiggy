# Phase Execution Log

Maps the plan in `docs/PHASES.md` (P0–P6) and the Milestone framing (M1 brain/geo/voice-infra,
M2 Voice OS, M3 docs) to what is actually in the tree. Status is **source-grounded,
runtime-unverified** on this audit host. "Verify on Windows" = needs the owner's real
environment (Postgres 17, Node, Playwright, mic) to confirm.

| Phase | Scope (PHASES.md) | Status | Evidence / gate |
|-------|-------------------|--------|-----------------|
| P0 | First MCP connection, read-only audit, 8-tool discovery | **Done** | `audit.py --require-eight` targets the 8 official tools; `/mcp` bearer-gated (`app/main.py gated_mcp`). Verify on Windows with the SDK + Inspector. |
| P1 | Accounts, saved address, diet/exclusions/budget, real cart | **Done** | `app/auth.py`, `app/preferences.py`, `app/commerce.py`; migrations v1–v7. Owner-bound carts, per-version, authoritative totals. |
| P2 | preview/place/track/cancel, single-use quote, >₹2,000 second approval, lifecycle | **Done** | `app/orders.py`, `app/tracking.py`; `quotes`/`orders`/`order_events` tables; unique constraint prevents duplicate purchase. Verify boundaries 2000/2001 on Windows fixtures. |
| P3 | Real LLM, bounded tool loop, typed results, independent evaluator | **Done** | `app/genie.py` model loop (`ALLOWED` toolset, no `place_order`); `app/semantic_brain.py` structured plan; `scripts/evaluate*.py`. Needs provider keys to exercise live. |
| P4 | Product UX: profile, chat, live cart, order review/history; Playwright | **Done** | `web/src/` (5 themes, ThemedSelect, no native `<select>`); e2e specs `web/e2e/*`. Run `npm run build` + `npm run test:e2e` on Windows. |
| P5 | One-change optimiser, Deadline Guardian, Hinglish, time-of-day; voice + shared carts as bonuses | **Done (core)** | `app/solvers.py`, `app/guardian.py`, `app/reorder_memory.py`, `app/decisions.py`; Hinglish via brain. Voice = infra built; agentic Voice OS now BUILT (Part B, runtime-unverified). |
| P6 | Freeze, clean clone, public HTTPS verify, docs, status matrix | **In progress** | This M3 doc suite is part of P6. README/ARCHITECTURE/HANDOFF/AI-USAGE sync still outstanding. |

## Milestone status
| Milestone | What | Status |
|-----------|------|--------|
| **M1** | Production semantic brain, geo-spatial, entity repair, city kitchens map, voice transport (Bhashini + browser) | **BUILT + Part-A hardened.** 2 bugs fixed (`entity_repair.py`, `kitchens.py`); big files cleared; static verifier green. |
| **M2** | Voice agent (wake word, hands-free navigation, continuous conversation, barge-in, privacy shield, spoken confirm) | **BUILT, rebuilt 26 Dec 2026** after the first version failed in use (it parsed `/api/chat` itself and read the wrong frame field). Now: `app/voice_intent.py` decides (LLM when a key is set, offline concept matcher otherwise), `app/voice_os.py` serves `/api/voice/{intent,wake,say,turn,onboarding}`, `web/src/voiceAgentCore.js` is the tested state machine, and tasks are handed to the unchanged Genie chat. Verified by real runs: 24 decision tests, 22 handler tests, 30 controller tests. **Not yet run:** the React glue (`npm run check`), the real server, a real microphone. `/api/chat`, MCP tools and `/api/voice/{transcribe,speak}` untouched. Stress Pillar 13 **[DEFERRED]**. |
| **M3** | 11-doc engineering + brutal limitations suite | **This suite.** |

## Part A audit (this branch) — chronological
1. Static verifier written + run → 0 structural failures across 55 `.py`.
2. Core brain path read line-by-line (`semantic_brain`, `planner`, `critic`, `main`, `catalogue`, `kitchens`, `entity_repair`).
3. `genie.py` + `geo_spatial.py` fanned out to subagents; every finding independently re-checked against source.
4. 2 real bugs fixed in-place; `entity_repair` fix proven by a behavioral smoke test.
5. `migrations.py` v13, `intent.py`, `voiceNormalize.ts`, frontend static invariants audited clean.
6. Overlay ZIP packaged (labeled static-checked, runtime-unverified).

## Outstanding (honest)
- Run the real suites on Windows/Postgres: `pytest tests/`, `scripts/stress_test_5000.py`, `npm run check`, Playwright.
- Sync `README.md`, `ARCHITECTURE.md`, `HANDOFF.md`, `docs/LIVE_E2E_REPORT.md`, `docs/AI-USAGE.md` to current state.
- On Windows: `npm run check`/`build`, `tests.test_voice_os`, `node --test e2e/voiceAgentCore.test.js`, the phase-12 Playwright spec, then a real microphone (steps in `docs/WINDOWS_RUN_GUIDE.md`). Then add stress Pillar 13 on a host where `scripts/stress_test_5000.py` runs.
