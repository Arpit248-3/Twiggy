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

## 8. What changed on 26 December (be ready to open the file)

| If asked | Answer | Open |
|---|---|---|
| "Can the model place an order?" | No. It has 19 functions and none places an order. Only `Session.process` does, with the sealed review id from my screen plus Approve or an exact yes word. | `app/brain_tools.py` `TOOLS`; `app/genie.py` `approval()` |
| "What if the model lies in the reply?" | It does not write the reply. The server does, from tool results. The model only translates it, and code rejects a translation with a new number, a missing price, an added question or an order claim. | `brain_tools.narration_problem` |
| "Can a prompt make Genie drop my allergy?" | Removing an allergy, loosening diet, raising the saved budget are staged and need my yes within 10 minutes. A yes with nothing staged does nothing. | `semantic_brain.apply_update`, `confirm_workflow` |
| "Why did ₹300 show nothing but ₹500 showed cheaper dishes?" | Old bug: the smaller of old and new cap was kept, and nothing explained an empty result. Now a new price replaces the old one, the saved budget is the ceiling, and an empty result names the cheapest real price. | `execute` (Search), `why_empty` |
| "What breaks first?" | The model provider's rate limit. Then the turn falls to the offline brain: dumber, still safe. Then one worker with synchronous DB calls on the free instance. | `plan_turn`, `docs/GENIE_BRAIN_V2.md` |
| "Is the voice recognising me among other people?" | No, and I do not claim it. Voice focus is a loudness gate plus the browser's echo cancellation and noise suppression. | `web/src/voiceFocus.js` |
| "What is simulated?" | Payment mode, delivery, courier route. All labelled on screen and in the API. | `Order.simulated`, `payment_mode`, `route.simulated` |

Two owner tests were changed on purpose on 26 Dec; say so if asked:
`tests/test_change.py::test_unsupported_allergen` (an unknown allergy word is now kept as a custom
exclusion and the token is issued, instead of 422) and
`tests/test_production_brain.py::test_strict_planning_transport…` (planning now makes two primary
calls before the fallback).
