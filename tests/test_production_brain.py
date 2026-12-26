import json
import uuid
from unittest.mock import patch

from tests.support import RealService


class ProductionBrain(RealService):
    def setUp(self):
        self.a, _ = self.account()

    def ask(self, text, source="text", **kwargs):
        r = self.a.post("/api/chat", json=dict(request_id=str(uuid.uuid4()), text=text, source=source, **kwargs))
        self.assertEqual(r.status_code, 200)
        rows = [json.loads(line) for line in r.text.splitlines()]
        self.assertFalse(any(e["type"] == "error" for e in rows))
        return rows

    def test_noise_is_not_a_location(self):
        with patch("app.geo_spatial.resolve_locality_in_city", return_value={"relation":"unsupported"}) as resolve:
            for source in ("voice", "text"):
                result = self.ask("zzxqrwvv", source)
                self.assertNotIn("voice_confirmation", [e["type"] for e in result])
            resolve.assert_not_called()

    def test_memory_and_refresh(self):
        rows = self.ask("show me veg food")
        self.assertIn("mutation_flags", rows[-1])
        self.assertTrue(self.a.get("/api/genie").json()["working_memory_summary"]["last_suggestions"])

    def test_reference_is_private(self):
        b, _ = self.account()
        body = dict(nickname="Courtyard", address="South gate", city="Bengaluru", lat=12.97, lng=77.59)
        spot = self.a.post("/api/spots", json=body).json()["spot"]
        params = dict(ref_type="spot", ref_id=spot["id"])
        self.assertEqual(self.a.get("/api/kitchens/map", params=params).status_code, 200)
        self.assertIn(b.get("/api/kitchens/map", params=params).status_code, (403,404))
        self.assertIn(b.post("/api/browse", json=params).status_code, (403,404))
        self.assertIn(b.get("/api/browse", params=params).status_code, (403,404))
        read=self.a.get("/api/browse", params={**params,"max_price":300})
        self.assertEqual(read.status_code,200)
        self.assertEqual(read.json()["reference"]["ref_id"],spot["id"])
        self.assertTrue(read.json()["restaurants"])
        for menu in read.json()["restaurants"]:
            self.assertIn("distance_km",menu)
            for dish in menu["dishes"]:
                self.assertLessEqual(dish["price"],300)

    def test_structured_priority_and_allergy_confirmation(self):
        from app.genie import Session
        import os
        for lang, text in (("hinglish","veg kar do aur peanut allergy add karo, ₹325 mein dinner"),
                           ("hi-IN","शाकाहारी खाना, मूंगफली नहीं, 325 तक"),
                           ("en-IN","keep it veg, skip peanuts, dinner max 325 pls")):
            plan = dict(intent_domain="profile_edit",detected_language=lang,detected_tone="casual_genz",
                        preserve_pending_workflow=False,actions=[dict(kind="search_recommend"),
                        dict(kind="update_profile_or_targets",diet="veg",add_allergens=["peanut"],session_budget=325)])
            with patch.dict(os.environ,MODEL_API_KEY="unused",MODEL_NAME="offline"), patch.object(
                    Session,"structured_plan",return_value=json.dumps(plan)) as propose:
                rows=self.ask(text)
                propose.assert_awaited_once()
            self.assertIn("profile",rows[-1]["mutation_flags"])
            self.assertLess(next(i for i,e in enumerate(rows) if e.get("name")=="edit_cart") if lang=="hinglish" else 0,
                            next(i for i,e in enumerate(rows) if e.get("name")=="search_restaurants"))
            self.assertEqual(self.tool(self.a,"view_cart")["budget"],325)
            self.assertTrue(rows[-1]["working_memory_summary"]["last_suggestions"])
        events=self.ask("remove peanut allergy")
        draft=events[-1]["pending_workflow"]
        self.assertEqual(draft["kind"],"allergen_removal_confirm")
        self.ask("confirm",workflow_action="remove_allergy",workflow_id="old")
        self.assertIn("peanut",self.a.get("/api/profile").json()["profile"]["allergens"])
        self.ask("confirm",workflow_action="remove_allergy",workflow_id=draft["id"])
        self.assertNotIn("peanut",self.a.get("/api/profile").json()["profile"]["allergens"])

    def test_draft_side_question_and_repair(self):
        first=self.ask("4 friends")[-1]["pending_workflow"]
        self.assertEqual(first["expected_count"],4)
        second=self.ask("Ravi | Park Gate | Bengaluru | 12.97,77.59 | 9876543210")[-1]["pending_workflow"]
        self.assertEqual(len(second["collected_items"]),1)
        self.assertEqual(self.ask("cart total?")[-1]["pending_workflow"],second)
        self.assertEqual(self.a.get("/api/recipients").json()["recipients"],[])
        self.ask("save",workflow_action="save",workflow_id=second["id"])
        self.assertEqual(self.a.get("/api/recipients").json()["recipients"][0]["recipient_name"],"Ravi")
        response=self.a.post("/api/recipients",json=dict(recipient_name="9876543210",phone="Rahul",city="Bengaluru",
                            label="Guest",address="East Gate",lat=12.97,lng=77.59))
        self.assertEqual(response.status_code,200)
        self.assertEqual(response.json()["recipient"]["recipient_name"],"Rahul")
        self.assertEqual(len(response.json()["repaired_fields"]),2)

    def test_incomplete_batch_preserves_each_contact(self):
        from app import semantic_brain as brain
        state={}
        def add(*items):
            brain.manage(state,brain.Manage(operation="upsert_batch",items=list(items)))
            return state["pending_workflow"]
        draft=add(brain.Person(recipient_name="Ravi",phone="9876543",address="First gate",lat=12.97,lng=77.59),
                  brain.Person(recipient_name="Asha",email="invalid",address="Back gate",lat=12.97,lng=77.59))
        self.assertEqual(draft["missing_fields"],["phone"])
        self.assertNotIn("incomplete_items",brain.public_context(draft))
        draft=add(brain.Person(recipient_name="Deepa",address="Park gate",lat=12.97,lng=77.59))
        self.assertIsNone(draft["collected_items"][0]["phone"])
        self.assertEqual(draft["draft_payload"]["recipient_name"],"Ravi")
        draft=add(brain.Person(phone="9876543210"))
        self.assertEqual(draft["missing_fields"],["email"])
        self.assertEqual(draft["draft_payload"]["recipient_name"],"Asha")
        self.assertEqual(draft["collected_items"][1]["address"],"First gate")
        draft=add(brain.Person(email="asha@example.invalid"))
        self.assertFalse(draft["missing_fields"])
        self.assertEqual(draft["collected_items"][2]["address"],"Back gate")
        self.assertEqual(draft["collected_items"][2]["email"],"asha@example.invalid")

    def test_strict_planning_transport_and_same_turn_grounding(self):
        import httpx
        import os
        from app.semantic_brain import SemanticTurnPlan
        from pydantic import ValidationError
        new,_=self.account(diet="nonveg",allergens=[],budget=900)
        self.a=new
        proposed=dict(intent_domain="search",detected_language="hinglish",detected_tone="impatient",
                      preserve_pending_workflow=False,actions=[dict(kind="search_recommend",sort_by="cheapest"),
                      dict(kind="update_profile_or_targets",diet="veg",add_allergens=["soy"],session_budget=350)])
        with self.assertRaises(ValidationError):
            SemanticTurnPlan.model_validate({**proposed,"actions":[dict(kind="place_order")]})
        raw="ab veg hi chahiye, soy bilkul nahi, jaldi dikhao 350 max"
        seen=[]
        def respond(request):
            payload=json.loads(request.content)
            seen.append(request.url.host)
            if len(seen)<=3:   # the planning calls end with the user's exact words; the 4th call translates the reply
                self.assertEqual(payload["messages"][-1]["content"],raw)
            self.assertNotIn("Test pin",str(payload))
            if request.url.host=="primary.invalid":
                return httpx.Response(429,json={})
            return httpx.Response(200,json={"choices":[{"message":{"content":json.dumps(proposed)}}]})
        native=httpx.AsyncClient
        def transport(**kwargs):
            return native(**kwargs) if "transport" in kwargs else native(transport=httpx.MockTransport(respond))
        with patch.dict(os.environ,MODEL_API_KEY="offline",MODEL_NAME="primary",MODEL_API_FORMAT="chat_completions",
                        MODEL_BASE_URL="https://primary.invalid",FALLBACK_MODEL_API_KEY="offline",FALLBACK_MODEL_NAME="secondary",
                        FALLBACK_MODEL_BASE_URL="https://secondary.invalid",LLM_RETRY_BACKOFF_S="0"),patch(
                        "app.genie.httpx.AsyncClient",side_effect=transport):
            events=self.ask(raw,"voice")
        # Planning: primary, one retry, then the fallback. The reply narrator (added 2026-12-26) then makes
        # one more call on the provider that worked; it must never go back to the failing primary.
        self.assertEqual(seen[:3],["primary.invalid","primary.invalid","secondary.invalid"])
        self.assertEqual(seen[3:],["secondary.invalid"])
        self.assertEqual(self.a.get("/api/profile").json()["profile"]["diet"],"veg")
        picks=events[-1]["working_memory_summary"]["last_suggestions"]
        self.assertTrue(picks)
        for d in picks:
            self.assertLessEqual(d["price"],350)
            menu=self.a.get("/api/menu/"+d["restaurant_id"]).json()
            row=next(r for r in menu["dishes"] if r["id"]==d["dish_id"])
            self.assertEqual(row["veg_type"],"veg")
            self.assertNotIn("soy",row["allergens"])
        comparison=self.ask("compare suggestions")[-2]["delta"]
        self.assertIn(picks[0]["name"],comparison)
        b,_=self.account()
        self.assertFalse(b.get("/api/genie").json()["working_memory_summary"]["last_suggestions"])
