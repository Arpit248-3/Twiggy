"""Twiggy Genie. Website calls the same MCP tools as a real client."""

import os
import re
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import find_dotenv, load_dotenv

if os.getenv("TWIGGY_SKIP_DOTENV", "") != "1":
    load_dotenv(find_dotenv(usecwd=True) or (Path(__file__).resolve().parents[1] / ".env"), override=False)

import httpx
from fastapi import Body, FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
from mcp.server.fastmcp import Context, FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

import asyncio
from . import ml_bandit, ml_eta, mcp_server, ops, reorder_memory
from .catalogue import Filters, Menu, Search, read, search
from . import auth, commerce, geo_spatial, ml_allergens, ml_location, orders, preferences, tracking, guardian, translate, voice_os
from .data import ROOT, as_profile, Profile, choices, lenient_profile, new_guest, resolve, seed

web = ROOT / "web" / "dist"
hosts = ["localhost", "127.0.0.1"] + [
    x.strip() for x in os.getenv("PUBLIC_HOSTS", "").split(",") if x.strip()
]
mcp = FastMCP(
    "Twiggy Genie",
    stateless_http=True,
    json_response=True,
    log_level="WARNING",
    transport_security=TransportSecuritySettings(
        enable_dns_rebinding_protection=True,
        allowed_hosts=hosts + ["127.0.0.1:*", "localhost:*"],
        allowed_origins=["http://127.0.0.1:*", "http://localhost:*"]
        + ["https://" + host for host in hosts],
    ),
)


@mcp.tool()
def get_menu(restaurant_id: str, ctx: Context) -> Menu:
    """All dishes at one in-city restaurant. Inspect restrictions before selecting a dish."""
    state = ctx.request_context.request.state
    menus = read(
        state.profile,
        restaurant_id=restaurant_id,
        limits=getattr(state, "limits", None),
        active_dislikes=getattr(state, "active_dislikes", None),
    )
    if not menus:
        raise ValueError("No such restaurant in this profile's city")
    return menus[0]


@mcp.tool()
def search_restaurants(
    ctx: Context,
    query: str = "",
    cuisine: str = "",
    max_price: int | None = None,
    max_eta_min: int | None = None,
    min_rating: float = 0,
    spice_min: int = 0,
    time_preference: bool = False,
) -> Search:
    """Open restaurants and eligible dishes. Price cap is inclusive, rating is for the store."""
    state = ctx.request_context.request.state
    clean_query = query.strip()
    if clean_query:
        # If query carries a same-city historical/alternate phrase (e.g. 'dosa in Bangalore' in Bengaluru),
        # normalize away the redundant same-city phrase without altering profile city.
        from .intent import extract_location_candidates, pattern
        import re
        cands = extract_location_candidates(clean_query.casefold(), [])
        for cand in cands:
            resolved = ml_location.resolve_city_name_sync(cand)
            if resolved.get("canonical_city") == state.profile.city:
                clean_query = re.sub(rf"\b(?:in|at|near|to|for)\s+{re.escape(cand)}\b", " ", clean_query, flags=re.I)
                clean_query = re.sub(pattern(re.escape(cand)), " ", clean_query, flags=re.I)
                clean_query = " ".join(clean_query.split())
    filters = Filters(
        query=clean_query,
        cuisine=cuisine,
        max_price=max_price,
        max_eta_min=max_eta_min,
        min_rating=min_rating,
        spice_min=spice_min,
        time_preference=time_preference,
    )
    return search(
        state.profile,
        filters,
        limits=getattr(state, "limits", None),
        active_dislikes=getattr(state, "active_dislikes", None),
        uid=state.user_id,
        area_fence=getattr(state, "area_fence", None),
    )


commerce.register(mcp)
orders.register(mcp)
guardian.register(mcp)
mcp_server.register(mcp)
transport = mcp.streamable_http_app()


