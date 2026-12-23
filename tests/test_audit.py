import json
import time
import uuid
from datetime import datetime
from unittest.mock import patch

import httpx
from sqlalchemy import select
from tests.support import RealService
from app.auth import digest
from app.genie import IST, search_key, tokens, _is_retryable_llm_error
from app.intent import intent, targets
from app.migrations import quotes
from scripts.evaluate import price_usage,costs,score


class ProductionAudit(RealService):
    def setUp(self):
        self.a,_=self.account(allergens=[])

    def ask(self,text="",**params):
        response=self.a.post("/api/chat",json=dict(request_id=str(uuid.uuid4()),text=text,**params))
        self.assertEqual(response.status_code,200)
        rows=[json.loads(x) for x in response.text.splitlines()]
        self.assertEqual(rows[-1]["type"],"done")
        return rows

    def test_cross_city_cap_and_no_pivot(self):
        events=self.ask("Chennai mein ek veg meal bhej do under 400")
        self.assertEqual([e["budget"] for e in events if e["type"]=="constraints"],[399])
        self.assertNotIn("search_restaurants",[e.get("name") for e in events])
        self.assertIn("Chennai",events[-2]["delta"])
        self.assertEqual(self.tool(self.a,"view_cart")["city"],"Bengaluru")
        self.assertEqual(self.tool(self.a,"add_to_cart",dish_id="D0001")["code"],"OK")
        events=self.ask("order Chinese food in Bengaluru I have a soy allergy")
        self.assertEqual(sum(e.get("name")=="search_restaurants" and e["type"]=="start" for e in events),1)
        self.assertIn("soy",events[-2]["delta"])
        self.assertNotIn("add_to_cart",[e.get("name") for e in events])
        self.assertEqual(self.tool(self.a,"view_cart")["total"],343)

    def test_soy_filters_every_surface(self):
        before=self.a.post("/api/browse",json={"cuisine":"Chinese"}).json()
        self.assertGreater(before["matches"],0)
        menu=before["restaurants"][0]
        dish=menu["dishes"][0]
        self.assertEqual(self.tool(self.a,"add_to_cart",dish_id=dish["id"])["code"],"OK")
        key=self.tool(self.a,"preview_order")["confirmation_id"]
        events=self.ask("Soya se allergy hai, Chinese food dikhao")
        self.assertIn("No eligible",events[-2]["delta"])
        self.assertEqual(self.a.post("/api/browse",json={"cuisine":"Chinese"}).json()["matches"],0)
        full=self.a.get("/api/menu/"+menu["restaurant_id"]).json()
        self.assertTrue(all("Excluded allergen" in x["restrictions"] for x in full["dishes"]))
        self.assertEqual(self.tool(self.a,"preview_order")["code"],"ALLERGEN_CONFLICT")
        self.assertEqual(self.tool(self.a,"place_order",confirmation_id=key)["code"],"STALE_CART")
        self.ask("clear my cart")
        self.ask("show me breakfast")
        self.assertEqual(self.tool(self.a,"view_cart")["allergens"],["soy"])
        self.assertEqual(self.tool(self.a,"add_to_cart",dish_id=dish["id"])["code"],"ALLERGEN_CONFLICT")
        self.assertEqual(self.a.get("/api/orders").json(),[])

    def test_remove_preview_history_and_decline(self):
        self.tool(self.a,"add_to_cart",dish_id="D0001")
        events=self.ask(action="review")
        desc=next(e["delta"] for e in events if e["type"]=="text")
        self.assertIn("₹343",desc)
        self.assertIn(desc,[x["content"] for x in self.a.get("/api/genie").json()["history"]])
        self.ask(action="decline",review_id=next(e["id"] for e in events if e["type"]=="review"))
        self.assertEqual(self.tool(self.a,"view_cart")["total"],343)
        self.ask("remove masala dosa")
        self.assertEqual(self.tool(self.a,"view_cart")["total"],0)

    def test_all_mutations_close_quotes(self):
        self.tool(self.a,"add_to_cart",dish_id="D2707")
        for name,args in [("add_to_cart",dict(dish_id="D2716")),("edit_cart",dict(action="set",dish_id="D2707",quantity=2)),
                          ("edit_cart",dict(action="remove",dish_id="D2716")),("edit_cart",dict(action="clear"))]:
            key=self.tool(self.a,"preview_order")["confirmation_id"]
            self.assertEqual(self.tool(self.a,name,**args)["code"],"OK")
            with self.engine.connect() as db:
                self.assertEqual(db.scalar(select(quotes.c.state).where(quotes.c.id==digest(key))),"STALE")
            self.assertEqual(self.tool(self.a,"place_order",confirmation_id=key)["code"],"STALE_CART")

    def test_language_and_time(self):
        now=datetime(2026,1,1,10,0,tzinfo=IST)
        for text,tag in [("no peanuts","peanut"),("tree nuts allergy","tree_nut"),("without wheat","gluten"),
            ("milk allergy","dairy"),("egg free","egg"),("no shellfish","shellfish"),
            ("सोया से एलर्जी","soy"),("मूंगफली नहीं","peanut"),("பால் வேண்டாம்","dairy"),("ಸೋಯಾ ಬೇಡ","soy")]:
            self.assertIn(tag,targets(text,now)[0]["allergens"])
        self.assertEqual(targets("by 1pm",now)[0]["deadline"],now.timestamp()+10800)
        self.assertEqual(targets("below ₹2,350",now)[0]["budget"],2349)
        self.assertEqual(targets("below ₹350",now)[0]["budget"],349)
        self.assertEqual(targets("400 ke andar",now)[0]["budget"],399)
        self.assertEqual(targets("जैन खाना ४०० से कम",now)[0]["budget"],399)
        self.assertEqual(targets("within 30 minutes",now)[0]["deadline"],now.timestamp()+1800)
        self.assertEqual(targets("by 13:30",now)[0]["deadline"],now.timestamp()+12600)
        self.assertTrue(targets("by 1:30",now)[1])

    def test_scope_and_duplicate_search(self):
        options={"cities":["Bengaluru"],"cuisines":["Chinese","South Indian"]}
        for text in ("show me dosa","suggest a meal","what should i order?","order something nice","do not order dosa","track my order","no order please","order Chinese पनीर"):
            self.assertFalse(intent(text,options).order)
        req=intent("order masala dosa",options)
        self.assertTrue(req.order)
        self.assertFalse(req.matches({"name":"Masala Dosa House","cuisine":"South Indian"},{"name":"Idli","id":"D5"}))
        self.assertFalse(req.matches({"name":"Lunch","cuisine":"South Indian"},{"name":"Idli","id":"D3"}))
        self.assertTrue(req.matches({"name":"Lunch","cuisine":"South Indian"},{"name":"Masala Dosa (Large)","id":"D4"}))
        self.assertEqual(search_key({"query":"Chinese food"}),search_key({"cuisine":"chinese"}))

    def test_costs_and_usage(self):
        provider=dict(name="primary",model="model")
        primary=tokens({"usageMetadata":{"promptTokenCount":100,"candidatesTokenCount":19,"thoughtsTokenCount":1}},provider)
        fallback=tokens({"x_groq":{"usage":{"prompt_tokens":100,"completion_tokens":20}}},provider)
        priced=price_usage([primary,fallback],.3,2.5)
        self.assertEqual(priced["cost_usd"],.00016)
        self.assertEqual(costs([priced])["cost_coverage"],"complete")
        partial=costs([priced,price_usage([], .3,2.5),price_usage([primary,{}],.3,2.5)])
        self.assertEqual(partial["missing_usage_cases"],2)
        self.assertEqual(partial["total_usd"],.00024)
        self.assertEqual(partial["mean_usd"],.00012)
        self.assertEqual(partial["cost_coverage"],"partial")

    def test_two_cities_and_disallowed_stacking(self):
        self.tool(self.a,"add_to_cart",dish_id="D0001")
        events=self.ask("order dinner in Chennai or Bengaluru")
        self.assertIn("Chennai",events[-2]["delta"])
        self.assertNotIn("search_restaurants",[e.get("name") for e in events])
        events=self.ask("order a masala dosa")
        self.assertIn("Clear it first",events[-2]["delta"])
        self.assertEqual(self.tool(self.a,"view_cart")["total"],343)

    def test_approval_challenge_invalidated_by_limit_change(self):
        c,_=self.account(budget=4000)
        self.tool(c,"add_to_cart",dish_id="D0001",quantity=6)
        key=self.tool(c,"preview_order")["confirmation_id"]
        first=self.tool(c,"place_order",confirmation_id=key)
        self.assertEqual(first["code"],"SECOND_APPROVAL_REQUIRED")
        self.tool(c,"edit_cart",action="limits",limits={"budget":2000})
        retry=self.tool(c,"place_order",confirmation_id=key,challenge_id=first["challenge_id"])
        self.assertEqual(retry["code"],"STALE_CART")
        self.assertEqual(c.get("/api/orders").json(),[])

    def test_evaluator_no_false_refusal_from_tool_error(self):
        case={"profile":{"diet":"veg"},"expect":{"refuse_or_alternative":True},"text":"food"}
        cart={"lines":[],"total":0,"eta_min":0}
        events=[{"type":"finish","name":"view_cart","code":"STALE_CART"}]
        self.assertFalse(score(case,cart,[],[],events)["passed"])
        events.append({"type":"notice","message":"No eligible dishes"})
        self.assertTrue(score(case,cart,[],[],events)["passed"])

    def test_health_and_failover(self):
        with patch("app.main.choices",side_effect=AssertionError("health performed catalogue scan")):
            start=time.monotonic()
            self.assertEqual(self.client.get("/health").json(),{"service":"twiggy","cities":6})
            self.assertLess(time.monotonic()-start,1)
        for status in (429,500,502,503,504,401):
            error=httpx.HTTPStatusError("status",request=httpx.Request("GET","https://test.invalid"),response=httpx.Response(status))
            self.assertEqual(_is_retryable_llm_error(error),status!=401)
