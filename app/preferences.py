"""Permanent allergies vs toggleable dietary dislikes, 4x habit promotion, and owner-scoped recipients."""
from __future__ import annotations

import time
import uuid
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, select
from starlette.concurrency import run_in_threadpool

from . import auth
from .data import CANONICAL_ALLERGENS, Delivery, Diet, as_profile, choices, engine, normalize, normalize_custom_term, partition_allergens
from .migrations import carts, invalidate_reviews, lines, saved_recipients, transaction, user_preferences, users, user_geo_session
from . import ml_allergens, ml_location

router = APIRouter()


class DislikeToggle(BaseModel):
    model_config = ConfigDict(extra="forbid")
    term: str = Field(min_length=1, max_length=40)
    enabled: bool


class DislikeDelete(BaseModel):
    model_config = ConfigDict(extra="forbid")
    term: str = Field(min_length=1, max_length=40)


class PreferenceDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")
    term: str = Field(min_length=1, max_length=40)
    action: Literal["allergy", "dislike", "dismiss"]


class RecipientCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    label: str = Field(min_length=1, max_length=40, pattern=r"\S")
    recipient_name: str = Field(min_length=1, max_length=80, pattern=r"\S")
    nickname: str | None = Field(None, max_length=60)
    landmark_hint: str | None = Field(None, max_length=120)
    phone: str | None = Field(None, max_length=20)
    email: str | None = Field(None, max_length=254)
    city: str
    address: str = Field(min_length=3, max_length=240, pattern=r"\S")
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    diet: Diet | None = None
    allergens: list[str] = Field(default_factory=list, max_length=24)
    custom_allergens: list[str] = Field(default_factory=list, max_length=24)
    override_preferences: bool = False


class SessionRecipientRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    mode: Literal["self", "saved", "one_time"]
    recipient_id: str | None = None
    recipient: RecipientCreate | None = None
    clear_cross_city_cart: bool = False


def normalize_prefs_row(row) -> dict:
    if not row:
        return {"dietary_dislikes": [], "exclusion_counts": {}, "active_recipient": None}
    dislikes = []
    seen = set()
    for item in row.get("dietary_dislikes") or []:
        if isinstance(item, dict) and item.get("term"):
            t = normalize_custom_term(str(item["term"]))
            if t and t not in seen:
                seen.add(t)
                dislikes.append({"term": t, "enabled": bool(item.get("enabled", True))})
    counts = {}
    for k, v in (row.get("exclusion_counts") or {}).items():
        tk = normalize_custom_term(str(k))
        if tk and isinstance(v, dict):
            counts[tk] = {
                "count": int(v.get("count", 0)),
                "dismissed_at_count": int(v.get("dismissed_at_count", 0)),
            }
    recip = row.get("active_recipient")
    return {
        "dietary_dislikes": dislikes,
        "exclusion_counts": counts,
        "active_recipient": dict(recip) if isinstance(recip, dict) else None,
    }


def load_preferences(conn, uid: str) -> dict:
    row = conn.execute(select(user_preferences).where(user_preferences.c.user_id == uid)).mappings().first()
    return normalize_prefs_row(row)


def ensure_preferences_writable(conn, uid: str) -> dict:
    row = conn.execute(
        select(user_preferences).where(user_preferences.c.user_id == uid).with_for_update()
    ).mappings().first()
    if row is None:
        conn.execute(
            user_preferences.insert().values(
                user_id=uid, dietary_dislikes=[], exclusion_counts={}, active_recipient=None
            )
        )
        return {"dietary_dislikes": [], "exclusion_counts": {}, "active_recipient": None}
    return normalize_prefs_row(row)


