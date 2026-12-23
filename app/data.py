"""Seed once into an empty database. Search and menu reads use SQL, never the ZIP."""

from __future__ import annotations

import hashlib
import io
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
OFFICIAL_SHA256 = "c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f"
db_url = os.getenv("DATABASE_URL") or f"sqlite:///{ROOT / 'local.db'}"
if db_url.startswith(("postgresql://", "postgres://")):
    db_url = "postgresql+psycopg://" + db_url.split("://", 1)[1]
engine = create_engine(db_url, pool_pre_ping=True, hide_parameters=True,
                       **({"pool_recycle":300,"connect_args":{"prepare_threshold":None,"connect_timeout":10}}
                          if db_url.startswith("postgresql+psycopg:") else {}))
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

ALLERGEN_FOLD: dict[str, str] = {
    "soy": "soy", "soya": "soy", "soybean": "soy", "soybeans": "soy",
    "peanut": "peanut", "peanuts": "peanut", "moongfali": "peanut", "mungfali": "peanut",
    "groundnut": "peanut", "groundnuts": "peanut",
    "tree_nut": "tree_nut", "tree_nuts": "tree_nut", "treenut": "tree_nut", "treenuts": "tree_nut",
    "almond": "tree_nut", "almonds": "tree_nut", "badam": "tree_nut",
    "cashew": "tree_nut", "cashews": "tree_nut", "kaju": "tree_nut",
    "walnut": "tree_nut", "walnuts": "tree_nut", "akhrot": "tree_nut",
    "pistachio": "tree_nut", "pistachios": "tree_nut", "pista": "tree_nut",
    "gluten": "gluten", "wheat": "gluten", "atta": "gluten", "maida": "gluten", "celiac": "gluten",
    "dairy": "dairy", "milk": "dairy", "lactose": "dairy", "butter": "dairy", "ghee": "dairy",
    "cheese": "dairy", "cream": "dairy", "paneer": "dairy", "doodh": "dairy", "dudh": "dairy",
    "egg": "egg", "eggs": "egg", "anda": "egg", "ande": "egg",
    "shellfish": "shellfish", "prawn": "shellfish", "prawns": "shellfish",
    "shrimp": "shellfish", "shrimps": "shellfish", "crab": "shellfish", "crabs": "shellfish",
    "lobster": "shellfish", "lobsters": "shellfish",
}
JAIN_IMPLICIT_EXCLUSIONS = {"onion", "onions", "pyaz", "pyaaz", "garlic", "lehsun", "lahsun"}


def normalize_custom_term(raw: str) -> str:
    import re
    cleaned = re.sub(r"[^a-z0-9_ ]+", " ", raw.strip().casefold()).strip()
    cleaned = re.sub(r"\s+", " ", cleaned)
    if not cleaned or not re.search(r"[a-z]", cleaned):
        return ""
    if cleaned in {"onions", "pyaz", "pyaaz"}:
        return "onion"
    if cleaned in {"lehsun", "lahsun"}:
        return "garlic"
    return cleaned


def partition_allergens(terms: list[str]) -> tuple[list[str], list[str]]:
    """Split arbitrary exclusion terms into folded core 7 allergens vs unlisted custom terms."""
    core: set[str] = set()
    custom: set[str] = set()
    for raw in terms:
        norm = normalize_custom_term(raw)
        if not norm:
            continue
        key = norm.replace(" ", "_")
        if key in ALLERGEN_FOLD:
            core.add(ALLERGEN_FOLD[key])
        elif key.endswith("s") and key[:-1] in ALLERGEN_FOLD:
            core.add(ALLERGEN_FOLD[key[:-1]])
        else:
            custom.add(norm)
    return sorted(core), sorted(custom)


class Profile(BaseModel):
    model_config = ConfigDict(extra="forbid")
    diet: Diet
    allergens: list[str] = Field(max_length=24)
    custom_allergens: list[str] = Field(default_factory=list, max_length=24)
    city: str
    budget: int = Field(default=500, ge=0, strict=True)


class Delivery(Profile):
    address: str = Field(min_length=3,max_length=240,pattern=r"\S")
    lat: float = Field(ge=-90,le=90)
    lng: float = Field(ge=-180,le=180)


