# Twiggy Genie — Geo-Spatial, Multi-Branch & Voice Resilience Architecture

> Living architecture specification (Turn 1 baseline from `72d5d93`, `origin/main`).
> Official seed integrity: `data/twiggy_genie_v1.zip` (`120` restaurants across `6` cities, `3,000` dishes, `111` open / `9` closed, `prep_minutes` `10–30`) remains **unmodified** (`audit.py --require-eight` stays `21/21 PASS`).

## 1. Seed Dataset Geometry & Multi-Branch Reality

Measured directly from the official 120-row seed (`restaurants.json` inside `data/twiggy_genie_v1.zip`):

| City | Count | Lat Range | Lng Range | Span (N-S × E-W) | Centroid `(lat, lng)` | Seed Multi-Branch Roots (`≥2` stores) |
|---|---:|---|---|---|---|---|
| **Bengaluru** | 20 | `12.90040 – 13.04252` | `77.51566 – 77.65974` | `15.80 × 15.61 km` | `(12.96801, 77.58710)` | `Dosa Junction` (`R007` open, `R097` open) |
| **Chennai** | 20 | `13.00590 – 13.15672` | `80.21662 – 80.34771` | `16.77 × 14.20 km` | `(13.06893, 80.27467)` | *(none — 20 distinct roots)* |
| **Delhi** | 20 | `28.54758 – 28.68876` | `77.13327 – 77.28208` | `15.70 × 14.52 km` | `(28.62248, 77.21457)` | `Sweet Kitchen` (`R039` closed, `R081` open) |
| **Hyderabad** | 20 | `17.31583 – 17.46713` | `78.41132 – 78.56273` | `16.82 × 16.07 km` | `(17.38923, 78.48036)` | `Tiffin Express` (`R022`, `R076`), `Spice House` (`R064`, `R094`) |
| **Mumbai** | 20 | `19.00100 – 19.14044` | `72.80325 – 72.95595` | `15.51 × 16.05 km` | `(19.05897, 72.87822)` | `Dosa Point` (`R032` open, `R038` open) |
| **Pune** | 20 | `18.45260 – 18.58984` | `73.79252 – 73.93978` | `15.26 × 15.53 km` | `(18.51159, 73.87447)` | `Tadka Junction` (`R005`, `R029`), `Desi Darbar` (`R011` open, `R065` closed) |

**Architectural Implication:** All geo algorithms are 100% data-driven from SQL rows (`restaurants`, `dishes`, `saved_spot_nicknames`, `geo_locality_cache`), never keying to seed names or fixed coordinates.

---

## 2. Five-Layer Geo-Spatial & Voice Pipeline

```
  User Input (English / Hinglish / Voice ASR / Map Coordinates)
         │
         ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │ LAYER 1 · Phonetic Transducer + rapidfuzz + char_wb TF-IDF         │
  │  • Indian-English/Hinglish phonological folding (zero word dicts)   │
  │  • rapidfuzz (WRatio, token_set_ratio, ratio) + char_wb TF-IDF      │
  │  • Targets: active-city restaurants, brands, dishes, saved spots,   │
  │    and city-locked locality candidates                              │
  │  • Bands: ≥0.88 auto-resolve · 0.60–0.87 Voice Rescue Chips         │
  └───────────────────────────────┬─────────────────────────────────────┘
                                  │
         ┌────────────────────────┴────────────────────────┐
         ▼ (saved_spot_nicknames match -> 0 OSM calls)     ▼ (place / landmark / locality)
  ┌──────────────────────────┐                     ┌───────────────────────┐
  │ SQL Saved Spot Nicknames │                     │ LAYER 2 · City-Locked │
  │ (Owner-scoped, zero net) │                     │ OSM Geocoder          │
  └──────────────┬───────────┘                     │ Photon (lat/lon/bbox) │
                 │                                 │ + Nominatim (bounded) │
                 │                                 │ Cached in SQL         │
                 │                                 │ Tag: in_city_locality │
                 │                                 │  / in_city_landmark   │
                 └────────────────┬────────────────┘  / other_city
                                  ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │ LAYER 3 · scikit-learn BallTree(metric="haversine") Spatial Index   │
  │  • Per-city BallTree built from DB restaurant coordinates (<5 ms)   │
  │  • query_radius(city, lat, lng, radius_km) -> exact Haversine km    │
  │  • query_corridor(city, A, B, width_km) -> tangent-plane + cross-   │
  │    track + endpoint verification (detour_km, route_progress_pct)    │
  └───────────────────────────────┬─────────────────────────────────────┘
                                  ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │ LAYER 4 · Algorithmic Brand Grouping & Joint Branch Scorer          │
  │  • Strips trailing branch/numeric/delimiter suffixes + DB-derived   │
  │    dish/store descriptors (0 hardcoded brand names)                 │
  │  • Joint score: brand_sim, distance_km, rating, total_eta_min,      │
  │    deadline_slack_min -> Closest / Best Rated / Fastest / Deadline  │
  └───────────────────────────────┬─────────────────────────────────────┘
                                  ▼
  ┌─────────────────────────────────────────────────────────────────────┐
  │ LAYER 5 · Glass-Box Critic (`geo_grounding_verified`)               │
  │  • Independently re-verifies every area-fenced, landmark-anchored,  │
  │    wrong-locality, corridor, and multi-branch result against live   │
  │    DB coordinates & BallTree bounds before emitting reply           │
  └─────────────────────────────────────────────────────────────────────┘
```

