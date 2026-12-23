"""Seed once into an empty database. Search and menu reads use SQL, never the ZIP."""

from __future__ import annotations

import hashlib
import json
import os
import secrets
import time
import uuid
import zipfile
from collections import Counter
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    Float,
    ForeignKey,
    Integer,
    MetaData,
    String,
    Table,
    create_engine,
    delete,
    func,
    select,
)

ROOT = Path(__file__).resolve().parents[1]
ZIP = ROOT / "data" / "twiggy_genie_v1.zip"
db_url = os.getenv("DATABASE_URL") or f"sqlite:///{ROOT / 'local.db'}"
if db_url.startswith(("postgresql://", "postgres://")):
    db_url = "postgresql+psycopg://" + db_url.split("://", 1)[1]
engine = create_engine(db_url, pool_pre_ping=True)
schema = MetaData()
restaurants = Table(
    "restaurants",
    schema,
    Column("id", String, primary_key=True),
    Column("name", String, nullable=False),
    Column("city", String, index=True),
    Column("cuisine", String),
    Column("lat", Float),
    Column("lng", Float),
    Column("rating", Float),
    Column("price_band", Integer),
    Column("open_hours", String),
    Column("description", String),
    Column("is_open", Boolean, nullable=False),
)
dishes = Table(
    "dishes",
    schema,
    Column("id", String, primary_key=True),
    Column("restaurant_id", String, ForeignKey("restaurants.id"), index=True),
    Column("name", String),
    Column("veg_type", String),
    Column("jain_friendly", Boolean),
    Column("spice_level", Integer),
    Column("allergens", JSON),
    Column("price", Integer),
    Column("rating", Float),
    Column("prep_minutes", Integer),
)
guests = Table(
    "evaluation_profiles",
    schema,
    Column("id", String, primary_key=True),
    Column("token_hash", String, unique=True),
    Column("expires", Integer),
    Column("profile", JSON, nullable=False),
)

Diet = Literal["veg", "nonveg", "jain", "eggetarian"]


class Profile(BaseModel):
    model_config = ConfigDict(extra="forbid")
    diet: Diet
    allergens: list[str] = Field(max_length=24)
    city: str
    budget: int = Field(default=500, ge=0, strict=True)


def catalogue():
    with zipfile.ZipFile(ZIP) as z:
        return tuple(
            json.loads(z.read("twiggy_genie_v1/" + name + ".json"))
            for name in ("restaurants", "dishes")
        )


def seed():
    schema.create_all(engine)
    stores, items = catalogue()
    ids = {r["id"] for r in stores}
    counts = Counter(d["restaurant_id"] for d in items)
    if len(ids) != 120 or set(counts) != ids or set(counts.values()) != {25}:
        raise ValueError("Check v1 seed relationship counts")
    with engine.begin() as conn:
        current = tuple(
            conn.scalar(select(func.count()).select_from(t))
            for t in (restaurants, dishes)
        )
        if current == (0, 0):
            conn.execute(restaurants.insert(), stores)
            conn.execute(dishes.insert(), items)
        elif current != (len(stores), len(items)):
            raise RuntimeError(
                "Existing database has unexpected row counts. Inspect before continuing."
            )


def choices():
    with engine.connect() as conn:
        cities = sorted(conn.scalars(select(restaurants.c.city).distinct()))
        tags = sorted(
            {v for row in conn.scalars(select(dishes.c.allergens)) if row for v in row}
        )
        return {"cities": cities, "allergens": tags, "diets": list(Diet.__args__)}


def new_guest(p: Profile) -> str:
    options = choices()
    p.city = next(
        (c for c in options["cities"] if c.casefold() == p.city.strip().casefold()), ""
    )
    p.allergens = sorted({s.strip().casefold().replace(" ", "_") for s in p.allergens})
    if not p.city or not set(p.allergens).issubset(options["allergens"]):
        raise ValueError("Unsupported city or allergen. Check the catalogue options.")
    token = secrets.token_urlsafe(32)
    with engine.begin() as conn:
        conn.execute(delete(guests).where(guests.c.expires <= int(time.time())))
        conn.execute(
            guests.insert().values(
                id=uuid.uuid4().hex,
                profile=p.model_dump(),
                token_hash=hashlib.sha256(token.encode()).hexdigest(),
                expires=int(time.time()) + 7200,
            )
        )
    return token


def resolve(auth: str):
    scheme, _, token = auth.partition(" ")
    if scheme.lower() != "bearer" or not token:
        return None
    with engine.connect() as conn:
        return (
            conn.execute(
                select(guests.c.id, guests.c.profile).where(
                    guests.c.token_hash == hashlib.sha256(token.encode()).hexdigest(),
                    guests.c.expires > int(time.time()),
                )
            )
            .mappings()
            .first()
        )