@asynccontextmanager
async def lifespan(app):
    from .data import ZIP,engine
    def initialize():
        seed()
        app.state.catalogue_options=choices()
        ml_location.get_city_centroids()
        geo_spatial.ensure_spatial_index()
        ml_allergens.ensure_trained()
        ml_eta.ensure_calibrated()
        app.state.ready=True

    async def background():
        if not app.state.ready:
            await asyncio.to_thread(initialize)
        # Provider I/O is reserved for user-triggered requests.

    app.state.ready=False
    # A serverless worker can freeze after its first response. Finish seeding
    # and training before it accepts a request.
    if os.getenv("VERCEL"):
        await asyncio.to_thread(initialize)
    elif ZIP.exists() and engine.url.host in (None,'127.0.0.1','localhost','::1'):
        initialize()
    task=asyncio.create_task(background())
    try:
        async with mcp.session_manager.run():
            yield
    finally:
        task.cancel()
        await asyncio.gather(task,return_exceptions=True)
        from . import genie as _genie_mod
        await voice_os.close_http_clients()
        await _genie_mod.close_http_clients()


app = FastAPI(lifespan=lifespan)
app.include_router(auth.router)
app.include_router(preferences.router)
app.include_router(ml_location.router)
app.include_router(geo_spatial.router)
app.include_router(ops.router)
app.include_router(reorder_memory.router)
app.include_router(tracking.router)
app.include_router(translate.router)
app.include_router(voice_os.router)


from fastapi.exceptions import RequestValidationError


@app.exception_handler(RequestValidationError)
async def bad_input(request, exc):
    return JSONResponse({"detail":"Check the input fields and try again."},422)


class PrivateNoStoreMiddleware:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"]=="http" and not getattr(app.state,"ready",False):
            return await JSONResponse({"detail":"Catalogue is starting. Retry shortly."},503,
                                      headers={"Retry-After":"5"})(scope,receive,send)
        if scope["type"] != "http" or not scope.get("path", "").startswith(("/api/", "/mcp")):
            return await self.app(scope, receive, send)

        async def send_with_header(message):
            if message["type"] == "http.response.start":
                headers = list(message.get("headers", []))
                if not any(k.lower() == b"cache-control" for k, _ in headers):
                    headers.append((b"cache-control", b"no-store"))
                message = {**message, "headers": headers}
            await send(message)

        await self.app(scope, receive, send_with_header)


app.add_middleware(PrivateNoStoreMiddleware)


app.add_middleware(TrustedHostMiddleware, allowed_hosts=hosts)


@app.get("/health")
def health():
    return {"service": "twiggy", "cities": len(app.state.catalogue_options["cities"])}


@app.post("/api/eval/token")
async def issue(request: Request, body: dict = Body(...)):
    """Fresh user per call. Accepts the documented profile and its reasonable spellings (app.data.lenient_profile)."""
    auth.rate(request,"eval",120)
    try:
        p = lenient_profile(body)
    except ValueError as err:
        raise HTTPException(422, str(err)) from err
    resolved = await ml_location.resolve_city_name_async(p.city)
    if resolved.get("canonical_city"):
        p.city = resolved["canonical_city"]
    try:
        tok = await run_in_threadpool(new_guest, p)
        return JSONResponse(
            {"token": tok}, headers={"Cache-Control": "no-store"}
        )
    except ValueError as err:
        raise HTTPException(422, str(err)) from err


@app.get("/api/options")
def options():
    return choices()


@asynccontextmanager
async def client(credential):
    # Same deployment, via the official SDK. No traffic or credentials sent to a third party.
    if not await run_in_threadpool(auth.transport_identity, credential):
        raise HTTPException(401, "Refresh to start a new catalogue session")
    async with (
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            headers={"Authorization": credential},
            timeout=15,
        ) as http,
        streamable_http_client("http://127.0.0.1/mcp", http_client=http) as (
            rx,
            tx,
            _,
        ),
        ClientSession(rx, tx) as session,
    ):
        await session.initialize()
        yield session


