"""Single-use approvals and a durable, timestamp-driven simulated delivery timeline."""
import json
import secrets
import time
from time import time as delivery_time
import uuid

from mcp.server.fastmcp import Context
from pydantic import BaseModel, ValidationError
from sqlalchemy import select

from .auth import digest, owner_id
from .commerce import Cart, Limits, locked
from .migrations import events, order_lines, orders, quotes, transaction
from .ml_location import haversine_km


class Event(BaseModel):
    id: int
    status: str
    at: int


class Point(BaseModel):
    lat: float
    lng: float


class Stop(Point):
    name: str


class Route(BaseModel):
    """Simulated courier trip: a straight restaurant-to-pin line, not road routing."""
    simulated: bool = True
    kind: str = "straight_line"
    restaurant: Stop
    pin: Point
    travel_min: int
    distance_km: float
    created: int
    out_for_delivery_at: int
    deliver_at: int
    now: int
    progress: float
    courier: Point | None = None


class Order(BaseModel):
    order_id: str
    status: str
    cart: Cart
    created: int
    can_cancel: bool
    simulated: bool = True
    recipient_name: str | None = None
    recipient_label: str | None = None
    delivery_city: str | None = None
    delivery_address: str | None = None
    events: list[Event]
    route: Route | None = None
    payment_mode: str | None = None   # simulated choice made on the review; no money moves


class Result(BaseModel):
    code: str = "OK"
    message: str = ""
    cart: Cart | None = None
    order: Order | None = None
    confirmation_id: str | None = None
    challenge_id: str | None = None
    expires: int | None = None
    second_approval: bool = False


def snapshot(b,cart):
    # Bind the destination and catalogue coordinates without sending the address to a tool.
    store=b.stores[cart.restaurant_id]
    identity=[b.profile.model_dump(),b.pin,b.active_recipient,store.lat,store.lng,store.name,store.is_open]
    return {"cart":cart.model_dump(),"binding":digest(json.dumps(identity,sort_keys=True))}


def preview(uid):
    t0 = time.perf_counter()
    with locked(uid) as b:
        cart=b.calculate(now=delivery_time())
        if not cart.lines:
            return Result(code="CART_EMPTY",message="Add an eligible dish first.",cart=cart)
        if cart.code!="OK":
            return Result(code=cart.code,message=cart.message,cart=cart)
        from .critic import audit,plan_for
        snapshot_cart=cart.model_dump()
        verified=audit(snapshot_cart,plan_for("checkout",snapshot_cart),[],now=delivery_time())
        if not verified["verified"]:
            return Result(code="REVIEW_BLOCKED",message="Check the updated basket and deadline.",cart=cart)
        from .decisions import save
        save(b,"preview_audit",trace=verified)
        now=int(time.time())
        token=secrets.token_urlsafe(32)
        b.conn.execute(quotes.update().where(quotes.c.user_id==uid,quotes.c.state.in_(["OPEN","SECOND"]))
                       .values(state="INVALID"))
        b.conn.execute(quotes.insert().values(id=digest(token),user_id=uid,created=now,expires=now+300,
                                              snapshot=snapshot(b,cart),state="OPEN"))
        note = ""
        if cart.unverified_custom_allergens:
            note = (
                f"Notice: sample catalogue verifies 7 core allergens only; unlisted exclusion(s) "
                f"({', '.join(cart.unverified_custom_allergens)}) check dish/store names & descriptions — cross-contact unverified."
            )
        out = Result(message=note,cart=cart,confirmation_id=token,expires=now+300,second_approval=cart.total>2000)
    from . import ops
    ops.record_event(
        event_type="checkout_preview",
        user_id=uid,
        route="preview_order",
        latency_ms=(time.perf_counter() - t0) * 1000.0,
        cache_hit=True,
        critic_passed=True,
        self_corrected=False,
    )
    return out


