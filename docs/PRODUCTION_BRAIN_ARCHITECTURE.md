# Semantic turns and kitchen references

The service runs one Uvicorn worker. Authoritative facts come from the SQL catalogue, authenticated tools and the account that owns the current request. A proposed JSON plan cannot place an order.

> **Part A status (current branch).** The brain path below was re-audited statically (runtime-unverified). Two fixes landed outside this diagram: `app/entity_repair.py` (lossless repair on malformed coordinates) and `app/kitchens.py` (`prep` computed unconditionally, closing the `UnboundLocalError`/KeyError the reference path could hit). The single-worker + synchronous-DB characteristic noted here is a real concurrency ceiling — see `docs/LIMITATIONS_FAILURES_AND_REALWORLD_GAPS.md` §0.3, §4.1.

```mermaid
flowchart TD
  Chat["POST /api/chat"] --> Guard{Owner, replay and injection checks}
  Guard -->|review ID| Quote["Existing quote or swap approval"]
  Guard -->|message| View["MCP view_cart and SQL memory"]
  View --> Plan["plan_turn with raw input and redacted snapshot"]
  Plan --> Validate["Validate one to four typed actions"]
  Plan --> Local["Offline prototypes and catalogue compatibility"]
  Validate --> Scope["Scope phonetic matching to one entity"]
  Scope --> Apply["Profile then recipients then reference then remaining actions"]
  Apply --> Tools["MCP search and cart operations"]
  Local --> Tools
  Quote --> Tools
  Tools --> Review["Critic and grounded suggestions"]
  Review --> Save["Commit owner memory and NDJSON completion flags"]
```

## Execution boundaries

|Boundary|Implementation|Guarantee and scope|
|---|---|---|
|Conversation reservation|app/genie.py:227|The user lock, request UUID and busy lease cover concurrent chat sessions for the owner. A conversation still holds its own encrypted preview.|
|Primary request|app/genie.py:599|The existing provider transport receives raw text plus the JSON schema and a snapshot stripped of contact and location fields. The raw utterance itself can contain personal information. Use synthetic contacts when evaluating.|
|Plan|app/semantic_brain.py:141,265|Pydantic rejects unknown actions and fields. Source is absent from the planner signature. Explicit review actions run separately.|
|Compatibility|app/genie.py:720|Legacy catalogue dialogue, local constraints, proposals, branch selection and older tool-call responses still use the existing guarded implementation. This path still contains multilingual lexical rules. A strict structural-only fallback is outstanding.|
|Priority|app/semantic_brain.py:137,492|Stable ordering puts profile and target edits before recipients and distance changes. Remaining actions keep their relative order. Cart writes carry the current version. Individual mutations can commit before a subsequent action fails.|
|Review|app/critic.py:180,222|Audit each alternative against cart restrictions, then record ordering, comparison interval, repair or ownership checks where applicable. These checks do not independently certify every natural-language statement.|
|Approval|app/orders.py:96–136|Only the authenticated order transaction can consume the quote. It checks state, timestamp, cart version, price, exclusions and deadline. Totals above ₹2,000 need the second challenge.|
|UI|web/src/Checkout.tsx, web/src/Shop.tsx|The completion event carries mutation flags. A changed turn rehydrates owner data, refreshes the basket and advances the browse revision.|

### Memory and draft lifecycle

Migration 13 in `app/migrations.py:283` inspects existing columns first. Baseline v7 already created latitude and longitude. The migration preserves those columns and adds missing contact, nickname and landmark fields. The working memory row contains a user ID, serialized state and UTC update time. Do not log this JSON or expose it through public metrics.

```mermaid
stateDiagram-v2
    [*] --> Collecting
    Collecting --> Collecting: partial contact or correction
    Collecting --> Collecting: cart or status side question
    Collecting --> Collecting: undo
    Collecting --> Review: one or more valid contacts
    Review --> Review: accept repair or add nickname
    Review --> Collecting: add remaining
    Review --> Saved: owner saves current K
    Collecting --> Cancelled: cancel
    Review --> Cancelled: cancel
    Review --> AllergyConfirmation: request removal
    AllergyConfirmation --> Review: cancel or confirm with current draft ID
```

`app/semantic_brain.py:150–189` keeps up to five suggested dishes and eight compact turn entries. Snapshot construction refreshes the active recipient from SQL. The owner can inspect their draft with `GET /api/genie`. Receipt credentials stay in the existing sealed review. Entity repair in `app/entity_repair.py:31` pairs strong field signatures. Reference matching in `app/entity_repair.py:74` rejects close ties. `collect` at `app/semantic_brain.py:356` keeps each incomplete contact together with its own error list. A correction updates the first draft. A differently named new contact cannot inherit another person's phone or address. Only the owner-scoped save control commits a staged batch. A malformed REST payload can produce a correction draft even when the route returns 422.

### API additions

|Route|Inputs|Response|
|---|---|---|
|GET /api/session|Session cookie|Nullable account for guest bootstrap|
|GET /api/genie|Existing session|Existing history plus working_memory_summary and pending_workflow|
|POST /api/chat|Existing turn plus optional workflow_action, workflow_id and nickname|NDJSON done adds mutation_flags, pending_workflow, working_memory_summary, repaired_fields and distance_ref|
|POST /api/recipients|Existing delivery fields plus nickname, landmark_hint, phone and email|Saved recipient and repaired_fields|
|GET /api/kitchens/map|ref_type, ref_id or paired ref_lat and ref_lng|City, active reference and all city kitchens including closed outlets|
|GET or POST /api/browse|Existing filters plus the same reference fields|Matching menus and projected display distances, ETA intervals, locality and hint|

### Reading a reference

`app/kitchens.py:27` binds IDs to the authenticated owner. A missing or foreign row returns 404. A coordinate pair overrides the current reference only. `app/kitchens.py:45` uses Haversine distance, the existing 20 km/h travel model and the existing conformal estimator. The map uses minimum prep per store. A menu card uses its featured dish. The full menu and actual order use the delivery pin. Filtering and checkout eligibility remain tied to delivery. A reference in another city can therefore produce very long comparison times.

Label lookup prefers the SQL cache and available address metadata. Offline fallback uses the direction and approximate distance from the seeded city centroid. The seed has no neighbourhood field. A fallback label is not a verified physical landmark. Background lookup covers at most one uncached kitchen per request with a three-second process cooldown. Remote street tiles require the user to opt in through `web/src/StreetLayer.tsx`. Coordinates, scale, markers, route overlays and menu buttons are usable without remote tiles.

## Reproduction

Run `.\.venv\Scripts\python.exe -m unittest tests.test_production_brain -v` from the repository root. The transport test sends a multilingual request through a controlled HTTP transport, checks primary retry and fallback, then fetches actual menu rows. Browser coverage in `web/e2e/phase11-production-brain.spec.ts` signs up a temporary identity, switches references, opens a menu and checks a saved recipient via a separate API read.
