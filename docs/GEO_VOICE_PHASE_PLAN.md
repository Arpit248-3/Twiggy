# Twiggy Genie — Geo-Spatial, Multi-Branch & Voice Resilience Phase Plan

## Step 0 — Baseline Inspection & Living Specs (Turn 1)
- [x] Inspect `data/twiggy_genie_v1.zip` (`restaurants.json` 120 rows, `dishes.json` 3,000 rows), `app/migrations.py` (highest version `10`), `app/ml_location.py`, `app/ml_allergens.py`, `app/ml_bandit.py`, `app/solvers.py`, `app/critic.py`, `app/intent.py`, `app/genie.py`, `app/commerce.py`, `app/preferences.py`, `app/main.py`, and `web/src/MapLocationPicker.tsx`
- [x] Measure per-city bounding boxes, centroids, spans, and brand-name distributions across all 6 seeded cities (`Bengaluru`, `Chennai`, `Delhi`, `Hyderabad`, `Mumbai`, `Pune`)
- [x] Verify installed `scikit-learn` (`1.7.2`) `BallTree(metric="haversine")` and `FastAPI` (`0.141.1`) signatures; install & pin `rapidfuzz==3.13.0`
- [x] Create `docs/GEO_VOICE_ARCHITECTURE.md`, `docs/GEO_VOICE_FEATURES.md`, and `docs/GEO_VOICE_PHASE_PLAN.md`

## Phase 1 — 5-Layer Geo-Spatial ML & Voice Foundation (Turn 1)
- [x] Pin ONLY `rapidfuzz==3.13.0` in `requirements.txt` (zero `torch`/`transformers`/`sentence-transformers`)
- [x] Add sequential idempotent Migration Version `11` in `app/migrations.py` (`geo_locality_cache`, `restaurant_geo_cache`, `saved_spot_nicknames`, `user_geo_session`) compatible with SQLite & PostgreSQL 17
- [x] Implement `app/geo_spatial.py` (Layer 1 phonetic transducer + `rapidfuzz` + `char_wb` TF-IDF, Layer 2 city-locked Photon/Nominatim geocoder + SQL cache, Layer 3 `BallTree(metric="haversine")` circle & corridor queries, Layer 4 algorithmic brand grouping & joint scorer)
- [x] Integrate Layer 5 `geo_grounding_verified` into `app/critic.py` and `app/genie.py`

## Phase 2 — All 8 Features End-to-End (Turn 1)
- [x] Feature 1 & 2: Multi-branch `branch_disambiguation` card + `POST /api/session/select-outlet` + Deadline-aware `Deadline Pick` & shortfall/What-If integration
- [x] Feature 3 & 4: Area-fence mode (`POST /api/session/area-fence`, `/api/browse`, `/api/chat`, `/api/genie`) + Landmark-anchored ordering (`2.0 km` default, `3.5 km` expansion suggestion) without altering Home pin or triggering false cross-city errors
- [x] Feature 5: Honest "Same Name, Wrong Locality" Guard (`wrong_locality_guard`) with `BallTree` 3.0 km check + 1-tap actions + `0` cart mutations
- [x] Feature 6: Voice rescue chips (`POST /api/voice/disambiguate` + `/api/chat` `source="voice"`) with `0.60–0.87` confirmation band & 2-retry typing-fallback cap
- [x] Feature 7: Strictly owner-scoped Saved Spot Nicknames (`GET/POST/DELETE /api/spots`) with 0-OSM-call chat/voice resolution
- [x] Feature 8: "On My Way Home" Corridor Search (`POST /api/location/corridor-search` + Genie chat integration) enforcing hard diet, allergies, dislikes, budget, and deadline

## Turn 1 Verification & Checkpoint Gate (Measured Outputs)
- [x] Add `tests/test_geo_voice_features.py` covering all 8 features + `geo_grounding_verified` invariant across SQLite & PostgreSQL 17 (`8/8` pass in `18.803s`)
- [x] SQLite (`.\.venv\Scripts\python.exe start.py test`): `80/81` passed (`166.314s`, exit `1` solely due to untouched pre-existing wall-clock `tests.test_top1_features.DecisionTests.test_learning` between `11:00–16:00` IST when `ml_bandit.py` uses `target=0.75`; verified `test_learning` passes at `10:00 IST` without code edits; all `8/8` new geo/voice tests & `72/72` other baseline tests passed)
- [x] PostgreSQL 17 (`$env:PG_BIN="C:\Program Files\PostgreSQL\17\bin"; .\.venv\Scripts\python.exe scripts\test_postgres.py`): `80/81` passed (`166.703s`, same untouched `11:00–16:00 IST` `test_learning` failure only; all `8/8` new geo/voice tests & `72/72` other baseline tests passed, cluster stopped cleanly)
- [x] `.\.venv\Scripts\python.exe scripts\evaluate_deadlines.py`: `59/59` (`{'OFFER_SWAP': 10, 'NO_SINGLE_SWAP': 9, 'KEEP_CART': 40}`, `failures []`, exit `0`)
- [x] Isolated local Uvicorn (`TWIGGY_SKIP_DOTENV=1`, disposable SQLite DB, port `8789`): `GET /api/ml/metrics` reported `rss_mb=170.61` (`< 220 MB`), `train_seconds=0.369`, `row_macro_f1=1.0`, `unseen_dish_macro_f1=0.4794`; `audit.py --require-eight` passed `21/21` (exit `0`), clean Uvicorn shutdown
- [x] Zero-Hardcoding Diff Audit on `git diff` + `app/geo_spatial.py`: `0` hardcoded locality/landmark/brand/phrase dictionaries and `0` secrets; `data/twiggy_genie_v1.zip` untouched