async def via_mcp(request: Request, name: str, arguments: dict):
    credential=auth.authorization(request)
    try:
        async with client(credential) as session:
            result = await session.call_tool(name, arguments)
    except ExceptionGroup:
        # Sign-out may revoke the cookie between MCP initialization and tools/call.
        if not await run_in_threadpool(auth.transport_identity,credential):
            raise HTTPException(401,"Refresh to start a new catalogue session") from None
        raise
    if result.isError or result.structuredContent is None:
        raise HTTPException(
            422, "Catalogue request failed. Check your filters and city."
        )
    return JSONResponse(result.structuredContent, headers={"Cache-Control": "no-store"})


from . import genie
genie.install(app,client)
from . import sharing
sharing.install(app)
mcp_server.install(app,via_mcp)


from fastapi import BackgroundTasks, Depends
from . import kitchens


@app.get("/api/kitchens/map")
async def kitchens_map(request: Request, tasks: BackgroundTasks, ref: kitchens.Reference = Depends()):
    identity = auth.transport_identity(auth.authorization(request))
    if not identity:
        raise HTTPException(401, "Session expired")
    return await kitchens.project(identity,ref,tasks)


@app.get("/api/browse")
async def browse_query(request: Request, tasks: BackgroundTasks, filters: kitchens.Browse = Depends()):
    return await browse(request, filters, tasks)


@app.post("/api/browse")
async def browse(request: Request, f: kitchens.Browse, tasks: BackgroundTasks):
    ref = f
    f = Filters.model_validate(f.model_dump())
    if f.query.strip() and translate.bhashini_configured():
        lang = translate.detect_script_language(f.query)
        if lang != "en":
            try:
                res = await translate.translate(f.query, lang, "en")
                f = f.model_copy(update={"query": res.text[:90]})
            except translate.TranslationError as exc:
                raise HTTPException(503, str(exc)) from exc
    import json
    credential=auth.authorization(request)
    # A concurrent recipient switch can change the effective city during MCP discovery.
    for attempt in range(2):
        response=await via_mcp(request, "search_restaurants", f.model_dump(exclude_none=True))
        payload=json.loads(response.body)
        identity=await run_in_threadpool(auth.transport_identity,credential)
        if not identity:
            raise HTTPException(401,"Session expired")
        profile,_,_=preferences.resolve_effective_context(identity["profile"],preferences.normalize_prefs_row(identity))
        if all(menu["city"]==profile.city for menu in payload["restaurants"]):
            break
    else:
        raise HTTPException(409,"Delivery changed. Refresh the current menu.")
    await kitchens.project(identity,ref,tasks,payload)
    if payload["matches"]<3 or max(d["rating"] for m in payload["restaurants"] for d in m["dishes"])<4.2:
        if identity and identity.get("id"):
            cards=await via_mcp(request,"what_if",{"filters":f.model_dump()})
            payload.update(json.loads(cards.body))
    fence=identity.get("area_fence") if identity else None
    if isinstance(fence,dict) and fence.get("lat") is not None and fence.get("lng") is not None:
        eff_prefs=preferences.normalize_prefs_row(identity)
        eff_prof,_,_=preferences.resolve_effective_context(identity["profile"],eff_prefs)
        if fence.get("city")==eff_prof.city:
            payload["active_area_fence"]=fence
            city_data=geo_spatial.ensure_spatial_index().get(eff_prof.city)
            by_id={s["id"]:s for s in city_data.stores} if city_data else {}
            for m in payload.get("restaurants",[]):
                st=by_id.get(m["restaurant_id"])
                if st:
                    dist=round(ml_location.haversine_km(float(fence["lat"]),float(fence["lng"]),float(st["lat"]),float(st["lng"])),2)
                    m["distance_from_anchor_km"]=dist
                    if fence.get("mode")=="landmark":
                        m["distance_from_landmark_km"]=dist
            if payload["matches"]==0 and float(fence.get("radius_km",0))<geo_spatial.LANDMARK_EXPAND_KM:
                payload["suggested_radius_km"]=geo_spatial.LANDMARK_EXPAND_KM
            return JSONResponse(payload, headers={"Cache-Control": "no-store"})
    if identity or "counterfactual_cards" in payload:
        payload.setdefault("active_area_fence",None)
        return JSONResponse(payload, headers={"Cache-Control": "no-store"})
    return response


