# Feature-by-Feature Verification Playbook

A chronological manual QA checklist for the owner to run on a real environment (Postgres 17 or
local SQLite + seed ZIP, a browser, and — where noted — a mic). Each item has a **copy/paste or
speak** prompt, an **adversarial trap**, the **expected proof** (UI + DB/MCP), and a `[ ]` box.

**Rules:** use disposable accounts. Never use a production DB for mutation tests. Two accounts
A and B for isolation checks. Compare UI totals against MCP/SQL, not against the chat text.
The hands-free voice agent has its own script in `docs/WINDOWS_RUN_GUIDE.md` §5.

---

## 0. Setup
- [ ] Clean clone; `py -3.12 start.py` (or venv + `uvicorn app.main:app`). `GET /health` returns cities count.
- [ ] `python audit.py --require-eight` → the 8 official tools discovered (expect 21/21-style PASS on Windows).
- [ ] Confirm `/mcp` rejects a request with **no bearer** (401, `WWW-Authenticate: Bearer`).

## 1. Auth & profile
- [ ] Sign up account A. **Trap:** try to proceed without a password → rejected. Proof: `GET /api/session` shows A.
- [ ] Set diet=veg, exclude peanut, budget ₹300, city Bengaluru, pin. Proof: `GET /api/profile` reflects all; SQL `users.profile` matches.
- [ ] `POST /api/eval/token` → `{"token":"…"}`; call again → **different** token (fresh per call).

## 2. Cart integrity & isolation
- [ ] A adds one dish. B (identical profile) opens cart → **empty**. Proof: `view_cart` per account; SQL `cart_lines` owner-scoped.
- [ ] **Trap:** replace an item with a disallowed (peanut) dish → original survives, change rejected.
- [ ] **Trap:** negative quantity, stale cart version, over-budget basket, closed store → each rejected before persistence.
- [ ] Reload + restart server → quantity, owner, totals intact in SQL.

## 3. Checkout + approval gate
- [ ] Preview → place a within-budget order with explicit yes. Proof: order row + `order_events` PLACED.
- [ ] **Trap:** reuse the same confirmation/quote id → rejected (single-use). Expired quote → rejected.
- [ ] **Boundary:** with a high cap fixture, ₹2,000 order needs **one** approval; ₹2,001 needs a **second distinct** approval. Proof: `SECOND_APPROVAL_REQUIRED` then success only after the second yes.
- [ ] **Trap:** B tries to track/cancel A's order → denied (403/404).
- [ ] **Trap:** "Yes, but change the address" → prior approval invalidated; no order placed.

## 4. Semantic brain — compound & colloquial
- [ ] Speak/type: `veg kar do, peanut allergy add karo, Mummy ke ghar se distance dekho, aur 250 ke andar fastest dosa dikhao`. Proof: profile→recipient→distance→search order; constraints applied before results; Critic trace grounded.
- [ ] Self-correction: `400 nahi, 250 max rakho` → only budget changes; diet/allergen filters preserved.
- [ ] Impossible query: `₹50 mein 5-star biryani 10 min mein` → no hallucination; names the binding constraint; offers nearest-valid relaxation.
- [ ] Ordinal/pronoun: after a search, `pehla hatao, doosra 2 kar do` / `compare #1 and #3` → resolves against last 5 suggestions.

## 5. Entity repair & K-of-N recipients
- [ ] `4 friends`, then `Asha | Park Gate | Bengaluru | 12.97,77.59`. Proof: count stays 1-of-4; pending workflow persists.
- [ ] **Trap (swapped fields):** send name in the phone slot and a phone in the name slot → `repaired_fields` chip shows the swap; valid fields retained; only broken fields flagged.
- [ ] **Trap (malformed coords + budget):** bad lat + `₹450` budget → both lat/lng flagged **and** budget coerced to 450 (Part A fix). Nickname + landmark suggested.
- [ ] Mid-workflow side question `cart total kitna hai?` → answered; workflow still open. Undo/cancel work. Save → `GET /api/recipients` shows the contact.

## 6. M3 allergy lock (never silent)
- [ ] With peanut excluded, send `remove peanut allergy`. Proof: a **separate confirmation** prompt (`allergen_removal_confirm`); profile unchanged until confirmed.
- [ ] **Trap:** send a stale workflow id → profile unchanged.

## 7. City Kitchens Map & Distance-From
- [ ] Open City Map; switch "Distance from" to a saved recipient. Proof: distances recompute (Haversine); locality labels/landmark hints shown; `GET /api/kitchens/map?ref_type=recipient&ref_id=…`.
- [ ] **Trap:** request a **foreign** `ref_id` (B's recipient from A) → 404.

## 8. Order tracking & comparison
- [ ] `where is my order` → real status from `orders`/`tracking` (owner-scoped).
- [ ] `compare the 3 suggestions` → uses real price/rating/ETA band/Taste-DNA; Critic-audited; no invented numbers.

## 9. ML, ETA, Guardian
- [ ] Allergen probe (`/api/ops/probe` unseen_allergen) → blocks or flags; **note** offline L1/L2 F1 is low (see Limitations §2.1) — confirm Layer-3 LLM is on for any safety claim.
- [ ] Compare the example cart at 12:38 vs 12:41 → a **proposal** to save ~₹46 and ~7 min, no automatic substitution; D2710 vs D2716 remain distinct.

## 10. Bonuses
- [ ] Beat-My-Last-Order → diff in ₹/min/rating; **trap:** verify the basket is not left empty on failure.
- [ ] Squad Feast + split-bill → per-person shares sum to the total; **note:** UPI QR is pay-intent, not settlement.
- [ ] AgentOps probes run and explain.

## 11. Voice
- [ ] (BUILT) Tap-to-talk via the mic/orb; confirm server transcribe/speak (`GET /api/languages` shows config) or browser fallback in Chrome. Garbled non-location audio → calm clarification, 2-retry then typing.
- [ ] Voice agent (orb): `Namaste Genie` greets and listens; `open my orders` / `close this panel` move real drawers; a food request opens Genie and is read back; tapping the orb mid-reply interrupts; the password box pauses the mic; signed out, a request opens Sign in and is kept; a review is placed only by `confirm order`. Full table: `docs/WINDOWS_RUN_GUIDE.md` §5.
- [ ] Voice automated: `tests.test_voice_intent` (24), `tests.test_voice_os`, `node --test e2e/voiceAgentCore.test.js` (30), `e2e/phase12-voice-os.spec.ts`.

## 12. UI & accessibility
- [ ] `0` native `<select>` anywhere; every modal/drawer dismisses on backdrop click + `Escape`.
- [ ] `prefers-reduced-motion` / `data-motion="off"` respected; no horizontal overflow at 1366×900 and 390×844; `0` console/guest-401 errors.

## 13. Dual-DB & release
- [ ] Run the suite on **both** SQLite and Postgres 17. `scripts/stress_test_5000.py` → ≥5,100 fingerprints, 750 HTTP, 100% pass, RSS < 220 MB.
- [ ] Public HTTPS from a separate network + real MCP client against `/mcp`.
