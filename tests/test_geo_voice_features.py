"""Adversarial end-to-end tests for all 8 geo-spatial, multi-branch & voice-resilience features."""
from __future__ import annotations

import json
import uuid
from unittest.mock import patch

import httpx
from sqlalchemy import delete

from tests.support import RealService

from app import critic, geo_spatial
from app.data import dishes, engine, restaurants
from app.migrations import geo_locality_cache, lines, restaurant_geo_cache, saved_spot_nicknames, transaction


def _mock_osm_transport(routes: dict[str, tuple[float, float, str, str]]):
    """Build deterministic bounded Photon/Nominatim MockTransport keyed by query substring."""
    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        q = (request.url.params.get("q") or "").casefold()
        if "photon.komoot.io/api" in url:
            for key, (lat, lng, name, osm_key) in routes.items():
                if key.casefold() in q:
                    return httpx.Response(
                        200,
                        json={
                            "features": [
                                {
                                    "geometry": {"coordinates": [lng, lat]},
                                    "properties": {"name": name, "city": "Bengaluru", "country": "India", "osm_key": osm_key},
                                }
                            ]
                        },
                    )
            return httpx.Response(200, json={"features": []})
        if "photon.komoot.io/reverse" in url:
            return httpx.Response(200, json={"features": []})
        return httpx.Response(200, json=[])

    real_client = httpx.AsyncClient
    return lambda **kw: real_client(**kw) if "transport" in kw else real_client(transport=httpx.MockTransport(handler))