def resolve_effective_context(home_profile_dict: dict, prefs: dict) -> tuple[Delivery | object, list[str], dict | None]:
    """Resolve effective target + enabled dislikes without mutating home profile."""
    home = as_profile(home_profile_dict)
    active_recip = prefs.get("active_recipient") if prefs else None
    dislikes = [
        d["term"]
        for d in (prefs.get("dietary_dislikes") or [])
        if isinstance(d, dict) and d.get("enabled", True) and d.get("term")
    ]
    if not active_recip:
        return home, dislikes, None

    use_diet = active_recip.get("diet") or home.diet
    # Recipient preferences cannot remove the account's permanent exclusions.
    eff_allergens = sorted(set(home.allergens) | set(active_recip.get("allergens") or []))
    eff_custom = sorted(set(home.custom_allergens) | set(active_recip.get("custom_allergens") or []))

    effective = Delivery(
        city=active_recip["city"],
        address=active_recip["address"],
        lat=float(active_recip["lat"]),
        lng=float(active_recip["lng"]),
        budget=home.budget,
        diet=use_diet,
        allergens=eff_allergens,
        custom_allergens=eff_custom,
    )
    return effective, dislikes, active_recip


def _validate_recipient(data: RecipientCreate) -> dict:
    from .ml_location import resolve_city_name_sync
    from .data import CANONICAL_ALLERGENS
    city = next((c for c in ml_location.get_city_centroids() if c.casefold() == data.city.strip().casefold()), "")
    if not city and data.city.strip():
        city = resolve_city_name_sync(data.city).get("canonical_city") or ""
    if not city:
        raise HTTPException(422, "Unsupported delivery city for recipient.")
    if ml_location.resolve_city_from_coordinates(data.lat,data.lng)["canonical_city"]!=city:
        raise HTTPException(422, "Check recipient coordinates and city.")
    from .entity_repair import repair_fields
    if repair_fields(data.model_dump())[2]:
        raise HTTPException(422, "Check recipient name, phone or email.")
    core_in = [s.strip().casefold().replace(" ", "_") for s in data.allergens]
    if not set(core_in).issubset(CANONICAL_ALLERGENS):
        raise HTTPException(422, "Unsupported recipient allergen.")
    cleaned_custom = []
    for raw in data.custom_allergens:
        norm = normalize_custom_term(raw)
        if not norm or len(norm) > 40:
            raise HTTPException(422, "Recipient custom exclusions must be 1-40 alphabetic characters.")
        cleaned_custom.append(norm)
    folded, unlisted = partition_allergens(cleaned_custom)
    return {
        **data.model_dump(include={"nickname","landmark_hint","phone","email"}),
        "label": data.label.strip(),
        "recipient_name": data.recipient_name.strip(),
        "city": city,
        "address": data.address.strip(),
        "lat": float(data.lat),
        "lng": float(data.lng),
        "diet": data.diet,
        "allergens": sorted(set(core_in) | set(folded)),
        "custom_allergens": unlisted,
        "override_preferences": bool(data.override_preferences),
    }


def _cart_snapshot_payload(uid: str) -> dict:
    from .commerce import locked
    with locked(uid) as b:
        return b.calculate().model_dump()


@router.get("/api/ml/metrics")
def ml_metrics():
    return {**ml_allergens.get_ml_metrics(), "rss_mb": ml_allergens.measure_rss_mb()}


@router.post("/api/profile/dislikes/toggle")
async def toggle_dislike(request: Request, body: DislikeToggle):
    user = await run_in_threadpool(auth.owner, request)
    term = normalize_custom_term(body.term)
    if not term:
        raise HTTPException(422, "Specify a valid dietary dislike term.")

    def update_tx():
        with transaction() as conn:
            conn.execute(select(users).where(users.c.id == user.id).with_for_update())
            prefs = ensure_preferences_writable(conn, user.id)
            dislikes = list(prefs["dietary_dislikes"])
            found = False
            for d in dislikes:
                if d["term"] == term:
                    d["enabled"] = bool(body.enabled)
                    found = True
                    break
            if not found:
                dislikes.append({"term": term, "enabled": bool(body.enabled)})
            conn.execute(
                user_preferences.update()
                .where(user_preferences.c.user_id == user.id)
                .values(dietary_dislikes=dislikes)
            )
            invalidate_reviews(conn, user.id)
            conn.execute(
                carts.update()
                .where(carts.c.user_id == user.id)
                .values(version=carts.c.version + 1, updated=int(time.time()))
            )
            return dislikes

    dislikes = await run_in_threadpool(update_tx)
    if body.enabled:
        await ml_allergens.warm_term_intelligence([term])
    cart_data = await run_in_threadpool(_cart_snapshot_payload, user.id)
    return {"dietary_dislikes": dislikes, "cart": cart_data}


