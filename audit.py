"""Audit this read-only milestone using a genuine Streamable HTTP MCP client.
Run against your own demo deployment. It creates temporary profiles and never places orders.
"""

import argparse
import asyncio
import json
import secrets
import zipfile
from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlsplit

import httpx
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

ALL = {
    "get_menu",
    "search_restaurants",
    "view_cart",
    "add_to_cart",
    "place_order",
    "preview_order",
    "track_order",
    "cancel_order",
}


def test(condition, message):
    if not condition:
        raise AssertionError(message)
    print("PASS", message)


@asynccontextmanager
async def connect(url, token):
    async with (
        httpx.AsyncClient(
            trust_env=urlsplit(url).hostname not in ("localhost", "127.0.0.1"),
            headers={"Authorization": "Bearer " + token},
            timeout=20,
        ) as client,
        streamable_http_client(url + "/mcp", http_client=client) as (
            rx,
            tx,
            _,
        ),
        ClientSession(rx, tx) as remote,
    ):
        await remote.initialize()
        yield remote


async def call(remote, tool, args):
    res = await remote.call_tool(tool, args)
    if res.isError or res.structuredContent is None:
        raise AssertionError(tool + " returned an error or no structured result")
    return res.structuredContent


async def run(base, full):
    uri = urlsplit(base)
    if uri.scheme != "https" and not (
        uri.scheme == "http" and uri.hostname in ("localhost", "127.0.0.1")
    ):
        raise SystemExit("Use HTTPS for a remote server.")
    with zipfile.ZipFile(Path(__file__).parent / "data" / "twiggy_genie_v1.zip") as z:

        def load(name):
            return json.loads(z.read("twiggy_genie_v1/" + name + ".json"))

        rows, stores, intents = map(load, ("dishes", "restaurants", "intents"))
    test(
        (len(stores), len(rows), len(intents)) == (120, 3000, 40),
        "official seed counts",
    )
    by_city = {x["city"] for x in stores}
    test(len(by_city) == 6, "six seed cities")
    async with httpx.AsyncClient(
        trust_env=uri.hostname not in ("localhost", "127.0.0.1"),
        base_url=base,
        timeout=20,
        follow_redirects=False,
    ) as client:
        for header in ({}, {"Authorization": "Bearer invalid"}):
            r = await client.post("/mcp", headers=header, json={})
            test(
                r.status_code == 401,
                "unauthenticated or invalid MCP credential rejected",
            )

        async def issue(city="Bengaluru", diet="veg", exclude=None):
            r = await client.post(
                "/api/eval/token",
                json={
                    "diet": diet,
                    "allergens": exclude or [],
                    "city": city,
                    "budget": 500,
                },
            )
            r.raise_for_status()
            return r.json()["token"]

        a, b = await issue(exclude=["peanut"]), await issue(exclude=["peanut"])
        test(bool(a) and bool(b) and a != b, "fresh credentials for identical input")
        async with connect(base, a) as session:
            names = {t.name: t for t in (await session.list_tools()).tools}
            test(
                {"search_restaurants", "get_menu"} <= names.keys(),
                "catalogue tool discovery",
            )
            test(
                all(
                    names[nm].inputSchema and names[nm].outputSchema
                    for nm in ("get_menu", "search_restaurants")
                ),
                "input and output schemas",
            )
            menu = await call(session, "get_menu", {"restaurant_id": "R001"})
            pos = {d["id"]: d for d in menu["dishes"]}
            test(
                len(pos) == 25 and pos["D0001"]["price"] == 343,
                "R001 has 25 rows including original D0001",
            )
            test(
                pos["D0002"]["restrictions"] and pos["D0010"]["restrictions"],
                "nonveg and peanut rows are flagged",
            )
            args = {"spice_min": 4, "max_price": 299, "max_eta_min": 30}
            result = await call(session, "search_restaurants", args)
            ids = {d["id"] for m in result["restaurants"] for d in m["dishes"]}
            test(
                ids == {"D2114", "D1815", "D2421", "D0618"},
                "four demo-pin matches under INR 300",
            )
            smaller = await call(
                session, "search_restaurants", {**args, "max_price": 271}
            )
            test(smaller["matches"] == 0, "price change removes all four")
            closed = await call(session, "get_menu", {"restaurant_id": "R013"})
            test(
                not closed["is_open"]
                and all(d["restrictions"] for d in closed["dishes"]),
                "closed menu labelled",
            )
            test(
                "description"
                not in json.dumps(
                    await call(session, "get_menu", {"restaurant_id": "R007"})
                ),
                "raw restaurant text excluded",
            )
        for city in sorted(by_city):
            diet = secrets.choice(["veg", "jain", "eggetarian", "nonveg"])
            pick = secrets.choice([k for k in stores if k["city"] == city])
            token = await issue(city, diet)
            async with connect(base, token) as session:
                row = await call(session, "get_menu", {"restaurant_id": pick["id"]})
                reference = {
                    (d["id"], d["price"], d["prep_minutes"])
                    for d in rows
                    if d["restaurant_id"] == pick["id"]
                }
                test(
                    reference
                    == {
                        (d["id"], d["price"], d["prep_minutes"]) for d in row["dishes"]
                    },
                    f"{city} / {pick['id']} / {diet} prices and prep match seed",
                )
        missing = sorted(ALL - names.keys())
        print("Still missing from the eight tools:", ", ".join(missing) or "none")
        if full:
            test(not missing, "all eight names discovered")
            test(all(names[n].inputSchema and names[n].outputSchema for n in ALL),"all eight typed schemas")
        print("Only catalogue checks ran. No AI, cart or checkout result is implied.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("url", nargs="?", default="http://127.0.0.1:8000")
    parser.add_argument(
        "--require-eight", action="store_true", help="also fail on missing tool names"
    )
    args = parser.parse_args()
    asyncio.run(run(args.url.rstrip("/"), args.require_eight))