@app.get("/api/menu/{restaurant_id}")
async def menu(request: Request, restaurant_id: str):
    return await via_mcp(request, "get_menu", {"restaurant_id": restaurant_id})


@app.post("/api/tools/{name}")
async def gateway(request: Request, name: str, arguments: dict):
    if not await run_in_threadpool(resolve,auth.authorization(request)):
        raise HTTPException(401,"Sign in to manage your cart.")
    if name not in {"add_to_cart","view_cart","edit_cart","preview_order","place_order","track_order","cancel_order","deadline_plan","accept_swap"}:
        raise HTTPException(404,"Unknown tool")
    return await via_mcp(request,name,arguments)


@app.get("/api/ml/taste-dna")
def taste_dna(request: Request):
    from .data import engine
    uid=auth.owner(request).id
    with engine.connect() as db:
        return ml_bandit.Bandit(db,uid).dna()


@app.post("/api/ml/feedback")
def feedback(request: Request,body: ml_bandit.Feedback):
    return ml_bandit.feedback(auth.owner(request).id,body)


@app.get("/api/orders")
def history(request: Request):
    return orders.history(auth.owner(request).id)


@app.get("/")
def home():
    # Always re-checked, so a new deploy is picked up at once; the files it names are cached below.
    return FileResponse(web / "index.html", headers={"Cache-Control": "no-cache"})


@app.get("/lunch.webp")
def artwork():
    return FileResponse(web / "lunch.webp")


class CachedStatic(StaticFiles):
    """Built web files with a cache lifetime, so a return visit does not download the app again.

    Vite puts a content hash in the name of every script and stylesheet it emits (name-HASH.js): a
    changed file gets a new name, so those are kept for a year. Everything else (pictures and fonts
    copied from web/public, whose names do not change) is kept for a day."""
    HASHED = re.compile(r"-[A-Za-z0-9_-]{8}\.(?:js|css)$")

    async def get_response(self, path, scope):
        response = await super().get_response(path, scope)
        if response.status_code == 200:
            response.headers["Cache-Control"] = ("public, max-age=31536000, immutable" if self.HASHED.search(path)
                                                 else "public, max-age=86400")
        return response


app.mount("/fonts", CachedStatic(directory=web / "fonts", check_dir=False))
app.mount("/assets", CachedStatic(directory=web / "assets", check_dir=False))


async def gated_mcp(scope, receive, send):
    if scope["type"] != "http" or scope["path"] != "/mcp":
        return await JSONResponse({"detail": "Not found"}, 404)(scope, receive, send)
    request = Request(scope)
    row = await run_in_threadpool(auth.transport_identity, request.headers.get("authorization", ""))
    if row is None:
        return await JSONResponse(
            {"error": "Bearer token required"},
            401,
            headers={"WWW-Authenticate": "Bearer"},
        )(scope, receive, send)
    limits = commerce.Limits(**row.get("limits", {}))
    prefs = preferences.normalize_prefs_row(row)
    eff_profile, active_dislikes, _ = preferences.resolve_effective_context(row["profile"], prefs)
    paused = set(limits.paused_dislikes or [])
    request.state.profile = eff_profile
    request.state.user_id = row["id"]
    request.state.limits = limits
    request.state.active_dislikes = [d for d in active_dislikes if d not in paused]
    request.state.area_fence = row.get("area_fence") if isinstance(row.get("area_fence"), dict) else None
    await transport(scope, receive, send)


app.mount("/", gated_mcp)
