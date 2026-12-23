"""This process creates a disposable test database before importing the app."""

import unittest
from tests.support import RealService


class RealDataTests(RealService):
    def token(self):
        response = self.client.post(
            "/api/eval/token",
            json={
                "diet": "veg",
                "city": "Bengaluru",
                "allergens": ["peanut"],
                "budget": 500,
            },
        )
        self.assertEqual(response.status_code, 200)
        return "Bearer " + response.json()["token"]

    def test_distinct_identities(self):
        from app.data import resolve

        first, second = self.token(), self.token()
        self.assertNotEqual(resolve(first)["id"], resolve(second)["id"])

    def test_change_price_then_close(self):
        from app.data import dishes, restaurants

        headers = {"Authorization": self.token()}

        def single():
            r = self.client.get("/api/menu/R085", headers=headers)
            self.assertEqual(r.status_code, 200)
            return next(x for x in r.json()["dishes"] if x["id"] == "D2114")

        def browse():
            result = self.client.post(
                "/api/browse", json={"query": "D2114"}, headers=headers
            )
            self.assertEqual(result.status_code, 200)
            return result.json()

        self.assertEqual(browse()["matches"], 1)
        price = single()["price"]
        self.change(dishes, "D2114", price=price + 13)
        self.assertEqual(single()["price"], price + 13)
        self.assertEqual(browse()["cheapest"], price + 13)
        self.change(restaurants, "R085", is_open=False)
        self.assertEqual(browse()["matches"], 0)
        self.assertIn("Closed", single()["restrictions"])

    def test_unsupported_allergen(self):
        r = self.client.post(
            "/api/eval/token",
            json={"diet": "veg", "city": "Delhi", "allergens": ["unsupported-label"]},
        )
        self.assertEqual(r.status_code, 422)


if __name__ == "__main__":
    unittest.main()
