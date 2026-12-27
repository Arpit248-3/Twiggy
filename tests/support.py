"""Set an isolated database before importing any application module."""
import atexit
import itertools
import os
from pathlib import Path
import sys
import tempfile
import unittest
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

if "app.data" in sys.modules:
    raise RuntimeError("Run tests in a fresh process to isolate the database.")
tmp = tempfile.TemporaryDirectory()
pg = os.getenv("TWIGGY_TEST_PG")
if pg:
    url = make_url(pg)
    if url.host != "127.0.0.1" or url.username != "twiggy" or url.database != "postgres":
        raise RuntimeError("Use scripts/test_postgres.py with a new loopback cluster.")
    namespace = "qa_" + uuid.uuid4().hex
    setup = create_engine(url)
    with setup.begin() as conn:
        conn.execute(text("CREATE SCHEMA " + namespace))
    setup.dispose()
    url = url.set(query={"options": "-csearch_path=" + namespace})
    os.environ["DATABASE_URL"] = url.render_as_string(hide_password=False)
else:
    os.environ["DATABASE_URL"] = "sqlite:///" + str(Path(tmp.name) / "test.db")

_TEST_CLEARED_ENV = (
    "MODEL_API_KEY",
    "EMBEDDING_API_KEY",
    "MODEL_NAME",
    "MODEL_BASE_URL",
    "MODEL_API_FORMAT",
    "FALLBACK_MODEL_API_KEY",
    "FALLBACK_MODEL_NAME",
    "FALLBACK_MODEL_BASE_URL",
    "BHASHINI_USER_ID",
    "BHASHINI_ULCA_API_KEY",
    "BHASHINI_INFERENCE_API_KEY",
    "BHASHINI_PIPELINE_ID",
)
for _k in _TEST_CLEARED_ENV:
    os.environ[_k] = ""
# The provider chain rests a provider after a failure for this many seconds (app/genie.py). Tests that
# count provider calls predate it, so it is off here; tests/test_brain_v2.py ProviderChain turns it on.
os.environ["LLM_COOLDOWN_S"] = "0"

from app.data import engine
from unittest.mock import patch
with patch.dict(os.environ, PYTHON_DOTENV_DISABLED="1"):
    from app.main import app

for _k in _TEST_CLEARED_ENV:
    os.environ.pop(_k, None)

atexit.register(engine.dispose)
BASE = "http://127.0.0.1"
PROFILE = dict(city="Bengaluru", diet="veg", budget=500, allergens=["peanut"])


class RealService(unittest.TestCase):
    engine = engine

    client = TestClient(app, base_url=BASE)
    client.__enter__()
    atexit.register(client.__exit__,None,None,None)
    _ips = itertools.count(1)

    def account(self, **edits):
        idx = next(self._ips)
        ip = f"127.0.{1 + idx // 250}.{1 + idx % 250}"
        client = TestClient(app, base_url=BASE, headers={"Origin": BASE}, client=(ip, 50000))
        client.portal = self.client.portal
        self.addCleanup(client.close)
        credentials = dict(email=uuid.uuid4().hex+"@example.test", password=uuid.uuid4().hex)
        profile = dict(PROFILE, address="Test pin", lat=12.9716, lng=77.5946)
        profile.update(edits)
        r = client.post("/api/signup", json={**credentials,"profile":profile})
        self.assertEqual(r.status_code, 200)
        return client, credentials

    def tool(self, c, name, **args):
        r = c.post("/api/tools/"+name, json=args)
        self.assertEqual(r.status_code, 200)
        return r.json()

    def change(self, table, key, **values):
        from sqlalchemy import select
        where = table.c.id == key
        with engine.begin() as conn:
            original = conn.execute(select(table).where(where)).mappings().one()
            conn.execute(table.update().where(where).values(**values))
        def restore():
            with engine.begin() as conn:
                conn.execute(table.update().where(where).values(**{k:original[k] for k in values}))
        self.addCleanup(restore)