---

## 3. Mathematical Formulations

### 3.1 Phonological Transducer + Hybrid String Similarity (Layer 1)
To handle Indian-English / Hinglish ASR drift (e.g., `v ↔ b`, `w ↔ v`, `ph ↔ f`, `zh/z ↔ j`, aspirated consonant collapse, vowel-length collapse) **without any word or locality dictionary**:

1. **Phonetic Skeleton** $\phi(s)$:
   Normalize lowercase ASCII letters, map digraphs `ph -> f`, `bh -> b`, `dh -> d`, `gh -> g`, `kh -> k`, `th -> t`, `zh -> j`, smooth `w/v -> b`, `z -> j`, `sh/ch` sibilant folding, collapse long vowels (`ee/ii/iy/ie -> i`, `oo/uu/ou -> u`, `aa -> a`), deduplicate repeated consecutive consonants, keep leading vowel if present and drop internal short vowels (`a,e,i,o,u,y`), preserving skeleton order.
2. **Composite Similarity Score** $S(q, c) \in [0, 1]$:
   - Exact normalized match ($q_{\text{norm}} = c_{\text{norm}}$): $S = 1.00$.
   - Distinct surface strings ($q_{\text{norm}} \neq c_{\text{norm}}$):
     $$S_{\text{raw}}(q, c) = 0.30\,\frac{\operatorname{ratio}(q, c)}{100} + 0.25\,\frac{\operatorname{WRatio}(q, c)}{100} + 0.20\,\frac{\operatorname{token\_set}(q, c)}{100} + 0.15\,\cos_{\text{char\_wb}}(q, c) + 0.10\,\frac{\operatorname{ratio}(\phi(q), \phi(c))}{100}$$
     Plus a calibrated phonological boost when $\phi(q)$ and $\phi(c)$ have ratio $\ge 0.85$ and first characters share the same phonetic class, while capping single-word divergent spellings (`fuzz.ratio < 94` and non-exact token match) at $0.87$ so ASR-drifted single tokens such as `"Bijaynagar"`, `"Kormangla"`, or `"Megna"` reliably trigger medium-confidence confirmation chips (`[0.60, 0.87]`) instead of silent guessing.

### 3.2 Haversine `BallTree` Spatial Index (Layer 3)
Let $R_\oplus = 6371.0088\text{ km}$ (IUGG mean Earth radius). For each city $c$, store coordinates in radians $\mathbf{X}_c = \{(\operatorname{rad}(\text{lat}_i), \operatorname{rad}(\text{lng}_i))\}$ inside `sklearn.neighbors.BallTree(X_c, metric="haversine")`.
- **Circle query** `query_radius(city, lat, lng, radius_km)`:
  Query radian radius $r = \text{radius\_km} / R_\oplus$ via `tree.query_radius(np.radians([[lat, lng]]), r=r, return_distance=True, sort_results=True)`.
  Exact surface distance:
  $$d_{\text{km}}(P, Q) = d_{\text{rad}}(P, Q) \cdot R_\oplus$$
  Note: Matches `app/catalogue.py::travel()` ($t_{\text{travel}} = \lceil d_{\text{km}} \cdot 60 / 20 \rceil$ min).

