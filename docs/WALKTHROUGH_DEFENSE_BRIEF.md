# Walkthrough Defense Brief

For the live 15–20 minute camera/mic walkthrough (one attempt). This is **your** project — the
competition requires you to understand and defend every change. This brief is a study aid, not a
script to read; the examiner will probe whether you *understand* the code, so be ready to open
the file and explain it.

> Honesty rule: if asked about something that is simulated, not settled, or not yet built, say
> so plainly. The architecture is defensible precisely because its boundaries are honest. Do not
> claim the voice agent works until you have run it yourself (`docs/WINDOWS_RUN_GUIDE.md`); its logic
> is unit-tested but its wiring into the app was written without a compiler or a live server.

---

## 1. The 90-second thesis
"Twiggy Genie is a food-ordering agent where **SQL owns the menu and state, the server owns
eligibility/totals/ETA/approval, and the model only *proposes* structured tool calls.** The
model literally cannot place an order — `place_order` is not in its toolset. Safety invariants
(allergens, budget, approval) are enforced in Python, not trusted to the LLM."

## 2. Five invariants you must be able to prove on screen
1. **No auto-order.** Open `app/genie.py:33` — `ALLOWED` has no `place_order`. Placement is the
   deterministic human-approval path only; >₹2,000 needs a second distinct approval (`app/orders.py`).
2. **No silent allergy removal.** `remove peanut allergy` → `allergen_removal_confirm` workflow
   (`app/semantic_brain.py stage_allergies`). Profile unchanged until confirmed.
3. **Permanent allergens can't be relaxed by a session limit.** `app/commerce.py Limits.profile`
   re-unions `p.allergens`. Show it.
4. **Owner isolation.** Foreign recipient/spot/order id → 403/404 (`app/kitchens.py resolve_pin`,
   router endpoints).
5. **Injection can't mutate state.** Untrusted restaurant prose is sanitized; the model is
   blocked from `edit_cart action=limits` (`app/genie.py:1461`).

## 3. The one real failure to present (required by P6)
Use the **Part A `entity_repair` bug** — it's real, you fixed it, and it's easy to reproduce:
- **Before:** on malformed coordinates, `repair_fields` early-returned `["lat","lng"]` and
  silently dropped budget coercion and other swapped-field repairs.
- **After:** it accumulates `coord_broken` and continues, so a payload with bad coords **and** a
  swapped name/phone **and** a `₹450` budget now reports all broken fields, repairs the swap, and
  coerces the budget. Proven by a behavioral smoke test.
- **Lesson:** an early return inside an `except` is a classic "lossless-repair" violation.

## 4. Demo order (safe path, no surprises)
1. Sign up → set diet/allergen/budget. 2. Compound Hinglish turn (profile+search). 3. Add to
cart → preview → place with explicit yes. 4. Show the Critic trace. 5. Allergy-removal
confirmation. 6. City Map + Distance-From. 7. Beat-last / split-bill. **Keep the typing fallback
visible** — it's the guaranteed path.

## 5. Questions you will likely get — crisp answers
- *"Is the payment real?"* No — UPI QR is a pay-intent URI + manual "Paid"; no bank settlement.
  (Limitations §1.2.) Month-1 roadmap: Razorpay capture webhooks + reconciliation.
- *"Is delivery real?"* Simulated lifecycle + test clock, clearly labeled. No rider GPS.
- *"How accurate is allergen detection offline?"* Layer-1/2 unseen-dish F1 is low; Layer-3 LLM
  does the heavy lifting. If the LLM is down, the safe behavior is to **not** claim safety.
- *"Does voice work hands-free?"* Yes, in Chrome/Edge while the tab is open: say "Hey Genie", then talk.
  The server decides what each sentence means (a model when a key is set, a small offline matcher
  otherwise); screens open through the app's own state; food requests go to the same Genie chat as
  typing. It never orders by itself: only the exact phrase "confirm order" approves a review.
- *"Will it scale?"* Not on Render Free — 1 worker + some sync DB blocks cap concurrency
  (Limitations §0.3, §4.1). The architecture scales with a paid host + async DB + Redis.
- *"What's hardcoded?"* No intent/slang/locality dictionaries. Offline uses TF-IDF over action
  prototypes + structural regex; business labels (diets, allergens, demo pins) are documented
  and allowed.

## 6. What NOT to claim
- Don't call the voice agent "working" beyond what you have personally run. Don't claim Groq/Sarvam/Bhashini speech unless those keys are set and you heard them. Don't claim it understands every language without a model key.
- Don't present the stress run as a throughput or production-accuracy result — it's a local,
  offline invariant harness (5,100 cases, 100% assertions, `evidence/stress_test_5000.json`).
- Don't call the overlay "verified" — it's **static-checked, runtime-unverified**; the real
  proof is the owner running `pytest`/Playwright/Postgres on Windows.

## 7. Pre-flight (the night before)
- [ ] Clean clone boots; `/health` OK; `audit.py --require-eight` passes on Windows.
- [ ] One real approved order end-to-end on a disposable account.
- [ ] Both maps render without external tiles; themes switch; no console errors.
- [ ] Rehearse the 2-minute demo (PHASES.md p72) and the independent backup (p71).
- [ ] Have `app/genie.py:33`, `app/commerce.py Limits.profile`, and the `entity_repair` diff open in tabs.