@router.post("/api/profile/dislikes/delete")
async def delete_dislike(request: Request, body: DislikeDelete):
    user = await run_in_threadpool(auth.owner, request)
    term = normalize_custom_term(body.term)
    if not term:
        raise HTTPException(422, "Specify a valid term.")

    def remove_tx():
        with transaction() as conn:
            conn.execute(select(users).where(users.c.id == user.id).with_for_update())
            prefs = ensure_preferences_writable(conn, user.id)
            dislikes = [d for d in prefs["dietary_dislikes"] if d["term"] != term]
            conn.execute(
                user_preferences.update()
                .where(user_preferences.c.user_id == user.id)
                .values(dietary_dislikes=dislikes)
            )
            invalidate_reviews(conn, user.id)
            conn.execute(
                carts.update()
                .where(carts.c.user_id == user.id)
                .values(version=carts.c.version + 1, updated=int(time.time()))
            )
            return dislikes

    dislikes = await run_in_threadpool(remove_tx)
    cart_data = await run_in_threadpool(_cart_snapshot_payload, user.id)
    return {"dietary_dislikes": dislikes, "cart": cart_data}


@router.post("/api/profile/preference-decision")
async def preference_decision(request: Request, body: PreferenceDecision):
    user = await run_in_threadpool(auth.owner, request)
    term = normalize_custom_term(body.term)
    if not term:
        raise HTTPException(422, "Specify a valid ingredient or allergen term.")

    def apply_decision():
        with transaction() as conn:
            u = conn.execute(select(users).where(users.c.id == user.id).with_for_update()).mappings().one()
            prefs = ensure_preferences_writable(conn, user.id)
            prof = dict(u["profile"])
            dislikes = list(prefs["dietary_dislikes"])
            counts = dict(prefs["exclusion_counts"])
            entry = counts.get(term) or {"count": 0, "dismissed_at_count": 0}

            if body.action == "dismiss":
                entry["dismissed_at_count"] = max(int(entry.get("dismissed_at_count", 0)), int(entry.get("count", 0)))
                counts[term] = entry
                conn.execute(
                    user_preferences.update()
                    .where(user_preferences.c.user_id == user.id)
                    .values(exclusion_counts=counts)
                )
                return prof, dislikes, counts, False

            invalidate_reviews(conn, user.id)
            conn.execute(
                carts.update()
                .where(carts.c.user_id == user.id)
                .values(version=carts.c.version + 1, updated=int(time.time()))
            )

            if body.action == "allergy":
                core, custom = partition_allergens([term])
                prof["allergens"] = sorted(set(prof.get("allergens") or []) | set(core))
                prof["custom_allergens"] = sorted(set(prof.get("custom_allergens") or []) | set(custom))
                dislikes = [d for d in dislikes if d["term"] != term]
                conn.execute(users.update().where(users.c.id == user.id).values(profile=prof))
            else:
                if not any(d["term"] == term for d in dislikes):
                    dislikes.append({"term": term, "enabled": True})
                else:
                    for d in dislikes:
                        if d["term"] == term:
                            d["enabled"] = True

            # Drop temporary session limit override so DB preference owns filtering cleanly.
            cart_row = conn.execute(select(carts).where(carts.c.user_id == user.id).with_for_update()).mappings().one()
            lim = dict(cart_row["limits"] or {})
            if lim.get("custom_allergens"):
                lim["custom_allergens"] = [t for t in lim["custom_allergens"] if t != term]
                conn.execute(carts.update().where(carts.c.user_id == user.id).values(limits=lim))

            entry["dismissed_at_count"] = int(entry.get("count", 0))
            counts[term] = entry
            conn.execute(
                user_preferences.update()
                .where(user_preferences.c.user_id == user.id)
                .values(dietary_dislikes=dislikes, exclusion_counts=counts)
            )
            return prof, dislikes, counts, True

    prof, dislikes, counts, warm_needed = await run_in_threadpool(apply_decision)
    if warm_needed:
        await ml_allergens.warm_term_intelligence([term])
    cart_data = await run_in_threadpool(_cart_snapshot_payload, user.id)
    return {
        "profile": prof,
        "dietary_dislikes": dislikes,
        "exclusion_counts": counts,
        "cart": cart_data,
    }


