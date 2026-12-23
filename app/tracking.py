"""Private resumable tracking and explicit, revocable use of previous meals."""
import asyncio
import json
import time

from fastapi import APIRouter, Request, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from . import auth
from .commerce import locked, Cart
from .migrations import memory, orders, events, transaction
from .orders import history

router=APIRouter()


def updates(uid,after):
    history(uid)
    with transaction() as db:
        rows=db.execute(select(events).join(orders).where(orders.c.user_id==uid,
            events.c.id>after).order_by(events.c.id).limit(200)).mappings()
        return [dict(r) for r in rows]


@router.get("/api/events")
async def stream(request:Request):
    user=await run_in_threadpool(auth.owner,request)
    credential=auth.authorization(request)
    try:
        last=int(request.headers.get("last-event-id") or "0")
    except ValueError:
        raise HTTPException(400,"Invalid event cursor.")
    async def feed():
        nonlocal last
        yield "retry: 500\n\n"
        while not await request.is_disconnected():
            principal=await run_in_threadpool(auth.resolve,credential)
            if not principal or principal.id!=user.id:
                return
            for item in await run_in_threadpool(updates,user.id,last):
                last=item["id"]
                yield f"id: {last}\ndata: {json.dumps(item)}\n\n"
            yield ": connected\n\n"
            await asyncio.sleep(5)
    return StreamingResponse(
        feed(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


class Preference(BaseModel):
    enabled: bool


def suggestion(b):
    pref=b.conn.execute(select(memory).where(memory.c.user_id==b.uid)).mappings().first()
    if not pref or not pref.enabled:
        return {"enabled":False}
    row=b.conn.execute(select(orders).where(orders.c.user_id==b.uid,orders.c.status=="DELIVERED",
        orders.c.created>pref.cutoff).order_by(orders.c.created.desc(),orders.c.id).limit(1)).mappings().first()
    if not row:
        return {"enabled":True}
    previous=Cart.model_validate(row.cart)
    items={line.id:(line.quantity,False) for line in previous.lines}
    current=b.calculate(items)
    fingerprint=auth.digest(json.dumps(current.model_dump(),sort_keys=True))
    return {"enabled":True,"cart":current,"previous":previous.total,"fingerprint":fingerprint}


@router.get("/api/usual")
def usual(request:Request):
    with locked(auth.owner(request).id) as b:
        return suggestion(b)


@router.post("/api/memory")
def remember(request:Request,preference:Preference):
    with locked(auth.owner(request).id) as b:
        row=b.conn.execute(select(memory).where(memory.c.user_id==b.uid)).mappings().first()
        cutoff=(row.cutoff if row else 0) if preference.enabled else int(time.time())
        if row:
            b.conn.execute(memory.update().where(memory.c.user_id==b.uid).values(enabled=preference.enabled,cutoff=cutoff))
        else:
            b.conn.execute(memory.insert().values(user_id=b.uid,enabled=preference.enabled,cutoff=cutoff))
        return suggestion(b)


class Accept(BaseModel):
    fingerprint: str


@router.post("/api/usual")
def repeat(request:Request,data:Accept):
    with locked(auth.owner(request).id) as b:
        result=suggestion(b)
        if b.items or data.fingerprint!=result.get("fingerprint") or result["cart"].code!="OK":
            raise HTTPException(409,"Basket, menu or preferences changed. Check again with an empty cart.")
        b.write({d.id:(d.quantity,False) for d in result["cart"].lines},b.limits)
        return b.calculate()
