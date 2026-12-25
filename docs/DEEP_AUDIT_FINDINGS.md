# Milestone-1 hostile re-audit (current branch, MacBook resume)

**Static-checked, runtime-unverified** (audit host: Python 3.9, no deps/Node/Postgres/browser).
A static verifier (`py_compile` on all 55 `.py`, AST import-symbol resolution, FastAPI
route-collision, dual-DB SQL heuristic, stub/secret/native-`<select>` scans) reported
**0 structural failures** (320 imported symbols resolve; 21 app routes, 0 collisions; 0 stubs;
0 secrets; `NATIVE_SELECT_HITS=0`). The 3 SQL warnings are false positives (dialect-guarded
`PRAGMA`/`autoincrement`).

Two real defects were found and fixed; the big files were cleared.

| Area | Result |
|------|--------|
| `app/entity_repair.py` | **FIXED** — `repair_fields` early-returned on malformed coordinates, dropping budget coercion + other broken-field detection (violates the lossless/pinpoint contract). Now accumulates `coord_broken` and continues. Verified by a behavioral smoke test. |
| `app/kitchens.py` | **FIXED** — latent `UnboundLocalError` on `prep` when `project()` is called with a provided payload and a dishless restaurant; `prep` now computed unconditionally. (This is the same `app/kitchens.py` path the KeyError note below flagged.) |
| `app/genie.py` (subagent + spot-check) | No confirmed defect. Verified live: `commerce.Limits.profile` re-unions permanent allergens; `place_order` excluded from the model `ALLOWED` set (`app/genie.py:33`); provider `edit_cart action=limits` refused; second-approval (>₹2,000) intact. |
| `app/geo_spatial.py` (subagent) | No CRITICAL/HIGH. BallTree km↔radian units, Haversine, router owner-isolation (404 on foreign ids), empty-dish guards, dual-DB JSON all verified safe. One MEDIUM (sync DB I/O inside `async`) → see `docs/LIMITATIONS_FAILURES_AND_REALWORLD_GAPS.md` §0.3. |
| `app/migrations.py` v13 | Dual-DB safe (`ALTER … ADD COLUMN {TEXT|REAL}` guarded by `inspect()`, omits `NOT NULL`; PRAGMAs dialect-guarded). |

The baseline audit that follows is retained as historical evidence.

---

# Production brain audit at 4bc6697

Evidence below uses baseline line numbers. Reproduce with `git show 4bc6697:app/genie.py` and the initial `tests.test_production_brain` run in an isolated database. Three tests failed in 3.377 seconds with exit 1. The noise case received an error before reaching the no-lookup assertion. The missing flags and missing map endpoint failed independently.

## Routing and safety

|Priority|Location|Failure or risk|Required change|
|---|---|---|---|
|High|app/genie.py:655–675|Text clears retries while voice scores every token before intent. A confirmation returns before cart or diet edits.|Classify once for both sources and scope matching to a planned entity.|
|High|app/geo_spatial.py:1493–1534,1557–1591|Mixed candidates include cached places and menu entries. Even an unmatched non-place span can trigger OSM and a score of 0.68 can generate a chip.|Only resolve a named place. Never pass general transcript chunks to a geocoder.|
|High|app/genie.py:677–704,705–790,797–847|Outlet selection, fence clear, reorder parsing, city and shop detection, cart grammar and meal composition can consume compound turns before model planning.|Demote to compatibility processing. Plan new turns before these paths.|
|High|app/genie.py:849–896,898–1042,1065–1254,1339|Budget updates, exclusion changes, habit logic and branch/search execution precede the general model call. The extractor at 799 is conditional.|Plan edits and execute restrictions before any read. Keep explicit review validation at 616–648 outside model authority.|
|High|app/auth.py:202–208, app/preferences.py:136–165|Profile replacement can drop restrictions. Recipient validation accepts unrelated city and coordinates. No workflow retains valid fields.|Stage sensitive changes and validate pins before saving drafts.|
|High|app/genie.py:241–256|Busy lease is conversation-specific. Owner-wide memory could be overwritten by simultaneous conversations.|Serialize owner turns and bind confirmations to the current draft.|