def place(uid,confirmation_id,challenge_id=None):
    key=digest(confirmation_id)
    with locked(uid) as b:
        db=b.conn
        q=db.execute(select(quotes).where(quotes.c.id==key,quotes.c.user_id==uid)
                     .with_for_update()).mappings().first()
        if q and q.state=="STALE":
            return Result(code="STALE_CART",message="Your basket or profile changed. Preview again.")
        if not q or q.state not in ("OPEN","SECOND"):
            return Result(code="QUOTE_INVALID",message="Request a fresh preview.")
        if time.time()>=q.expires:
            return Result(code="QUOTE_EXPIRED",message="Preview expired. Review the basket again.")
        if b.version!=q.snapshot["cart"]["version"]:
            return Result(code="STALE_CART",message="Your basket or profile changed. Preview again.")
        cart=b.calculate(now=delivery_time())
        if cart.code!="OK":
            return Result(code=cart.code,message=cart.message,cart=cart)
        if not cart.lines or snapshot(b,cart)!=q.snapshot:
            return Result(code="QUOTE_CHANGED",message="Menu or delivery details changed. Preview again.",cart=cart)
        update=quotes.update().where(quotes.c.id==key,quotes.c.user_id==uid)
        if cart.total>2000:
            if q.state=="OPEN":
                challenge=secrets.token_urlsafe(32)
                db.execute(update.values(state="SECOND",challenge=digest(challenge)))
                return Result(code="SECOND_APPROVAL_REQUIRED",challenge_id=challenge,expires=q.expires,
                              cart=cart,second_approval=True,message="Above ₹2,000. Approve the full amount a second time.")
            if not challenge_id:
                return Result(code="SECOND_APPROVAL_REQUIRED",message="Respond to the existing challenge or preview again.")
            if not secrets.compare_digest(q.challenge,digest(challenge_id)):
                return Result(code="CHALLENGE_INVALID",message="Check the second approval or preview again.")
        now=time.time()
        if now>=q.expires:
            return Result(code="QUOTE_EXPIRED",message="Preview expired.")
        if cart.limits.deadline is not None and delivery_time()+60*cart.eta_min>cart.limits.deadline:
            return Result(code="DEADLINE_MISSED",message="Estimated arrival is too late.")
        oid=uuid.uuid4().hex
        cart_blob=cart.model_dump()
        if b.active_recipient:
            cart_blob["_recipient_address"]=b.active_recipient.get("address")
        # Freeze both ends of the simulated trip: later catalogue or profile edits never move them.
        store=b.stores[cart.restaurant_id]
        cart_blob["_route"]={"restaurant":{"name":store.name,"lat":float(store.lat),"lng":float(store.lng)},
                             "pin":{"lat":float(b.pin[0]),"lng":float(b.pin[1])}}
        db.execute(orders.insert().values(id=oid,user_id=uid,quote_id=key,cart=cart_blob,
                                          created=int(now),status="PLACED"))
        db.execute(order_lines.insert(),[dict(order_id=oid,dish_id=line.id,snapshot=line.model_dump()) for line in cart.lines])
        db.execute(events.insert().values(order_id=oid,status="PLACED",at=int(now)))
        db.execute(update.values(state="CONSUMED",challenge=None))
        from .ml_bandit import learn
        learn(b,cart.lines,1.,cart.budget)
        b.write({},Limits(allergens=b.limits.allergens,custom_allergens=b.limits.custom_allergens,diet=b.limits.diet))
        result=Result(order=reconcile(db,uid,oid).order)
    return result


