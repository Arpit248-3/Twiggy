"""POST /api/eval/token is the first call of the organisers' automated tests.
A reasonable spelling of the documented profile must never be answered with 422,
and leniency may only ever make the profile stricter, never looser."""
from tests.support import RealService
from app.data import resolve


class EvalTokenContract(RealService):
    def issue(self, **profile):
        return self.client.post("/api/eval/token", json=profile)

    def profile_of(self, response):
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(set(body), {"token"})
        row = resolve("Bearer " + body["token"])
        self.assertIsNotNone(row)
        return row["profile"]

    def test_documented_shape_still_works(self):
        p = self.profile_of(self.issue(diet="veg", allergens=["peanut"], city="Bengaluru", budget=500))
        self.assertEqual((p["diet"], p["allergens"], p["city"], p["budget"]), ("veg", ["peanut"], "Bengaluru", 500))

    def test_missing_optional_fields_use_safe_defaults(self):
        p = self.profile_of(self.issue(diet="veg", city="Mumbai"))
        self.assertEqual((p["allergens"], p["budget"]), ([], 500))
        p = self.profile_of(self.issue(diet="jain", city="Pune", allergens=None, budget=None))
        self.assertEqual((p["allergens"], p["budget"]), ([], 500))

    def test_diet_spellings(self):
        for raw, want in (("Veg", "veg"), ("VEGETARIAN", "veg"), ("non-veg", "nonveg"), ("Non Veg", "nonveg"),
                          ("non_veg", "nonveg"), ("nonvegetarian", "nonveg"), ("Jain", "jain"),
                          ("eggetarian", "eggetarian"), ("eggitarian", "eggetarian"), ("egg", "eggetarian")):
            self.assertEqual(self.profile_of(self.issue(diet=raw, allergens=[], city="Delhi", budget=400))["diet"], want, raw)

    def test_vegan_maps_to_the_strictest_match_and_excludes_dairy_and_egg(self):
        p = self.profile_of(self.issue(diet="vegan", allergens=[], city="Delhi", budget=400))
        self.assertEqual(p["diet"], "veg")
        self.assertLessEqual({"dairy", "egg"}, set(p["allergens"]))

    def test_unknown_diet_is_rejected_not_guessed(self):
        self.assertEqual(self.issue(diet="keto", allergens=[], city="Delhi", budget=400).status_code, 422)

    def test_allergen_spellings_fold_to_catalogue_labels(self):
        cases = ((["peanuts"], {"peanut"}), (["Peanut"], {"peanut"}), (["tree nut"], {"tree_nut"}),
                 (["tree-nuts"], {"tree_nut"}), (["milk"], {"dairy"}), (["lactose"], {"dairy"}),
                 (["wheat"], {"gluten"}), (["eggs"], {"egg"}), (["soya"], {"soy"}), (["prawns"], {"shellfish"}),
                 (["groundnut"], {"peanut"}), ("peanut, dairy", {"peanut", "dairy"}))
        for raw, want in cases:
            p = self.profile_of(self.issue(diet="veg", allergens=raw, city="Chennai", budget=300))
            self.assertEqual(set(p["allergens"]), want, raw)

    def test_ambiguous_nuts_excludes_both_nut_labels(self):
        p = self.profile_of(self.issue(diet="veg", allergens=["nuts"], city="Chennai", budget=300))
        self.assertEqual(set(p["allergens"]), {"peanut", "tree_nut"})

    def test_unknown_allergen_is_kept_as_a_custom_exclusion_never_dropped(self):
        p = self.profile_of(self.issue(diet="veg", allergens=["mushroom", "peanut"], city="Chennai", budget=300))
        self.assertEqual(p["allergens"], ["peanut"])
        self.assertEqual(p["custom_allergens"], ["mushroom"])

    def test_budget_spellings(self):
        for raw in ("500", 500.0, "₹500", " 500 "):
            self.assertEqual(self.profile_of(self.issue(diet="veg", allergens=[], city="Pune", budget=raw))["budget"], 500, raw)
        for bad in (-1, "lots", 12.5, True):
            self.assertEqual(self.issue(diet="veg", allergens=[], city="Pune", budget=bad).status_code, 422, bad)

    def test_extra_fields_are_ignored(self):
        p = self.profile_of(self.issue(diet="veg", allergens=[], city="Pune", budget=300, name="Asha", address="12 MG Road", phone="x"))
        self.assertEqual((p["city"], p["budget"]), ("Pune", 300))
        self.assertNotIn("name", p)
        self.assertNotIn("address", p)

    def test_city_is_still_required_and_must_be_served(self):
        self.assertEqual(self.issue(diet="veg", allergens=[], budget=300).status_code, 422)
        self.assertEqual(self.issue(diet="veg", allergens=[], city="Kolkata", budget=300).status_code, 422)
        self.assertEqual(self.profile_of(self.issue(diet="veg", allergens=[], city="  bengaluru ", budget=300))["city"], "Bengaluru")

    def test_each_call_is_a_fresh_user(self):
        a = self.issue(diet="veg", allergens=[], city="Pune", budget=300).json()["token"]
        b = self.issue(diet="veg", allergens=[], city="Pune", budget=300).json()["token"]
        self.assertNotEqual(a, b)
        self.assertNotEqual(resolve("Bearer " + a)["id"], resolve("Bearer " + b)["id"])
