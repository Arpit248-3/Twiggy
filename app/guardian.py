"""One-line alternatives. The isolated evaluator can pass a clock to plan, never to MCP."""
import json
import time
from typing import Literal
from mcp.server.fastmcp import Context
from pydantic import BaseModel
from sqlalchemy import select

from .auth import digest, owner_id
from .commerce import Cart, Line, locked, deny
from .data import dishes


class Alternative(BaseModel):
    replace_id: str
    replacement: Line
    total: int
    eta_min: int
    saving: int
    minutes_saved: int
    fingerprint: str


class Plan(BaseModel):
    action: Literal["KEEP_CART","OFFER_SWAP","NO_SINGLE_SWAP"]
    cart: Cart
    checked_at: int
    latest_checkout: int | None
    arrival: int
    alternatives: list[Alternative]=[]


def family(name):
    return name.partition("(")[0].strip().casefold()


def plan(b,now=None):
    now=time.time() if now is None else now
    cart=b.calculate(now=now)
    deadline=cart.limits.deadline
    decision=Plan(action="KEEP_CART" if cart.code=="OK" else "NO_SINGLE_SWAP",
                  cart=cart,checked_at=int(now),arrival=int(now)+cart.eta_min*60,
                  latest_checkout=deadline-cart.eta_min*60 if deadline is not None else None)
    if cart.code not in {"DEADLINE_MISSED","ETA_EXCEEDED","BUDGET_EXCEEDED"}:
        return decision
    menu=b.conn.execute(select(dishes).where(dishes.c.restaurant_id==cart.restaurant_id)
                        .order_by(dishes.c.id).with_for_update(read=True)).mappings().all()
    for line in cart.lines:
        if line.locked or line.allergens is None:
            continue
        for d in menu:
            if (d.id in b.items or family(d.name)!=family(line.name)
                or line.spice_level!=d.spice_level or line.veg_type!=d.veg_type
                or d.jain_friendly!=line.jain_friendly or not isinstance(d.allergens,list)
                or set(line.allergens)!=set(d.allergens) or d.price>line.price):
                continue
            items=b.items.copy()
            items[d.id]=items.pop(line.id)
            candidate=b.calculate(items,now=now)
            if candidate.code!="OK":
                continue
            replacement=next(x for x in candidate.lines if x.id==d.id)
            fingerprint=digest(json.dumps([b.uid,cart.model_dump(),candidate.model_dump()],sort_keys=True))
            decision.alternatives.append(Alternative(replace_id=line.id,replacement=replacement,
                total=candidate.total,eta_min=candidate.eta_min,saving=cart.total-candidate.total,
                minutes_saved=cart.eta_min-candidate.eta_min,fingerprint=fingerprint))
    decision.alternatives.sort(key=lambda x:(x.total,x.eta_min,-x.replacement.rating,x.replacement.id,x.replace_id))
    if decision.alternatives:
        decision.action="OFFER_SWAP"
    return decision


def register(mcp):
    @mcp.tool()
    def deadline_plan(ctx: Context) -> Plan:
        """Check the current deadline and budget. Return compatible proposals without editing anything."""
        with locked(owner_id(ctx)) as b:
            return plan(b)

    @mcp.tool()
    def accept_swap(ctx: Context,fingerprint: str) -> Cart:
        """After separate acceptance only, revalidate the entire proposal. Preview again before checkout."""
        with locked(owner_id(ctx)) as b:
            current=plan(b)
            chosen=next((v for v in current.alternatives if v.fingerprint==fingerprint),None)
            if chosen is None:
                return deny(current.cart,"STALE_PROPOSAL","That change no longer fits. Recheck your options.")
            return b.edit("swap",chosen.replace_id,replacement_id=chosen.replacement.id)
