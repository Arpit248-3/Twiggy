"""Simulated courier route: frozen at placement, timed by the simulator, private to the owner."""
import time
import unittest

from sqlalchemy import select

from tests.support import RealService
from app.data import dishes, restaurants
from app.migrations import orders
from app.orders import Order, Route, route_progress, schedule
from app.commerce import Cart, Limits

KITCHEN = dict(name="Test kitchen", lat=12.9000, lng=77.5000)
PIN = dict(lat=12.9400, lng=77.5800)


def sample(status="OUT_FOR_DELIVERY", out=1000, deliver=1600):
    cart = Cart(version=1, budget=500, city="Bengaluru", limits=Limits(), eta_min=25, travel_min=10)
    route = Route(restaurant=KITCHEN, pin=PIN, travel_min=10, distance_km=9.7, created=100,
                  out_for_delivery_at=out, deliver_at=deliver, now=out, progress=0, courier=None)
    return Order(order_id="o", status=status, cart=cart, created=100, can_cancel=False, events=[], route=route)


class RouteMaths(unittest.TestCase):
    def test_courier_waits_at_the_restaurant_until_pickup(self):
        for status, now in (("PLACED", 100), ("PREPARING", 999), ("OUT_FOR_DELIVERY", 1000)):
            progress, courier = route_progress(sample(status), now)
            self.assertEqual(progress, 0.0)
            self.assertEqual(courier, (KITCHEN["lat"], KITCHEN["lng"]))

    def test_courier_moves_linearly_between_pickup_and_drop(self):
        progress, courier = route_progress(sample(), 1300)
        self.assertAlmostEqual(progress, 0.5)
        self.assertAlmostEqual(courier[0], 12.92)
        self.assertAlmostEqual(courier[1], 77.54)
        quarter, _ = route_progress(sample(), 1150)
        self.assertAlmostEqual(quarter, 0.25)

    def test_courier_stops_at_the_pin_after_delivery(self):
        for now in (1600, 1601, 99999):
            progress, courier = route_progress(sample("DELIVERED"), now)
            self.assertEqual(progress, 1.0)
            self.assertEqual(courier, (PIN["lat"], PIN["lng"]))

    def test_cancelled_orders_have_no_courier(self):
        self.assertEqual(route_progress(sample("CANCELLED"), 1300), (0.0, None))

    def test_orders_without_a_route_have_no_courier(self):
        order = sample().model_copy(update={"route": None})
        self.assertEqual(route_progress(order, 1300), (0.0, None))

    def test_zero_travel_time_does_not_divide_by_zero(self):
        self.assertEqual(route_progress(sample(out=1000, deliver=1000), 999)[0], 0.0)
        self.assertEqual(route_progress(sample(out=1000, deliver=1000), 1000)[0], 1.0)

    def test_schedule_is_the_simulator_timetable(self):
        cart = Cart(version=1, budget=500, city="Bengaluru", limits=Limits(), eta_min=25, travel_min=10)
        self.assertEqual(schedule(cart, 100), [("PLACED", 100), ("ACCEPTED", 130), ("PREPARING", 190),
                                               ("OUT_FOR_DELIVERY", 1000), ("DELIVERED", 1600)])