### 3.3 Spherical Cross-Track & Along-Track Corridor Projection (Layer 3)
Given start $A = (\phi_A, \lambda_A)$, end $B = (\phi_B, \lambda_B)$, restaurant $P = (\phi_P, \lambda_P)$, and width $W_{\text{km}}$:
1. **Bounding Ball Superset via `BallTree`**:
   Midpoint $M = \bigl(\frac{\phi_A+\phi_B}{2}, \frac{\lambda_A+\lambda_B}{2}\bigr)$ with bounding radius $R_{\text{bound}} = \frac{1}{2} d_{\text{km}}(A, B) + W_{\text{km}} + 0.5\text{ km}$. By the triangle inequality, every point within $W_{\text{km}}$ of segment $A \to B$ lies inside $B(M, R_{\text{bound}})$.
2. **Local Tangent-Plane Along-Track Parameter $t$**:
   With $\phi_m = \frac{\phi_A + \phi_B}{2}$:
   $$\vec{u} = \bigl(R_\oplus(\lambda_B - \lambda_A)\cos\phi_m,\; R_\oplus(\phi_B - \phi_A)\bigr), \qquad \vec{p} = \bigl(R_\oplus(\lambda_P - \lambda_A)\cos\phi_m,\; R_\oplus(\phi_P - \phi_A)\bigr)$$
   $$t = \frac{\vec{p} \cdot \vec{u}}{\|\vec{u}\|_2^2}$$
   (When $\|\vec{u}\|_2 < 0.05\text{ km}$, degenerate corridor collapses to `query_radius(city, A, W_km)`.)
3. **Exact Haversine Detour & Route Progress**:
   - If $0 \le t \le 1$: closest point on segment $Q^* = \bigl(\phi_A + t(\phi_B-\phi_A),\; \lambda_A + t(\lambda_B-\lambda_A)\bigr)$;
     $$\text{detour\_km} = d_{\text{km}}(P, Q^*), \qquad \text{route\_progress\_pct} = \operatorname{round}(100t, 1)$$
   - If $t < 0$: keep only if $d_{\text{km}}(P, A) \le W_{\text{km}}$; $\text{detour\_km} = d_{\text{km}}(P, A)$, $\text{route\_progress\_pct} = 0.0$.
   - If $t > 1$: keep only if $d_{\text{km}}(P, B) \le W_{\text{km}}$; $\text{detour\_km} = d_{\text{km}}(P, B)$, $\text{route\_progress\_pct} = 100.0$.
   Retain points satisfying $\text{detour\_km} \le W_{\text{km}}$, sorted by `(detour_km, -rating, restaurant_id)`.

### 3.4 Algorithmic Brand Grouping & Joint Scoring (Layer 4)
1. **Dynamic Brand Root Normalization (`extract_brand_root`)**:
   - Strip delimiter suffixes (` - Area`, ` (Branch)`, `, Sector`, ` @ Landmark`, ` / ...`).
   - Strip trailing branch/unit designators (`#\d+`, `branch\s*\d*`, `outlet\s*\d*`, `store\s*\d*`, trailing numerals `\d+`).
   - Compute DB-derived vocabulary of dish/cuisine words and high-frequency trailing store descriptors (`>= 3` occurrences in city) so dish keywords (e.g. `"dosa"`, `"biryani"`) never collapse unrelated restaurants, while true multi-word roots (`"dosa junction"`, `"tadka junction"`) or multi-outlet distinctive prefixes group automatically into multi-branch sets.
2. **Joint Branch + Distance + Deadline Score**:
   For each matching outlet $i$ and active pin:
   $$\text{eta}_i = \text{prep\_min}_i + \text{travel\_min}_i, \qquad \text{slack}_i = \text{deadline\_min} - \text{eta}_i$$
   $$\text{score}_i = 0.35\,s_{\text{brand},i} + 0.25\,\max\bigl(0, 1 - \tfrac{d_i}{15}\bigr) + 0.20\,\tfrac{\text{rating}_i}{5} + 0.20\,\max\bigl(0, 1 - \tfrac{\text{eta}_i}{60}\bigr) + \mathbb{I}[\text{slack}_i \ge 0]\cdot 0.50$$
   Explicit badges (`Closest`, `Best Rated`, `Fastest ETA`, `Deadline Pick`) are derived strictly from exact measured fields (`distance_km`, `rating`, `eta_min`, `slack_min`).

---

## 4. Database Schema (Migration Version 11 — SQLite & PostgreSQL 17)

Highest pre-existing migration in `app/migrations.py` is **10**. Migration **11** executes inside `pg_advisory_xact_lock(47413422)` (PostgreSQL) or `BEGIN IMMEDIATE` (SQLite) using SQLAlchemy `Table(..., checkfirst=True)`:

