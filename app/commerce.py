"""One owner lock and one whole-basket calculation for every mutation."""
import time
from contextlib import contextmanager
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, StrictInt
from sqlalchemy import select, delete

from .auth import owner_id
from .catalogue import Dish, restrictions_detailed, location, travel, unverified_custom_terms
from .data import dishes, normalize_custom_term, partition_allergens, restaurants, as_profile, Diet
from .migrations import invalidate_reviews, carts, lines, users, transaction, user_geo_session, user_preferences
from . import ml_allergens, ml_eta, ml_location
from .preferences import normalize_prefs_row, resolve_effective_context


class Limits(BaseModel):
    model_config = ConfigDict(extra="forbid")
    budget: StrictInt | None = Field(None,ge=0)
    diet: Diet | None = None
    allergens: list[str] = Field(default_factory=list,max_length=24)
    custom_allergens: list[str] = Field(default_factory=list,max_length=24)
    paused_dislikes: list[str] = Field(default_factory=list,max_length=24)
    max_eta_min: StrictInt | None = Field(None,ge=0)
    spice_min: StrictInt = Field(0,ge=0,le=5)
    spice_max: StrictInt = Field(5,ge=0,le=5)
    deadline: StrictInt | None = Field(None,ge=0)


    def profile(self,p):
        diets = ("nonveg","eggetarian","veg","jain")
        folded_self, custom_self = partition_allergens(self.custom_allergens)
        folded_prof, custom_prof = partition_allergens(getattr(p, "custom_allergens", []) or [])
        return p.model_copy(update={
            "diet":max(p.diet,self.diet or p.diet,key=diets.index),
            "budget":min(p.budget,self.budget) if self.budget is not None else p.budget,
            "allergens":sorted(set(p.allergens+self.allergens+folded_self+folded_prof)),
            "custom_allergens":sorted(set(custom_prof+custom_self)),
        })


class Line(Dish):
    quantity: int
    locked: bool


class Cart(BaseModel):
    code: str = "OK"
    message: str = ""
    version: int
    restaurant_id: str | None = None
    lines: list[Line] = []
    total: int = 0
    subtotal: int = 0
    fees: int = 0
    budget: int
    eta_min: int = 0
    eta_band: dict | None = None
    travel_min: int = 0
    city: str
    diet: Diet | None = None
    allergens: list[str] = []
    custom_allergens: list[str] = []
    dislikes: list[dict] = []
    active_dislikes: list[str] = []
    unverified_custom_allergens: list[str] = []
    limits: Limits
    restrictions: list[str] = []
    restriction_details: list[str] = []
    recipient_name: str | None = None
    recipient_label: str | None = None
    delivery_city: str | None = None
    over_by: int = 0


CODES = {"Outside selected city":"OUTSIDE_CITY","Closed":"CLOSED","Diet conflict":"DIET_CONFLICT",
         "Missing allergen data":"UNKNOWN_ALLERGENS","Excluded allergen":"ALLERGEN_CONFLICT",
         "Excluded by ML allergen guard":"ALLERGEN_CONFLICT",
         "Excluded culinary derivative":"ALLERGEN_CONFLICT",
         "Excluded custom allergen":"ALLERGEN_CONFLICT",
         "Excluded by dietary dislike":"ALLERGEN_CONFLICT",
         "Above profile budget":"BUDGET_EXCEEDED","Spice outside requested range":"SPICE_CONFLICT"}
Action = Literal["set","remove","clear","swap","lock","unlock","limits"]


@contextmanager
def locked(uid):
    with transaction() as conn:
        # Lock the owner and cart together. Optional preference and geo rows need
        # no separate round trip or lock, including on a newly created account.
        row = conn.execute(
            select(users.c.profile, carts.c.version, carts.c.limits,
                   user_preferences.c.dietary_dislikes, user_preferences.c.exclusion_counts,
                   user_preferences.c.active_recipient, user_geo_session.c.area_fence,
                   user_geo_session.c.selected_outlet)
            .select_from(users.join(carts, carts.c.user_id == users.c.id)
                         .outerjoin(user_preferences, user_preferences.c.user_id == users.c.id)
                         .outerjoin(user_geo_session, user_geo_session.c.user_id == users.c.id))
            .where(users.c.id == uid).with_for_update(of=(users, carts))
        ).mappings().one()
        yield Basket(conn, uid, as_profile(row.profile), row, normalize_prefs_row(row))


