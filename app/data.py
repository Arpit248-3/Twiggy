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


class Delivery(Profile):
    address: str = Field(min_length=3,max_length=240,pattern=r"\S")
    lat: float = Field(ge=-90,le=90)
    lng: float = Field(ge=-180,le=180)


def as_profile(value):
    return (Delivery if "address" in value else Profile).model_validate(value)


def catalogue():
    with zipfile.ZipFile(ZIP) as z:
        return tuple(
            json.loads(z.read("twiggy_genie_v1/" + name + ".json"))
            for name in ("restaurants", "dishes")
        )


def seed():
    from .migrations import migrate, transaction
    stores, items = catalogue()
    ids = {r["id"] for r in stores}
    counts = Counter(d["restaurant_id"] for d in items)
    if len(stores)!=120 or ids!={f"R{i:03d}" for i in range(1,121)} or {d["id"] for d in items}!={f"D{i:04d}" for i in range(1,3001)} or set(counts) != ids or set(counts.values()) != {25}:
        raise ValueError("Check v1 seed relationship counts")
    with transaction() as conn:
        migrate(conn)
        current = tuple(
            conn.scalar(select(func.count()).select_from(t))
            for t in (restaurants, dishes)
        )
        if current == (0, 0):
            conn.execute(restaurants.insert(), stores)
            conn.execute(dishes.insert(), items)
        elif (current != (len(stores), len(items)) or set(conn.scalars(select(restaurants.c.id))) != ids
              or dict(conn.execute(select(dishes.c.id,dishes.c.restaurant_id)).all()) != {d["id"]:d["restaurant_id"] for d in items}):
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


def normalize(p: Profile):
    options = choices()
    p.city = next(
        (c for c in options["cities"] if c.casefold() == p.city.strip().casefold()), ""
    )
    p.allergens = sorted({s.strip().casefold().replace(" ", "_") for s in p.allergens})
    if not p.city or not set(p.allergens).issubset(options["allergens"]):
        from fastapi import HTTPException
        raise HTTPException(422,"Unsupported city or allergen. Check the catalogue options.")
    return p


def new_guest(p):
    from .auth import create
    return create(normalize(p))


def resolve(auth):
    from .auth import resolve as lookup
    return lookup(auth)
