"""Read-only commerce logic. Every quote, quantity or order in future must revalidate."""

from datetime import datetime, timedelta, timezone
import math
import re
import time

from pydantic import BaseModel, Field
from sqlalchemy import select

from .data import Delivery, Profile, dishes, engine, restaurants
from . import ml_allergens, ml_eta, ml_location


def unverified_custom_terms(terms: list[str]) -> list[str]:
    return sorted({t for t in terms if t})


class Dish(BaseModel):
    id: str
    name: str
    price: int
    veg_type: str
    jain_friendly: bool
    allergens: list[str] | None
    spice_level: int
    rating: float
    prep_minutes: int
    eta_min: int
    eta_band: dict | None = None
    restrictions: list[str]
    restriction_details: list[str] = []
    advisories: list[str] = []


class Menu(BaseModel):
    restaurant_id: str
    name: str
    city: str
    cuisine: str
    rating: float
    is_open: bool
    dishes: list[Dish]
    unverified_custom_allergens: list[str] = []


class Search(BaseModel):
    suggestion: Dish | None = None
    reason: str | None = None
    restaurants: list[Menu]
    matches: int
    restaurant_count: int
    cheapest: int | None
    fastest: int | None
    unverified_custom_allergens: list[str] = []


class Filters(BaseModel):
    time_preference: bool = False
    query: str = Field(default="", max_length=90)
    cuisine: str = ""
    max_price: int | None = Field(default=None, ge=0)
    max_eta_min: int | None = Field(default=None, ge=0)
    min_rating: float = Field(default=0, ge=0, le=5)
    spice_min: int = Field(default=0, ge=0, le=5)


def restrictions_detailed(d, r, p, safety_ctx=None):
    reasons = []
    details = []
    advisories = []
    if r["city"] != p.city:
        reasons.append("Outside selected city")
    if not r["is_open"]:
        reasons.append("Closed")
    if (
        d["veg_type"] not in {"veg", "egg", "nonveg"}
        or (p.diet in ("veg", "jain") and d["veg_type"] != "veg")
        or (p.diet == "jain" and not d["jain_friendly"])
        or (p.diet == "eggetarian" and d["veg_type"] == "nonveg")
    ):
        reasons.append("Diet conflict")
    if not isinstance(d["allergens"], list):
        reasons.append("Missing allergen data")
    else:
        matched_tags = sorted(set(p.allergens).intersection(d["allergens"]))
        if matched_tags:
            reasons.append("Excluded allergen")
            details.append(f"catalogue_label:{','.join(matched_tags)}")

    ml_blocks, ml_signals, ml_adv = ml_allergens.evaluate_dish_safety(d, r, p, safety_ctx)
    for b in ml_blocks:
        if b not in reasons:
            reasons.append(b)
    details.extend(ml_signals)
    advisories.extend(ml_adv)
    if d["price"] > p.budget:
        reasons.append("Above profile budget")
    return reasons, details, advisories


def restrictions(d, r, p):
    reasons, _, _ = restrictions_detailed(d, r, p)
    return reasons


def reference_eta(store, pin, prep, deadline=None):
    minutes = travel(store, pin)
    distance = ml_location.haversine_km(*pin, store["lat"], store["lng"])
    band = ml_eta.predict_eta_band(eta_min=prep + minutes, prep_minutes=prep,
        travel_min=minutes, distance_km=distance, deadline_minutes=deadline)
    return dict(distance_km=round(distance, 4), eta_min=band["eta_min"], eta_band=band)


def travel(r, pin):
    y, x = map(math.radians, pin)
    y2, x2 = map(math.radians, (r["lat"], r["lng"]))
    hav = (
        math.sin((y2 - y) / 2) ** 2
        + math.cos(y) * math.cos(y2) * math.sin((x2 - x) / 2) ** 2
    )
    km = 12742 * math.asin(min(1, math.sqrt(hav)))
    return math.ceil(km * 60 / 20)


def location(p,stores):
    if isinstance(p, Delivery):
        return p.lat, p.lng
    if p.city == "Bengaluru":
        return (12.9716, 77.5946)
    return tuple(sum(s[key] for s in stores)/len(stores) for key in ("lat","lng"))