```sql
CREATE TABLE geo_locality_cache (
  cache_key TEXT PRIMARY KEY,        -- "<city_lower>:<query_norm>"
  city TEXT NOT NULL,
  query_norm TEXT NOT NULL,
  display_name TEXT,
  short_label TEXT,
  lat REAL,
  lng REAL,
  bbox_json TEXT,
  place_type TEXT,
  source TEXT,
  updated_at TEXT
);

CREATE TABLE restaurant_geo_cache (
  restaurant_id TEXT PRIMARY KEY,
  locality_label TEXT,
  sub_area TEXT,
  updated_at TEXT
);

CREATE TABLE saved_spot_nicknames (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  nickname TEXT NOT NULL,
  nickname_norm TEXT NOT NULL,
  city TEXT NOT NULL,
  address TEXT,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  created_at TEXT
);
CREATE INDEX ix_saved_spot_nicknames_user_id ON saved_spot_nicknames(user_id);

CREATE TABLE user_geo_session (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  area_fence JSON,                   -- {"label","lat","lng","radius_km","mode","city","source"}
  selected_outlet JSON,              -- {"restaurant_id","name","city","selected_at"}
  voice_retry_count INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT
);
```

---

## 5. OSM Rate-Limit, SSRF & Non-Confusion Policy

- **Startup Non-Blocking**: `0` external network calls during FastAPI `lifespan`. `BallTree` indices are constructed in-memory from SQL `restaurants` (`< 5 ms`, `< 1 MB` RAM).
- **City-Locked Bounding Box**: Computed dynamically per city as `[min_lat - 0.25, max_lat + 0.25]` × `[min_lng - 0.25, max_lng + 0.25]` (expanding comfortably around all seeded outlets while staying well inside metro bounds verified by `resolve_city_from_coordinates`).
- **Rate Limits & Timeouts**:
  - Photon primary (`<= 3.0 s` timeout) passing `lat`, `lon`, and `bbox=min_lng,min_lat,max_lng,max_lat`.
  - Nominatim fallback (`<= 3.0 s` timeout, polite `User-Agent`, shared `_throttle_nominatim` rate guard) passing `viewbox=...`, `bounded=1`, `countrycodes=in`.
  - Persistent SQL caching in `geo_locality_cache` and `restaurant_geo_cache` avoids repeat OSM calls.
  - Lazy restaurant reverse geocoding is on-demand only (`<= 2` uncached lookups per disambiguation/guard turn, `<= 1.2 s` timeout, short cooldown on network outage, returning concise coordinate fallback `"{city} ({lat:.3f}, {lng:.3f})"` when offline).
- **Non-Confusion Guarantee**: Any locality or POI resolved within `active_city`'s bounding box and metro radius is tagged `relation="in_city_locality"` or `"in_city_landmark"` — **never** triggering a cross-city refusal or `recipient_switch_prompt`. Cross-city logic fires exclusively when a location resolves to a *different* serviceable city (`other_city`).
- **SSRF Protection**: Reuses `ALLOWED_MAP_LINK_HOSTS` allowlist in `app/ml_location.py` for `/api/location/parse-link`, rejecting arbitrary URLs with HTTP `422`.

---

## 6. Glass-Box Critic (`geo_grounding_verified`) & Memory Budget

- **Critic Invariant**: `app/critic.py::audit()` accepts an optional `geo_grounding` verification context. When an area-fenced, landmark-anchored, wrong-locality, corridor, or multi-branch geo operation executes, `critic.verify_geo_grounding()` independently verifies every returned `restaurant_id` against live SQL coordinates and `BallTree` bounds, appending `{"name": "geo_grounding_verified", "passed": bool}` to `critic_checks` and setting `geo_grounding_verified` in `glass_box_trace`. Non-geo checkout and proposal paths preserve the existing 6-check contract (`6/6`).
- **Render Free 512 MB RAM Budget**:
  - Only `rapidfuzz==3.13.0` is pinned in `requirements.txt` alongside `scikit-learn` and `numpy`.
  - Zero heavy neural libraries (`torch`, `transformers`, `sentence-transformers` forbidden).
  - Measured live isolated Uvicorn (`--workers 1`) memory footprint post-build: `BOOT_RSS_MB=170.06 MB` (`< 220 MB` target) and `POST_CHECKOUT_RSS_MB=61.7 MB`.
