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

    def test_https_cookie_attributes_and_host_enforcement(self):
        from fastapi import Request
        from fastapi.testclient import TestClient
        from app.auth import is_https
        from app.main import app

        bad_host = TestClient(app, base_url="https://evil.invalid")
        self.assertEqual(bad_host.get("/health").status_code, 400)
        https_client = TestClient(app, base_url="https://127.0.0.1")
        res = https_client.post(
            "/api/signup",
            headers={"Origin": "https://127.0.0.1"},
            json={
                "email": f"{uuid.uuid4()}@example.test",
                "password": "StrongPassword123",
                "profile": {"city": "Bengaluru", "diet": "veg", "allergens": [], "budget": 500, "address": "Dr AIT", "lat": 12.963, "lng": 77.507},
            },
        )
        self.assertEqual(res.status_code, 200)
        cookie_hdr = res.headers.get("set-cookie", "").lower()
        self.assertIn("httponly", cookie_hdr)
        self.assertIn("samesite=strict", cookie_hdr)
        self.assertIn("secure", cookie_hdr)
        with patch.dict("os.environ", {"PUBLIC_HOSTS": "twiggy-19eq.onrender.com"}):
            req = Request({"type": "http", "scheme": "http", "headers": [(b"host", b"twiggy-19eq.onrender.com"), (b"x-forwarded-proto", b"https")]})
            self.assertTrue(is_https(req))

    def test_browse_block_meal_staging_search_cap_and_total_outage(self):
        def make_transport(mode):
            calls = {"n": 0}
            def handler(request):
                calls["n"] += 1
                if mode == "outage":
                    return httpx.Response(503, json={"error": "down"}, request=request)
                if mode == "browse_try_add":
                    events = [{"type": "response.completed", "response": {"output": [{"type": "function_call", "call_id": "a1", "name": "add_to_cart", "arguments": json.dumps({"dish_id": "D0001"})}], "usage": {"input_tokens": 10, "output_tokens": 5}}}]
                elif mode == "loop_search":
                    events = [{"type": "response.completed", "response": {"output": [{"type": "function_call", "call_id": f"s{calls['n']}", "name": "search_restaurants", "arguments": json.dumps({"cuisine": "Desserts"})}], "usage": {"input_tokens": 10, "output_tokens": 5}}}]
                else:
                    body = json.loads(request.content)
                    candidates = json.loads(body["input"][1]["content"])["eligible_candidates"]
                    pick = candidates[0]["id"]
                    events = [{"type": "response.completed", "response": {"output": [{"type": "function_call", "call_id": "m1", "name": "add_to_cart", "arguments": json.dumps({"dish_id": pick, "quantity": 1})}], "usage": {"input_tokens": 12, "output_tokens": 6}}}]
                raw = "".join(f"data: {json.dumps(e)}\n\n" for e in events) + "data: [DONE]\n\n"
                return httpx.Response(200, content=raw.encode(), headers={"content-type": "text/event-stream"})
            real_client = httpx.AsyncClient
            return lambda **kw: real_client(**kw) if "transport" in kw else real_client(transport=httpx.MockTransport(handler))

        env = {"MODEL_API_KEY": "k1", "MODEL_NAME": "m1", "FALLBACK_MODEL_API_KEY": "k2", "FALLBACK_MODEL_NAME": "m2", "LLM_RETRY_BACKOFF_S": "0.01"}
        with patch.dict("os.environ", env):
            with patch("app.genie.httpx.AsyncClient", side_effect=make_transport("browse_try_add")):
                evs = self.ask("show me veg desserts in Bengaluru")
            self.assertEqual(self.tool(self.a, "view_cart")["total"], 0)
            self.assertIn("No items changed", "".join(e.get("delta", "") for e in evs if e["type"] == "text"))

            with patch("app.genie.httpx.AsyncClient", side_effect=make_transport("loop_search")):
                evs_loop = self.ask("show me veg desserts in Bengaluru")
            self.assertLessEqual(sum(e["type"] == "start" and e["name"] == "search_restaurants" for e in evs_loop), 2)

            with patch("app.genie.httpx.AsyncClient", side_effect=make_transport("meal_stage")):
                evs_stage = self.ask("Bengaluru mein ek veg meal bhej do under 400")
            self.assertEqual(self.tool(self.a, "view_cart")["budget"], 399)
            self.assertTrue(any(e["type"] == "review" and e["kind"] == "quote" for e in evs_stage))
            self.assertTrue(any(e["type"] == "text" and "₹" in e["delta"] for e in evs_stage))
            self.assertEqual(self.a.get("/api/orders").json(), [])
            self.tool(self.a, "edit_cart", action="clear")

            with patch("app.genie.httpx.AsyncClient", side_effect=make_transport("outage")):
                evs_err = self.ask("show me breakfast")
            self.assertTrue(any(e["type"] == "error" for e in evs_err))

    def test_dr_ait_pin_eta_and_six_cities(self):
        c1, _ = self.account(lat=12.9716, lng=77.5946)
        c2, _ = self.account(lat=12.963, lng=77.507)
        b1 = {d["id"]: d["eta_min"] for m in c1.post("/api/browse", json={}).json()["restaurants"] for d in m["dishes"]}
        b2 = {d["id"]: d["eta_min"] for m in c2.post("/api/browse", json={}).json()["restaurants"] for d in m["dishes"]}
        self.assertTrue(any(b1[k] != b2[k] for k in b1 if k in b2))
        for city in ("Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"):
            tok = "Bearer " + self.client.post("/api/guest", json={"city": city, "diet": "veg", "allergens": []}).json()["token"]
            res = self.client.post("/api/browse", headers={"Authorization": tok}, json={}).json()
            self.assertGreater(res["matches"], 0, city)
            self.assertTrue(all(m["city"] == city for m in res["restaurants"]))
