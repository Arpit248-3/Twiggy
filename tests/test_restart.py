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
