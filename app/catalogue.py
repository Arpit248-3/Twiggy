"""Read-only commerce logic. Every quote, quantity or order in future must revalidate."""

from datetime import datetime, timedelta, timezone
import math
import re
import time

from pydantic import BaseModel, Field
from sqlalchemy import select

from .data import Delivery, JAIN_IMPLICIT_EXCLUSIONS, Profile, dishes, engine, restaurants


def unverified_custom_terms(terms: list[str]) -> list[str]:
    return sorted({t for t in terms if t not in JAIN_IMPLICIT_EXCLUSIONS})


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
    restrictions: list[str]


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


def restrictions(d, r, p):
    reasons = []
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
    elif set(p.allergens).intersection(d["allergens"]):
        reasons.append("Excluded allergen")
    custom = getattr(p, "custom_allergens", []) or []
    if custom:
        if any(t in JAIN_IMPLICIT_EXCLUSIONS for t in custom) and not d["jain_friendly"]:
            reasons.append("Excluded custom allergen")
        else:
            hay = " ".join([str(d["name"]), str(r["cuisine"]), str(r.get("description") or "")]).casefold()
            for term in custom:
                if re.search(rf"(?<!\w){re.escape(term)}(?:e?s)?(?!\w)", hay):
                    reasons.append("Excluded custom allergen")
                    break
    if d["price"] > p.budget:
        reasons.append("Above profile budget")
    return reasons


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


def read(p: Profile, filters: Filters | None = None, restaurant_id: str | None = None, limits=None):
    if limits:
        p=limits.profile(p)
    now=time.time()
    with engine.connect() as conn:
        stores = (
            conn.execute(select(restaurants).where(restaurants.c.city == p.city))
            .mappings()
            .all()
        )
        pin = location(p,stores)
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
        for d in rows:
            by_id[d["restaurant_id"]].append(d)
    unverified = unverified_custom_terms(getattr(p, "custom_allergens", []) or [])
    result = []
    for s in stores:
        minutes = travel(s, pin)
        items = []
        for d in by_id[s["id"]]:
            flags = restrictions(d, s, p)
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
            items.append(Dish(**d, eta_min=eta, restrictions=flags))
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


def recommend(items,hour):
    if not items:
        return None,None
    if 5<=hour<11:
        meal,terms="breakfast",("idli","dosa","upma","paratha","vada")
    elif 11<=hour<16:
        meal,terms="lunch",("thali","rice","biryani","bowl")
    elif 16<=hour<19:
        meal,terms="snack",("chaat","puri","pav","roll")
    else:
        meal,terms="dinner",("dal","khichdi","curry","masala","biryani")
    def match(d):
        return any(word in d.name.casefold() for word in terms)
    dish=min(items,key=lambda d:(not match(d),-d.rating,d.eta_min,d.price,d.id))
    reason=meal.title()+" pick" if match(dish) else "Top eligible rating"
    return dish,f"{reason} · {dish.price} INR · {dish.eta_min} min estimated · ★ {dish.rating:.1f}"


def search(p, filters, hour=None, limits=None):
    eff = limits.profile(p) if limits else p
    unverified = unverified_custom_terms(getattr(eff, "custom_allergens", []) or [])
    menus = read(p, filters=filters, limits=limits)
    items = [d for m in menus for d in m.dishes]
    if hour is None:
        hour = datetime.now(timezone(timedelta(hours=5,minutes=30))).hour
    suggestion,reason=recommend(items,hour) if filters.time_preference else (None,None)
    return Search(
        suggestion=suggestion,reason=reason,
        restaurants=menus,
        matches=len(items),
        restaurant_count=len(menus),
        cheapest=min((d.price for d in items), default=None),
        fastest=min((d.eta_min for d in items), default=None),
        unverified_custom_allergens=unverified,
    )
