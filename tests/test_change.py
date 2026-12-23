"""This process creates its own disposable SQLite database before importing the app."""

import os
import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient
from sqlalchemy import update


class RealDataTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        import sys

        if "app.data" in sys.modules:
            raise RuntimeError(
                "Run tests.test_change in a fresh process to isolate the database."
            )
        cls.tmp = tempfile.TemporaryDirectory()
        os.environ["DATABASE_URL"] = "sqlite:///" + str(Path(cls.tmp.name) / "test.db")
        from app.data import engine
        from app.main import app

        cls.engine = engine
        cls.client = TestClient(app, base_url="http://127.0.0.1")
        cls.client.__enter__()

    @classmethod
    def tearDownClass(cls):
        cls.client.__exit__(None, None, None)
        cls.engine.dispose()
        cls.tmp.cleanup()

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
        with self.engine.begin() as c:
            c.execute(
                update(dishes).where(dishes.c.id == "D2114").values(price=price + 13)
            )
        self.assertEqual(single()["price"], price + 13)
        self.assertEqual(browse()["cheapest"], price + 13)
        with self.engine.begin() as c:
            c.execute(
                update(restaurants)
                .where(restaurants.c.id == "R085")
                .values(is_open=False)
            )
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
