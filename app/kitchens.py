"""Display reference projection. Never change delivery or checkout eligibility."""
import os
import time
from typing import Literal
from fastapi import HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select, func

from . import geo_spatial, ml_eta
from .catalogue import Filters, location, reference_eta
from .data import dishes, engine
from .migrations import saved_recipients, saved_spot_nicknames
from .preferences import normalize_prefs_row, resolve_effective_context


class Reference(BaseModel):
    ref_type: Literal["current","recipient","spot"] = "current"
    ref_id: str | None = None
    ref_lat: float | None = Field(None,ge=-90,le=90)
    ref_lng: float | None = Field(None,ge=-180,le=180)


class Browse(Reference, Filters):
    pass


def resolve_pin(owner, ref, default):
    if ref.ref_type != "current":
        table = saved_recipients if ref.ref_type == "recipient" else saved_spot_nicknames
        if not owner.get("id") or not ref.ref_id or ref.ref_lat is not None or ref.ref_lng is not None:
            raise HTTPException(404,"Reference unavailable")
        with engine.connect() as db:
            row = db.execute(select(table).where(table.c.user_id==owner["id"],table.c.id==ref.ref_id)).mappings().first()
        if not row or row["lat"] is None or row["lng"] is None:
            raise HTTPException(404,"Reference unavailable")
        return row["lat"], row["lng"]
    if ref.ref_id or (ref.ref_lat is None) != (ref.ref_lng is None):
        raise HTTPException(422,"Supply one complete reference.")
    return default if ref.ref_lat is None else (ref.ref_lat, ref.ref_lng)


_next_lookup = 0.0


async def project(owner, ref, tasks, payload=None):
    global _next_lookup
    profile,_,_ = resolve_effective_context(owner["profile"],normalize_prefs_row(owner))
    stores = geo_spatial.ensure_spatial_index()[profile.city].stores
    pin = resolve_pin(owner,ref,location(profile,stores))
    labels = await geo_spatial.get_restaurant_locality_labels(stores,allow_network=False)
    if os.getenv("TWIGGY_SKIP_DOTENV") != "1" and time.monotonic() >= _next_lookup:
        _next_lookup = time.monotonic()+3
        tasks.add_task(geo_spatial.get_restaurant_locality_labels,stores,max_uncached=1)
    deadline = ml_eta.deadline_minutes_from_limits(owner.get("limits"))
    if payload is None:
        with engine.connect() as db:
            prep = dict(db.execute(select(dishes.c.restaurant_id,func.min(dishes.c.prep_minutes))
                 .where(dishes.c.restaurant_id.in_(labels)).group_by(dishes.c.restaurant_id)).all())
        payload = {"restaurants":[dict(restaurant_id=s["id"],name=s["name"],is_open=s["is_open"],
            cuisine=s["cuisine"],rating=s["rating"],city=profile.city) for s in stores]}
    by_id = {s["id"]:s for s in stores}
    for menu in payload["restaurants"]:
        rid = menu["restaurant_id"]
        store = by_id[rid]
        menu.update(lat=store["lat"],lng=store["lng"],locality_label=labels[rid],
                    landmark_hint=labels[rid], **reference_eta(store,pin,
                    menu["dishes"][0]["prep_minutes"] if menu.get("dishes") else prep[rid],deadline))
        for dish in menu.get("dishes",[]):
            dish.update(reference_eta(store,pin,dish["prep_minutes"],deadline))
    if "matches" in payload:
        flat = [d for m in payload["restaurants"] for d in m["dishes"]]
        payload["fastest"] = min((d["eta_min"] for d in flat),default=None)
        if payload.get("suggestion"):
            pick = next((d for d in flat if d["id"]==payload["suggestion"]["id"]),None)
            payload["suggestion"] = pick
            if pick and payload.get("reason"):
                why=payload["reason"].partition(" · ")[0]
                payload["reason"]=f'{why} · {pick["price"]} INR · {pick["eta_min"]} min estimated · ★ {pick["rating"]:.1f}'
    payload.update(city=profile.city,reference={"lat":pin[0],"lng":pin[1],"ref_type":ref.ref_type,"ref_id":ref.ref_id})
    return payload
