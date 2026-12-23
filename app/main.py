"""Local read-only milestone. Website calls the same MCP tools as a real client."""

import os
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
from mcp.server.fastmcp import Context, FastMCP
from mcp.server.transport_security import TransportSecuritySettings
from starlette.concurrency import run_in_threadpool
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .catalogue import Filters, Menu, Search, read, search
from .data import ROOT, Profile, choices, new_guest, resolve, seed

web = ROOT / "web" / "dist"
hosts = ["localhost", "127.0.0.1"] + [
    x.strip() for x in os.getenv("PUBLIC_HOSTS", "").split(",") if x.strip()
]
mcp = FastMCP(
    "Twiggy catalogue",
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
    profile = ctx.request_context.request.state.profile
    menus = read(profile, restaurant_id=restaurant_id)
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
) -> Search:
    """Open restaurants and eligible dishes. Price cap is inclusive, rating is for the store."""
    filters = Filters(
        query=query,
        cuisine=cuisine,
        max_price=max_price,
        max_eta_min=max_eta_min,
        min_rating=min_rating,
        spice_min=spice_min,
    )
    return search(ctx.request_context.request.state.profile, filters)


transport = mcp.streamable_http_app()


@asynccontextmanager
async def lifespan(app):
    seed()
    async with mcp.session_manager.run():
        yield


app = FastAPI(lifespan=lifespan)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=hosts)


@app.get("/health")
def health():
    return {"service": "twiggy", "cities": len(choices()["cities"])}


@app.post("/api/eval/token")
def issue(p: Profile):
    try:
        return JSONResponse(
            {"token": new_guest(p)}, headers={"Cache-Control": "no-store"}
        )
    except ValueError as err:
        raise HTTPException(422, str(err)) from err


@app.get("/api/options")
def options():
    return choices()


async def via_mcp(request: Request, name: str, arguments: dict):
    # Same deployment, via the official SDK. No traffic or credentials sent to a third party.
    auth = request.headers.get("authorization", "")
    if not await run_in_threadpool(resolve, auth):
        raise HTTPException(401, "Refresh to start a new catalogue session")
    async with (
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            headers={"Authorization": auth},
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
        result = await session.call_tool(name, arguments)
    if result.isError or result.structuredContent is None:
        raise HTTPException(
            422, "Catalogue request failed. Check your filters and city."
        )
    return JSONResponse(result.structuredContent, headers={"Cache-Control": "no-store"})


@app.post("/api/browse")
async def browse(request: Request, f: Filters):
    return await via_mcp(request, "search_restaurants", f.model_dump(exclude_none=True))


@app.get("/api/menu/{restaurant_id}")
async def menu(request: Request, restaurant_id: str):
    return await via_mcp(request, "get_menu", {"restaurant_id": restaurant_id})


@app.get("/")
def home():
    return FileResponse(web / "index.html")


@app.get("/lunch.webp")
def artwork():
    return FileResponse(web / "lunch.webp")


app.mount("/fonts", StaticFiles(directory=web / "fonts", check_dir=False))
app.mount("/assets", StaticFiles(directory=web / "assets", check_dir=False))


async def gated_mcp(scope, receive, send):
    if scope["type"] != "http" or scope["path"] != "/mcp":
        return await JSONResponse({"detail": "Not found"}, 404)(scope, receive, send)
    request = Request(scope)
    row = await run_in_threadpool(resolve, request.headers.get("authorization", ""))
    if row is None:
        return await JSONResponse(
            {"error": "Bearer token required"},
            401,
            headers={"WWW-Authenticate": "Bearer"},
        )(scope, receive, send)
    request.state.profile = Profile.model_validate(row["profile"])
    request.state.user_id = row["id"]
    await transport(scope, receive, send)


app.mount("/", gated_mcp)
