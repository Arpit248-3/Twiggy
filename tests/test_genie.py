import json
import uuid
from tests.support import RealService
from app.genie import restrict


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
