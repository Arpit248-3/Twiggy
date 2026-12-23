"""A process boundary and independent SQLite read, using only a temporary path."""
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest


class Restart(unittest.TestCase):
    def test_restart(self):
        with tempfile.TemporaryDirectory() as folder:
            db = Path(folder)/"restart.db"
            env = dict(os.environ,DATABASE_URL=f"sqlite:///{db}")
            def run(body):
                subprocess.run([sys.executable, "-c", "from app.data import *\nseed()\n"+body],
                               env=env,check=True,timeout=30)
            run("""
from app.auth import create
from app.commerce import locked
uid=resolve('Bearer '+create(Profile(city="Bengaluru",diet="veg",allergens=[])))['id']
with locked(uid) as cart:
    assert cart.edit("add","D0001").total==343
""")
            run("""
from app.commerce import locked
from app.migrations import users
with engine.connect() as c:
    uid=c.scalar(select(users.c.id))
with locked(uid) as cart:
    assert cart.calculate().total==343 and cart.version==1
""")
            with sqlite3.connect(db) as c:
                self.assertEqual(c.execute("SELECT dish_id,quantity FROM cart_lines").fetchall(),[("D0001",1)])
            c.close()
            run("""
from app.orders import place,preview
from app.migrations import orders,users
with engine.connect() as db:
    uid=db.scalar(select(users.c.id))
assert place(uid,preview(uid).confirmation_id).order.status=="PLACED"
with engine.begin() as db:
    db.execute(orders.update().values(created=1))
""")
            run("""
from app.orders import history
from app.migrations import users
with engine.connect() as db:
    uid=db.scalar(select(users.c.id))
assert history(uid)[0].status=="DELIVERED"
""")

    def test_dotenv_override_and_guest_token_survives_restart(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            db = root / "restart_guest.db"
            # Place a temporary .env with a test secret and host; run from that cwd.
            (root / ".env").write_text(
                "PREVIEW_SECRET=dotenv-guest-secret\nPUBLIC_HOSTS=dotenv.invalid\n",
                encoding="utf8",
            )
            env = {
                k: v
                for k, v in os.environ.items()
                if k not in ("PREVIEW_SECRET", "SESSION_SECRET", "PUBLIC_HOSTS")
            }
            env["DATABASE_URL"] = f"sqlite:///{db}"
            env["PUBLIC_HOSTS"] = "cloud-override.invalid"
            env["PYTHONPATH"] = str(Path(__file__).resolve().parents[1])

            out1 = subprocess.run(
                [
                    sys.executable,
                    "-c",
                    "\n".join(
                        [
                            "import os",
                            "from fastapi.testclient import TestClient",
                            "from app.main import app",
                            "assert os.environ['PUBLIC_HOSTS'] == 'cloud-override.invalid'",
                            "assert os.environ['PREVIEW_SECRET'] == 'dotenv-guest-secret'",
                            "with TestClient(app, base_url='http://127.0.0.1') as c:",
                            "    print(c.post('/api/guest', json={'city':'Bengaluru','diet':'veg','allergens':['peanut']}).json()['token'])",
                        ]
                    ),
                ],
                cwd=folder,
                env=env,
                capture_output=True,
                text=True,
                timeout=30,
            )
            self.assertEqual(out1.returncode, 0, out1.stderr)
            guest_token = out1.stdout.strip().splitlines()[-1]
            self.assertTrue(guest_token.startswith("preview."))

            # Process restart with only PREVIEW_SECRET from .env
            out2 = subprocess.run(
                [
                    sys.executable,
                    "-c",
                    "\n".join(
                        [
                            "from fastapi.testclient import TestClient",
                            "from app.main import app",
                            "with TestClient(app, base_url='http://127.0.0.1') as c:",
                            f"    r = c.post('/api/browse', headers={{'Authorization': 'Bearer {guest_token}'}}, json={{'query': 'D0001'}})",
                            "    assert r.status_code == 200 and r.json()['matches'] == 1, (r.status_code, r.text)",
                        ]
                    ),
                ],
                cwd=folder,
                env=env,
                capture_output=True,
                text=True,
                timeout=30,
            )
            self.assertEqual(out2.returncode, 0, out2.stderr)

            # Also verify deterministic SHA-256 fallback from SESSION_SECRET when PREVIEW_SECRET is absent
            session_env = {k: v for k, v in env.items() if k != "PREVIEW_SECRET"}
            session_env["PREVIEW_SECRET"] = ""
            session_env["SESSION_SECRET"] = "fallback-session-secret"
            out3 = subprocess.run(
                [
                    sys.executable,
                    "-c",
                    "\n".join(
                        [
                            "from app.auth import _preview_key",
                            "print(_preview_key().decode())",
                        ]
                    ),
                ],
                cwd=folder,
                env=session_env,
                capture_output=True,
                text=True,
                timeout=30,
            )
            self.assertEqual(out3.returncode, 0, out3.stderr)
            out4 = subprocess.run(
                [
                    sys.executable,
                    "-c",
                    "\n".join(
                        [
                            "from app.auth import _preview_key",
                            "print(_preview_key().decode())",
                        ]
                    ),
                ],
                cwd=folder,
                env=session_env,
                capture_output=True,
                text=True,
                timeout=30,
            )
            self.assertEqual(out4.returncode, 0, out4.stderr)
            self.assertEqual(out3.stdout.strip(), out4.stdout.strip())