## State and feature review

|Surface|Evidence and risk|
|---|---|
|Chat|web/src/Checkout.tsx:263–283,331–349 applies partial cart fields and finally refreshes only the basket. Diet, exclusions, budget and deadline do not invalidate every browse result. Profile, recipients, spots and order history lack a common mutation signal.|
|Account|web/src/Shop.tsx:116–139 turns failed hydration into empty recipients, spots and fences. web/src/main.tsx:491–506 keys browse requests to filters and session without an explicit mutation revision.|
|Map|app/main.py:277–298 computes only fence distance. app/geo_spatial.py:947–980 returns coordinates on misses and awaits reverse lookup. Saved spots at 1826–1829 rely on ASCII normalization. Corridor at 1893–1915 treats a special end label as Home, bypassing nickname resolution.|
|Deadline|app/guardian.py:49–57,62–79 distinguishes a city-wide advisory from a compatible same-family swap. Recomputed fingerprints include the entire timed cart. Recheck proposals at acceptance.|
|Beat Last|app/reorder_memory.py:205 broadens same-cuisine scope on empty results. web/src/BeatLastCard.tsx:94 clears the existing basket before a separate add, so failure can leave it empty.|
|Group and split|app/solvers.py:149–161 checks group cost. At 239–242 a zero quantity becomes one and negative shares are clamped. Exact apportionment alone cannot validate input.|
|Telemetry|app/ops.py:97–99 silently drops write failures. app/genie.py:1582 equates zero model calls with a cache hit without evidence.|

These are source review findings unless a reproduction is stated. No paid provider or production database was used.

## Recheck on the feature branch

|Observation|Evidence after changes|
|---|---|
|Modalities diverged|The source branch was removed from `Session.process` in `app/genie.py:626`. The call now enters `plan_turn` in `app/semantic_brain.py:265`. The noise test asserts no locality resolution. The stress harness compares 400 offline pairs.|
|Overlapping place tokens|The first regression pass found a cached neighbourhood eclipsing a longer landmark. Area candidates now require comparable spans. The full landmark test and the two-retry test passed.|
|Premature routing|Structured plans run before `process_catalogue` at `app/genie.py:720`. Compatibility processing still exists for offline catalogue interactions and older tool-call responses. The vocabulary restriction is not fully met.|
|Stale state|Completion flags trigger sync in `web/src/Checkout.tsx`. The browser test checks a recipient through an independent REST read. A separate full run exposed a city race. The old menu and new active-city index produced a KeyError in `app/kitchens.py:64`. Browse now checks the current city and retries once before projecting.|
|Map privacy and controls|The first full browser run resolved City to two buttons. List and City Map now use a radio group with keyboard navigation. External tile requests failed in the sandbox and automatic review rejected disclosing the viewport to the tile provider. Both maps start on a local projected grid. Street tiles are opt-in.|
|Telemetry|AgentOps warns on write failure without printing event data. The chat handler reports cache state as unknown unless a cache hit is measured.|
|Remaining review|The original Beat Last clear/add sequence, scope broadening, solver input normalization and corridor end-label grammar remain review findings. No new atomicity claim is made for them.|

### Manual checks for the owner

1. In a disposable account with peanut excluded, send `remove peanut allergy`. Reopen Genie and verify the separate removal prompt. Send a stale workflow ID through a test client and check that the profile remains unchanged.
2. Send `4 friends` followed by `Asha | Park Gate | Bengaluru | 12.97,77.59`. Ask `cart total?`. Check the count is still one of four. Add a nickname, then save the draft. Verify the saved contact in Profile.
3. Compare a home kitchen with a saved reference in Explore. Check the distance changes, then open the menu and compare its delivery ETA with the actual checkout pin.
4. In a new browser session request the saved pin by ID. Expect a denial. Never reuse credentials from a production session.
5. Use a changed menu price in an isolated database and request a fresh quote. Confirm an old preview cannot authorize a changed basket.
