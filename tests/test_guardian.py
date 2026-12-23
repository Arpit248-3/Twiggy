import time
from tests.support import RealService
from app.auth import COOKIE,resolve
from app.commerce import locked,Limits
from app.data import dishes
from app.guardian import plan
from app.catalogue import search,Filters,recommend


class Guardian(RealService):
    def setUp(self):
        self.a,_=self.account(budget=300)
        self.uid=resolve("Bearer "+self.a.cookies[COOKIE]).id
        for d in ("D2707","D2716"):
            self.assertEqual(self.tool(self.a,"add_to_cart",dish_id=d)["code"],"OK")
        self.tool(self.a,"edit_cart",action="lock",dish_id="D2707")

    def test_inclusive_clock_and_lock(self):
        with locked(self.uid) as b:
            b.limits=Limits(deadline=35*60)
            self.assertEqual(plan(b,0).action,"KEEP_CART")
            result=plan(b,1)
            self.assertEqual(result.action,"OFFER_SWAP")
            self.assertEqual([x.replacement.id for x in result.alternatives],["D2724","D2710"])
            self.assertEqual(result.alternatives[0].saving,46)
            b.items["D2716"]=(1,True)
            self.assertEqual(plan(b,2).action,"NO_SINGLE_SWAP")
            b.items["D2716"]=(1,False)
            b.pin=(12.1,77.4)
            self.assertEqual(plan(b,2).action,"NO_SINGLE_SWAP")

    def test_offer_revalidation_and_separate_consent(self):
        self.tool(self.a,"edit_cart",action="limits",limits={"budget":190})
        proposal=self.tool(self.a,"deadline_plan")
        self.assertEqual(proposal["action"],"OFFER_SWAP")
        original=proposal["alternatives"][0]
        self.assertEqual(self.tool(self.a,"view_cart")["total"],230)
        self.change(dishes,"D2724",price=95)
        self.assertEqual(self.tool(self.a,"accept_swap",fingerprint=original["fingerprint"])["code"],"STALE_PROPOSAL")
        ranked=self.tool(self.a,"deadline_plan")["alternatives"]
        self.assertEqual([(a["replacement"]["id"],a["total"]) for a in ranked],
                         [("D2714",184),("D2724",187)])
        new=next(a for a in ranked if a["replacement"]["id"]=="D2724")
        self.assertEqual(new["total"],187)
        cart=self.tool(self.a,"accept_swap",fingerprint=new["fingerprint"])
        self.assertEqual(cart["total"],187)
        self.assertTrue(cart["lines"][0]["locked"])
        self.assertEqual(self.a.get("/api/orders").json(),[])

    def test_deadline_crossed_before_quote_expiry(self):
        from unittest.mock import patch
        now=int(time.time())
        self.tool(self.a,"edit_cart",action="limits",limits={"deadline":now+37*60})
        preview=self.tool(self.a,"preview_order")
        with patch("app.orders.delivery_time",return_value=now+180):
            self.assertGreater(preview["expires"],now+180)
            result=self.tool(self.a,"place_order",confirmation_id=preview["confirmation_id"])
            self.assertEqual(result["code"],"DEADLINE_MISSED")
        self.assertEqual(self.a.get("/api/orders").json(),[])

    def test_breakfast_and_dinner(self):
        with locked(self.uid) as b:
            menus=search(b.profile,Filters()).restaurants
            profile=b.profile
        eligible=[dish for menu in menus for dish in menu.dishes]
        morning,_=recommend(eligible,8)
        dinner,_=recommend(eligible,19)
        self.assertNotEqual(morning.id,dinner.id)
        self.assertFalse(morning.restrictions or dinner.restrictions)
        s8=search(profile,Filters(time_preference=True),hour=8)
        s13=search(profile,Filters(time_preference=True),hour=13)
        s17=search(profile,Filters(time_preference=True),hour=17)
        self.assertIsNotNone(s8.suggestion)
        self.assertIsNotNone(s13.suggestion)
        self.assertIsNotNone(s17.suggestion)
        self.assertIn("★",s8.reason)
        self.assertFalse(s8.suggestion.restrictions or s13.suggestion.restrictions or s17.suggestion.restrictions)
        empty=search(profile,Filters(time_preference=True,max_price=271,spice_min=4,max_eta_min=30),hour=13)
        self.assertEqual(empty.matches,0)
        self.assertIsNone(empty.suggestion)
        self.assertIsNone(empty.reason)

    def test_quantity_unknown_allergens_and_closed_store(self):
        from app.data import restaurants
        self.tool(self.a,"edit_cart",action="remove",dish_id="D2707")
        self.tool(self.a,"edit_cart",action="set",dish_id="D2716",quantity=2)
        self.tool(self.a,"edit_cart",action="limits",limits={"budget":200})
        self.change(dishes,"D2724",allergens=None)
        proposed=self.tool(self.a,"deadline_plan")
        self.assertNotIn("D2724",[a["replacement"]["id"] for a in proposed["alternatives"]])
        self.change(dishes,"D2714",allergens=None)
        self.assertEqual(self.tool(self.a,"deadline_plan")["action"],"NO_SINGLE_SWAP")
        self.change(dishes,"D2724",allergens=["gluten","dairy"])
        self.tool(self.a,"edit_cart",action="limits",limits={"budget":220})
        proposed=self.tool(self.a,"deadline_plan")
        self.assertEqual(proposed["action"],"OFFER_SWAP")
        alt=next(a for a in proposed["alternatives"] if a["replacement"]["id"]=="D2724")
        self.assertEqual(alt["saving"],92)
        self.assertEqual(alt["total"],184)
        swapped=self.tool(self.a,"accept_swap",fingerprint=alt["fingerprint"])
        self.assertEqual(swapped["code"],"OK")
        self.assertEqual(swapped["lines"][0]["quantity"],2)
        self.assertEqual(swapped["total"],184)
        self.change(restaurants,"R109",is_open=False)
        closed=self.tool(self.a,"deadline_plan")
        self.assertEqual(closed["action"],"NO_SINGLE_SWAP")
        self.assertEqual(closed["cart"]["code"],"CLOSED")

    def test_other_city_and_direct_mcp_guardian(self):
        from app.main import client as mcp_client
        from app.data import dishes as dish_tbl, restaurants as rest_tbl
        from sqlalchemy import select
        with self.engine.connect() as db:
            row=db.execute(select(dish_tbl.c.id,dish_tbl.c.price,dish_tbl.c.prep_minutes,rest_tbl.c.city)
                           .join(rest_tbl).where(rest_tbl.c.city=="Pune",rest_tbl.c.is_open==True,
                                                 dish_tbl.c.veg_type=="veg",dish_tbl.c.price<=300).limit(1)).mappings().first()
        self.assertIsNotNone(row)
        pune, _=self.account(city="Pune",budget=400,allergens=[],lat=18.5204,lng=73.8567)
        token="Bearer "+pune.cookies[COOKIE]
        async def probe():
            async with mcp_client(token) as sess:
                added=(await sess.call_tool("add_to_cart",{"dish_id":row["id"]})).structuredContent
                self.assertEqual(added["code"],"OK")
                checked=(await sess.call_tool("deadline_plan",{})).structuredContent
                self.assertEqual(checked["action"],"KEEP_CART")
                self.assertEqual(checked["cart"]["city"],"Pune")
        self.client.portal.call(probe)