def read(p: Profile, filters: Filters | None = None, restaurant_id: str | None = None, limits=None, active_dislikes: list[str] | None = None, area_fence: dict | None = None):
    if limits:
        p = limits.profile(p)
    dislikes = list(active_dislikes or [])
    if limits and getattr(limits, "paused_dislikes", None):
        paused = set(limits.paused_dislikes)
        dislikes = [d for d in dislikes if d not in paused]
    now=time.time()
    fence_ids: set[str] | None = None
    if (
        area_fence
        and isinstance(area_fence, dict)
        and area_fence.get("city") == p.city
        and area_fence.get("lat") is not None
        and area_fence.get("lng") is not None
        and area_fence.get("radius_km")
    ):
        from . import geo_spatial
        hits = geo_spatial.query_radius(
            p.city,
            float(area_fence["lat"]),
            float(area_fence["lng"]),
            float(area_fence["radius_km"]),
            only_open=False,
        )
        fence_ids = {h["id"] for h in hits}
    with engine.connect() as conn:
        stores = (
            conn.execute(select(restaurants).where(restaurants.c.city == p.city))
            .mappings()
            .all()
        )
        pin = location(p,stores)
        if fence_ids is not None:
            stores = [s for s in stores if s["id"] in fence_ids]
        if restaurant_id is not None:
            stores = [s for s in stores if s["id"] == restaurant_id]
        if filters:
            stores = [
                s
                for s in stores
                if s["is_open"]
                and s["rating"] >= filters.min_rating
                and (
                    not filters.cuisine
                    or s["cuisine"].casefold() == filters.cuisine.casefold()
                )
            ]
        by_id = {s["id"]: [] for s in stores}
        rows = conn.execute(
            select(dishes).where(dishes.c.restaurant_id.in_(list(by_id)))
        ).mappings()
        extra_pairs = []
        for d in rows:
            by_id[d["restaurant_id"]].append(d)
            extra_pairs.append((ml_allergens.dish_signature(d["name"]), d["name"]))
        safety_ctx = ml_allergens.preload_safety_context(
            conn,
            list(getattr(p, "allergens", []) or []),
            list(getattr(p, "custom_allergens", []) or []),
            dislikes,
            extra_dishes=extra_pairs,
        )
    unverified = unverified_custom_terms(getattr(p, "custom_allergens", []) or [])
    dl_min = ml_eta.deadline_minutes_from_limits(limits, now_ts=now)
    result = []
    for s in stores:
        minutes = travel(s, pin)
        dist_km = ml_location.haversine_km(pin[0], pin[1], float(s["lat"]), float(s["lng"])) if (s.get("lat") is not None and s.get("lng") is not None) else max(0.3, minutes * 20.0 / 60.0)
        items = []
        for d in by_id[s["id"]]:
            flags, details, adv = restrictions_detailed(d, s, p, safety_ctx)
            eta = d["prep_minutes"] + minutes
            if limits:
                if not limits.spice_min <= d["spice_level"] <= limits.spice_max:
                    flags.append("Spice outside requested range")
                if limits.max_eta_min is not None and eta>limits.max_eta_min:
                    flags.append("Above ETA limit")
                if limits.deadline is not None and now+60*eta>limits.deadline:
                    flags.append("Deadline missed")
            if filters:
                f = filters
                text = " ".join(
                    [d["name"], s["name"], s["cuisine"], d["id"], s["id"]]
                ).casefold()
                if (
                    flags
                    or f.query.strip().casefold() not in text
                    or d["spice_level"] < f.spice_min
                ):
                    continue
                if (f.max_price is not None and d["price"] > f.max_price) or (
                    f.max_eta_min is not None and eta > f.max_eta_min
                ):
                    continue
            band = ml_eta.predict_eta_band(
                eta_min=eta,
                prep_minutes=d["prep_minutes"],
                travel_min=minutes,
                distance_km=dist_km,
                deadline_minutes=dl_min,
            )
            items.append(Dish(**d, eta_min=eta, eta_band=band, restrictions=flags, restriction_details=details, advisories=adv))
        if items:
            items.sort(key=lambda x: (-x.rating, x.eta_min, x.price, x.id))
            result.append(
                Menu(
                    restaurant_id=s["id"],
                    name=s["name"],
                    city=s["city"],
                    cuisine=s["cuisine"],
                    rating=s["rating"],
                    is_open=s["is_open"],
                    dishes=items,
                    unverified_custom_allergens=unverified,
                )
            )
    return sorted(result, key=lambda x: (-x.rating, x.restaurant_id))


def recommend(items,hour,scores=None):
    if not items:
        return None,None
    from .ml_bandit import context
    meal="breakfast" if 5<=hour<11 else "lunch" if 11<=hour<16 else "snack" if 16<=hour<19 else "dinner"
    def match(d):
        return context(d,1,hour)[4]>.8
    dish=min(items,key=lambda d:(-(scores or {}).get(d.id,0),-context(d,1,hour)[4],-d.rating,d.eta_min,d.price,d.id))
    reason="Taste DNA pick" if scores else meal.title()+" pick" if match(dish) else "Closest prep time"
    return dish,f"{reason} · {dish.price} INR · {dish.eta_min} min estimated · ★ {dish.rating:.1f}"


def search(p, filters, hour=None, limits=None, active_dislikes: list[str] | None = None,uid=None, area_fence: dict | None = None):
    eff = limits.profile(p) if limits else p
    unverified = unverified_custom_terms(getattr(eff, "custom_allergens", []) or [])
    menus = read(p, filters=filters, limits=limits, active_dislikes=active_dislikes, area_fence=area_fence)
    items = [d for m in menus for d in m.dishes]
    if hour is None:
        hour = datetime.now(timezone(timedelta(hours=5,minutes=30))).hour
    scores={}
    if uid:
        from .ml_bandit import Bandit
        with engine.connect() as db:
            model=Bandit(db,uid)
        if model.n:
            scores=model.scores(items,eff.budget,hour)
            for m in menus:
                m.dishes.sort(key=lambda d:-scores[d.id])
            menus.sort(key=lambda m:-scores[m.dishes[0].id])
    suggestion,reason=recommend(items,hour,scores) if filters.time_preference else (None,None)
    return Search(
        suggestion=suggestion,reason=reason,
        restaurants=menus,
        matches=len(items),
        restaurant_count=len(menus),
        cheapest=min((d.price for d in items), default=None),
        fastest=min((d.eta_min for d in items), default=None),
        unverified_custom_allergens=unverified,
    )