@router.get("/api/recipients")
def list_recipients(request: Request):
    user = auth.owner(request)
    with engine.connect() as conn:
        rows = (
            conn.execute(
                select(saved_recipients)
                .where(saved_recipients.c.user_id == user.id)
                .order_by(saved_recipients.c.created_at.desc(), saved_recipients.c.id)
            )
            .mappings()
            .all()
        )
        prefs = load_preferences(conn, user.id)
    return {"recipients": [dict(r) for r in rows], "active_recipient": prefs["active_recipient"]}


@router.post("/api/recipients")
async def create_recipient(request: Request, body: dict):
    from .entity_repair import repair_fields
    from pydantic import ValidationError
    user = await run_in_threadpool(auth.owner, request)
    raw, repairs, broken = repair_fields(body)
    try:
        body = RecipientCreate.model_validate(raw)
    except ValidationError as err:
        broken.extend(str(e["loc"][0]) for e in err.errors())
    if broken:
        from .semantic_brain import retain_draft
        retain_draft(user.id, "recipients", raw, broken, repairs)
        raise HTTPException(422, "Check " + ", ".join(broken))
    res = await ml_location.resolve_city_name_async(body.city)
    if res.get("canonical_city"):
        body = body.model_copy(update={"city": res["canonical_city"]})
    try:
        validated = await run_in_threadpool(_validate_recipient, body)
    except HTTPException as exc:
        from .semantic_brain import retain_draft
        retain_draft(user.id,"recipients",raw,[exc.detail],repairs)
        raise
    rid = uuid.uuid4().hex
    now = int(time.time())
    row = {
        **body.model_dump(include={"nickname","landmark_hint","phone","email"}),
        "id": rid,
        "user_id": user.id,
        "label": validated["label"],
        "recipient_name": validated["recipient_name"],
        "city": validated["city"],
        "address": validated["address"],
        "lat": validated["lat"],
        "lng": validated["lng"],
        "diet": validated["diet"],
        "allergens": validated["allergens"],
        "custom_allergens": validated["custom_allergens"],
        "created_at": now,
    }
    def _ins():
        with transaction() as conn:
            conn.execute(saved_recipients.insert().values(**row))
    await run_in_threadpool(_ins)
    return {"recipient": row, "repaired_fields":repairs}


@router.delete("/api/recipients/{recipient_id}")
def delete_recipient(request: Request, recipient_id: str):
    user = auth.owner(request)
    with transaction() as conn:
        existing = conn.execute(
            select(saved_recipients).where(
                saved_recipients.c.id == recipient_id,
                saved_recipients.c.user_id == user.id,
            )
        ).mappings().first()
        if not existing:
            raise HTTPException(404, "Recipient not found.")
        conn.execute(
            delete(saved_recipients).where(
                saved_recipients.c.id == recipient_id,
                saved_recipients.c.user_id == user.id,
            )
        )
        prefs = ensure_preferences_writable(conn, user.id)
        if prefs["active_recipient"] and prefs["active_recipient"].get("recipient_id") == recipient_id:
            conn.execute(
                user_preferences.update()
                .where(user_preferences.c.user_id == user.id)
                .values(active_recipient=None)
            )
            invalidate_reviews(conn, user.id)
            conn.execute(
                carts.update()
                .where(carts.c.user_id == user.id)
                .values(version=carts.c.version + 1, updated=int(time.time()))
            )
    return {"ok": True}


