# Twiggy Genie — Geo-Spatial, Multi-Branch & Voice Feature Specifications

> Functional specification, API & NDJSON contracts, edge cases, and Turn 2 5-theme UI handoff spec.

---

## 1. Feature Specifications & API / NDJSON Contracts

### Feature 1 — Multi-Branch "Which Outlet?" Disambiguation Card
- **Trigger:** User names a restaurant or brand in English/Hinglish and `> 1` open outlet matches its normalized brand group in `active_city`.
- **Behavior:** Never auto-picks an outlet and never mutates the cart. Emits `branch_disambiguation` card and stores `pending_disambiguation` in `conversations.state`.
  - If only **1** open outlet matches (e.g. `"Sweet Kitchen"` in Delhi where `R039` is closed and `R081` is open, or explicit `"Dosa Junction 97"`), routes cleanly to that single outlet.
  - If **0** outlets match (e.g. `"Meghana Foods"` in the official 120-row seed vs `"Meghana"` in a 3-outlet test fixture), states honestly that no matching restaurant exists in `active_city` and surfaces closest eligible fuzzy/semantic cuisine or dish matches (zero hallucination).
- **NDJSON Frame (`type: "branch_disambiguation"`):**
  ```json
  {
    "type": "branch_disambiguation",
    "brand_query": "Dosa Junction",
    "brand_root": "dosa junction",
    "deadline_min": null,
    "all_miss_deadline": false,
    "shortfall_min": null,
    "outlets": [
      {
        "restaurant_id": "R007",
        "name": "Dosa Junction 7",
        "cuisine": "Desserts",
        "locality_label": "Bengaluru (12.929, 77.593)",
        "distance_km": 4.79,
        "travel_min": 15,
        "min_prep_min": 10,
        "eta_min": 25,
        "rating": 3.6,
        "eligible_dish_count": 11,
        "badges": ["Closest", "Fastest ETA"],
        "fits_deadline": true,
        "deadline_shortfall_min": 0,
        "recommended_reason": null
      }
    ]
  }
  ```
- **Endpoint `POST /api/session/select-outlet`:**
  - Request: `{"restaurant_id": "R097"}` (strict `extra="forbid"`).
  - Validates restaurant exists, belongs to effective `active_city`, and is open (`404`/`422` otherwise).
  - Persists `selected_outlet` in `user_geo_session`. Does not modify cart lines.
  - Response: `{"ok": true, "selected_outlet": {...}, "cart": {...}}`.
- **Chat Reply Resolution:** Replying with `"2"`, `"Dosa Junction 97"`, `"closest"`, `"best rated"`, `"fastest"`, or `"deadline pick"` selects that outlet cleanly without hitting an LLM loop.

---