def as_profile(value):
    return (Delivery if "address" in value else Profile).model_validate(value)


def catalogue():
    if ZIP.exists():
        with zipfile.ZipFile(ZIP) as z:
            return tuple(
                json.loads(z.read("twiggy_genie_v1/" + name + ".json"))
                for name in ("restaurants", "dishes")
            )
    url = os.getenv("TWIGGY_SEED_URL", "").strip()
    if not url:
        raise FileNotFoundError(
            f"Missing official dataset at {ZIP}. Provision data/twiggy_genie_v1.zip or set TWIGGY_SEED_URL."
        )
    import httpx
    with httpx.Client(timeout=60, follow_redirects=True) as http:
        data = http.get(url).raise_for_status().content
    if hashlib.sha256(data).hexdigest() != OFFICIAL_SHA256:
        raise ValueError("Downloaded dataset SHA-256 mismatch.")
    try:
        ZIP.parent.mkdir(parents=True, exist_ok=True)
        tmp_zip = ZIP.with_suffix(".tmp")
        tmp_zip.write_bytes(data)
        tmp_zip.replace(ZIP)
    except OSError:
        pass
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        return tuple(
            json.loads(z.read("twiggy_genie_v1/" + name + ".json"))
            for name in ("restaurants", "dishes")
        )


def seed():
    from .migrations import migrate, transaction
    expected_stores = {f"R{i:03d}" for i in range(1, 121)}
    expected_dishes = {f"D{i:04d}" for i in range(1, 3001)}
    with transaction() as conn:
        migrate(conn)
        current = tuple(
            conn.scalar(select(func.count()).select_from(t))
            for t in (restaurants, dishes)
        )
        if current == (0, 0):
            stores, items = catalogue()
            ids = {r["id"] for r in stores}
            counts = Counter(d["restaurant_id"] for d in items)
            if (
                len(stores) != 120
                or ids != expected_stores
                or {d["id"] for d in items} != expected_dishes
                or set(counts) != ids
                or set(counts.values()) != {25}
            ):
                raise ValueError("Check v1 seed relationship counts")
            conn.execute(restaurants.insert(), stores)
            conn.execute(dishes.insert(), items)
        else:
            existing_counts = Counter(
                conn.scalars(select(dishes.c.restaurant_id)).all()
            )
            if (
                current != (120, 3000)
                or set(conn.scalars(select(restaurants.c.id))) != expected_stores
                or set(conn.scalars(select(dishes.c.id))) != expected_dishes
                or set(existing_counts) != expected_stores
                or set(existing_counts.values()) != {25}
            ):
                raise RuntimeError(
                    "Existing database has unexpected row counts. Inspect before continuing."
                )


def choices():
    with engine.connect() as conn:
        cities = sorted(conn.scalars(select(restaurants.c.city).distinct()))
        tags = sorted(
            {v for row in conn.scalars(select(dishes.c.allergens)) if row for v in row}
        )
        return {"cuisines":sorted(conn.scalars(select(restaurants.c.cuisine).distinct())), "cities": cities, "allergens": tags, "diets": list(Diet.__args__)}


def normalize(p: Profile):
    options = choices()
    p.city = next(
        (c for c in options["cities"] if c.casefold() == p.city.strip().casefold()), ""
    )
    p.allergens = sorted({s.strip().casefold().replace(" ", "_") for s in p.allergens})
    if not p.city or not set(p.allergens).issubset(options["allergens"]):
        from fastapi import HTTPException
        raise HTTPException(422,"Unsupported city or allergen. Check the catalogue options.")
    cleaned_custom = []
    for raw in p.custom_allergens:
        term = normalize_custom_term(raw)
        if not term or len(term) > 40:
            from fastapi import HTTPException
            raise HTTPException(422, "Custom exclusions must be 1-40 alphabetic characters.")
        cleaned_custom.append(term)
    folded_core, unlisted_custom = partition_allergens(cleaned_custom)
    p.allergens = sorted(set(p.allergens) | set(folded_core))
    p.custom_allergens = unlisted_custom
    return p


def new_guest(p):
    from .auth import create
    return create(normalize(p))


def resolve(auth):
    from .auth import resolve as lookup
    return lookup(auth)
