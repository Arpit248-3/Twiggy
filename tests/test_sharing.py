"""Tracking links and order slips: what a stranger with a link can see, and when mail is really sent."""
import json
import os
import uuid
from unittest.mock import patch

from tests.support import RealService
from tests.test_brain_v2 import plan


class FakeSMTP:
    sent = []

    def __init__(self, host, port, timeout=None):
        self.host = host

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def starttls(self, context=None):
        pass

    def login(self, user, password):
        pass

    def send_message(self, message):
        FakeSMTP.sent.append(message)


SMTP = dict(SMTP_HOST="smtp.invalid", SMTP_USER="genie@example.test", SMTP_PASSWORD="x")


class Sharing(RealService):
    def setUp(self):
        self.a, _ = self.account()
        FakeSMTP.sent = []

    def ask(self, text, proposal, **env):
        from app.genie import Session
        with patch.dict(os.environ, {"MODEL_API_KEY": "unused", "MODEL_NAME": "offline", "GENIE_NARRATE": "0", **env}), \
                patch.object(Session, "structured_plan", return_value=json.dumps(proposal)), \
                patch("app.sharing.smtplib.SMTP", FakeSMTP):
            r = self.a.post("/api/chat", json=dict(request_id=str(uuid.uuid4()), text=text))
        self.assertEqual(r.status_code, 200)
        rows = [json.loads(line) for line in r.text.splitlines()]
        self.assertFalse([e for e in rows if e["type"] == "error"], rows)
        return " ".join(e["delta"] for e in rows if e["type"] == "text")

    def order_for_parveen(self, **env):
        self.ask("...", plan(dict(kind="people_intake", people=[dict(
            name="Parveen", nickname="Mumma", city="Pune", area="FC Road", phone="9876543211", email="mumma@example.test",
            diet="veg", no_allergies=True, budget=300)]), domain="recipient_mgmt"), **env)
        self.ask("suggest", plan(dict(kind="group_suggest"), domain="recipient_mgmt"), **env)
        self.ask("first for mumma", plan(dict(kind="group_pick", person="Mumma", item_number=1), domain="cart_checkout"), **env)
        review = self.tool(self.a, "preview_order")
        placed = self.tool(self.a, "place_order", confirmation_id=review["confirmation_id"])
        self.assertEqual(placed["code"], "OK", placed)
        return placed["order"]

    def test_a_tracking_link_shows_the_order_and_nothing_private(self):
        from app.sharing import track_token
        order = self.order_for_parveen()
        token = track_token(order["order_id"])
        anyone = self.client            # the shared test client: no sign-in at all
        view = anyone.get("/api/track/" + token).json()
        self.assertEqual((view["order_id"], view["status"], view["for_name"]), (order["order_id"], order["status"], "Parveen"))
        self.assertTrue(view["items"])
        blob = json.dumps(view)
        for private in ("FC Road", "9876543211", "mumma@example.test"):
            self.assertNotIn(private, blob)
        def keys(v):
            return set().union(*(({k} | keys(x)) for k, x in v.items())) if isinstance(v, dict) else (
                set().union(*map(keys, v)) if isinstance(v, list) and v else set())
        self.assertFalse(keys(view) & {"address", "delivery_address", "phone", "email", "lat", "lng", "user_id", "route"})
        page = anyone.get("/api/track/" + token, headers={"accept": "text/html"})
        self.assertIn(view["items"][0]["name"].split(" (")[0], page.text)
        self.assertIn("text/html", page.headers["content-type"])
        # A changed signature, or another order's signature, opens nothing.
        self.assertEqual(anyone.get("/api/track/" + token[:-1] + ("0" if token[-1] != "0" else "1")).status_code, 404)
        self.assertEqual(anyone.get("/api/track/ORD-nope." + token.rsplit(".", 1)[1]).status_code, 404)

    def test_text_from_a_menu_cannot_become_markup_on_the_page(self):
        from app.sharing import render_page
        page = render_page(dict(order_id="O1", status="PLACED", for_name="<b>x</b>", city="Pune", total=10, eta_low=1, eta_high=2,
                                items=[dict(name="<script>alert(1)</script>", quantity=1, price=10)], timeline=[]))
        self.assertNotIn("<script>", page)
        self.assertNotIn("<b>x</b>", page)

    def test_without_mail_settings_nothing_is_sent_and_genie_says_so(self):
        order = self.order_for_parveen()
        text = self.ask("send the slips", plan(dict(kind="group_share"), domain="order_status"))
        self.assertEqual(FakeSMTP.sent, [])
        self.assertIn("not set up", text)
        self.assertNotIn("Sent", text)
        self.assertIn("/api/track/" + order["order_id"] + ".", text)      # the link is still given, to pass on by hand

    def test_with_mail_settings_each_person_gets_a_slip_and_the_owner_the_bill(self):
        order = self.order_for_parveen(**SMTP)
        saved_notice = [m for m in FakeSMTP.sent if m["To"] == "mumma@example.test"]
        self.assertEqual(len(saved_notice), 1)                              # told once that she was saved
        self.assertIn("saved you as a recipient", saved_notice[0].get_content())
        FakeSMTP.sent = []
        text = self.ask("send the slips", plan(dict(kind="group_share"), domain="order_status"), **SMTP)
        to = sorted(m["To"] for m in FakeSMTP.sent)
        owner = self.a.get("/api/session").json()
        self.assertEqual(len(to), 2, to)
        slip = next(m for m in FakeSMTP.sent if m["To"] == "mumma@example.test").get_content()
        self.assertIn("/api/track/" + order["order_id"] + ".", slip)
        self.assertIn(str(order["cart"]["total"]), slip)
        self.assertNotIn("FC Road", slip)
        bill = next(m for m in FakeSMTP.sent if m["To"] != "mumma@example.test").get_content()
        self.assertIn("Parveen", bill)
        self.assertIn(str(order["cart"]["total"]), bill)
        self.assertIn("Sent", text)
        self.assertIn("Parveen", text)
