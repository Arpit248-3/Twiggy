"""Explicit local-only SDK smoke test, run on a dedicated QA server."""
import asyncio
import httpx
import sys
from audit import call, connect


async def smoke():
    base="http://127.0.0.1:"+str(int(sys.argv[1]))
    async with httpx.AsyncClient(base_url=base,trust_env=False) as client:
        async def token():
            response=await client.post("/api/eval/token",json=dict(city="Bengaluru",diet="veg",allergens=["peanut"]))
            return response.json()["token"]
        async with connect(base,await token()) as a,connect(base,await token()) as b:
            assert (await call(a,"add_to_cart",{"dish_id":"D0002"}))["code"]=="DIET_CONFLICT"
            assert (await call(a,"add_to_cart",{"dish_id":"D0001"}))["total"]==343
            assert not (await call(b,"view_cart",{}))["lines"]
            quote=await call(a,"preview_order",{})
            approved={"confirmation_id":quote["confirmation_id"]}
            assert (await call(b,"place_order",approved))["code"]=="QUOTE_INVALID"
            assert quote["cart"]["total"]==343 and quote["cart"]["lines"][0]["quantity"]==1
            order=(await call(a,"place_order",approved))["order"]
            assert order["status"]=="PLACED"
            assert (await call(a,"place_order",approved))["code"]=="QUOTE_INVALID"
            args={"order_id":order["order_id"]}
            assert (await call(b,"track_order",args))["code"]=="NOT_FOUND"
            assert (await call(a,"cancel_order",args))["order"]["status"]=="CANCELLED"
            assert (await call(a,"track_order",args))["order"]["status"]=="CANCELLED"
            print("PASS independent SDK checkout, owner isolation, replay and cancellation")


if __name__=="__main__":
    asyncio.run(smoke())
