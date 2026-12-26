"""Built web files must be cacheable, or every visit downloads the whole app again."""
import re
import unittest

from .support import RealService   # first: it points the app at an isolated database

from app.main import web


@unittest.skipUnless((web / "index.html").exists(), "web/dist is not built (run npm run build in web/)")
class StaticCache(RealService):
    def test_the_page_is_revalidated_but_hashed_files_are_kept(self):
        page = self.client.get("/")
        self.assertEqual(page.status_code, 200)
        self.assertEqual(page.headers.get("cache-control"), "no-cache")       # a new deploy is picked up at once
        hashed = re.findall(r'/assets/[\w.-]+-[\w-]{8}\.(?:js|css)', page.text)
        self.assertTrue(hashed, "index.html should reference hashed files")
        for path in hashed:
            got = self.client.get(path)
            self.assertEqual(got.status_code, 200)
            self.assertEqual(got.headers.get("cache-control"), "public, max-age=31536000, immutable", path)

    def test_files_without_a_hash_in_the_name_are_kept_for_a_day_only(self):
        plain = next((p for p in (web / "assets").rglob("*") if p.is_file() and not re.search(r"-[\w-]{8}\.(js|css)$", p.name)), None)
        if plain is None:
            self.skipTest("no un-hashed asset in this build")
        got = self.client.get("/assets/" + plain.relative_to(web / "assets").as_posix())
        self.assertEqual(got.status_code, 200)
        self.assertEqual(got.headers.get("cache-control"), "public, max-age=86400")

    def test_private_api_answers_are_never_cached(self):
        a, _ = self.account()
        self.assertIn("no-store", a.get("/api/profile").headers.get("cache-control", ""))