def schedule(cart,created):
    """The simulator's only timetable: the second at which each stage begins."""
    prep=(cart.eta_min-cart.travel_min)*60
    return [("PLACED",created),("ACCEPTED",created+min(30,prep//4)),("PREPARING",created+min(90,prep//2)),
            ("OUT_FOR_DELIVERY",created+prep),("DELIVERED",created+cart.eta_min*60)]


def route_progress(order,now):
    """Simulated courier at `now`: (share of the trip 0..1, (lat,lng) or None).

    A pure function of time on the straight restaurant-to-pin line. The courier waits at the
    restaurant until OUT_FOR_DELIVERY and stops at the pin from DELIVERED. Cancelled orders and
    orders without a saved route have no courier.
    """
    route=order.route
    if route is None or order.status=="CANCELLED":
        return 0.0,None
    start,end=route.out_for_delivery_at,route.deliver_at
    a,b=route.restaurant,route.pin
    if now>=end:
        return 1.0,(b.lat,b.lng)
    if now<=start:
        return 0.0,(a.lat,a.lng)
    share=(now-start)/(end-start)
    return share,(a.lat+(b.lat-a.lat)*share,a.lng+(b.lng-a.lng)*share)


def saved_route(blob,cart,created,now):
    """Route from the placement snapshot and the simulator timetable. None for older orders."""
    saved=blob.get("_route") if isinstance(blob,dict) else None
    if not isinstance(saved,dict):
        return None
    try:
        a,b=Stop.model_validate(saved.get("restaurant")),Point.model_validate(saved.get("pin"))
    except ValidationError:
        return None
    at=dict(schedule(cart,created))
    return Route(restaurant=a,pin=b,travel_min=cart.travel_min,
                 distance_km=round(haversine_km(a.lat,a.lng,b.lat,b.lng),2),created=created,
                 out_for_delivery_at=at["OUT_FOR_DELIVERY"],deliver_at=at["DELIVERED"],now=now,progress=0.0)


def reconcile(db,uid,oid,cancel=False):
    where=(orders.c.id==oid)&(orders.c.user_id==uid)
    row=db.execute(select(orders).where(where).with_for_update()).mappings().first()
    if not row:
        return Result(code="NOT_FOUND",message="Order unavailable.")
    cart=Cart(**row.cart)
    status=row.status
    now=int(time.time())
    stages=schedule(cart,row.created)
    def transition(stage,at):
        db.execute(events.insert().values(order_id=oid,status=stage,at=at))
        db.execute(orders.update().where(where).values(status=stage))
        return stage
    if status!="CANCELLED":
        current=next(i for i,pair in enumerate(stages) if pair[0]==status)
        for stage,at in stages[current+1:]:
            if at>now:
                break
            status=transition(stage,at)
    eligible=status in ("PLACED","ACCEPTED")
    if cancel and eligible:
        status=transition("CANCELLED",now)
    history=db.execute(select(events).where(events.c.order_id==oid).order_by(events.c.id)).mappings()
    order=Order(order_id=oid,status=status,cart=cart,created=row.created,
                can_cancel=eligible and not cancel,
                recipient_name=cart.recipient_name,
                recipient_label=cart.recipient_label,
                delivery_city=cart.delivery_city or cart.city,
                delivery_address=(row.cart or {}).get("_recipient_address") if isinstance(row.cart,dict) else None,
                events=[Event(**event) for event in history],
                route=saved_route(row.cart,cart,row.created,now),
                payment_mode=(row.cart or {}).get("_payment") if isinstance(row.cart,dict) else None)
    if order.route:
        share,courier=route_progress(order,now)
        order.route.progress=round(share,4)
        order.route.courier=Point(lat=courier[0],lng=courier[1]) if courier else None
    if cancel and not eligible:
        return Result(code="TOO_LATE",message="Only placed or accepted orders can be cancelled.",order=order)
    return Result(order=order)


def history(uid,limit=50):
    """The user's newest orders, each brought up to date. `limit` keeps a chat turn from reconciling all fifty."""
    with transaction() as db:
        ids=db.scalars(select(orders.c.id).where(orders.c.user_id==uid)
                       .order_by(orders.c.created.desc(),orders.c.id).limit(limit)).all()
        return [reconcile(db,uid,oid).order for oid in ids]


def register(mcp):
    @mcp.tool()
    def preview_order(ctx: Context) -> Result:
        """Issue a five minute quote without ordering. Present it and wait for explicit consent."""
        return preview(owner_id(ctx))

    @mcp.tool()
    def place_order(ctx: Context, confirmation_id: str, challenge_id: str|None=None) -> Result:
        """After explicit approval only. Above INR 2000 ask separately before sending the returned challenge_id."""
        return place(owner_id(ctx),confirmation_id,challenge_id)

    @mcp.tool()
    def track_order(ctx: Context, order_id: str) -> Result:
        """Reconcile and read your own simulated order and durable timeline."""
        with transaction() as db:
            return reconcile(db,owner_id(ctx),order_id)

    @mcp.tool()
    def cancel_order(ctx: Context, order_id: str) -> Result:
        """Cancel your own simulated order only before preparation starts."""
        with transaction() as db:
            return reconcile(db,owner_id(ctx),order_id,True)

    @mcp.tool()
    def decline_order(ctx: Context, confirmation_id: str) -> Result:
        """Invalidate an open quote without changing the cart."""
        uid=owner_id(ctx)
        with locked(uid) as b:
            b.conn.execute(quotes.update().where(quotes.c.user_id==uid,
                quotes.c.id==digest(confirmation_id),quotes.c.state.in_(["OPEN","SECOND"])).values(state="DECLINED"))
        return Result(code="DECLINED",message="Preview closed. The cart is unchanged.")


PAYMENT_MODES=("upi","card","cod","wallet")


def set_payment(uid,oid,mode):
    """Remember the simulated payment mode the user picked for their own order. Nothing is charged."""
    if mode not in PAYMENT_MODES:
        return
    with transaction() as db:
        row=db.execute(select(orders.c.cart).where(orders.c.id==oid,orders.c.user_id==uid).with_for_update()).first()
        if row and isinstance(row.cart,dict):
            db.execute(orders.update().where(orders.c.id==oid,orders.c.user_id==uid).values(cart={**row.cart,"_payment":mode}))
