"""Ordered, transactional revisions for a new or pre-existing P0 database."""
from contextlib import contextmanager
import time

from sqlalchemy import (Table, Column, String, Integer, Float, JSON, Boolean, ForeignKey,
                        CheckConstraint, select, event, UniqueConstraint)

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

quotes = Table("quotes", schema,
    Column("id", String, primary_key=True),
    Column("user_id", ForeignKey("users.id"), nullable=False, index=True),
    Column("created", Integer, nullable=False),
    Column("expires", Integer, nullable=False),
    Column("snapshot", JSON, nullable=False),
    Column("state", String, nullable=False),
    Column("challenge", String))
orders = Table("orders", schema,
    Column("id", String, primary_key=True),
    Column("user_id", ForeignKey("users.id"), nullable=False, index=True),
    Column("quote_id", ForeignKey("quotes.id"), nullable=False, unique=True),
    Column("cart", JSON, nullable=False),
    Column("created", Integer, nullable=False),
    Column("status", String, nullable=False))
order_lines = Table("order_lines", schema,
    Column("order_id", ForeignKey("orders.id"), primary_key=True),
    Column("dish_id", ForeignKey("dishes.id"), primary_key=True),
    Column("snapshot", JSON, nullable=False))
events = Table("order_events", schema,
    Column("id", Integer, primary_key=True, autoincrement=True),
    Column("order_id", ForeignKey("orders.id"), nullable=False,index=True),
    Column("status",String,nullable=False), Column("at", Integer, nullable=False),
    UniqueConstraint("order_id","status"))

chats = Table("conversations",schema,
    Column("user_id",ForeignKey("users.id"),primary_key=True),
    Column("conversation",String,primary_key=True),
    Column("state",JSON,nullable=False),
    Column("busy_until",Integer,nullable=False,default=0))
turns = Table("turns",schema,
    Column("user_id",ForeignKey("users.id"),primary_key=True),
    Column("request_id",String,primary_key=True),
    Column("conversation",String,nullable=False),
    Column("text",String,nullable=False),
    Column("created",Integer,nullable=False),
    Column("outcome",JSON))
memory = Table("memory",schema,
    Column("user_id",ForeignKey("users.id"),primary_key=True),
    Column("enabled",Boolean,nullable=False),
    Column("cutoff",Integer,nullable=False))
culinary_embeddings = Table("culinary_embeddings", schema,
    Column("text_key", String, primary_key=True),
    Column("model_name", String, primary_key=True),
    Column("vector_json", JSON, nullable=False),
    Column("updated_at", Integer, nullable=False))
culinary_inference_cache = Table("culinary_inference_cache", schema,
    Column("excluded_term", String, primary_key=True),
    Column("dish_signature", String, primary_key=True),
    Column("model_name", String, primary_key=True),
    Column("is_derived", Boolean, nullable=False),
    Column("confidence", Float, nullable=False),
    Column("reason", String, nullable=False),
    Column("verified_by", String, nullable=False),
    Column("updated_at", Integer, nullable=False))
user_preferences = Table("user_preferences", schema,
    Column("user_id", ForeignKey("users.id"), primary_key=True),
    Column("dietary_dislikes", JSON, nullable=False, default=list),
    Column("exclusion_counts", JSON, nullable=False, default=dict),
    Column("active_recipient", JSON, nullable=True))
saved_recipients = Table("saved_recipients", schema,
    Column("id", String, primary_key=True),
    Column("user_id", ForeignKey("users.id"), nullable=False, index=True),
    Column("label", String, nullable=False),
    Column("recipient_name", String, nullable=False),
    Column("city", String, nullable=False),
    Column("address", String, nullable=False),
    Column("lat", Float, nullable=False),
    Column("lng", Float, nullable=False),
    Column("diet", String, nullable=True),
    Column("allergens", JSON, nullable=False, default=list),
    Column("custom_allergens", JSON, nullable=False, default=list),
    Column("nickname", String), Column("landmark_hint", String),
    Column("phone", String), Column("email", String),
    Column("created_at", Integer, nullable=False))

genie_working_memory = Table("genie_working_memory", schema,
    Column("user_id", ForeignKey("users.id"), primary_key=True),
    Column("state_json", String, nullable=False),
    Column("updated_at", String, nullable=False))
city_resolution_cache = Table("city_resolution_cache", schema,
    Column("raw_query", String, primary_key=True),
    Column("canonical_city", String, nullable=True),
    Column("relation", String, nullable=False),
    Column("confidence", Float, nullable=False),
    Column("lat", Float, nullable=True),
    Column("lng", Float, nullable=True),
    Column("reason", String, nullable=False),
    Column("source", String, nullable=False),
    Column("updated_at", String, nullable=False))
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


user_bandit_state=Table("user_bandit_state",schema,
    Column("user_id",ForeignKey("users.id"),primary_key=True),
    Column("a_matrix_json",String,nullable=False),Column("b_vector_json",String,nullable=False),
    Column("interactions_count",Integer,nullable=False),Column("updated_at",String,nullable=False))


ml_reports=Table("ml_model_reports",schema,Column("layer",String,primary_key=True),
    Column("metrics",JSON,nullable=False),Column("predictions",JSON,nullable=False),
    Column("trained_at",Integer,nullable=False))


proposals=Table("decision_proposals",schema,
    Column("id",String,primary_key=True),Column("user_id",ForeignKey("users.id"),index=True,nullable=False),
    Column("kind",String,nullable=False),Column("version",Integer,nullable=False),
    Column("expires",Integer,index=True,nullable=False),Column("payload",JSON,nullable=False))

