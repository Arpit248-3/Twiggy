"""One owner lock and one whole-basket calculation for every mutation."""
import time
from contextlib import contextmanager
from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, StrictInt
from sqlalchemy import select, delete

from .auth import owner_id
from .catalogue import Dish, restrictions, location, travel, unverified_custom_terms
from .data import dishes, normalize_custom_term, partition_allergens, restaurants, as_profile, Diet
from .migrations import invalidate_reviews, carts, lines, users, transaction


class Limits(BaseModel):
    model_config = ConfigDict(extra="forbid")
    budget: StrictInt | None = Field(None,ge=0)
    diet: Diet | None = None
    allergens: list[str] = Field(default_factory=list,max_length=24)
    custom_allergens: list[str] = Field(default_factory=list,max_length=24)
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
    travel_min: int = 0
    city: str
    diet: Diet | None = None
    allergens: list[str] = []
    custom_allergens: list[str] = []
    unverified_custom_allergens: list[str] = []
    limits: Limits
    restrictions: list[str] = []
    over_by: int = 0


CODES = {"Outside selected city":"OUTSIDE_CITY","Closed":"CLOSED","Diet conflict":"DIET_CONFLICT",
         "Missing allergen data":"UNKNOWN_ALLERGENS","Excluded allergen":"ALLERGEN_CONFLICT",
         "Excluded custom allergen":"ALLERGEN_CONFLICT",
         "Above profile budget":"BUDGET_EXCEEDED","Spice outside requested range":"SPICE_CONFLICT"}
Action = Literal["set","remove","clear","swap","lock","unlock","limits"]


@contextmanager
def locked(uid):
    with transaction() as conn:
        user = conn.execute(select(users).where(users.c.id==uid).with_for_update()).mappings().one()
        row = conn.execute(select(carts).where(carts.c.user_id==uid).with_for_update()).mappings().one()
        yield Basket(conn, uid, as_profile(user.profile), row)


class Basket:
    def __init__(self, conn, uid, profile, row):
        self.conn, self.uid, self.profile = conn, uid, profile
        self.version, self.limits = row.version, Limits(**row.limits)
        self.items = {r.dish_id:(r.quantity,r.locked) for r in conn.execute(
            select(lines).where(lines.c.user_id==uid).order_by(lines.c.dish_id))}
        self.stores = {r.id:r for r in conn.execute(select(restaurants)
                       .where(restaurants.c.city==profile.city).order_by(restaurants.c.id)
                       .with_for_update(read=True)).mappings()}
        self.pin = location(profile,list(self.stores.values()))

    def calculate(self, items=None, limits=None, now=None):
        items = self.items if items is None else items
        p, lim = self.profile, limits or self.limits
        active = lim.profile(p)
        cap = active.budget
        custom_list = list(getattr(active, "custom_allergens", []) or [])
        unverified = unverified_custom_terms(custom_list)
        cart = Cart(
            version=self.version,budget=cap,city=p.city,limits=lim,diet=active.diet,
            allergens=active.allergens,custom_allergens=custom_list,
            unverified_custom_allergens=unverified,
        )
        if not items:
            return cart
        rows = self.conn.execute(select(dishes).where(dishes.c.id.in_(items))
                                 .order_by(dishes.c.id).with_for_update(read=True)).mappings().all()
        if len(rows)!=len(items):
            return deny(cart,"NOT_FOUND","Check the dish ID.")
        for d in rows:
            store = self.stores.get(d.restaurant_id)
            if not store:
                store = self.conn.execute(select(restaurants).where(restaurants.c.id==d.restaurant_id)).mappings().one()
            if cart.restaurant_id and cart.restaurant_id != store.id:
                return deny(cart,"MIXED_KITCHENS","Choose one kitchen. Clear the cart to switch.")
            cart.restaurant_id = store.id
            cart.travel_min = travel(store,self.pin)
            q, fixed = items[d.id]
            flags = restrictions(d,store,active)
            if not lim.spice_min <= d.spice_level <= lim.spice_max:
                flags.append("Spice outside requested range")
            line = Line(**d,eta_min=d.prep_minutes+cart.travel_min,restrictions=flags,quantity=q,locked=fixed)
            cart.lines.append(line)
            cart.eta_min = max(line.eta_min,cart.eta_min)
            cart.total += line.price*q
            cart.restrictions.extend(flags)
        cart.subtotal = cart.total
        cart.over_by = max(0,cart.total-cap)
        if cart.restrictions and cart.restrictions[0]!="Above profile budget":
            reason = cart.restrictions[0]
            return deny(cart,CODES[reason],reason)
        if cart.over_by:
            return deny(cart,"BUDGET_EXCEEDED",f"₹{cart.total} is ₹{cart.over_by} over the basket limit. Change the basket or review your limit.")
        if lim.max_eta_min is not None and cart.eta_min>lim.max_eta_min:
            return deny(cart,"ETA_EXCEEDED","The basket exceeds your ETA limit.")
        if lim.deadline is not None and (time.time() if now is None else now)+cart.eta_min*60>lim.deadline:
            return deny(cart,"DEADLINE_MISSED","Estimated arrival is too late.")
        return cart

    def write(self, items, limits):
        invalidate_reviews(self.conn,self.uid)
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
            from .data import choices
            if not set(limits.allergens).issubset(choices()["allergens"]):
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
        self.write(candidate,lim)
        return after.model_copy(update={"version":self.version})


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