class Basket:
    def __init__(self, conn, uid, home_profile, row, prefs=None):
        self.conn, self.uid, self.home_profile = conn, uid, home_profile
        self.prefs = prefs or {"dietary_dislikes": [], "exclusion_counts": {}, "active_recipient": None}
        eff_profile, active_dislikes, active_recip = resolve_effective_context(home_profile.model_dump(), self.prefs)
        self.profile = eff_profile
        self.dislikes = list(self.prefs.get("dietary_dislikes") or [])
        self.base_active_dislikes = active_dislikes
        self.active_recipient = active_recip
        self.version, self.limits = row.version, Limits(**row.limits)
        self.items = {r.dish_id:(r.quantity,r.locked) for r in conn.execute(
            select(lines).where(lines.c.user_id==uid).order_by(lines.c.dish_id))}
        self.stores = {r.id:r for r in conn.execute(select(restaurants)
                       .where(restaurants.c.city==self.profile.city).order_by(restaurants.c.id)
                       .with_for_update(read=True)).mappings()}
        self.pin = location(self.profile,list(self.stores.values()))
        geo_row = row
        self.area_fence = dict(geo_row["area_fence"]) if (geo_row and isinstance(geo_row.get("area_fence"), dict)) else None
        self.selected_outlet = dict(geo_row["selected_outlet"]) if (geo_row and isinstance(geo_row.get("selected_outlet"), dict)) else None

    def calculate(self, items=None, limits=None, now=None):
        items = self.items if items is None else items
        p, lim = self.profile, limits or self.limits
        active = lim.profile(p)
        cap = active.budget
        custom_list = list(getattr(active, "custom_allergens", []) or [])
        paused_set = set(lim.paused_dislikes or [])
        eff_dislikes = [t for t in self.base_active_dislikes if t not in paused_set]
        dislikes_ui = [
            {"term": d["term"], "enabled": bool(d.get("enabled", True)), "paused": d["term"] in paused_set}
            for d in self.dislikes
        ]
        unverified = unverified_custom_terms(custom_list)
        cart = Cart(
            version=self.version,budget=cap,city=p.city,limits=lim,diet=active.diet,
            allergens=active.allergens,custom_allergens=custom_list,
            dislikes=dislikes_ui,active_dislikes=eff_dislikes,
            unverified_custom_allergens=unverified,
            recipient_name=self.active_recipient.get("recipient_name") if self.active_recipient else None,
            recipient_label=self.active_recipient.get("label") if self.active_recipient else None,
            delivery_city=p.city,
        )
        if not items:
            return cart
        rows = self.conn.execute(select(dishes).where(dishes.c.id.in_(items))
                                 .order_by(dishes.c.id).with_for_update(read=True)).mappings().all()
        if len(rows)!=len(items):
            return deny(cart,"NOT_FOUND","Check the dish ID.")
        extra_pairs = [(ml_allergens.dish_signature(d.name), d.name) for d in rows]
        safety_ctx = ml_allergens.preload_safety_context(
            self.conn, active.allergens, custom_list, eff_dislikes, extra_dishes=extra_pairs
        )
        dl_min = ml_eta.deadline_minutes_from_limits(lim, now_ts=now)
        cart_dist_km = 0.3
        for d in rows:
            store = self.stores.get(d.restaurant_id)
            if not store:
                store = self.conn.execute(select(restaurants).where(restaurants.c.id==d.restaurant_id)).mappings().one()
            if cart.restaurant_id and cart.restaurant_id != store.id:
                return deny(cart,"MIXED_KITCHENS","Choose one kitchen. Clear the cart to switch.")
            cart.restaurant_id = store.id
            cart.travel_min = travel(store,self.pin)
            cart_dist_km = ml_location.haversine_km(self.pin[0], self.pin[1], float(store.lat), float(store.lng))
            q, fixed = items[d.id]
            flags, details, adv = restrictions_detailed(d,store,active,safety_ctx)
            if not lim.spice_min <= d.spice_level <= limits_max(lim):
                flags.append("Spice outside requested range")
            line_eta = d.prep_minutes + cart.travel_min
            line_band = ml_eta.predict_eta_band(
                eta_min=line_eta,
                prep_minutes=d.prep_minutes,
                travel_min=cart.travel_min,
                distance_km=cart_dist_km,
                deadline_minutes=dl_min,
            )
            line = Line(**d,eta_min=line_eta,eta_band=line_band,restrictions=flags,
                        restriction_details=details,advisories=adv,quantity=q,locked=fixed)
            cart.lines.append(line)
            cart.eta_min = max(line.eta_min,cart.eta_min)
            cart.total += line.price*q
            cart.restrictions.extend(flags)
            cart.restriction_details.extend(details)
        if cart.lines:
            max_prep = max(l.prep_minutes for l in cart.lines)
            cart.eta_band = ml_eta.predict_eta_band(
                eta_min=cart.eta_min,
                prep_minutes=max_prep,
                travel_min=cart.travel_min,
                distance_km=cart_dist_km,
                kitchen_complexity=0.5 if len(cart.lines) > 1 else 0.0,
                deadline_minutes=dl_min,
            )
        cart.subtotal = cart.total
        cart.over_by = max(0,cart.total-cap)
        if cart.restrictions and cart.restrictions[0]!="Above profile budget":
            reason = cart.restrictions[0]
            msg = f"{reason} ({'; '.join(cart.restriction_details[:2])})" if cart.restriction_details else reason
            return deny(cart,CODES[reason],msg)
        if cart.over_by:
            return deny(cart,"BUDGET_EXCEEDED",f"₹{cart.total} is ₹{cart.over_by} over the basket limit. Change the basket or review your limit.")
        if lim.max_eta_min is not None and cart.eta_min>lim.max_eta_min:
            return deny(cart,"ETA_EXCEEDED","The basket exceeds your ETA limit.")
        if lim.deadline is not None and (time.time() if now is None else now)+cart.eta_min*60>lim.deadline:
            return deny(cart,"DEADLINE_MISSED","Estimated arrival is too late.")
        return cart

    def write(self, items, limits):
        invalidate_reviews(self.conn,self.uid)
        if items != self.items:
            self.conn.execute(delete(lines).where(lines.c.user_id==self.uid))
            if items:
                self.conn.execute(lines.insert(),[dict(user_id=self.uid,dish_id=k,quantity=v[0],locked=v[1])
                                                  for k,v in items.items()])
        self.items, self.limits = items, limits
        self.version += 1
        self.conn.execute(carts.update().where(carts.c.user_id==self.uid).values(
            version=self.version,limits=limits.model_dump(),updated=int(time.time())))

    def edit(self, action, dish_id="", quantity=1, replacement_id="", expected_version=None, limits=None):
        before = self.calculate()
        if expected_version is not None and expected_version!=self.version:
            return deny(before,"STALE_CART","Cart changed. Review the latest basket.")
        candidate = self.items.copy()
        q, fixed = candidate.get(dish_id,(0,False))
        if action in ("set","remove","swap","lock","unlock") and not q:
            return deny(before,"NOT_FOUND","Select a line in this cart.")
        lim = self.limits
        if action=="limits":
            if limits is None:
                return deny(before,"INVALID_LIMITS","Specify basket limits.")
            from .data import catalogue_allergens
            if not set(limits.allergens).issubset(catalogue_allergens(self.conn)):
                return deny(before,"UNKNOWN_ALLERGENS","Check the exclusions.")
            cleaned_custom = []
            for raw in limits.custom_allergens:
                term = normalize_custom_term(raw)
                if not term or len(term) > 40:
                    return deny(before,"UNKNOWN_ALLERGENS","Check custom exclusions (1-40 alphabetic chars).")
                cleaned_custom.append(term)
            folded_core, unlisted = partition_allergens(cleaned_custom)
            lim = limits.model_copy(update={
                "allergens": sorted(set(limits.allergens) | set(folded_core)),
                "custom_allergens": unlisted,
            })
        elif action=="clear":
            candidate = {}
            lim = Limits(allergens=self.limits.allergens,custom_allergens=self.limits.custom_allergens,diet=self.limits.diet)
        elif action=="remove":
            del candidate[dish_id]
        elif action=="swap":
            if fixed or replacement_id in candidate:
                return deny(before,"LOCKED" if fixed else "DUPLICATE","Unlock or choose a different dish.")
            del candidate[dish_id]
            candidate[replacement_id] = (q,False)
        elif action in ("lock","unlock"):
            candidate[dish_id] = (q,action=="lock")
        else:
            count = quantity + (q if action=="add" else 0)
            if not 1<=quantity<=99 or count>99:
                return deny(before,"INVALID_QUANTITY","Use a quantity from 1 to 99.")
            candidate[dish_id] = (count,fixed)
        after = self.calculate(candidate,lim)
        if after.code!="OK" and action not in ("remove","unlock","limits","lock"):
            return deny(before,after.code,after.message).model_copy(update={"over_by":after.over_by})
        from .ml_bandit import learn
        if action=="add":
            learn(self,[d for d in after.lines if d.id==dish_id],.70,after.budget)
        elif action in ("remove","clear"):
            learn(self,[d for d in before.lines if d.id not in candidate],-.35,before.budget)
        self.write(candidate,lim)
        return after.model_copy(update={"version":self.version})


def limits_max(lim):
    return lim.spice_max


def deny(cart,code,message):
    return cart.model_copy(update={"code":code,"message":message})


def register(mcp):
    from mcp.server.fastmcp import Context

    @mcp.tool()
    def view_cart(ctx: Context) -> Cart:
        """Refresh the verified user's basket, restrictions, total and estimated time."""
        with locked(owner_id(ctx)) as b:
            return b.calculate()

    @mcp.tool()
    def add_to_cart(ctx: Context, dish_id: str, quantity: StrictInt=1, expected_version: StrictInt|None=None) -> Cart:
        """Add a positive quantity to this user's single-kitchen cart. Check code and version."""
        with locked(owner_id(ctx)) as b:
            return b.edit("add",dish_id,quantity,expected_version=expected_version)

    @mcp.tool()
    def edit_cart(ctx: Context, action: Action, dish_id: str="", quantity: StrictInt=1,
                  replacement_id: str="", expected_version: StrictInt|None=None, limits: Limits|None=None) -> Cart:
        """Edit one basket. Set replaces quantity. Swap needs replacement_id. Limits replaces active constraints."""
        with locked(owner_id(ctx)) as b:
            return b.edit(action,dish_id,quantity,replacement_id,expected_version,limits)