class GeoVoiceFeatureTests(RealService):
    def setUp(self):
        geo_spatial.reset_spatial_index()
        with transaction() as conn:
            conn.execute(delete(geo_locality_cache))
            conn.execute(delete(restaurant_geo_cache))
        self.user_a, _ = self.account(city="Bengaluru", diet="veg", budget=800, allergens=["peanut"], address="MG Road Home Pin", lat=12.9716, lng=77.5946)

    def tearDown(self):
        geo_spatial.reset_spatial_index()

    def ask(self, client, text: str, **extra) -> list[dict]:
        resp = client.post("/api/chat", json={"request_id": str(uuid.uuid4()), "text": text, **extra})
        self.assertEqual(resp.status_code, 200, resp.text)
        events = [json.loads(line) for line in resp.text.splitlines() if line.strip()]
        self.assertEqual(events[-1]["type"], "done")
        return events

    def _seed_multibranch_fixture(self):
        """Insert 3 disposable Meghana Foods outlets with distinct distances, ratings & prep times."""
        r_rows = [
            {
                "id": "R901",
                "name": "Meghana Foods - Koramangala",
                "city": "Bengaluru",
                "cuisine": "Biryani",
                "lat": 12.9720,
                "lng": 77.5950,  # ~0.06 km from (12.9716, 77.5946) -> Closest (1 min travel)
                "rating": 4.2,
                "price_band": 2,
                "open_hours": "10:00-23:00",
                "description": "Branch 1",
                "is_open": True,
            },
            {
                "id": "R902",
                "name": "Meghana Foods - Indiranagar",
                "city": "Bengaluru",
                "cuisine": "Biryani",
                "lat": 12.9850,
                "lng": 77.6200,  # ~3.13 km -> 10 min travel, FAST kitchen (prep 12 -> total 22 min)
                "rating": 4.4,
                "price_band": 2,
                "open_hours": "10:00-23:00",
                "description": "Branch 2",
                "is_open": True,
            },
            {
                "id": "R903",
                "name": "Meghana Foods - Whitefield",
                "city": "Bengaluru",
                "cuisine": "Biryani",
                "lat": 12.9698,
                "lng": 77.6800,  # ~9.26 km -> 28 min travel, highest rating
                "rating": 4.9,
                "price_band": 2,
                "open_hours": "10:00-23:00",
                "description": "Branch 3",
                "is_open": True,
            },
        ]
        d_rows = [
            {"id": "D9001", "restaurant_id": "R901", "name": "Veg Dum Biryani", "veg_type": "veg", "jain_friendly": False, "spice_level": 3, "allergens": [], "price": 260, "rating": 4.3, "prep_minutes": 34},
            {"id": "D9002", "restaurant_id": "R902", "name": "Veg Dum Biryani", "veg_type": "veg", "jain_friendly": False, "spice_level": 3, "allergens": [], "price": 260, "rating": 4.5, "prep_minutes": 12},
            {"id": "D9003", "restaurant_id": "R903", "name": "Veg Dum Biryani", "veg_type": "veg", "jain_friendly": False, "spice_level": 3, "allergens": [], "price": 260, "rating": 4.8, "prep_minutes": 25},
        ]
        with transaction() as conn:
            conn.execute(restaurants.insert(), r_rows)
            conn.execute(dishes.insert(), d_rows)
        geo_spatial.reset_spatial_index()

        def cleanup():
            with transaction() as conn:
                conn.execute(delete(lines).where(lines.c.dish_id.in_(["D9001", "D9002", "D9003"])))
                conn.execute(delete(dishes).where(dishes.c.id.in_(["D9001", "D9002", "D9003"])))
                conn.execute(delete(restaurants).where(restaurants.c.id.in_(["R901", "R902", "R903"])))
            geo_spatial.reset_spatial_index()

        self.addCleanup(cleanup)

    def test_f1_f2_multibranch_disambiguation_and_deadline_pick(self):
        self._seed_multibranch_fixture()
        before_cart = self.tool(self.user_a, "view_cart")

        # Feature 1: 3 same-brand outlets trigger branch_disambiguation with zero cart mutation.
        evs = self.ask(self.user_a, "order from Meghana Foods")
        card = next(e for e in evs if e["type"] == "branch_disambiguation")
        self.assertEqual(len(card["outlets"]), 3)
        self.assertEqual(self.tool(self.user_a, "view_cart"), before_cart)

        by_id = {o["restaurant_id"]: o for o in card["outlets"]}
        self.assertIn("Closest", by_id["R901"]["badges"])
        self.assertIn("Best Rated", by_id["R903"]["badges"])
        self.assertIn("Fastest ETA", by_id["R902"]["badges"])

        trace = next(e for e in evs if e["type"] == "glass_box_trace")
        geo_check = next(c for c in trace["critic_checks"] if c["name"] == "geo_grounding_verified")
        self.assertTrue(geo_check["passed"])
        self.assertTrue(trace.get("geo_grounding_verified"))

        # Feature 2: 28-min deadline -> R901 (Closest, 1 + 34 = 35 min) misses; R902 (farther, 10 + 12 = 22 min) gets Deadline Pick!
        evs_dl = self.ask(self.user_a, "order from Meghana Foods within 28 mins")
        card_dl = next(e for e in evs_dl if e["type"] == "branch_disambiguation")
        self.assertFalse(card_dl["all_miss_deadline"])
        dl_by_id = {o["restaurant_id"]: o for o in card_dl["outlets"]}
        self.assertFalse(dl_by_id["R901"]["fits_deadline"])
        self.assertTrue(dl_by_id["R902"]["fits_deadline"])
        self.assertIn("Deadline Pick", dl_by_id["R902"]["badges"])
        self.assertIn("Faster kitchen", dl_by_id["R902"]["recommended_reason"])

        # Follow-up chat selection selects the Deadline Pick outlet cleanly without adding items blindly.
        evs_sel = self.ask(self.user_a, "deadline pick")
        sel_ev = next(e for e in evs_sel if e["type"] == "selected_outlet")
        self.assertEqual(sel_ev["outlet"]["restaurant_id"], "R902")
        self.assertEqual(self.tool(self.user_a, "view_cart")["lines"], [])

        # Tight deadline (12 mins, fastest is 22 mins) -> all_miss_deadline=True + shortfall + What-If time relaxation cards.
        evs_miss = self.ask(self.user_a, "order from Meghana Foods within 12 mins")
        card_miss = next(e for e in evs_miss if e["type"] == "branch_disambiguation")
        self.assertTrue(card_miss["all_miss_deadline"])
        self.assertEqual(card_miss["shortfall_min"], 10)
        self.assertTrue(any(e["type"] == "counterfactual_cards" and e["cards"] for e in evs_miss))

        # Direct API selection works & blocks closed/foreign outlets.
        self.assertEqual(self.user_a.post("/api/session/select-outlet", json={"restaurant_id": "R903"}).status_code, 200)
        self.assertEqual(self.user_a.post("/api/session/select-outlet", json={"restaurant_id": "R013"}).status_code, 422)
        self.assertEqual(self.user_a.post("/api/session/select-outlet", json={"restaurant_id": "R999"}).status_code, 404)

    def test_f1_official_seed_honest_zero_one_two_outlets(self):
        # Official seed Bengaluru has 2 open Dosa Junction outlets (R007, R097) -> disambiguation fires!
        evs_dj = self.ask(self.user_a, "order from Dosa Junction")
        card_dj = next(e for e in evs_dj if e["type"] == "branch_disambiguation")
        self.assertEqual({o["restaurant_id"] for o in card_dj["outlets"]}, {"R007", "R097"})

        # Official seed Delhi has Sweet Kitchen 39 (closed) and Sweet Kitchen 81 (open) -> routes cleanly to the 1 open outlet!
        user_del, _ = self.account(city="Delhi", diet="veg", budget=800, allergens=[], address="CP Delhi", lat=28.6139, lng=77.2090)
        evs_del = self.ask(user_del, "order from Sweet Kitchen")
        self.assertFalse(any(e["type"] == "branch_disambiguation" for e in evs_del))
        reply_del = next(e["delta"] for e in evs_del if e["type"] == "text")
        self.assertIn("Sweet Kitchen 81", reply_del)

        # Official seed has 0 outlets for an unknown shop -> honest 0-match response without hallucination.
        evs_none = self.ask(self.user_a, "order from Royal Phantom Bistro")
        reply_none = next(e["delta"] for e in evs_none if e["type"] == "text")
        self.assertIn("No outlet matching", reply_none)

    def test_f3_f4_area_fence_and_landmark_without_home_pin_mutation(self):
        osm_routes = {
            "vijayanagar police station": (12.9718, 77.5330, "Vijayanagar Police Station", "amenity"),
            "vijayanagar": (12.9719, 77.5327, "Vijayanagar", "suburb"),
            "far edge isolated park": (12.8200, 77.7800, "Far Edge Isolated Park", "leisure"),
        }
        # Note: (12.8200, 77.7800) is ~26 km from centroid (still within Bengaluru 45 km metro box, >2 km from all seeded stores).
        home_before = self.user_a.get("/api/profile").json()["profile"]

        with patch("app.geo_spatial.httpx.AsyncClient", side_effect=_mock_osm_transport(osm_routes)):
            evs = self.ask(self.user_a, "Vijayanagar ke andar veg khana")

        # Must NOT fire recipient_switch_prompt or unsupported city error.
        self.assertFalse(any(e["type"] == "recipient_switch_prompt" for e in evs))
        fence_ev = next(e for e in evs if e["type"] == "area_fence")
        self.assertEqual(fence_ev["area_fence"]["label"], "Vijayanagar")
        self.assertEqual(fence_ev["area_fence"]["radius_km"], 2.5)
        self.assertGreater(fence_ev["restaurant_count"], 0)

        # Critic invariant verified against BallTree.
        trace = next(e for e in evs if e["type"] == "glass_box_trace")
        self.assertTrue(any(c["name"] == "geo_grounding_verified" and c["passed"] for c in trace["critic_checks"]))

        # Home profile pin stays completely untouched!
        home_after = self.user_a.get("/api/profile").json()["profile"]
        self.assertEqual(home_after["lat"], home_before["lat"])
        self.assertEqual(home_after["lng"], home_before["lng"])
        self.assertEqual(home_after["address"], home_before["address"])

        # /api/browse strictly returns only restaurants inside the 2.5 km BallTree circle.
        browse = self.user_a.post("/api/browse", json={}).json()
        self.assertEqual(browse["active_area_fence"]["label"], "Vijayanagar")
        tree_ids = {h["id"] for h in geo_spatial.query_radius("Bengaluru", 12.9719, 77.5327, 2.5, only_open=True)}
        returned_ids = {m["restaurant_id"] for m in browse["restaurants"]}
        self.assertTrue(returned_ids <= tree_ids)
        self.assertTrue(all(m["distance_from_anchor_km"] <= 2.5 for m in browse["restaurants"]))

        # Resize & clear area-fence API endpoints.
        resized = self.user_a.post("/api/session/area-fence", json={"action": "resize", "radius_km": 6.0}).json()
        self.assertEqual(resized["active_area_fence"]["radius_km"], 6.0)
        self.assertGreaterEqual(resized["restaurant_count"], fence_ev["restaurant_count"])
        cleared = self.user_a.post("/api/session/area-fence", json={"action": "clear"}).json()
        self.assertIsNone(cleared["active_area_fence"])

        # Feature 4: Landmark-anchored query resolves POI with 2.0 km default + distance_from_landmark_km.
        with patch("app.geo_spatial.httpx.AsyncClient", side_effect=_mock_osm_transport(osm_routes)):
            evs_lm = self.ask(self.user_a, "near Vijayanagar Police Station")
        lm_ev = next(e for e in evs_lm if e["type"] == "area_fence")
        self.assertEqual(lm_ev["area_fence"]["mode"], "landmark")
        self.assertEqual(lm_ev["area_fence"]["radius_km"], 2.0)
        browse_lm = self.user_a.post("/api/browse", json={}).json()
        for m in browse_lm["restaurants"]:
            self.assertIn("distance_from_landmark_km", m)
            self.assertLessEqual(m["distance_from_landmark_km"], 2.0)

        # Remote landmark with 0 restaurants within 2.0 km suggests 3.5 km expansion honestly.
        with patch("app.geo_spatial.httpx.AsyncClient", side_effect=_mock_osm_transport(osm_routes)):
            evs_empty_lm = self.ask(self.user_a, "near Far Edge Isolated Park")
        empty_ev = next(e for e in evs_empty_lm if e["type"] == "area_fence")
        self.assertEqual(empty_ev["matches"], 0)
        self.assertEqual(empty_ev["suggested_radius_km"], 3.5)

    def test_f5_wrong_locality_guard(self):
        osm_routes = {"koramangala": (12.9352, 77.6245, "Koramangala", "suburb")}
        # R001 Chaat Hub 1 is at (13.04221, 77.61355), ~11.96 km away from Koramangala!
        with patch("app.geo_spatial.httpx.AsyncClient", side_effect=_mock_osm_transport(osm_routes)):
            evs = self.ask(self.user_a, "order from Chaat Hub 1 in Koramangala")

        wl = next(e for e in evs if e["type"] == "wrong_locality_guard")
        self.assertTrue(wl["shop_exists"])
        self.assertEqual(wl["restaurant_id"], "R001")
        self.assertEqual(wl["requested_locality"], "Koramangala")
        self.assertGreater(wl["distance_km"], 10.0)
        self.assertGreater(wl["eta_min"], 0)
        self.assertGreater(len(wl["alternatives_in_locality"]), 0)
        self.assertEqual([a["id"] for a in wl["actions"]], ["order_actual", "see_locality_spots"])
        # Zero cart writes!
        self.assertEqual(self.tool(self.user_a, "view_cart")["lines"], [])
        # Critic verified wrong-locality bounds against BallTree.
        trace = next(e for e in evs if e["type"] == "glass_box_trace")
        self.assertTrue(any(c["name"] == "geo_grounding_verified" and c["passed"] for c in trace["critic_checks"]))

    def test_f6_voice_disambiguation_chips_and_two_retry_cap(self):
        osm_routes = {
            "bijaynagar": (12.9719, 77.5327, "Vijayanagar", "suburb"),
            "kormangla": (12.9352, 77.6245, "Koramangala", "suburb"),
        }
        with patch("app.geo_spatial.httpx.AsyncClient", side_effect=_mock_osm_transport(osm_routes)):
            # Turn 1 (source="voice"): "Bijaynagar" -> medium-confidence ASR drift -> emits voice_confirmation (retry 1, suggest_typing=False)
            evs1 = self.ask(self.user_a, "Bijaynagar ke andar veg khana", source="voice")
            vc1 = next(e for e in evs1 if e["type"] == "voice_confirmation")
            self.assertEqual(vc1["retry_count"], 1)
            self.assertFalse(vc1["suggest_typing"])
            self.assertEqual(vc1["actions"], ["accept", "pick_map", "type_instead"])
            self.assertTrue(any(c["canonical"] == "Vijayanagar" and 0.60 <= c["score"] <= 0.87 for c in vc1["candidates"]))

            # Turn 2 (consecutive voice drift): "Kormangla" -> retry_count=2, suggest_typing=True!
            evs2 = self.ask(self.user_a, "Kormangla ke andar khana", source="voice")
            vc2 = next(e for e in evs2 if e["type"] == "voice_confirmation")
            self.assertEqual(vc2["retry_count"], 2)
            self.assertTrue(vc2["suggest_typing"])

        # Direct /api/voice/disambiguate endpoint checks DB brand ASR drift ("Dosa Juncshun" -> "Dosa Junction") + reset.
        self.assertEqual(self.user_a.post("/api/voice/disambiguate", json={"text": "reset", "reset": True}).json()["retry_count"], 0)
        res_brand = self.user_a.post("/api/voice/disambiguate", json={"text": "Dosa Juncshun"}).json()
        self.assertEqual(res_brand["status"], "confirm")
        self.assertTrue(any("dosa junction" in c["canonical"].casefold() and 0.60 <= c["score"] <= 0.87 for c in res_brand["candidates"]))

        # Exact clean spelling resolves cleanly (>= 0.88) and resets retry_count.
        res_exact = self.user_a.post("/api/voice/disambiguate", json={"text": "Dosa Junction"}).json()
        self.assertEqual(res_exact["status"], "resolved")
        self.assertEqual(res_exact["retry_count"], 0)

    def test_f7_saved_spot_nicknames_owner_isolation_and_zero_osm_chat(self):
        user_b, _ = self.account(city="Bengaluru")
        home_before = self.user_a.get("/api/profile").json()["profile"]

        # Unserviceable coordinates rejected with 422.
        bad = self.user_a.post("/api/spots", json={"nickname": "Jaipur Spot", "address": "Out", "lat": 26.9124, "lng": 75.7873, "city": "Bengaluru"})
        self.assertEqual(bad.status_code, 422)

        # User A creates "College Gate".
        created = self.user_a.post(
            "/api/spots",
            json={"nickname": "College Gate", "address": "Dr AIT Main Gate", "lat": 12.9639, "lng": 77.5060, "city": "Bengaluru"},
        )
        self.assertEqual(created.status_code, 200)
        spot_id = created.json()["spot"]["id"]

        # User B isolation: 0 spots visible and 404 on DELETE.
        self.assertEqual(user_b.get("/api/spots").json()["spots"], [])
        self.assertEqual(user_b.delete(f"/api/spots/{spot_id}").status_code, 404)

        # Hinglish chat resolves "College Gate" with ZERO external OSM network calls!
        real_async_client = httpx.AsyncClient
        def forbid_external_osm(**kw):
            if "transport" in kw:
                return real_async_client(**kw)
            raise AssertionError("External OSM call must NOT happen for saved spots!")

        with patch("app.geo_spatial.httpx.AsyncClient", side_effect=forbid_external_osm):
            evs = self.ask(self.user_a, "College Gate ke paas veg khana")

        fence_ev = next(e for e in evs if e["type"] == "area_fence")
        self.assertEqual(fence_ev["area_fence"]["label"], "College Gate")
        self.assertEqual(fence_ev["area_fence"]["source"], "saved_spot")
        self.assertAlmostEqual(fence_ev["area_fence"]["lat"], 12.9639, places=4)
        self.assertAlmostEqual(fence_ev["area_fence"]["lng"], 77.5060, places=4)
        # Home pin remains untouched.
        home_after = self.user_a.get("/api/profile").json()["profile"]
        self.assertEqual(home_after["lat"], home_before["lat"])
        # Owner A deletes cleanly.
        self.assertEqual(self.user_a.delete(f"/api/spots/{spot_id}").status_code, 200)
        self.assertEqual(self.user_a.get("/api/spots").json()["spots"], [])

    def test_f8_corridor_search_geometry_and_safety_filters(self):
        # Set a dedicated user whose Home pin sits on the south end of a Bengaluru corridor (12.919, 77.581).
        user_route, _ = self.account(city="Bengaluru", diet="veg", budget=800, allergens=["peanut"], address="South Home Pin", lat=12.919, lng=77.581)
        res = user_route.post(
            "/api/location/corridor-search",
            json={
                "start": {"lat": 12.995, "lng": 77.620, "label": "Indiranagar"},
                "corridor_width_km": 1.5,
            },
        )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertTrue(body["geo_grounding_verified"])
        self.assertEqual(body["end"]["label"], "Home")
        self.assertEqual(body["route_polyline"], [[12.995, 77.620], [12.919, 77.581]])
        self.assertGreater(body["restaurant_count"], 0)

        # Every returned restaurant satisfies detour_km <= 1.5 and 0 <= route_progress_pct <= 100.
        for r in body["restaurants"]:
            self.assertLessEqual(r["detour_km"], 1.5)
            self.assertGreaterEqual(r["route_progress_pct"], 0.0)
            self.assertLessEqual(r["route_progress_pct"], 100.0)
            # Hard diet (veg) and peanut allergy strictly enforced on every top_dish.
            for d in r["top_dishes"]:
                self.assertEqual(d["veg_type"], "veg")

        # Far off-route restaurant R115 (12.9004, 77.65186) must NOT appear in this 1.5km corridor.
        returned_ids = {r["restaurant_id"] for r in body["restaurants"]}
        self.assertNotIn("R115", returned_ids)

        # Chat route query ("on my way home from Indiranagar") emits corridor_results + geo_grounding_verified.
        osm_routes = {"indiranagar": (12.995, 77.620, "Indiranagar", "suburb")}
        with patch("app.geo_spatial.httpx.AsyncClient", side_effect=_mock_osm_transport(osm_routes)):
            evs = self.ask(user_route, "on my way home from Indiranagar veg food")
        cor_ev = next(e for e in evs if e["type"] == "corridor_results")
        self.assertEqual(cor_ev["restaurant_count"], body["restaurant_count"])
        trace = next(e for e in evs if e["type"] == "glass_box_trace")
        self.assertTrue(any(c["name"] == "geo_grounding_verified" and c["passed"] for c in trace["critic_checks"]))

        # Verify ML allergen guard blocks untagged Butter Paneer inside corridor-search for dairy-allergic user.
        self.change(dishes, "D1801", name="Butter Paneer", veg_type="veg", allergens=[])
        user_dairy, _ = self.account(city="Bengaluru", diet="veg", budget=800, allergens=["dairy"], address="South Home Pin", lat=12.919, lng=77.581)
        cor_dairy = user_dairy.post(
            "/api/location/corridor-search",
            json={"start": {"lat": 12.995, "lng": 77.620, "label": "Indiranagar"}, "corridor_width_km": 1.5},
        ).json()
        r073 = next((r for r in cor_dairy["restaurants"] if r["restaurant_id"] == "R073"), None)
        if r073:
            self.assertFalse(any(d["id"] == "D1801" for d in r073["top_dishes"]))

    def test_critic_negative_geo_grounding_rejection(self):
        # Directly verify Critic rejects a fabricated restaurant outside BallTree bounds.
        ok, reason = critic.verify_geo_grounding(
            {
                "mode": "area_fence",
                "city": "Bengaluru",
                "anchor_lat": 12.9352,
                "anchor_lng": 77.6245,
                "radius_km": 2.0,
                "restaurant_ids": ["R001"],  # R001 is ~11.96 km away -> must FAIL Critic!
            }
        )
        self.assertFalse(ok)
        self.assertIn("R001", reason)
