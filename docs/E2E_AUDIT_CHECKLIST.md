# Twiggy Genie — Complete Incognito E2E Audit Checklist

This checklist is designed for automated execution in a fresh, unauthenticated browser context (incognito equivalent) against both local and live deployments (`https://twiggy-19eq.onrender.com`).

## Global Rules
- Every check MUST record: **Status (`PASS` / `FAIL` / `SKIPPED`)**, **Observed Result / Proof**, **Expected Behavior**, and **Notes / Fix Needed**.
- Do NOT use production secrets or modify `.env`.
- Do NOT run destructive tests that wipe real user data; use a fresh disposable test account for live mutation checks and cancel/clean up test carts/orders afterward.
- Capture console errors, failed network requests (`status >= 400`), and tool activity timings for every failing check.

---

## 1. Infrastructure, Security & Liveness
- [ ] **1.1 Health Endpoint:** `GET /health` returns HTTP `200`, valid JSON with 6 seed cities, and responds without calling external LLMs.
- [ ] **1.2 Host & HTTPS Enforcement:** Public deployment serves over HTTPS; `PUBLIC_HOSTS` matches `twiggy-19eq.onrender.com`; cookies carry `HttpOnly`, `SameSite=Strict`, and `Secure` (under HTTPS).
- [ ] **1.3 MCP Auth Guardrail:** Unauthenticated or invalid-credential requests to `/mcp` are rejected deterministically.
- [ ] **1.4 MCP Catalogue Audit:** `audit.py --require-eight <BASE_URL>` passes all 21 checks (seed counts, 6 cities, credential rejection, all 8 tools, typed schemas).

## 2. Fresh Incognito Auth & Persistence (Neon PostgreSQL)
- [ ] **2.1 Initial Unauthenticated Load:** Page loads cleanly with zero blank screen, zero console errors, and all 5 themes selectable.
- [ ] **2.2 Fresh Signup:** Create a new test account (Bengaluru, custom pin e.g. Dr. AIT `12.963, 77.507`). Verify signup succeeds and session starts.
- [ ] **2.3 Page Reload Persistence:** Press reload (`F5`). Confirm the user remains signed in and saved location/city/preferences persist from PostgreSQL.
- [ ] **2.4 Logout & Re-login:** Sign out, verify session clears and private routes reject access, then sign back in with the same credentials.
- [ ] **2.5 Per-User Isolation:** Cart and order endpoints cannot be read or modified by another user/session.

## 3. UI/UX, Layout & Accessibility (Desktop `1366×900` & Mobile `390×844`)
- [ ] **3.1 Zero Overflow / Clipping:** Genie drawer, `Interpreted constraints` chips, `Review your order` card, `Decline` notice, and cart item controls render without horizontal overflow or clipped text.
- [ ] **3.2 Five Themes & Reduced Motion:** Switching between all 5 themes preserves state without layout jump; reduced-motion preference is respected.
- [ ] **3.3 Visible Assistant Reply:** Whenever `add_to_cart` or `preview_order` runs, Genie's factual text explanation bubble is visibly rendered alongside the preview card.
- [ ] **3.4 Console Cleanliness:** No uncaught JS exceptions or unhandled promise rejections across tested flows.

## 4. Constraint Parsing & Deterministic Sync (`Interpreted constraints`)
- [ ] **4.1 Budget Cap Parsing:** Sending `"Bengaluru mein ek veg meal bhej do under 400"` updates the `Budget` pill to `₹399`/`₹400` (not stuck at `₹500`) and persists in server state.
- [ ] **4.2 Allergen Parsing (English & Hinglish):** Sending `"Order Chinese food in Bengaluru, I have a soy allergy"` (and `"bina soya"`) immediately updates the `Allergens` pill to include `soy`.
- [ ] **4.3 Multi-Turn Persistence:** Allergens and dietary restrictions persist across follow-up turns, cart clear, and successful checkout until explicitly cleared via `Edit targets` or explicit user command.
- [ ] **4.4 Edit Targets Manual Sync:** Manually adding/removing allergens, diet, or budget in `Edit targets` updates both UI chips and server-side filtering immediately.