## Phase 3 — Frontend UI & Playwright E2E across 5 Themes (Turn 2 — Complete)
- [x] Fix `test_learning` wall-clock determinism in `tests/test_top1_features.py` across morning (`09:00 IST`) and afternoon (`14:00 IST`) regimes (`81/81` SQLite & PostgreSQL 17)
- [x] Build bespoke 5-theme UI components across `ember`, `candy`, `garden`, `wok`, and `dosa` (`0` native `<select>`, universal backdrop/`Escape` dismissal, `prefers-reduced-motion` / `data-motion="off"`, zero horizontal overflow on `1366×900` & `390×844`):
  - `web/src/Checkout.tsx`: Multi-Branch `branchDisambigCard` (`Closest`, `Best Rated`, `Fastest ETA`, `Deadline Pick` + `selectOutlet`), Active Area-Fence / Landmark pill (`2.5 / 3.5 / 4 / 6 km`, mini-map `L.circle`, Clear), Honest `wrongLocalityCard` (distance/ETA + 2 recovery actions), and `voiceRescueStrip` (`Yes, use <candidate>`, `Other match`, `Pick on Map`, `Type instead`, bilingual 2-retry input focus)
  - `web/src/MapLocationPicker.tsx` & `web/src/Shop.tsx`: Saved Spot Nicknames strip (`POST/DELETE /api/spots`), `L.circle` area-fence overlay & `L.polyline` corridor rendering with Leaflet cleanup (`zoomAnimation: false`, `invalidateSize({ animate: false })`)
  - `web/src/CorridorPanel.tsx` & `web/src/main.tsx`: Shared "On My Way" route panel (`Start` GPS/search/saved spot -> `Destination` Home/saved spot, `1 / 1.5 / 2.5 km` corridor width, annotated stop cards with `detour_km`, `route_progress_pct`, `eta_min`, 1-tap menu inspect, and Explore Area-Fence pill + anchor distance badges)
  - `web/src/Decisions.tsx`: Dynamic Critic check denominator `{checks}/{data.critic_checks.length}` (`6/6` non-geo, `7/7` geo-grounded)
- [x] Add `web/e2e/phase8-geo-voice.spec.ts` covering Saved Spots reload persistence, Area-Fence resize/clear, On My Way corridor route polyline & stops, Multi-Branch card, Wrong-Locality Guard, and 2-retry Voice Rescue across desktop (`1366×900`) and mobile (`390×844`) across all 5 themes (`2/2` pass, `0` console/page errors, `0` native `<select>`)

## Phase 4 — Live Playwright MCP QA, Full Regression Verification & Release (Turn 2 — Complete)
- [x] Live interactive `playwright` MCP visual inspection (`browser_navigate`, `browser_resize`, `browser_click`, `browser_snapshot`, `browser_console_messages`, `browser_take_screenshot`) at `1366×900` & `390×844`: fixed guest 401 calls in `web/src/Shop.tsx`, aligned Explore `.corridorPanel` button/rating styles in `web/src/shop.css`, prevented Hinglish budget/filler false-positive OSM matches (`400 mein`, `pet bhar`, `mujhe`) in `app/geo_spatial.py` & stale `fromVoice` state in `web/src/useVoiceGenie.ts`, and eliminated Leaflet unmount `_leaflet_pos` race in `web/src/MapLocationPicker.tsx`
- [x] `cd web && npm.cmd run test:unit && npm.cmd run check && npm.cmd run build`: `2/2` unit tests, `tsc --noEmit` exit `0`, Vite `2,141` modules built in `7.50s` (`dist/assets/index-C2VITJR-.js 666.97 kB`, `dist/assets/index-0j4c7nTe.css 121.33 kB`)
- [x] `.\.venv\Scripts\python.exe start.py test` (SQLite): **81/81 passed** (`162.005s`, exit `0`)
- [x] `$env:PG_BIN="C:\Program Files\PostgreSQL\17\bin"; .\.venv\Scripts\python.exe scripts\test_postgres.py` (PostgreSQL 17): **81/81 passed** (`169.273s`, exit `0`)
- [x] `.\.venv\Scripts\python.exe scripts\evaluate_deadlines.py`: **59/59 passed** (`OFFER_SWAP=10`, `NO_SINGLE_SWAP=9`, `KEEP_CART=40`, `failures []`, exit `0`)
- [x] Isolated local Uvicorn (`TWIGGY_SKIP_DOTENV=1`, port `8792`, cleanly terminated):
  - `GET /api/ml/metrics`: `BOOT_RSS_MB=170.06` (`< 220 MB`), `POST_CHECKOUT_RSS_MB=61.7`
  - `.\.venv\Scripts\python.exe audit.py --require-eight http://127.0.0.1:8792`: **21/21 PASS** (exit `0`)
  - `.\.venv\Scripts\python.exe -m tests.live_checkout 8792`: **PASS** (exit `0`)
  - `npx.cmd playwright test --workers=1 --reporter=line`: **48/48 passed in 7.3m** across `laptop` (`1366×900`) and `phone` (`390×844`) (exit `0`)
- [x] Final hygiene & release: `ZERO_DICT_HITS=0`, `SECRET_HITS=0`, seed ZIP SHA-256 unchanged (`C05D33D4...68F`), `Twiggy-Genie-Implementation-Playbook (1).pdf` untracked, docs updated, committed & pushed to `origin main`
