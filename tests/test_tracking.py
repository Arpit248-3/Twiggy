import time
from tests.support import RealService
from app.data import dishes,resolve
from app.migrations import orders
from app.auth import COOKIE
from app.tracking import updates


class Tracking(RealService):
    def test_event_cursor_and_memory(self):
        a,_=self.account()
        b,_=self.account()
        def uid(c):
            return resolve("Bearer "+c.cookies[COOKIE])["id"]
        self.tool(a,"add_to_cart",dish_id="D0001")
        key=self.tool(a,"preview_order")["confirmation_id"]
        oid=self.tool(a,"place_order",confirmation_id=key)["order"]["order_id"]
        with self.engine.begin() as db:
            db.execute(orders.update().where(orders.c.id==oid).values(created=int(time.time())-5000))
        history=updates(uid(a),0)
        self.assertEqual(len(history),5)
        self.assertEqual(updates(uid(b),0),[])
        self.assertEqual(updates(uid(a),history[2]["id"]),history[3:])
        # The event feed stays a list of status events; the route rides on the order payload.
        self.assertEqual(set(history[0]),{"id","order_id","status","at"})
        route=a.get("/api/orders").json()[0]["route"]
        at={e["status"]:e["at"] for e in history}
        self.assertEqual((route["out_for_delivery_at"],route["deliver_at"]),(at["OUT_FOR_DELIVERY"],at["DELIVERED"]))
        self.assertEqual((route["progress"],route["courier"]),(1.0,route["pin"]))
        self.assertFalse(a.get("/api/usual").json()["enabled"])
        old=a.post("/api/memory",json={"enabled":True}).json()
        self.assertEqual(old["cart"]["total"],343)
        self.change(dishes,"D0001",price=381)
        self.assertEqual(a.post("/api/usual",json={"fingerprint":old["fingerprint"]}).status_code,409)
        new=a.get("/api/usual").json()
        self.assertEqual(new["cart"]["total"],381)
        self.assertEqual(b.post("/api/usual",json={"fingerprint":new["fingerprint"]}).status_code,409)
        self.assertEqual(a.post("/api/usual",json={"fingerprint":new["fingerprint"]}).json()["total"],381)
        self.assertEqual(len(a.get("/api/orders").json()),1)
        self.assertFalse(a.post("/api/memory",json={"enabled":False}).json()["enabled"])
        self.assertNotIn("cart",a.post("/api/memory",json={"enabled":True}).json())
        self.assertEqual(self.client.get("/api/events").status_code,401)
