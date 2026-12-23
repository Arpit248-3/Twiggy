"""Ordered, transactional revisions for a new or pre-existing P0 database."""
from contextlib import contextmanager
import time

from sqlalchemy import (Table, Column, String, Integer, JSON, Boolean, ForeignKey,
                        CheckConstraint, select, event)

from .data import engine, schema, guests, restaurants, dishes

revisions = Table("schema_versions", schema, Column("version",Integer,primary_key=True))
users = Table("users", schema,
    Column("id", String, primary_key=True),
    Column("email", String, unique=True),
    Column("password_hash", String),
    Column("profile", JSON, nullable=False),
    Column("created", Integer, nullable=False))
sessions = Table("sessions", schema,
    Column("token_hash", String, primary_key=True),
    Column("user_id", ForeignKey("users.id"), nullable=False, index=True),
    Column("expires", Integer, nullable=False, index=True))
carts = Table("carts", schema,
    Column("user_id", ForeignKey("users.id"), primary_key=True),
    Column("version", Integer, nullable=False, default=0),
    Column("limits", JSON, nullable=False, default=dict),
    Column("updated", Integer, nullable=False, default=lambda:int(time.time())))
lines = Table("cart_lines", schema,
    Column("user_id", ForeignKey("carts.user_id"), primary_key=True),
    Column("dish_id", ForeignKey("dishes.id"), primary_key=True),
    Column("quantity", Integer, nullable=False),
    Column("locked", Boolean, nullable=False, default=False),
    CheckConstraint("quantity BETWEEN 1 AND 99"))

if engine.dialect.name == "sqlite":
    @event.listens_for(engine, "connect")
    def configure(db, _):
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("PRAGMA busy_timeout=15000")


@contextmanager
def transaction():
    with engine.begin() as conn:
        if conn.dialect.name == "sqlite":
            conn.exec_driver_sql("BEGIN IMMEDIATE")
        yield conn


def migrate(conn):
    if conn.dialect.name == "postgresql":
        conn.exec_driver_sql("SELECT pg_advisory_xact_lock(47413422)")
    revisions.create(conn, checkfirst=True)
    done = set(conn.scalars(select(revisions.c.version)))
    if 1 not in done:
        for table in (restaurants, dishes, guests):
            table.create(conn, checkfirst=True)
        for table in (users, sessions, carts, lines):
            table.create(conn)
        now = int(time.time())
        for row in conn.execute(select(guests).where(guests.c.expires > now)).mappings():
            conn.execute(users.insert().values(id=row.id,profile=row.profile,created=now))
            conn.execute(carts.insert().values(user_id=row.id))
            conn.execute(sessions.insert().values(user_id=row.id,token_hash=row.token_hash,expires=row.expires))
        conn.execute(revisions.insert().values(version=1))