### Feature 2 — Deadline-Aware Branch Auto-Suggest
- **Trigger:** Active deadline or ETA constraint (from utterance e.g. `"within 28 mins"` / `"by 1:15pm"` or active `cart.limits`) during branch disambiguation.
- **Computation:** `total_eta = min_eligible_prep_min + travel_min` (or specific dish's `prep_minutes + travel_min` when dish is specified) computed from the active delivery pin.
- **Behavior:**
  - If `>= 1` outlet satisfies `total_eta <= deadline_min`, the highest-utility fitting outlet receives the **`Deadline Pick`** badge and a factual `recommended_reason` (specifically explaining when a farther-but-faster kitchen beats the deadline while a closer branch misses it).
  - If **0** outlets fit the deadline, `all_miss_deadline: true`, `shortfall_min: min_eta - deadline_min` is reported honestly in prose and payload, and counterfactual time-relaxation cards (`counterfactual_cards`) are attached.

---

### Feature 3 — "Area-Fence" Mode
- **Trigger:** English/Hinglish spatial containment cues (e.g. `"Vijayanagar ke andar veg khana"`, `"only within Indiranagar"`, `"sirf Koramangala mein"`), or `POST /api/session/area-fence`.
- **Resolution:**
  1. Check user's `saved_spot_nicknames` first (0 OSM calls).
  2. Resolve via Layer 2 city-locked OSM (`bbox` + `bounded=1` inside `active_city`). Tagged `in_city_locality` — never triggers false cross-city prompts.
  3. Filter via Layer 3 `BallTree.query_radius(active_city, lat, lng, radius_km)` with default `radius_km = 2.5` (adjustable presets `2.5 / 4.0 / 6.0` km, or `0.5–25.0` km).
- **Invariants:**
  - **NEVER** overwrites the user's saved Home delivery pin (`users.profile.lat/lng/address`).
  - Delivery ETA still uses the active delivery pin; filtering strictly enforces `BallTree` membership inside the fence.
- **Endpoint `POST /api/session/area-fence`:**
  - Request: `{"action": "set"|"resize"|"clear", "query": "...", "label": "...", "lat": 12.97, "lng": 77.53, "radius_km": 2.5, "mode": "area_fence"|"landmark"}`.
  - Response: `{"active_area_fence": {...}|null, "restaurant_count": int, "suggested_radius_km": float|null, "cart": {...}}`.
- **Browse & Chat Integration:**
  - `/api/browse` applies active `area_fence` via `BallTree` and includes `"active_area_fence": {...}|null` in JSON response.
  - `/api/chat` emits NDJSON `{"type": "area_fence", "area_fence": {...}|null, "restaurant_count": int, "suggested_radius_km": float|null}`.
  - `/api/genie` includes `active_area_fence`.

---

### Feature 4 — Landmark-Anchored Ordering
- **Trigger:** Landmark/POI proximity phrasing (`"near Vijayanagar Police Station"`, `"Orion Mall ke paas"`, `"close to Metro"`, etc.).
- **Behavior:**
  - Resolves in-city landmark via Layer 2 (`relation="in_city_landmark"`).
  - Queries `BallTree` with default `radius_km = 2.0`.
  - If `0` open/eligible restaurants sit within `2.0 km`, sets `suggested_radius_km = 3.5` and reports the nearest expansion option honestly.
  - Every matching restaurant carries `distance_from_landmark_km` (distance to landmark pin) alongside delivery `eta_min` (travel from delivery pin + prep).

---

### Feature 5 — Honest "Same Name, Wrong Locality" Guard
- **Trigger:** User specifies BOTH a shop/restaurant/brand name AND a locality/landmark (e.g. `"order from Chaat Hub 1 in Koramangala"`, `"Dosa Junction 97 near Whitefield"`).
- **Behavior:**
  1. Resolve the locality/landmark inside `active_city` -> `(loc_lat, loc_lng)`.
  2. Match the shop/brand against `active_city` restaurants via Layer 1 + Layer 4.
  3. If matching shop(s) exist in DB: check `BallTree` within `3.0 km` of `(loc_lat, loc_lng)`.
     - If an outlet sits inside `3.0 km`: proceed cleanly.
     - If ALL matching outlets sit `> 3.0 km` away: **DO NOT** order or claim it is inside that locality. Emit `wrong_locality_guard` with exact Haversine `distance_km`, `actual_locality`, `eta_min`, top eligible restaurants inside `<Requested Locality>` (`<= 3.0 km`), and 2 explicit 1-tap actions:
       1. `"Order from <Shop> (<X> km away, <ETA> min)"`
       2. `"See top eligible spots inside <Requested Locality>"`
  4. If `0` shops match that name in DB at all: state honestly that `"<Shop>"` does not exist in `active_city`'s catalogue and offer top eligible spots inside `<Requested Locality>`.
- **NDJSON Frame (`type: "wrong_locality_guard"`):**
  ```json
  {
    "type": "wrong_locality_guard",
    "shop_query": "Chaat Hub 1",
    "shop_exists": true,
    "restaurant_id": "R001",
    "shop_name": "Chaat Hub 1",
    "actual_locality": "Bengaluru (13.042, 77.614)",
    "requested_locality": "Koramangala",
    "distance_km": 11.84,
    "eta_min": 38,
    "alternatives_in_locality": [...],
    "actions": [
      {"id": "order_actual", "label": "Order from Chaat Hub 1 (11.8 km away, 38 min)", "restaurant_id": "R001"},
      {"id": "see_locality_spots", "label": "See top eligible spots inside Koramangala", "locality": "Koramangala", "lat": 12.9352, "lng": 77.6245, "radius_km": 3.0}
    ]
  }
  ```

---

### Feature 6 — Voice-to-Text "Did You Mean...?" Rescue Chips
- **Endpoint `POST /api/voice/disambiguate`:**
  - Request: `{"text": "Bijaynagar ke andar veg khana", "conversation": "main", "retry_count": null, "reset": false}`.
  - Matches tokens/spans against: (1) active-city restaurants & brands, (2) user's `saved_spot_nicknames`, (3) canonical dish names & cuisines, (4) city-locked OSM locality candidates.
  - Score Bands:
    - `>= 0.88`: high confidence (`status: "resolved"`), auto-resolves cleanly with subtle confirmation pill and resets `voice_retry_count = 0`.
    - `0.60 – 0.87`: medium confidence ASR drift (e.g. `"Bijaynagar"`, `"Kormangla"`, `"Megna"`): emits `status: "confirm"` + `voice_confirmation` payload, increments session `voice_retry_count`.
    - `< 0.60`: unresolved; increments `voice_retry_count` when `source="voice"`.
  - **2-Retry Loop Cap:** When `retry_count >= 2`, `suggest_typing = true` is set cleanly so the user is never trapped in an infinite voice retry loop.
- **Structured Payload (`voice_confirmation` in `/api/voice/disambiguate` and NDJSON `/api/chat` with `source="voice"`):**
  ```json
  {
    "type": "voice_confirmation",
    "raw_heard": "Bijaynagar",
    "candidates": [
      {"label": "Vijayanagar", "canonical": "Vijayanagar", "kind": "locality", "score": 0.84, "lat": 12.9719, "lng": 77.5327}
    ],
    "actions": ["accept", "pick_map", "type_instead"],
    "retry_count": 1,
    "suggest_typing": false
  }
  ```

---

### Feature 7 — Saved Nicknames for Informal Spots
- **Endpoints (strictly owner-scoped via `auth.owner`):**
  - `GET /api/spots` -> `{"spots": [...]}`
  - `POST /api/spots` -> `{"nickname": "College Gate", "address": "Main Gate", "lat": 12.963, "lng": 77.507, "city": "Bengaluru"}`
    - Validates coordinates with `resolve_city_from_coordinates(lat, lng)` (`422` if unserviceable or mismatched city).
    - Returns `{"spot": {...}}`.
  - `DELETE /api/spots/{spot_id}` -> returns `404` if missing or owned by a different user (`user_id != user.id`); returns `{"ok": true}` on owner delete.
- **Chat & Voice Integration:** Layer 1 resolves user's saved spot nicknames first across English & Hinglish (`"College Gate ke paas veg"`, `"deliver near PG Back Gate"`) with **0 external OSM calls**.

---

### Feature 8 — "On My Way Home" Corridor Search
- **Endpoint `POST /api/location/corridor-search`:**
  - Request: `{"start": {"lat": ..., "lng": ..., "label": "Indiranagar"}, "end": {"lat": ..., "lng": ..., "label": "Home"} | null, "corridor_width_km": 1.5, "query": "", "cuisine": ""}`.
  - Defaults `end` to the user's effective delivery pin (`Home` or active recipient) if omitted.
  - Resolves any label-only endpoint via saved spots first, then city-locked OSM.
  - Runs `BallTree` `query_corridor` intersected with `catalogue.read()` (enforcing hard diet, permanent allergies + ML derivatives, active dislikes, budget, spice, and deadline).
  - Response:
    ```json
    {
      "city": "Bengaluru",
      "start": {"lat": 12.9784, "lng": 77.6408, "label": "Indiranagar"},
      "end": {"lat": 12.9716, "lng": 77.5946, "label": "Home"},
      "corridor_width_km": 1.5,
      "route_polyline": [[12.9784, 77.6408], [12.9716, 77.5946]],
      "matches": 14,
      "restaurant_count": 3,
      "restaurants": [
        {
          "restaurant_id": "R025",
          "name": "Dosa Co 25",
          "cuisine": "North Indian",
          "rating": 3.6,
          "lat": 12.95144,
          "lng": 77.6187,
          "locality_label": "Bengaluru (12.951, 77.619)",
          "detour_km": 0.72,
          "route_progress_pct": 44.8,
          "eta_min": 21,
          "eligible_dish_count": 5,
          "top_dishes": [...]
        }
      ],
      "critic_verdict": {...}
    }
    ```
- **Genie Chat Integration:** Route/commute utterances (`"on my way home from Indiranagar"`, `"raste mein veg khana"`) extract `start`/`end`, resolve via saved spots / city-locked OSM, execute the corridor search, emit `type: "corridor_results"`, and run Critic `geo_grounding_verified`.

---

## 2. Implemented 5-Theme UI Controls (Turn 2)

Implemented in [Checkout.tsx](../web/src/Checkout.tsx), [MapLocationPicker.tsx](../web/src/MapLocationPicker.tsx), [CorridorPanel.tsx](../web/src/CorridorPanel.tsx), [Shop.tsx](../web/src/Shop.tsx), [main.tsx](../web/src/main.tsx), [Decisions.tsx](../web/src/Decisions.tsx), [useVoiceGenie.ts](../web/src/useVoiceGenie.ts), and [shop.css](../web/src/shop.css) across all 5 themes (`ember`, `candy`, `garden`, `wok`, `dosa`) with `0` native `<select>` elements and `prefers-reduced-motion` / `data-motion="off"` support:

| Surface | Component | Theme Tokens & Visual Language | Accessibility & Motion Rules |
|---|---|---|---|
| **Branch Disambiguation** | `.branchDisambigCard` inside [Checkout.tsx](../web/src/Checkout.tsx) | `--panel`, `--quiet`, `--brand` border highlight on `Deadline Pick`, `.outletBadge` pills, `1-tap` `Use this outlet` button | Keyboard focusable cards, `>=40px` buttons, text badge labels, static under `reducedMotion` |
| **Area-Fence & Landmark Chip** | `.areaFencePill` in [Checkout.tsx](../web/src/Checkout.tsx) & [main.tsx](../web/src/main.tsx) | `--radiusPill` pill with `2.5 / 3.5 / 4 / 6 km` selector + mini-map Leaflet `L.circle` preview + `Clear` (`X`) | `aria-pressed` on radius buttons, `overflow-wrap: anywhere`, zero horizontal scroll at `390×844` |
| **Wrong-Locality Guard** | `.wrongLocalityCard` in [Checkout.tsx](../web/src/Checkout.tsx) | `--panel` + `--brand` alert border, Haversine `distance_km` & `eta_min`, two recovery buttons (`order_actual`, `see_locality_spots`) + inline inside-locality chips | `role="region"`, responsive full-width mobile buttons (`@media (max-width: 600px)`) |
| **Voice Rescue Chips** | `.voiceRescueStrip` in [Checkout.tsx](../web/src/Checkout.tsx) | `.voiceRescueChips` above `Ask Genie`, `Yes, use <canonical>` primary pill, `Other match`, `Pick on Map` (`L` map box), `Type instead` | Auto-focuses `Ask Genie` input with calm bilingual hint on `retry_count >= 2`; resets stale `fromVoice` on replacement typing |
| **Saved Informal Spots** | `.savedSpotsStrip` in [MapLocationPicker.tsx](../web/src/MapLocationPicker.tsx) | Profile `MapLocationPicker` chip list (`College Gate`, `Hostel`, etc.) with 1-tap apply & delete via `/api/spots` | Visible labels, `aria-label` delete buttons, Escape/backdrop modal dismissal |
| **Corridor Route Search** | [CorridorPanel.tsx](../web/src/CorridorPanel.tsx) in Explore & Genie | `On My Way` toggle, `Start` (GPS / Search / Saved Spot `ThemedSelect`) -> `Destination` (`Home` / Saved Spot), `1 / 1.5 / 2.5 km` width, Leaflet `L.polyline` + clickable stop markers, annotated `.corridorStopCard` (`detour_km`, `route_progress_pct`, `eta_min`, `Inspect menu`) | Safe Leaflet `zoomAnimation: false` unmount cleanup (`_leaflet_pos` race fixed), light/dark theme contrast verified |