@router.post("/api/session/recipient")
async def switch_session_recipient(request: Request, body: SessionRecipientRequest):
    user = await run_in_threadpool(auth.owner, request)
    if body.mode == "one_time" and body.recipient is not None:
        res = await ml_location.resolve_city_name_async(body.recipient.city)
        if res.get("canonical_city"):
            body = body.model_copy(
                update={"recipient": body.recipient.model_copy(update={"city": res["canonical_city"]})}
            )

    def switch_tx():
        with transaction() as conn:
            u = conn.execute(select(users).where(users.c.id == user.id).with_for_update()).mappings().one()
            cart_row = conn.execute(select(carts).where(carts.c.user_id == user.id).with_for_update()).mappings().one()
            prefs = ensure_preferences_writable(conn, user.id)
            home_city = u["profile"]["city"]
            cur_recip = prefs.get("active_recipient")
            cur_city = cur_recip["city"] if cur_recip else home_city

            if body.mode == "self":
                target_city = home_city
                new_recip = None
            elif body.mode == "saved":
                if not body.recipient_id:
                    raise HTTPException(422, "recipient_id is required for saved recipient mode.")
                saved = conn.execute(
                    select(saved_recipients).where(
                        saved_recipients.c.id == body.recipient_id,
                        saved_recipients.c.user_id == user.id,
                    )
                ).mappings().first()
                if not saved:
                    raise HTTPException(404, "Saved recipient not found.")
                has_pref_override = bool(saved["diet"] or saved["allergens"] or saved["custom_allergens"])
                new_recip = {
                    "mode": "saved",
                    "recipient_id": saved["id"],
                    "recipient_name": saved["recipient_name"],
                    "label": saved["label"],
                    "city": saved["city"],
                    "address": saved["address"],
                    "lat": float(saved["lat"]),
                    "lng": float(saved["lng"]),
                    "diet": saved["diet"],
                    "allergens": list(saved["allergens"] or []),
                    "custom_allergens": list(saved["custom_allergens"] or []),
                    "override_preferences": has_pref_override,
                }
                target_city = saved["city"]
            else:
                if body.recipient is None:
                    raise HTTPException(422, "recipient payload is required for one-time mode.")
                val = _validate_recipient(body.recipient)
                new_recip = {"mode": "one_time", "recipient_id": None, **val}
                target_city = val["city"]

            has_items = bool(conn.execute(select(lines.c.dish_id).where(lines.c.user_id == user.id)).first())
            if has_items and cur_city != target_city:
                if not body.clear_cross_city_cart:
                    raise HTTPException(
                        409,
                        {
                            "code": "CROSS_CITY_CART",
                            "message": f"Your basket contains items in {cur_city}. Clear your cart to switch delivery to {target_city}.",
                            "current_city": cur_city,
                            "target_city": target_city,
                        },
                    )
                conn.execute(delete(lines).where(lines.c.user_id == user.id))

            conn.execute(
                user_preferences.update()
                .where(user_preferences.c.user_id == user.id)
                .values(active_recipient=new_recip)
            )
            if cur_city != target_city:
                conn.execute(
                    user_geo_session.update()
                    .where(user_geo_session.c.user_id == user.id)
                    .values(area_fence=None, selected_outlet=None)
                )
            invalidate_reviews(conn, user.id)
            conn.execute(
                carts.update()
                .where(carts.c.user_id == user.id)
                .values(version=cart_row["version"] + 1, updated=int(time.time()))
            )
            return u["profile"], new_recip, list(new_recip["custom_allergens"] if new_recip else [])

    home_prof, active_recip, custom_terms = await run_in_threadpool(switch_tx)
    if custom_terms:
        await ml_allergens.warm_term_intelligence(custom_terms)
    cart_data = await run_in_threadpool(_cart_snapshot_payload, user.id)
    return {"active_recipient": active_recip, "profile": home_prof, "cart": cart_data}
