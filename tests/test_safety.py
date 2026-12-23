from concurrent.futures import ThreadPoolExecutor
from tests.support import RealService, PROFILE
from app.data import dishes, restaurants, resolve
from app.auth import COOKIE, digest
from app.migrations import sessions
from sqlalchemy import select


class Safety(RealService):
    def test_lifetime_and_saved_address(self):
        c, cred = self.account(allergens=["peanut","dairy"])
        auth = "Bearer "+c.cookies[COOKIE]
        self.assertEqual(c.post("/api/logout",headers={"origin":"https://other.invalid"}).status_code,403)
        self.assertEqual(c.post("/api/logout").status_code,200)
        self.assertIsNone(resolve(auth))
        self.assertEqual(c.post("/api/login",json={**cred,"password":"bad-password"}).status_code,401)
        self.assertEqual(c.post("/api/login",json=cred).status_code,200)
        self.assertEqual(c.get("/api/profile").json()["profile"]["allergens"],["dairy","peanut"])
        token=c.cookies[COOKIE]
        with self.engine.begin() as db:
            db.execute(sessions.update().where(sessions.c.token_hash==digest(token)).values(expires=0))
        self.assertEqual(c.get("/api/profile").status_code,401)
        for value in ("Bearer "+token,"Basic "+token,"Bearer bad"):
            self.assertEqual(c.post("/mcp",headers={"Authorization":value},json={}).status_code,401)

    def test_quantity_limits_and_prices(self):
        a,_ = self.account(budget=800)
        for d,code in [("D0002","DIET_CONFLICT"),("D0010","ALLERGEN_CONFLICT"),("D0301","CLOSED"),
                        ("D0061","OUTSIDE_CITY"),("missing","NOT_FOUND")]:
            self.assertEqual(self.tool(a,"add_to_cart",dish_id=d)["code"],code)
        def add(q=1):
            return self.tool(a,"add_to_cart",dish_id="D0001",quantity=q)
        for q in (-1,0,100):
            self.assertEqual(add(q)["code"],"INVALID_QUANTITY")
        self.assertEqual(add(2)["total"],686)
        self.assertEqual(add()["over_by"],229)
        self.assertEqual(self.tool(a,"add_to_cart",dish_id="D2114")["code"],"MIXED_KITCHENS")
        def edit(action,**kw):
            return self.tool(a,"edit_cart",action=action,dish_id="D0001",**kw)
        self.assertEqual(edit("set",quantity=1)["total"],343)
        self.assertTrue(edit("lock")["lines"][0]["locked"])
        self.assertEqual(edit("swap",replacement_id="D0003")["code"],"LOCKED")
        edit("unlock")
        self.change(dishes,"D0001",price=389)
        self.assertEqual(self.tool(a,"view_cart")["subtotal"],389)
        self.change(dishes,"D0001",allergens=None)
        self.assertEqual(add()["code"],"UNKNOWN_ALLERGENS")
        self.assertEqual(edit("remove")["lines"],[])

    def test_eval_isolation_and_race(self):
        def token():
            return "Bearer "+self.client.post("/api/eval/token",json=PROFILE).json()["token"]
        one,two=token(),token()
        def call(auth,name,**args):
            return self.client.post("/api/tools/"+name,headers={"Authorization":auth},json=args).json()
        def add(_):
            return call(one,"add_to_cart",dish_id="D0001",expected_version=0)["code"]
        with ThreadPoolExecutor(2) as pool:
            self.assertCountEqual(pool.map(add,range(2)),["OK","STALE_CART"])
        self.assertEqual(call(two,"view_cart",user_id=resolve(one)["id"])["lines"],[])
        self.assertEqual(call(one,"view_cart")["total"],343)

    def test_saved_diets_and_pin(self):
        c,_=self.account(diet="jain",allergens=["gluten","peanut"])
        self.assertEqual(self.tool(c,"add_to_cart",dish_id="D0001")["code"],"DIET_CONFLICT")
        self.assertEqual(self.tool(c,"add_to_cart",dish_id="D0003")["code"],"ALLERGEN_CONFLICT")
        p=c.get("/api/profile").json()["profile"]
        new=dict(p,diet="eggetarian",lat=13.04221,lng=77.61355)
        self.assertEqual(c.post("/api/profile",json=new).status_code,200)
        self.assertEqual(self.tool(c,"add_to_cart",dish_id="D0001")["eta_min"],10)
        self.assertEqual(c.post("/api/profile",json=p).status_code,200)
        self.assertEqual(self.tool(c,"view_cart")["code"],"DIET_CONFLICT")

    def test_guest_read_only(self):
        token=self.client.post("/api/guest",json=PROFILE).json()["token"]
        headers={"authorization":"Bearer "+token}
        self.assertEqual(self.client.post("/api/browse",json={"query":"D0001"},headers=headers).json()["matches"],1)
        self.assertEqual(self.client.post("/api/tools/add_to_cart",json={"dish_id":"D0001"},headers=headers).status_code,401)
        self.assertEqual(self.client.get("/api/profile",headers=headers).status_code,401)

    def test_direct_mcp_guest_vs_eval_token(self):
        from app.main import client as mcp_client
        guest_token="Bearer "+self.client.post("/api/guest",json=PROFILE).json()["token"]
        eval_token="Bearer "+self.client.post("/api/eval/token",json=PROFILE).json()["token"]
        async def probe():
            async with mcp_client(guest_token) as guest, mcp_client(eval_token) as ev:
                found=await guest.call_tool("search_restaurants",{"query":"D0001"})
                self.assertFalse(found.isError)
                self.assertEqual(found.structuredContent["matches"],1)
                for tool_name,args in [("add_to_cart",{"dish_id":"D0001"}),("view_cart",{}),("deadline_plan",{})]:
                    denied=await guest.call_tool(tool_name,args)
                    self.assertTrue(denied.isError)
                added=await ev.call_tool("add_to_cart",{"dish_id":"D0001"})
                self.assertFalse(added.isError)
                self.assertEqual(added.structuredContent["total"],343)
                viewed=await ev.call_tool("view_cart",{})
                self.assertEqual(viewed.structuredContent["total"],343)
        self.client.portal.call(probe)

    def test_mcp_exact_no_redirect_and_stream_headers(self):
        unauth = self.client.post("/mcp", json={}, follow_redirects=False)
        self.assertEqual(unauth.status_code, 401)
        self.assertNotIn(unauth.status_code, (307, 308))
        eval_token = "Bearer " + self.client.post("/api/eval/token", json=PROFILE).json()["token"]
        init_req = {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "initialize",
            "params": {
                "protocolVersion": "2025-03-26",
                "capabilities": {},
                "clientInfo": {"name": "qa", "version": "1.0"},
            },
        }
        res = self.client.post(
            "/mcp",
            headers={
                "Authorization": eval_token,
                "Accept": "application/json, text/event-stream",
            },
            json=init_req,
            follow_redirects=False,
        )
        self.assertEqual(res.status_code, 200)
        self.assertNotIn(res.status_code, (307, 308))

        c, _ = self.account()
        sse = self.client.stream("GET", "/api/events", cookies=c.cookies)
        with sse as stream_resp:
            self.assertEqual(stream_resp.status_code, 200)
            self.assertEqual(stream_resp.headers.get("cache-control"), "no-cache")
            self.assertEqual(stream_resp.headers.get("x-accel-buffering"), "no")