class OrderRoute(RealService):
    def place(self, client):
        self.tool(client, "add_to_cart", dish_id="D0001")
        key = self.tool(client, "preview_order")["confirmation_id"]
        return self.tool(client, "place_order", confirmation_id=key)["order"]

    def kitchen(self):
        with self.engine.connect() as db:
            rid = db.scalar(select(dishes.c.restaurant_id).where(dishes.c.id == "D0001"))
            return db.execute(select(restaurants).where(restaurants.c.id == rid)).mappings().one()

    def backdate(self, oid, seconds):
        with self.engine.begin() as db:
            created = db.scalar(select(orders.c.created).where(orders.c.id == oid)) - seconds
            db.execute(orders.update().where(orders.c.id == oid).values(created=created))
        return created

    def test_route_is_saved_at_placement_and_exposed_on_both_payloads(self):
        a, _ = self.account(lat=12.9352, lng=77.6245)
        store = self.kitchen()
        placed = self.place(a)
        route = placed["route"]
        self.assertTrue(route["simulated"])
        self.assertEqual(route["kind"], "straight_line")
        self.assertEqual(route["restaurant"], {"name": store.name, "lat": store.lat, "lng": store.lng})
        self.assertEqual(route["pin"], {"lat": 12.9352, "lng": 77.6245})
        cart = placed["cart"]
        self.assertEqual(route["travel_min"], cart["travel_min"])
        self.assertGreater(route["distance_km"], 0)
        self.assertEqual(route["created"], placed["created"])
        self.assertEqual(route["out_for_delivery_at"], placed["created"] + 60 * (cart["eta_min"] - cart["travel_min"]))
        self.assertEqual(route["deliver_at"], placed["created"] + 60 * cart["eta_min"])
        self.assertEqual(route["progress"], 0.0)
        self.assertEqual(route["courier"], {"lat": store.lat, "lng": store.lng})
        self.assertLessEqual(abs(route["now"] - time.time()), 5)
        tracked = self.tool(a, "track_order", order_id=placed["order_id"])["order"]["route"]
        listed = a.get("/api/orders").json()[0]["route"]
        for other in (tracked, listed):
            self.assertEqual({k: v for k, v in other.items() if k != "now"},
                             {k: v for k, v in route.items() if k != "now"})

    def test_route_does_not_change_when_the_catalogue_or_profile_changes_later(self):
        a, _ = self.account(lat=12.9352, lng=77.6245)
        store = self.kitchen()
        placed = self.place(a)
        self.change(restaurants, store.id, name="Renamed kitchen", lat=13.5, lng=78.5)
        moved = a.post("/api/profile", json=dict(city="Bengaluru", diet="veg", budget=500, allergens=["peanut"],
                                                   address="Other pin", lat=12.99, lng=77.70))
        self.assertEqual(moved.status_code, 200, moved.text)
        route = self.tool(a, "track_order", order_id=placed["order_id"])["order"]["route"]
        self.assertEqual(route["restaurant"], placed["route"]["restaurant"])
        self.assertEqual(route["pin"], placed["route"]["pin"])

    def test_courier_follows_the_simulator_events(self):
        a, _ = self.account(lat=12.9352, lng=77.6245)
        placed = self.place(a)
        oid, cart = placed["order_id"], placed["cart"]
        prep, travel = 60 * (cart["eta_min"] - cart["travel_min"]), 60 * cart["travel_min"]
        self.assertGreater(travel, 0)
        self.backdate(oid, prep + travel // 2)
        moving = self.tool(a, "track_order", order_id=oid)["order"]
        self.assertEqual(moving["status"], "OUT_FOR_DELIVERY")
        route = moving["route"]
        at = {e["status"]: e["at"] for e in moving["events"]}
        self.assertEqual(at["OUT_FOR_DELIVERY"], route["out_for_delivery_at"])
        self.assertTrue(0.4 < route["progress"] < 0.6, route["progress"])
        low, high = sorted((route["restaurant"]["lat"], route["pin"]["lat"]))
        self.assertTrue(low < route["courier"]["lat"] < high)
        self.backdate(oid, travel)
        done = self.tool(a, "track_order", order_id=oid)["order"]
        self.assertEqual(done["status"], "DELIVERED")
        at = {e["status"]: e["at"] for e in done["events"]}
        self.assertEqual(at["DELIVERED"], done["route"]["deliver_at"])
        self.assertEqual(done["route"]["progress"], 1.0)
        self.assertEqual(done["route"]["courier"], done["route"]["pin"])

    def test_cancelled_order_keeps_the_route_but_has_no_courier(self):
        a, _ = self.account()
        placed = self.place(a)
        cancelled = self.tool(a, "cancel_order", order_id=placed["order_id"])["order"]
        self.assertEqual(cancelled["status"], "CANCELLED")
        self.assertIsNone(cancelled["route"]["courier"])
        self.assertEqual(cancelled["route"]["progress"], 0.0)
        self.assertEqual(cancelled["route"]["pin"], placed["route"]["pin"])

    def test_orders_placed_before_routes_existed_still_load(self):
        a, _ = self.account()
        placed = self.place(a)
        with self.engine.begin() as db:
            blob = dict(db.scalar(select(orders.c.cart).where(orders.c.id == placed["order_id"])))
            self.assertIn("_route", blob)
            del blob["_route"]
            db.execute(orders.update().where(orders.c.id == placed["order_id"]).values(cart=blob))
        tracked = self.tool(a, "track_order", order_id=placed["order_id"])
        self.assertEqual(tracked["code"], "OK")
        self.assertIsNone(tracked["order"]["route"])
        self.assertEqual(tracked["order"]["status"], "PLACED")
        self.assertIsNone(a.get("/api/orders").json()[0]["route"])

    def test_a_damaged_saved_route_is_dropped_not_fatal(self):
        a, _ = self.account()
        placed = self.place(a)
        with self.engine.begin() as db:
            blob = dict(db.scalar(select(orders.c.cart).where(orders.c.id == placed["order_id"])))
            blob["_route"] = {"restaurant": {"name": "x"}, "pin": "nowhere"}
            db.execute(orders.update().where(orders.c.id == placed["order_id"]).values(cart=blob))
        tracked = self.tool(a, "track_order", order_id=placed["order_id"])
        self.assertEqual(tracked["code"], "OK")
        self.assertIsNone(tracked["order"]["route"])

    def test_another_user_never_sees_the_route(self):
        a, _ = self.account(lat=12.9352, lng=77.6245)
        b, _ = self.account()
        placed = self.place(a)
        stolen = self.tool(b, "track_order", order_id=placed["order_id"])
        self.assertEqual(stolen["code"], "NOT_FOUND")
        self.assertIsNone(stolen["order"])
        self.assertNotIn("12.9352", str(stolen))
        self.assertEqual(self.tool(b, "cancel_order", order_id=placed["order_id"])["code"], "NOT_FOUND")
        self.assertEqual(b.get("/api/orders").json(), [])
        self.assertEqual(self.client.get("/api/orders").status_code, 401)
        mine = self.tool(a, "track_order", order_id=placed["order_id"])["order"]
        self.assertEqual(mine["status"], "PLACED")
        self.assertEqual(mine["route"]["pin"], {"lat": 12.9352, "lng": 77.6245})