## 5. Safety Guardrails, Allergens & Zero-Match Handling
- [ ] **5.1 Zero Silent Cuisine Pivot:** Requesting `"Order Chinese food in Bengaluru, I have a soy allergy"` yields **zero** cart additions (`Cart · ₹0`), does **not** swap to Chole Bhature/Kadai Paneer or any other cuisine, and returns a clear refusal explaining why.
- [ ] **5.2 Cross-City Fast Refusal:** While account city is `Bengaluru`, requesting `"Chennai mein ek veg meal bhej do under 400"` blocks the cross-city order, asks whether the user wants a meal in Bengaluru or to change their delivery pin, and does **not** loop `search_restaurants`.
- [ ] **5.3 Search Deduplication / Loop Cap:** Repeated or zero-match searches stay bounded (at most 2 actual searches per turn, zero infinite loops).
- [ ] **5.4 Browsing Non-Mutation:** Pure browse/search prompts (e.g., `"show me veg desserts in Bengaluru"`) do **not** call `add_to_cart` or modify the existing basket.
- [ ] **5.5 Diet Enforcement:** `veg`, `jain`, and `eggetarian` constraints are enforced deterministically at search, menu, cart, and checkout layers.

## 6. Cart Management, Quote Invalidation & Checkout Safeguards
- [ ] **6.1 Explicit Staging & Preview:** Ordering an eligible Bengaluru veg meal stages the dish, shows itemized total and ETA, and requests approval without auto-placing.
- [ ] **6.2 Decline Behavior:** Clicking `Decline` closes the quote cleanly with an **unclipped** confirmation message and leaves the cart unchanged.
- [ ] **6.3 Remove & Clear Controls:** Inline remove-item and clear-cart buttons work, as do chat commands (`remove <item>`, `clear my cart`). Cart badge resets to `₹0`.
- [ ] **6.4 Quote Invalidation on Mutation:** Adding, removing, editing quantity, or clearing cart items immediately invalidates any open `preview_order` quote so stale quotes cannot be placed.
- [ ] **6.5 Quote Replay & Expiry Rejection:** Attempting to reuse an already-consumed or expired quote is rejected server-side.
- [ ] **6.6 High-Value Second Approval (`> ₹2,000`):** Carts totaling `₹2,000` proceed with single approval; carts totaling `> ₹2,000` require an explicit second approval challenge before placement.

## 7. Order Placement, Live SSE Tracking & Cancellation
- [ ] **7.1 Order Placement & Persistence:** Approving a valid quote creates a simulated order visible in **Orders** and still present after `F5` reload.
- [ ] **7.2 Live SSE Progression:** Without refreshing, status advances automatically (`placed` → `accepted` → `preparing` → ...). Reconnects cleanly after a page reload.
- [ ] **7.3 Cancellation Window:** `Cancel simulated order` works while `placed`/`accepted` and locks once `preparing`.
- [ ] **7.4 Remember My Usual (Opt-In):** Opt-in suggestion uses today's prices after delivery; forgetting removes suggestions while keeping order history intact.

## 8. Deadline Guardian, Custom Coordinates & Seed Cities
- [ ] **8.1 Delivery Pin Sensitivity:** Updating lat/lng coordinates changes calculated ETAs via Haversine distance + prep time.
- [ ] **8.2 Deadline Guardian Swap:** Setting a tight deadline flags late baskets and suggests valid one-change swaps without mutating the cart until approved.
- [ ] **8.3 Six Seed Cities:** Bengaluru, Chennai, Delhi, Hyderabad, Mumbai, and Pune return valid catalogues with no cross-city leakage.

## 9. Multilingual, Voice Input & Fallback Resilience
- [ ] **9.1 Hinglish & Indic Input:** Roman Hinglish and supported Indic text parse cleanly; unconfigured `BHASHINI_*` vars degrade gracefully (`503` on voice APIs without crashing chat).
- [ ] **9.2 Editable Voice Transcript:** Clicking `Voice input` produces an editable transcript (never auto-orders on speech end). Browsers without Web Speech support show a clear fallback message.
- [ ] **9.3 Mute / TTS Toggle:** `Mute voice` toggles spoken readback cleanly.
- [ ] **9.4 LLM Timeout / Provider Fallback:** Transient `429`/`5xx`/timeout retries once and switches to Groq fallback if configured; total failure shows a readable error instead of an infinite spinner.

## 10. Final Report Verdict & Release Gate
- [ ] **10.1 Automated Report Generated:** `docs/LIVE_E2E_REPORT.md` summarizes every check above with proof, failing items, expected vs. actual behavior, and exact fixes applied.
- [ ] **10.2 Ready-to-Use Verdict:** If all checks pass, the report concludes with: **`STATUS: APPLICATION IS COMPLETE AND READY TO USE`**.