geo_locality_cache = Table("geo_locality_cache", schema,
    Column("cache_key", String, primary_key=True),
    Column("city", String, nullable=False, index=True),
    Column("query_norm", String, nullable=False),
    Column("display_name", String),
    Column("short_label", String),
    Column("lat", Float),
    Column("lng", Float),
    Column("bbox_json", String),
    Column("place_type", String),
    Column("source", String),
    Column("updated_at", String))

restaurant_geo_cache = Table("restaurant_geo_cache", schema,
    Column("restaurant_id", String, primary_key=True),
    Column("locality_label", String),
    Column("sub_area", String),
    Column("updated_at", String))

saved_spot_nicknames = Table("saved_spot_nicknames", schema,
    Column("id", String, primary_key=True),
    Column("user_id", ForeignKey("users.id"), nullable=False, index=True),
    Column("nickname", String, nullable=False),
    Column("nickname_norm", String, nullable=False),
    Column("city", String, nullable=False),
    Column("address", String),
    Column("lat", Float, nullable=False),
    Column("lng", Float, nullable=False),
    Column("created_at", String))

user_geo_session = Table("user_geo_session", schema,
    Column("user_id", ForeignKey("users.id"), primary_key=True),
    Column("area_fence", JSON, nullable=True),
    Column("selected_outlet", JSON, nullable=True),
    Column("voice_retry_count", Integer, nullable=False, default=0),
    Column("updated_at", String, nullable=True))

agent_ops_events = Table("agent_ops_events", schema,
    Column("id", String, primary_key=True),
    Column("user_id", String, index=True, nullable=True),
    Column("event_type", String, nullable=False),
    Column("route", String, nullable=True),
    Column("latency_ms", Float, nullable=True),
    Column("llm_provider", String, nullable=True),
    Column("est_cost_inr", Float, nullable=True),
    Column("cache_hit", Integer, nullable=True),
    Column("critic_passed", Integer, nullable=True),
    Column("self_corrected", Integer, nullable=True),
    Column("injection_blocked", Integer, nullable=True),
    Column("meta_json", String, nullable=True),
    Column("created_at", String, nullable=True))


def invalidate_reviews(conn, uid):
    conn.execute(quotes.update().where(quotes.c.user_id==uid,
        quotes.c.state.in_(["OPEN","SECOND"])).values(state="STALE",challenge=None))
    # Clear the browser's opaque handle too, including reviews in other conversations.
    for row in conn.execute(select(chats).where(chats.c.user_id==uid)).mappings():
        if row.state.get("pending"):
            conn.execute(chats.update().where(chats.c.user_id==uid,
                chats.c.conversation==row.conversation).values(state={**row.state,"pending":None}))


def migrate(conn):
    if conn.dialect.name == "postgresql":
        conn.exec_driver_sql("SELECT pg_advisory_xact_lock(47413422)")
    revisions.create(conn, checkfirst=True)
    done = set(conn.scalars(select(revisions.c.version)))
    if 1 not in done:
        for table in (restaurants, dishes, guests):
            table.create(conn, checkfirst=True)
        for table in (users, sessions, carts, lines):
            table.create(conn, checkfirst=True)
        now = int(time.time())
        for row in conn.execute(select(guests).where(guests.c.expires > now)).mappings():
            conn.execute(users.insert().values(id=row.id,profile=row.profile,created=now))
            conn.execute(carts.insert().values(user_id=row.id))
            conn.execute(sessions.insert().values(user_id=row.id,token_hash=row.token_hash,expires=row.expires))
        conn.execute(revisions.insert().values(version=1))

    if 2 not in done:
        for table in (quotes, orders, order_lines, events):
            table.create(conn, checkfirst=True)
        conn.execute(revisions.insert().values(version=2))

    if 3 not in done:
        for table in (chats,turns):
            table.create(conn, checkfirst=True)
        conn.execute(revisions.insert().values(version=3))

    if 4 not in done:
        memory.create(conn, checkfirst=True)
        conn.execute(revisions.insert().values(version=4))

    if 5 not in done:
        for table in (culinary_embeddings, culinary_inference_cache):
            table.create(conn, checkfirst=True)
        conn.execute(revisions.insert().values(version=5))

    if 6 not in done:
        user_preferences.create(conn, checkfirst=True)
        conn.execute(revisions.insert().values(version=6))

    if 7 not in done:
        saved_recipients.create(conn, checkfirst=True)
        conn.execute(revisions.insert().values(version=7))

    if 8 not in done:
        city_resolution_cache.create(conn, checkfirst=True)
        conn.execute(revisions.insert().values(version=8))

    if 9 not in done:
        user_bandit_state.create(conn,checkfirst=True)
        conn.execute(revisions.insert().values(version=9))

    if 10 not in done:
        proposals.create(conn,checkfirst=True)
        ml_reports.create(conn,checkfirst=True)
        conn.execute(revisions.insert().values(version=10))

    if 11 not in done:
        for table in (geo_locality_cache, restaurant_geo_cache, saved_spot_nicknames, user_geo_session):
            table.create(conn, checkfirst=True)
        conn.execute(revisions.insert().values(version=11))

    if 12 not in done:
        agent_ops_events.create(conn, checkfirst=True)
        conn.execute(revisions.insert().values(version=12))

    if 13 not in done:
        from sqlalchemy import inspect
        present = {c["name"] for c in inspect(conn).get_columns("saved_recipients")}
        for name in ("nickname", "landmark_hint", "phone", "email", "lat", "lng"):
            if name not in present:
                kind = "REAL" if name in ("lat", "lng") else "TEXT"
                conn.exec_driver_sql(f"ALTER TABLE saved_recipients ADD COLUMN {name} {kind}")
        genie_working_memory.create(conn, checkfirst=True)
        conn.execute(revisions.insert().values(version=13))
