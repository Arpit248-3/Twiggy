import json
import uuid
from unittest.mock import patch
import httpx
from tests.support import RealService
from app.genie import restrict, compact


class Consent(RealService):
    def setUp(self):
        self.c,_=self.account(budget=5000)
        self.assertFalse(self.c.get("/api/genie").json()["configured"])

    def chat(self,**kwargs):
        result=self.c.post("/api/chat",json={"request_id":str(uuid.uuid4()),**kwargs})
        self.assertEqual(result.status_code,200)
        self.assertNotIn("confirmation_id",result.text)
        self.assertNotIn("challenge_id",result.text)
        self.assertNotIn("Test pin",result.text)
        events=[json.loads(line) for line in result.text.splitlines()]
        self.assertEqual(events[-1]["type"],"done")
        return events

    def review(self):
        return next(x for x in self.chat(action="review") if x["type"]=="review")

    def test_outage_address_change_and_decline(self):
        self.tool(self.c,"add_to_cart",dish_id="D0001")
        review=self.review()
        result=self.chat(text="Yes, but change my address first",review_id=review["id"])
        self.assertTrue(any(x["type"]=="error" for x in result))
        self.chat(text="yes",review_id=review["id"])
        review=self.review()
        self.chat(action="decline",review_id=review["id"])
        self.chat(action="approve",review_id=review["id"])
        self.assertEqual(self.c.get("/api/orders").json(),[])
        self.assertEqual(self.tool(self.c,"view_cart")["total"],343)

    def test_hinglish_decline_punctuation_and_compact(self):
        self.tool(self.c,"add_to_cart",dish_id="D0001")
        review=self.review()
        declined=self.chat(text="Nahi!",review_id=review["id"])
        self.assertFalse(any(x["type"]=="error" for x in declined))
        self.assertEqual(self.c.get("/api/orders").json(),[])
        self.assertEqual(self.tool(self.c,"view_cart")["total"],343)
        compacted=compact({"matches":1,"restaurants":[{"restaurant_id":"R001","name":"K","cuisine":"South",
                           "dishes":[{"id":"D0001"}]}],"suggestion":{"id":"D0001"},"reason":"Breakfast pick"})
        self.assertEqual(compacted["suggestion"]["id"],"D0001")
        self.assertEqual(compacted["reason"],"Breakfast pick")
        self.assertNotIn("confirmation_id",compact({"confirmation_id":"secret","challenge_id":"c2","code":"OK"}))

    def test_two_explicit_turns_and_duplicate(self):
        self.tool(self.c,"add_to_cart",dish_id="D0001",quantity=6)
        review=self.review()
        first=self.chat(text="yes",review_id=review["id"])
        second=next(x for x in first if x["type"]=="review")
        self.assertEqual(second["kind"],"second")
        self.assertNotEqual(second["id"],review["id"])
        self.assertEqual(self.c.get("/api/orders").json(),[])
        key=str(uuid.uuid4())
        data=dict(action="approve",review_id=second["id"],request_id=key)
        result=self.chat(**data)
        self.assertTrue(any(x["type"]=="order" for x in result))
        self.assertEqual(self.c.post("/api/chat",json=data).status_code,409)
        self.assertEqual(len(self.c.get("/api/orders").json()),1)

    def test_constraints_and_no_context(self):
        old={"diet":"jain","allergens":["soy"],"budget":270}
        result=restrict(old,{"diet":"veg","allergens":["dairy"],"budget":350})
        self.assertEqual(result["diet"],"jain")
        self.assertEqual(result["budget"],270)
        self.assertEqual(result["allergens"],["dairy","soy"])
        self.chat(text="Yes!")
        self.assertEqual(self.c.get("/api/orders").json(),[])

    def test_swap_proposal_requires_two_consents_and_bad_swap_recovers(self):
        # Exercises the Genie orchestrator state machine using a synthetic SSE transport; not a live model eval.
        c,_=self.account(budget=200)
        self.tool(c,"add_to_cart",dish_id="D2716")
        self.tool(c,"edit_cart",action="limits",limits={"budget":100})
        step={"n":0}
        def handler(request):
            payload=json.loads(request.content)
            step["n"]+=1
            if step["n"]==1:
                events=[
                    {"type":"response.completed","response":{"output":[{"type":"function_call","call_id":"c1","name":"edit_cart","arguments":json.dumps({"action":"swap","dish_id":"D2716","replacement_id":"D0002"})}],"usage":{"input_tokens":10,"output_tokens":5}}},
                ]
            elif step["n"]==2:
                last=json.loads(payload["input"][-1]["output"])
                self.assertEqual(last["code"],"UNAVAILABLE_SWAP")
                events=[
                    {"type":"response.completed","response":{"output":[{"type":"function_call","call_id":"c2","name":"deadline_plan","arguments":"{}"}],"usage":{"input_tokens":12,"output_tokens":5}}},
                ]
            else:
                plan_out=json.loads(payload["input"][-1]["output"])
                fp=plan_out["alternatives"][0]["fingerprint"]
                events=[
                    {"type":"response.completed","response":{"output":[{"type":"function_call","call_id":"c3","name":"accept_swap","arguments":json.dumps({"fingerprint":fp})}],"usage":{"input_tokens":14,"output_tokens":5}}},
                ]
            body="".join(f"data: {json.dumps(e)}\n\n" for e in events)+"data: [DONE]\n\n"
            return httpx.Response(200,content=body.encode(),headers={"content-type":"text/event-stream"})
        real_client=httpx.AsyncClient
        def make_client(**kw):
            if "transport" in kw:
                return real_client(**kw)
            return real_client(transport=httpx.MockTransport(handler))
        with patch.dict("os.environ",{"MODEL_API_KEY":"test-only","MODEL_NAME":"test-only"}), patch("app.genie.httpx.AsyncClient",side_effect=make_client):
            r1=c.post("/api/chat",json={"request_id":str(uuid.uuid4()),"text":"swap to fit budget"})
        self.assertEqual(r1.status_code,200)
        evs1=[json.loads(l) for l in r1.text.splitlines()]
        swap_rev=next(e for e in evs1 if e["type"]=="review")
        self.assertEqual(swap_rev["kind"],"swap")
        self.assertEqual(self.tool(c,"view_cart")["total"],138)
        self.assertEqual(c.get("/api/orders").json(),[])
        r2=c.post("/api/chat",json={"request_id":str(uuid.uuid4()),"text":"Haan","review_id":swap_rev["id"]})
        evs2=[json.loads(l) for l in r2.text.splitlines()]
        quote_rev=next(e for e in evs2 if e["type"]=="review")
        self.assertEqual(quote_rev["kind"],"quote")
        self.assertEqual(quote_rev["cart"]["total"],92)
        self.assertEqual(c.get("/api/orders").json(),[])
        r3=c.post("/api/chat",json={"request_id":str(uuid.uuid4()),"text":"yes","review_id":quote_rev["id"]})
        evs3=[json.loads(l) for l in r3.text.splitlines()]
        self.assertTrue(any(e["type"]=="order" for e in evs3))
        self.assertEqual(len(c.get("/api/orders").json()),1)

    def test_llm_429_failover_and_unlock_tool(self):
        # Controlled HTTP double clearly isolated to app.genie HTTP transport.
        c,_=self.account(budget=500)
        self.tool(c,"add_to_cart",dish_id="D0001")
        locked=self.tool(c,"edit_cart",action="lock",dish_id="D0001")
        self.assertTrue(locked["lines"][0]["locked"])

        primary_calls={"count":0}
        fallback_calls={"count":0,"saw_tools":False,"saw_context":False}

        def handler(request):
            url=str(request.url)
            body=json.loads(request.content)
            if url.startswith("https://primary.invalid"):
                primary_calls["count"]+=1
                if primary_calls["count"]<=2:
                    return httpx.Response(429,json={"error":"rate limited"},request=request)
                raise AssertionError("Primary should fail over after 1 retry")
            if url.startswith("https://fallback.invalid/v1/chat/completions"):
                fallback_calls["count"]+=1
                tool_names={t["function"]["name"] for t in body.get("tools",[])}
                fallback_calls["saw_tools"]={"view_cart","edit_cart","search_restaurants","preview_order"}.issubset(tool_names)
                fallback_calls["saw_context"]=any("Bengaluru" in str(m.get("content","")) for m in body.get("messages",[]))
                msgs=body["messages"]
                if msgs[-1]["role"]!="tool":
                    return httpx.Response(200,json={
                        "choices":[{"message":{"role":"assistant","content":None,"tool_calls":[
                            {"id":"fb_1","type":"function","function":{"name":"edit_cart",
                                "arguments":json.dumps({"action":"unlock","dish_id":"D0001"})}}
                        ]}}],
                        "usage":{"prompt_tokens":15,"completion_tokens":6},
                    })
                tool_out=json.loads(msgs[-1]["content"])
                self.assertEqual(tool_out["code"],"OK")
                self.assertFalse(tool_out["lines"][0]["locked"])
                return httpx.Response(200,json={
                    "choices":[{"message":{"role":"assistant","content":"Unlocked Mysore Masala Dosa in your cart."}}],
                    "usage":{"prompt_tokens":22,"completion_tokens":9},
                })
            raise AssertionError("Unexpected URL: "+url)

        real_client=httpx.AsyncClient
        def make_client(**kw):
            if "transport" in kw:
                return real_client(**kw)
            return real_client(transport=httpx.MockTransport(handler))

        env={
            "MODEL_API_KEY":"primary-key",
            "MODEL_NAME":"primary-model",
            "MODEL_BASE_URL":"https://primary.invalid/v1",
            "FALLBACK_MODEL_API_KEY":"fallback-key",
            "FALLBACK_MODEL_NAME":"fallback-model",
            "FALLBACK_MODEL_BASE_URL":"https://fallback.invalid/v1",
            "LLM_RETRY_BACKOFF_S":"0.01",
        }
        with patch.dict("os.environ",env), patch("app.genie.httpx.AsyncClient",side_effect=make_client):
            self.assertTrue(c.get("/api/genie").json()["fallback_configured"])
            res=c.post("/api/chat",json={"request_id":str(uuid.uuid4()),"text":"unlock dosa"})
        self.assertEqual(res.status_code,200)
        self.assertEqual(res.headers.get("cache-control"),"no-cache")
        self.assertEqual(res.headers.get("x-accel-buffering"),"no")
        events=[json.loads(line) for line in res.text.splitlines()]
        self.assertEqual(events[-1]["type"],"done")
        self.assertEqual(primary_calls["count"],2)
        self.assertEqual(fallback_calls["count"],2)
        self.assertTrue(fallback_calls["saw_tools"])
        self.assertTrue(fallback_calls["saw_context"])
        self.assertIn("Unlocked", "".join(e["delta"] for e in events if e["type"]=="text"))
        self.assertFalse(self.tool(c,"view_cart")["lines"][0]["locked"])
