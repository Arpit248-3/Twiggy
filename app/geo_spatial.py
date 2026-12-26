"""Five-layer zero-hardcoding geo-spatial, multi-branch, corridor & voice-resilience engine."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import json
import math
import re
import threading
import time
import uuid
from typing import Any, Literal

import httpx
import numpy as np
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from rapidfuzz import fuzz
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.neighbors import BallTree
from sqlalchemy import delete, select
from starlette.concurrency import run_in_threadpool

from . import auth, critic, ml_location
from .catalogue import Filters, read as catalogue_read, travel as catalogue_travel
from .commerce import Limits, locked
from .data import dishes, engine, normalize_custom_term, restaurants
from .migrations import (
    geo_locality_cache,
    restaurant_geo_cache,
    saved_spot_nicknames,
    transaction,
    user_geo_session,
)
from .preferences import load_preferences, resolve_effective_context

router = APIRouter()

EARTH_RADIUS_KM = 6371.0088
DEFAULT_AREA_FENCE_KM = 2.5
DEFAULT_LANDMARK_KM = 2.0
LANDMARK_EXPAND_KM = 3.5
WRONG_LOCALITY_THRESHOLD_KM = 3.0
DEFAULT_CORRIDOR_WIDTH_KM = 1.5
BBOX_PAD_DEG = 0.25

_GEO_LOCK = threading.Lock()
_SPATIAL_CACHE: dict[str, Any] = {"sig": None, "cities": {}, "bboxes": {}}
_OSM_OFFLINE_UNTIL = 0.0

_GRAMMAR_STOP = frozenset(
    "a an the in at on of to for from with without by near around within inside only sirf "
    "ke ka ki ko se mein me mai par pe aur ya and or is are am was were be do does did "
    "please show find suggest give bring send order get want need chahiye lao bhej dikhao batao "
    "mujhe hume humko mera meri mere tum aap yeh woh kuch kuchh kya kaise kab kyun "
    "hai hain h hn ho paega milega de le lo kar karo pet bhar bhook bhookh zyada thoda sab "
    "ek do teen char paanch bilkul bhai yaar abhi khane "
    "veg nonveg vegetarian jain eggetarian food khana meal lunch dinner breakfast snack dishes dish "
    "spicy teekha tikha mild kam under below less upto max maximum budget limit cap rs inr rupees rupaye bucks "
    "mins min minutes minute hour hours hr hrs all any some something anything nothing nice best top good "
    "home ghar office work back way route raste rasta jaate hue between "
    "allergy allergies allergic intolerant intolerance avoid exclude bina parhez issue problem "
    "clear remove reset hatao track status cancel lock unlock swap make double single "
    "have has had really also else more spot area locality place today tomorrow right now before after"
    .split()
)

_FOOD_CONSTRAINT_BOUNDARY = re.compile(
    r"\b(?:veg|non[ -]?veg|vegetarian|jain|eggetarian|khana|khane|meal|food|dish|dishes|"
    r"lunch|dinner|breakfast|snack|under|below|less|upto|up\s+to|within|max|budget|limit|"
    r"spicy|teekha|tikha|mild|without|bina|no|allergy|allergies|allergic|intoleran\w*|avoid|except|exclude|"
    r"order|show|find|suggest|chahiye|bhej|dikhao|se|mein|me|mai|rs|inr|rupees?|rupaye?|₹|"
    r"pet|bhar|mujhe|bhai|yaar|kuch|kuchh|paega|milega|ho|hai|"
    r"i|im|i'm|my|we|have|but|par|aur|soy|soya|peanut|peanuts|dairy|milk|egg|eggs|gluten|wheat|shellfish|nut|nuts)\b",
    re.I,
)

_OSM_POI_KEYS = frozenset(
    "amenity shop tourism railway building leisure public_transport highway healthcare aeroway historic office"
    .split()
)


# ---------------------------------------------------------------------------
# Request / Response Models
# ---------------------------------------------------------------------------

class OutletSelectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    restaurant_id: str = Field(min_length=1, max_length=64)


class AreaFenceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["set", "resize", "clear"]
    query: str | None = Field(default=None, max_length=160)
    label: str | None = Field(default=None, max_length=160)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    radius_km: float | None = Field(default=None, ge=0.5, le=25.0)
    mode: Literal["area_fence", "landmark"] = "area_fence"


class VoiceDisambiguateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(min_length=1, max_length=500)
    conversation: str = Field(default="main", pattern=r"^[a-zA-Z0-9_-]{1,64}$")
    retry_count: int | None = Field(default=None, ge=0, le=20)
    reset: bool = False
    domain: Literal["dish","restaurant","area","saved_spot","local_index"] = "local_index"


class SpotCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    nickname: str = Field(min_length=1, max_length=60, pattern=r"\S")
    address: str | None = Field(default="", max_length=240)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)
    city: str | None = Field(default=None, max_length=64)


class GeoPointInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    label: str | None = Field(default=None, max_length=160)


class CorridorSearchRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    start: GeoPointInput
    end: GeoPointInput | None = None
    corridor_width_km: float = Field(default=DEFAULT_CORRIDOR_WIDTH_KM, gt=0.1, le=15.0)
    query: str = Field(default="", max_length=90)
    cuisine: str = Field(default="", max_length=90)


# ---------------------------------------------------------------------------
# Layer 1 — Phonetic Transducer + rapidfuzz + char_wb TF-IDF
# ---------------------------------------------------------------------------

def _norm_ascii(text: str) -> str:
    return " ".join(re.sub(r"[^a-z0-9\s]+", " ", text.casefold()).split())


def phonetic_skeleton(text: str) -> str:
    """Algorithmic Indian-English/Hinglish phonological folding (zero word dictionaries)."""
    cleaned = re.sub(r"[^a-z\s]", " ", text.casefold()).strip()
    if not cleaned:
        return ""
    out: list[str] = []
    for raw in cleaned.split():
        w = raw
        # Universal English/Hinglish digraph and consonant-class normalization
        for pat, rep in (
            (r"tion", "sn"),
            (r"sion", "sn"),
            (r"ph", "f"),
            (r"bh", "b"),
            (r"dh", "d"),
            (r"gh", "g"),
            (r"kh", "k"),
            (r"th", "t"),
            (r"zh", "j"),
            (r"sh", "s"),
            (r"ck", "k"),
            (r"ch", "\x01"),
            (r"c(?=[eiy])", "s"),
            (r"c", "k"),
            (r"\x01", "c"),
            (r"g(?=[eiy])", "j"),
            (r"[wv]", "b"),
            (r"z", "j"),
            (r"q", "k"),
            (r"x", "ks"),
            (r"(?:ee|ii|ie|iy|ea)", "i"),
            (r"(?:oo|uu|ou)", "u"),
            (r"aa", "a"),
            (r"(?:ai|ay|ae)", "e"),
        ):
            w = re.sub(pat, rep, w)
        w = re.sub(r"(.)\1+", r"\1", w)
        if not w:
            continue
        head = w[0]
        body = re.sub(r"[aeiouy]", "", w[1:])
        skel = re.sub(r"(.)\1+", r"\1", head + body)
        out.append(skel)
    return " ".join(out)


def extract_brand_root(name: str) -> str:
    """Algorithmically strip branch, locality-delimiter & numeric suffixes (zero hardcoded brands)."""
    base = re.split(r"\s+(?:-|–|—|@|/|\|)\s+|\s*[,(]", name.strip(), maxsplit=1)[0].strip()
    prev = None
    while base != prev:
        prev = base
        base = re.sub(
            r"(?:\s+(?:branch|outlet|store|unit|phase|stage|sector|block)\s*[a-z0-9#-]*|\s*#\d+|\s+\d+)$",
            "",
            base,
            flags=re.I,
        ).strip()
    return _norm_ascii(base) or _norm_ascii(name)


def hybrid_similarity(
    query: str,
    candidate: str,
    char_vec: TfidfVectorizer | None = None,
    cand_tfidf_row: Any = None,
    q_tfidf_row: Any = None,
) -> float:
    """Score query vs candidate using rapidfuzz, char_wb TF-IDF cosine, and phonetic skeleton."""
    qn = _norm_ascii(query)
    cn = _norm_ascii(candidate)
    if not qn or not cn:
        return 0.0
    if qn == cn:
        return 1.0

    cand_forms = [cn]
    root = extract_brand_root(candidate)
    if root and root != cn:
        cand_forms.append(root)

    pq = phonetic_skeleton(qn)
    best = 0.0
    for idx, cf in enumerate(cand_forms):
        if qn == cf:
            return 1.0
        r = fuzz.ratio(qn, cf) / 100.0
        wr = fuzz.WRatio(qn, cf) / 100.0
        ts = fuzz.token_set_ratio(qn, cf) / 100.0
        pc = phonetic_skeleton(cf)
        pr = fuzz.ratio(pq, pc) / 100.0 if (pq and pc) else 0.0

        if idx == 0 and char_vec is not None and cand_tfidf_row is not None and q_tfidf_row is not None:
            cos = float(cosine_similarity(q_tfidf_row, cand_tfidf_row)[0, 0])
        else:
            try:
                v = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4), dtype=np.float32)
                mat = v.fit_transform([qn, cf])
                cos = float(cosine_similarity(mat[0:1], mat[1:2])[0, 0])
            except ValueError:
                cos = 0.0

        raw = 0.30 * r + 0.25 * wr + 0.20 * ts + 0.15 * cos + 0.10 * pr
        boost = 0.04 if (pr >= 0.85 and pq[:1] == pc[:1]) else 0.0
        # Keep genuine divergent spellings/ASR drift in <= 0.87 so confirmation chips fire cleanly.
        score = min(0.87, raw + boost) if r < 0.94 else min(0.99, raw + boost)
        if score > best:
            best = score
    return round(best, 4)


def score_candidates(
    query: str,
    candidates: list[dict[str, Any]],
    label_key: str = "label",
    limit: int = 5,
    min_score: float = 0.55,
) -> list[dict[str, Any]]:
    """Rank arbitrary candidate dicts by Layer 1 hybrid phonetic + rapidfuzz + TF-IDF score."""
    qn = _norm_ascii(query)
    if not qn or not candidates:
        return []
    labels = [_norm_ascii(str(c.get(label_key) or "")) for c in candidates]
    valid_labels = [lbl for lbl in labels if lbl]
    if not valid_labels:
        return []
    vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4), dtype=np.float32)
    try:
        cand_mat = vec.fit_transform(labels)
        q_row = vec.transform([qn])
    except ValueError:
        vec = None
        cand_mat = None
        q_row = None

    scored: list[dict[str, Any]] = []
    for i, item in enumerate(candidates):
        lbl = str(item.get(label_key) or "")
        if not lbl.strip():
            continue
        sc = hybrid_similarity(
            qn,
            lbl,
            char_vec=vec,
            cand_tfidf_row=cand_mat[i : i + 1] if cand_mat is not None else None,
            q_tfidf_row=q_row,
        )
        if sc >= min_score:
            scored.append({**item, "score": round(float(sc), 3)})
    scored.sort(key=lambda x: (-x["score"], len(str(x.get(label_key) or "")), str(x.get(label_key) or "")))
    return scored[:limit]


# ---------------------------------------------------------------------------
# Layer 3 & Layer 4 — BallTree Spatial Index & Dynamic Brand Grouping
# ---------------------------------------------------------------------------

@dataclass
class SpatialCityData:
    city: str
    stores: list[dict[str, Any]]
    tree: BallTree
    coords_rad: np.ndarray
    id_to_idx: dict[str, int]
    brand_groups: dict[str, list[dict[str, Any]]]
    store_brand_root: dict[str, str]
    dish_tokens: frozenset[str]
    cuisine_tokens: frozenset[str]
    descriptor_tokens: frozenset[str]
    dish_names: list[str]
    bbox: dict[str, float]


def _build_city_brand_groups(
    stores: list[dict[str, Any]],
    dish_tokens: frozenset[str],
    cuisine_tokens: frozenset[str],
) -> tuple[dict[str, list[dict[str, Any]]], dict[str, str], frozenset[str]]:
    """Group outlets sharing normalized brand roots or non-generic multi-outlet prefixes."""
    second_counts: dict[str, int] = {}
    roots_by_id: dict[str, str] = {}
    for s in stores:
        root = extract_brand_root(s["name"])
        roots_by_id[s["id"]] = root
        toks = root.split()
        if len(toks) >= 2:
            second_counts[toks[1]] = second_counts.get(toks[1], 0) + 1
    descriptors = frozenset(tok for tok, cnt in second_counts.items() if cnt >= 3)

    # Check shared 2-token prefixes (or 1-token prefixes when neither dish/cuisine nor followed by descriptor)
    prefix2_counts: dict[str, list[dict[str, Any]]] = {}
    prefix1_counts: dict[str, list[dict[str, Any]]] = {}
    for s in stores:
        toks = roots_by_id[s["id"]].split()
        if len(toks) >= 2:
            p2 = f"{toks[0]} {toks[1]}"
            prefix2_counts.setdefault(p2, []).append(s)
        if toks:
            second = toks[1] if len(toks) >= 2 else ""
            if len(toks[0]) >= 3 and toks[0] not in (dish_tokens | cuisine_tokens) and second not in descriptors:
                prefix1_counts.setdefault(toks[0], []).append(s)

    groups: dict[str, list[dict[str, Any]]] = {}
    final_root: dict[str, str] = {}
    for s in stores:
        root = roots_by_id[s["id"]]
        toks = root.split()
        chosen = root
        if len(toks) >= 2:
            p2 = f"{toks[0]} {toks[1]}"
            if len(prefix2_counts.get(p2, [])) >= 2:
                chosen = p2
        if chosen == root and toks:
            p1 = toks[0]
            if len(prefix1_counts.get(p1, [])) >= 2:
                chosen = p1
        final_root[s["id"]] = chosen
        groups.setdefault(chosen, []).append(s)
    return groups, final_root, descriptors


def ensure_spatial_index(force: bool = False) -> dict[str, SpatialCityData]:
    """Build or refresh per-city BallTree(metric='haversine') indices from SQL (<5 ms)."""
    with engine.connect() as conn:
        store_rows = conn.execute(
            select(
                restaurants.c.id,
                restaurants.c.name,
                restaurants.c.city,
                restaurants.c.cuisine,
                restaurants.c.lat,
                restaurants.c.lng,
                restaurants.c.rating,
                restaurants.c.price_band,
                restaurants.c.open_hours,
                restaurants.c.is_open,
            ).order_by(restaurants.c.id)
        ).mappings().all()
        if not store_rows:
            return {}
        sig = hash(
            tuple(
                (r["id"], r["name"], r["city"], float(r["lat"]), float(r["lng"]), bool(r["is_open"]), float(r["rating"]))
                for r in store_rows
            )
        )
        with _GEO_LOCK:
            if not force and _SPATIAL_CACHE["sig"] == sig and _SPATIAL_CACHE["cities"]:
                return _SPATIAL_CACHE["cities"]

        dish_rows = conn.execute(
            select(dishes.c.restaurant_id, dishes.c.name).order_by(dishes.c.id)
        ).mappings().all()

    dishes_by_rid: dict[str, list[str]] = {}
    for d in dish_rows:
        dishes_by_rid.setdefault(d["restaurant_id"], []).append(str(d["name"] or ""))

    by_city: dict[str, list[dict[str, Any]]] = {}
    for r in store_rows:
        if r["city"] and r["lat"] is not None and r["lng"] is not None:
            by_city.setdefault(r["city"], []).append(dict(r))

    cities_out: dict[str, SpatialCityData] = {}
    bboxes_out: dict[str, dict[str, float]] = {}
    for city, rows in sorted(by_city.items()):
        coords = np.array([[float(r["lat"]), float(r["lng"])] for r in rows], dtype=np.float64)
        coords_rad = np.radians(coords)
        tree = BallTree(coords_rad, metric="haversine")
        id_to_idx = {r["id"]: idx for idx, r in enumerate(rows)}

        d_tokens: set[str] = set()
        d_names_set: set[str] = set()
        c_tokens: set[str] = set()
        for r in rows:
            for w in _norm_ascii(str(r["cuisine"] or "")).split():
                if len(w) >= 3:
                    c_tokens.add(w)
            for dn in dishes_by_rid.get(r["id"], ()):
                base_dn = dn.partition("(")[0].strip()
                if base_dn:
                    d_names_set.add(base_dn)
                for w in _norm_ascii(base_dn).split():
                    if len(w) >= 3:
                        d_tokens.add(w)

        groups, final_root, descriptors = _build_city_brand_groups(rows, frozenset(d_tokens), frozenset(c_tokens))
        lats = coords[:, 0]
        lngs = coords[:, 1]
        bbox = {
            "min_lat": float(np.min(lats)) - BBOX_PAD_DEG,
            "max_lat": float(np.max(lats)) + BBOX_PAD_DEG,
            "min_lng": float(np.min(lngs)) - BBOX_PAD_DEG,
            "max_lng": float(np.max(lngs)) + BBOX_PAD_DEG,
            "centroid_lat": float(np.mean(lats)),
            "centroid_lng": float(np.mean(lngs)),
        }
        bboxes_out[city] = bbox
        cities_out[city] = SpatialCityData(
            city=city,
            stores=rows,
            tree=tree,
            coords_rad=coords_rad,
            id_to_idx=id_to_idx,
            brand_groups=groups,
            store_brand_root=final_root,
            dish_tokens=frozenset(d_tokens),
            cuisine_tokens=frozenset(c_tokens),
            descriptor_tokens=descriptors,
            dish_names=sorted(d_names_set),
            bbox=bbox,
        )

    with _GEO_LOCK:
        _SPATIAL_CACHE["sig"] = sig
        _SPATIAL_CACHE["cities"] = cities_out
        _SPATIAL_CACHE["bboxes"] = bboxes_out
    return cities_out


def reset_spatial_index() -> None:
    global _OSM_OFFLINE_UNTIL
    with _GEO_LOCK:
        _SPATIAL_CACHE["sig"] = None
        _SPATIAL_CACHE["cities"] = {}
        _SPATIAL_CACHE["bboxes"] = {}
        _OSM_OFFLINE_UNTIL = 0.0


def get_city_bboxes(force: bool = False) -> dict[str, dict[str, float]]:
    cities = ensure_spatial_index(force=force)
    return {c: dict(data.bbox) for c, data in cities.items()}


def query_radius(
    city: str,
    lat: float,
    lng: float,
    radius_km: float,
    *,
    only_open: bool = True,
) -> list[dict[str, Any]]:
    """Exact Haversine circle query via sklearn BallTree(metric='haversine')."""
    cities = ensure_spatial_index()
    data = cities.get(city)
    if not data or radius_km <= 0:
        return []
    q_rad = np.radians([[float(lat), float(lng)]])
    indices, dists = data.tree.query_radius(
        q_rad,
        r=float(radius_km) / EARTH_RADIUS_KM,
        return_distance=True,
        sort_results=True,
    )
    out: list[dict[str, Any]] = []
    for idx, d_rad in zip(indices[0], dists[0]):
        store = data.stores[int(idx)]
        if only_open and not store["is_open"]:
            continue
        out.append(
            {
                **store,
                "brand_root": data.store_brand_root.get(store["id"], extract_brand_root(store["name"])),
                "distance_km": round(float(d_rad) * EARTH_RADIUS_KM, 2),
            }
        )
    out.sort(key=lambda r: (r["distance_km"], -float(r["rating"]), r["id"]))
    return out


def query_corridor(
    city: str,
    start_lat: float,
    start_lng: float,
    end_lat: float,
    end_lng: float,
    corridor_width_km: float = DEFAULT_CORRIDOR_WIDTH_KM,
    *,
    only_open: bool = True,
) -> list[dict[str, Any]]:
    """BallTree bounding superset + tangent-plane along-track & spherical Haversine cross-track detour."""
    cities = ensure_spatial_index()
    data = cities.get(city)
    if not data or corridor_width_km <= 0:
        return []

    ab_km = ml_location.haversine_km(start_lat, start_lng, end_lat, end_lng)
    if ab_km < 0.05:
        hits = query_radius(city, start_lat, start_lng, corridor_width_km, only_open=only_open)
        return [{**h, "detour_km": h["distance_km"], "route_progress_pct": 100.0} for h in hits]

    mid_lat = 0.5 * (start_lat + end_lat)
    mid_lng = 0.5 * (start_lng + end_lng)
    bound_rad = (0.5 * ab_km + corridor_width_km + 0.5) / EARTH_RADIUS_KM
    superset_indices = data.tree.query_radius(np.radians([[mid_lat, mid_lng]]), r=bound_rad, return_distance=False)[0]

    phi_a, lam_a = math.radians(start_lat), math.radians(start_lng)
    phi_b, lam_b = math.radians(end_lat), math.radians(end_lng)
    cos_m = math.cos(math.radians(mid_lat))
    ux = EARTH_RADIUS_KM * (lam_b - lam_a) * cos_m
    uy = EARTH_RADIUS_KM * (phi_b - phi_a)
    u_len2 = ux * ux + uy * uy

    out: list[dict[str, Any]] = []
    for idx in superset_indices:
        store = data.stores[int(idx)]
        if only_open and not store["is_open"]:
            continue
        p_lat, p_lng = float(store["lat"]), float(store["lng"])
        phi_p, lam_p = math.radians(p_lat), math.radians(p_lng)
        px = EARTH_RADIUS_KM * (lam_p - lam_a) * cos_m
        py = EARTH_RADIUS_KM * (phi_p - phi_a)
        t = ((px * ux) + (py * uy)) / max(u_len2, 1e-12)

        if t < 0.0:
            detour_km = ml_location.haversine_km(p_lat, p_lng, start_lat, start_lng)
            progress = 0.0
        elif t > 1.0:
            detour_km = ml_location.haversine_km(p_lat, p_lng, end_lat, end_lng)
            progress = 100.0
        else:
            proj_lat = start_lat + t * (end_lat - start_lat)
            proj_lng = start_lng + t * (end_lng - start_lng)
            detour_km = ml_location.haversine_km(p_lat, p_lng, proj_lat, proj_lng)
            progress = round(t * 100.0, 1)

        if detour_km <= corridor_width_km + 1e-6:
            out.append(
                {
                    **store,
                    "brand_root": data.store_brand_root.get(store["id"], extract_brand_root(store["name"])),
                    "detour_km": round(detour_km, 2),
                    "route_progress_pct": progress,
                }
            )
    out.sort(key=lambda r: (r["detour_km"], -float(r["rating"]), r["id"]))
    return out


# ---------------------------------------------------------------------------
# Layer 2 — City-Locked OSM Geocoder & Saved Spot Resolution
# ---------------------------------------------------------------------------

def _spot_row_to_dict(row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "user_id": row["user_id"],
        "nickname": row["nickname"],
        "nickname_norm": row["nickname_norm"],
        "city": row["city"],
        "address": row["address"] or "",
        "lat": float(row["lat"]),
        "lng": float(row["lng"]),
        "created_at": row["created_at"],
    }


def resolve_saved_spot_sync(
    conn,
    uid: str,
    active_city: str,
    query: str,
    min_score: float = 0.78,
) -> dict[str, Any] | None:
    """Resolve user's saved informal spot nickname in active_city with 0 external OSM calls."""
    from .entity_repair import resolve_reference
    from .migrations import saved_recipients
    qn = _norm_ascii(query) or "".join(c for c in query.casefold() if c.isalnum())
    if not uid or not qn:
        return None
    rows = conn.execute(
        select(saved_spot_nicknames).where(
            saved_spot_nicknames.c.user_id == uid,
            saved_spot_nicknames.c.city == active_city,
        )
    ).mappings().all()
    recipients = conn.execute(select(saved_recipients).where(
        saved_recipients.c.user_id==uid,saved_recipients.c.city==active_city)).mappings().all()
    match = resolve_reference(query,[*rows,*recipients])
    if match and match.get("lat") is not None:
        return {"lat":match["lat"],"lng":match["lng"],"city":active_city,
                "label":match.get("nickname") or match["recipient_name"],
                "relation":"saved_spot","source":"saved_spot","score":1.0}
    for row in rows:
        if row["nickname_norm"] == qn:
            return {
                **_spot_row_to_dict(row),
                "label": row["nickname"],
                "relation": "saved_spot",
                "source": "saved_spot",
                "score": 1.0,
            }
    scored = score_candidates(
        qn,
        [{**_spot_row_to_dict(r), "label": r["nickname"]} for r in rows],
        label_key="label",
        limit=1,
        min_score=min_score,
    )
    if scored:
        hit = scored[0]
        return {**hit, "relation": "saved_spot", "source": "saved_spot"}
    return None


def _read_geo_locality_cache(conn, active_city: str, query_norm: str) -> dict[str, Any] | None:
    key = f"{active_city.casefold()}:{query_norm}"
    row = conn.execute(
        select(geo_locality_cache).where(geo_locality_cache.c.cache_key == key)
    ).mappings().first()
    if not row or row["lat"] is None or row["lng"] is None:
        return None
    return {
        "query": query_norm,
        "city": row["city"],
        "label": row["short_label"] or row["display_name"] or query_norm,
        "display_name": row["display_name"] or row["short_label"] or query_norm,
        "lat": float(row["lat"]),
        "lng": float(row["lng"]),
        "place_type": row["place_type"] or "locality",
        "relation": "in_city_landmark" if row["place_type"] == "landmark" else "in_city_locality",
        "source": row["source"] or "cache",
    }


def _write_geo_locality_cache(conn, active_city: str, query_norm: str, item: dict[str, Any]) -> None:
    key = f"{active_city.casefold()}:{query_norm}"
    now_iso = datetime.now(timezone.utc).isoformat()
    vals = dict(
        city=active_city,
        query_norm=query_norm,
        display_name=str(item.get("display_name") or item.get("label") or query_norm)[:240],
        short_label=str(item.get("label") or query_norm)[:120],
        lat=float(item["lat"]),
        lng=float(item["lng"]),
        bbox_json=json.dumps(item.get("bbox") or {}),
        place_type=str(item.get("place_type") or "locality")[:40],
        source=str(item.get("source") or "osm")[:40],
        updated_at=now_iso,
    )
    exists = conn.execute(
        select(geo_locality_cache.c.cache_key).where(geo_locality_cache.c.cache_key == key)
    ).first()
    if exists:
        conn.execute(geo_locality_cache.update().where(geo_locality_cache.c.cache_key == key).values(**vals))
    else:
        conn.execute(geo_locality_cache.insert().values(cache_key=key, **vals))


def _in_city_bbox(lat: float, lng: float, active_city: str, bbox: dict[str, float]) -> bool:
    in_box = bbox["min_lat"] <= lat <= bbox["max_lat"] and bbox["min_lng"] <= lng <= bbox["max_lng"]
    if not in_box:
        return False
    svc = ml_location.resolve_city_from_coordinates(lat, lng)
    return svc["serviceable"] and svc["canonical_city"] == active_city


def _classify_osm_place_type(props: dict[str, Any], is_landmark_hint: bool) -> str:
    if is_landmark_hint:
        return "landmark"
    osm_key = str(props.get("osm_key") or props.get("category") or "").casefold()
    osm_val = str(props.get("osm_value") or props.get("type") or "").casefold()
    if osm_key in _OSM_POI_KEYS or osm_val in {"station", "mall", "police", "college", "hospital", "university"}:
        return "landmark"
    return "locality"


async def _osm_city_bounded_lookup(
    query: str,
    active_city: str,
    bbox: dict[str, float],
    is_landmark_hint: bool,
) -> dict[str, Any] | None:
    headers = {"User-Agent": ml_location.GEO_USER_AGENT, "Accept": "application/json"}
    bbox_str = f"{bbox['min_lng']:.5f},{bbox['min_lat']:.5f},{bbox['max_lng']:.5f},{bbox['max_lat']:.5f}"
    viewbox = f"{bbox['min_lng']:.5f},{bbox['max_lat']:.5f},{bbox['max_lng']:.5f},{bbox['min_lat']:.5f}"

    async with httpx.AsyncClient(timeout=3.0, trust_env=False) as http:
        try:
            r = await http.get(
                ml_location.PHOTON_URL,
                params={
                    "q": f"{query}, {active_city}",
                    "lat": round(bbox["centroid_lat"], 5),
                    "lon": round(bbox["centroid_lng"], 5),
                    "bbox": bbox_str,
                    "limit": 5,
                },
                headers=headers,
                timeout=3.0,
            )
            if r.status_code == 200:
                landmark_fallback = None
                for feat in (r.json() or {}).get("features") or []:
                    coords = (feat.get("geometry") or {}).get("coordinates") or []
                    if len(coords) < 2:
                        continue
                    lng, lat = float(coords[0]), float(coords[1])
                    if not _in_city_bbox(lat, lng, active_city, bbox):
                        continue
                    props = feat.get("properties") or {}
                    ptype = _classify_osm_place_type(props, is_landmark_hint)
                    label = str(props.get("name") or props.get("district") or props.get("locality") or query).strip()
                    hit = {
                        "label": label,
                        "display_name": ", ".join(
                            str(x) for x in (props.get("name"), props.get("street"), props.get("city")) if x
                        ) or label,
                        "lat": round(lat, 6),
                        "lng": round(lng, 6),
                        "bbox": bbox,
                        "place_type": ptype,
                        "relation": "in_city_landmark" if ptype == "landmark" else "in_city_locality",
                        "source": "photon",
                    }
                    if not is_landmark_hint and ptype == "landmark":
                        landmark_fallback = landmark_fallback or hit
                        continue
                    return hit
                if landmark_fallback:
                    return landmark_fallback
        except Exception:
            pass

        try:
            await run_in_threadpool(ml_location._throttle_nominatim)
            r = await http.get(
                ml_location.NOMINATIM_SEARCH_URL,
                params={
                    "q": f"{query}, {active_city}, India",
                    "format": "jsonv2",
                    "limit": 5,
                    "countrycodes": "in",
                    "viewbox": viewbox,
                    "bounded": 1,
                    "addressdetails": 1,
                },
                headers=headers,
                timeout=3.0,
            )
            if r.status_code == 200:
                landmark_fallback = None
                for item in r.json() or []:
                    if "lat" not in item or "lon" not in item:
                        continue
                    lat, lng = float(item["lat"]), float(item["lon"])
                    if not _in_city_bbox(lat, lng, active_city, bbox):
                        continue
                    ptype = _classify_osm_place_type(item, is_landmark_hint)
                    disp = str(item.get("display_name") or query)
                    short = str(item.get("name") or disp.split(",")[0]).strip() or query
                    hit = {
                        "label": short,
                        "display_name": disp,
                        "lat": round(lat, 6),
                        "lng": round(lng, 6),
                        "bbox": bbox,
                        "place_type": ptype,
                        "relation": "in_city_landmark" if ptype == "landmark" else "in_city_locality",
                        "source": "nominatim",
                    }
                    if not is_landmark_hint and ptype == "landmark":
                        landmark_fallback = landmark_fallback or hit
                        continue
                    return hit
                if landmark_fallback:
                    return landmark_fallback
        except Exception:
            pass
    return None


def _is_canonical_city_query(query: str) -> dict[str, Any] | None:
    """Check only seed city names & offline city-level phonetic matches (never locality queries)."""
    res = ml_location.resolve_city_name_sync(query)
    if res.get("canonical_city") and res.get("source") in ("seed", "sklearn_phonetic"):
        return res
    return None


async def resolve_locality_in_city(
    query: str,
    active_city: str,
    *,
    uid: str | None = None,
    is_landmark_hint: bool = False,
    allow_cross_city_fallback: bool = True,
) -> dict[str, Any]:
    """Resolve saved spots, seeded city relations, SQL geo cache, or city-locked OSM bounded to active_city."""
    raw = " ".join(query.strip().split())
    qn = _norm_ascii(raw) or "".join(c for c in raw.casefold() if c.isalnum())
    if not qn:
        return {"query": query, "relation": "unresolved", "city": active_city, "source": "none"}

    # 1. Owner-scoped saved spot nicknames (0 external OSM calls)
    if uid:
        with engine.connect() as conn:
            spot_hit = resolve_saved_spot_sync(conn, uid, active_city, raw)
            if spot_hit:
                return {**spot_hit, "city": active_city}

    # 2. Exact / offline phonetic seeded-city check
    city_hit = _is_canonical_city_query(raw)
    if city_hit:
        canon = city_hit["canonical_city"]
        if canon == active_city:
            return {
                "query": raw,
                "label": canon,
                "canonical_city": canon,
                "city": active_city,
                "lat": city_hit["lat"],
                "lng": city_hit["lng"],
                "relation": "same_city",
                "source": city_hit["source"],
            }
        return {
            "query": raw,
            "label": canon,
            "canonical_city": canon,
            "city": canon,
            "lat": city_hit["lat"],
            "lng": city_hit["lng"],
            "relation": "other_city",
            "source": city_hit["source"],
        }

    # 3. Cached city-locked locality hit in SQL
    t_loc = time.perf_counter()
    with engine.connect() as conn:
        cached = _read_geo_locality_cache(conn, active_city, qn)
    if cached:
        if is_landmark_hint:
            cached["relation"] = "in_city_landmark"
        from . import ops
        ops.record_event(
            event_type="geo_locality",
            user_id=uid,
            route="geo_cache",
            latency_ms=(time.perf_counter() - t_loc) * 1000.0,
            cache_hit=True,
            meta={"city": active_city},
        )
        return cached

    # 4. City-locked OSM Photon / Nominatim search
    bboxes = get_city_bboxes()
    bbox = bboxes.get(active_city)
    if bbox:
        hit = await _osm_city_bounded_lookup(raw, active_city, bbox, is_landmark_hint)
        if hit:
            with transaction() as db:
                _write_geo_locality_cache(db, active_city, qn, hit)
            from . import ops
            ops.record_event(
                event_type="geo_locality",
                user_id=uid,
                route=str(hit.get("source") or "osm"),
                latency_ms=(time.perf_counter() - t_loc) * 1000.0,
                cache_hit=False,
                meta={"city": active_city},
            )
            return {**hit, "query": raw, "city": active_city}

    # 5. Only if city-locked search failed, check whether token names another city outside active_city
    if allow_cross_city_fallback and not is_landmark_hint:
        other = await ml_location.resolve_city_name_async(raw)
        canon = other.get("canonical_city")
        if canon and canon != active_city:
            return {
                "query": raw,
                "label": canon,
                "canonical_city": canon,
                "city": canon,
                "lat": other.get("lat"),
                "lng": other.get("lng"),
                "relation": "other_city",
                "source": other.get("source", "osm"),
            }
        if other.get("relation") == "unsupported" and other.get("source") != "none":
            return {
                "query": raw,
                "label": raw,
                "canonical_city": None,
                "city": None,
                "lat": other.get("lat"),
                "lng": other.get("lng"),
                "relation": "unsupported",
                "source": other.get("source", "osm"),
            }

    return {"query": raw, "label": raw, "relation": "unresolved", "city": active_city, "source": "none"}


def format_coord_fallback(city: str, lat: float, lng: float) -> str:
    center = ml_location.get_city_centroids().get(city)
    if not center:
        return city
    dx = (lng - center["centroid_lng"]) * math.cos(math.radians(lat))
    dy = lat - center["centroid_lat"]
    bearing = round(math.atan2(dx,dy)*4/math.pi) % 8
    zone = ("North","North-east","East","South-east","South","South-west","West","North-west")[bearing]
    return f"{zone} {city} · {math.hypot(dx,dy)*111:.1f} km from centre"


async def get_restaurant_locality_labels(
    stores: list[dict[str, Any]],
    *,
    allow_network: bool = True,
    max_uncached: int = 2,
) -> dict[str, str]:
    """Lazily read or reverse-geocode restaurant locality labels without blocking startup."""
    global _OSM_OFFLINE_UNTIL
    if not stores:
        return {}
    ids = [s["id"] for s in stores]
    with engine.connect() as conn:
        cached = {
            r["restaurant_id"]: r["locality_label"]
            for r in conn.execute(
                select(restaurant_geo_cache).where(restaurant_geo_cache.c.restaurant_id.in_(ids))
            ).mappings()
            if r["locality_label"]
        }

    labels: dict[str, str] = {}
    uncached: list[dict[str, Any]] = []
    for s in stores:
        if s["id"] in cached:
            labels[s["id"]] = cached[s["id"]]
        elif s.get("address"):
            labels[s["id"]] = str(s["address"]).split(",")[-2 if "," in s["address"] else 0].strip() or s["city"]
        else:
            uncached.append(s)
            labels[s["id"]] = format_coord_fallback(s["city"], float(s["lat"]), float(s["lng"]))

    if not allow_network or not uncached or time.monotonic() < _OSM_OFFLINE_UNTIL:
        return labels

    headers = {"User-Agent": ml_location.GEO_USER_AGENT, "Accept": "application/json"}
    now_iso = datetime.now(timezone.utc).isoformat()
    resolved_rows: list[tuple[str, str, str]] = []
    async with httpx.AsyncClient(timeout=1.2, trust_env=False) as http:
        for s in uncached[:max_uncached]:
            try:
                r = await http.get(
                    "https://photon.komoot.io/reverse",
                    params={"lat": s["lat"], "lon": s["lng"]},
                    headers=headers,
                    timeout=1.2,
                )
                if r.status_code == 200:
                    feats = (r.json() or {}).get("features") or []
                    if feats:
                        props = feats[0].get("properties") or {}
                        sub = str(props.get("district") or props.get("locality") or props.get("suburb") or props.get("name") or "").strip()
                        if sub and sub.casefold() != s["city"].casefold():
                            labels[s["id"]] = sub
                            resolved_rows.append((s["id"], sub, sub))
            except Exception:
                _OSM_OFFLINE_UNTIL = time.monotonic() + 30.0
                break

    if resolved_rows:
        with transaction() as db:
            for rid, loc_lbl, sub in resolved_rows:
                exists = db.execute(
                    select(restaurant_geo_cache.c.restaurant_id).where(restaurant_geo_cache.c.restaurant_id == rid)
                ).first()
                if exists:
                    db.execute(
                        restaurant_geo_cache.update()
                        .where(restaurant_geo_cache.c.restaurant_id == rid)
                        .values(locality_label=loc_lbl, sub_area=sub, updated_at=now_iso)
                    )
                else:
                    db.execute(
                        restaurant_geo_cache.insert().values(
                            restaurant_id=rid, locality_label=loc_lbl, sub_area=sub, updated_at=now_iso
                        )
                    )
    return labels


# ---------------------------------------------------------------------------
# Layer 4 — Algorithmic Brand Matching & Deadline-Aware Joint Branch Scoring
# ---------------------------------------------------------------------------

def _strip_spatial_clauses(text: str) -> str:
    cleaned = re.sub(
        r"\b(?:only\s+)?(?:within|inside|near|close\s+to|beside|next\s+to|opposite|around|in|at|from)\s+[^,.;!?]+",
        " ",
        text,
        flags=re.I,
    )
    cleaned = re.sub(r"[^,.;!?]+\bke\s+(?:andar|paas|aas\s*paas|aaspaas|nazdeek|kareeb)\b", " ", cleaned, flags=re.I)
    return " ".join(cleaned.split())


def strip_corridor_clauses(text: str, start_query: str | None = None, end_query: str | None = None) -> str:
    """Remove route/commute scaffolding and endpoints before extracting food/dish keywords."""
    cleaned = re.sub(
        r"\b(?:on\s+my\s+way(?:\s+home|\s+back)?|along\s+the\s+way(?:\s+home|\s+back)?|en\s*route(?:\s+home)?|"
        r"ghar\s+jaate\s+hue|ghar\s+ke\s+raste|raste\s+mein)\b",
        " ",
        text,
        flags=re.I,
    )
    for q in (start_query, end_query):
        if q:
            cleaned = re.sub(rf"\b(?:from|to|between|and|se)\s+{re.escape(q)}\b", " ", cleaned, flags=re.I)
            cleaned = re.sub(rf"(?<!\w){re.escape(q)}(?!\w)", " ", cleaned, flags=re.I)
    return " ".join(cleaned.split())


def extract_spatial_intent(text: str) -> dict[str, Any]:
    """Extract English/Hinglish corridor, area-fence, landmark, or shop+locality intent grammatically."""
    raw = " ".join(text.strip().split())
    if not raw:
        return {"mode": None}

    def clean_place(frag: str) -> str:
        s = frag.strip(" .,!?\"'")
        m = _FOOD_CONSTRAINT_BOUNDARY.search(s)
        if m and m.start() > 0:
            s = s[: m.start()].strip(" .,!?")
        toks = [t for t in s.split() if t.casefold() not in _GRAMMAR_STOP]
        return " ".join(toks[:5]).strip()

    # 1. Corridor ("on my way home from X", "between X and Y", "X se Y raste mein")
    m_bet = re.search(r"\bbetween\s+(.+?)\s+and\s+(.+?)(?:[,.!?]|$)", raw, re.I)
    if m_bet:
        s_place = clean_place(m_bet.group(1))
        e_place = clean_place(m_bet.group(2))
        if s_place:
            return {"mode": "corridor", "start_query": s_place, "end_query": e_place or None, "corridor_width_km": DEFAULT_CORRIDOR_WIDTH_KM}

    m_way = re.search(
        r"\b(?:on\s+my\s+way|along\s+the\s+way|en\s*route)(?:\s+(?:home|back|to\s+([a-z0-9\s]{2,40})))?(?:.*?\bfrom\s+([^,.;!?]+))?",
        raw,
        re.I,
    )
    if m_way or re.search(r"\b(?:raste\s+mein|ghar\s+jaate\s+hue|ghar\s+ke\s+raste)\b", raw, re.I):
        m_from = re.search(r"\bfrom\s+([^,.;!?]+?)(?:\s+to\s+([^,.;!?]+))?(?:[,.!?]|$)", raw, re.I)
        m_hi_from = re.search(r"([a-z0-9\s]{3,40}?)\s+se\s+(?:ghar|([a-z0-9\s]{2,35}))\s*(?:ke\s+)?raste", raw, re.I)
        start_q = None
        end_q = None
        if m_from:
            start_q = clean_place(m_from.group(1))
            if m_from.group(2):
                eq = clean_place(m_from.group(2))
                if eq and eq.casefold() not in {"home", "ghar"}:
                    end_q = eq
        elif m_hi_from:
            start_q = clean_place(m_hi_from.group(1))
            if m_hi_from.group(2):
                eq = clean_place(m_hi_from.group(2))
                if eq and eq.casefold() not in {"home", "ghar"}:
                    end_q = eq
        if start_q:
            return {"mode": "corridor", "start_query": start_q, "end_query": end_q, "corridor_width_km": DEFAULT_CORRIDOR_WIDTH_KM}

    # 2. Hinglish area fence: "<place> ke andar" / "sirf <place> mein"
    m_andar = re.search(r"([^,.;!?]+?)\s+k[e]?\s+andar\b", raw, re.I)
    if m_andar:
        cand = clean_place(m_andar.group(1))
        # Avoid capturing numbers like "400 ke andar" (budget)
        if cand and not re.fullmatch(r"\d+(?:\s*(?:rs|inr|rupees?|rupaye?))?", cand, re.I):
            residual = (raw[: m_andar.start()] + " " + raw[m_andar.end() :]).strip()
            return {"mode": "area_fence", "place_query": cand, "residual_text": residual, "radius_km": DEFAULT_AREA_FENCE_KM}

    # 3. Hinglish landmark: "<place> ke paas / nazdeek / kareeb / aas paas"
    m_paas = re.search(r"([^,.;!?]+?)\s+k[e]?\s+(?:paas|aas\s*[-]?\s*paas|aaspaas|nazdeek|kareeb)\b", raw, re.I)
    if m_paas:
        cand = clean_place(m_paas.group(1))
        if cand:
            residual = (raw[: m_paas.start()] + " " + raw[m_paas.end() :]).strip()
            return {"mode": "landmark", "place_query": cand, "residual_text": residual, "radius_km": DEFAULT_LANDMARK_KM}

    # 4. English area fence: "only within X", "within X", "inside X", "only in X", "in X only"
    m_within = re.search(r"\b(?:only\s+)?(?:within|inside)\s+([^,.;!?]+)", raw, re.I)
    if m_within:
        frag = m_within.group(1)
        if not re.match(r"^\d+\s*(?:mins?|minutes?|hrs?|hours?)\b", frag.strip(), re.I):
            cand = clean_place(frag)
            if cand:
                residual = (raw[: m_within.start()] + " " + raw[m_within.end() :]).strip()
                return {"mode": "area_fence", "place_query": cand, "residual_text": residual, "radius_km": DEFAULT_AREA_FENCE_KM}

    m_only_in = re.search(r"\bonly\s+in\s+([^,.;!?]+)|\bin\s+([^,.;!?]+?)\s+only\b|\bsirf\s+([^,.;!?]+?)\s+(?:mein|mai|me)\b", raw, re.I)
    if m_only_in:
        frag = m_only_in.group(1) or m_only_in.group(2) or m_only_in.group(3) or ""
        cand = clean_place(frag)
        if cand:
            residual = (raw[: m_only_in.start()] + " " + raw[m_only_in.end() :]).strip()
            return {"mode": "area_fence", "place_query": cand, "residual_text": residual, "radius_km": DEFAULT_AREA_FENCE_KM}

    # 5. English landmark: "near / close to / beside / next to / opposite / around X"
    m_near = re.search(r"\b(?:near|close\s+to|beside|next\s+to|opposite|around)\s+([^,.;!?]+)", raw, re.I)
    if m_near:
        cand = clean_place(m_near.group(1))
        if cand:
            residual = (raw[: m_near.start()] + " " + raw[m_near.end() :]).strip()
            return {"mode": "landmark", "place_query": cand, "residual_text": residual, "radius_km": DEFAULT_LANDMARK_KM}

    # 6. General "<shop/food> in/at <place>" or "<place> mein <shop/food>"
    m_in = re.search(r"\b(?:in|at)\s+([a-z0-9][a-z0-9\s]{2,40}?)(?=\s+(?:with|without|under|below|no|i|im|i'm|my|we|have|but|par|aur|for|by|allerg\w*)\b|[,.!?]|$)", raw, re.I)
    if m_in:
        frag = m_in.group(1) or ""
        cand = clean_place(frag)
        if cand:
            residual = (raw[: m_in.start()] + " " + raw[m_in.end() :]).strip()
            return {"mode": "locality_or_city", "place_query": cand, "residual_text": residual, "radius_km": DEFAULT_AREA_FENCE_KM}

    m_mein = re.search(r"([a-z0-9][a-z0-9\s]{2,35}?)\s+(?:mein|mai|me)\b", raw, re.I)
    if m_mein:
        raw_before_mein = m_mein.group(1)
        if not re.search(r"(?:\b\d+|rs|inr|rupees?|rupaye?|bucks?|mins?|minutes?)\s*$", raw_before_mein, re.I):
            cand = clean_place(raw_before_mein)
            if cand:
                residual = (raw[: m_mein.start()] + " " + raw[m_mein.end() :]).strip()
                return {"mode": "locality_or_city", "place_query": cand, "residual_text": residual, "radius_km": DEFAULT_AREA_FENCE_KM}

    return {"mode": None, "residual_text": raw}


def extract_shop_query_candidate(text: str, city: str) -> tuple[str | None, bool]:
    """Extract an explicit shop/brand phrase & whether user used explicit restaurant phrasing."""
    from .intent import ALLERGENS, pattern as intent_pattern
    cities = ensure_spatial_index()
    data = cities.get(city)
    if not data:
        return None, False

    raw = " ".join(text.strip().split())
    explicit_cue = False
    shop_frag = ""

    def _is_non_shop_term(frag: str) -> bool:
        low = _norm_ascii(frag)
        if not low or low == city.casefold():
            return True
        if low in data.cuisine_tokens or low in data.dish_tokens:
            return True
        if any(re.search(intent_pattern(rx), low) for rx in ALLERGENS.values()):
            return True
        toks = set(low.split())
        if toks <= (data.dish_tokens | data.cuisine_tokens | _GRAMMAR_STOP):
            return True
        return False

    for rx in (
        r"\b(?:from|at)\s+([a-z0-9][a-z0-9\s&'-]{2,42}?)(?=\s+(?:in|at|near|within|inside|under|below|with|without|by|for|on|to)\b|$)",
        r"([a-z0-9][a-z0-9\s&'-]{2,42}?)\s+se\b(?!\s+(?:allergy|allergies|intoleran\w*|problem|issue|parhez)\b)",
        r"\b(?:restaurant|outlet|branch|kitchen|shop|hotel)\s+(?:called|named)?\s*([a-z0-9][a-z0-9\s&'-]{2,42}?)(?=\s+(?:in|at|near|within|by|for)\b|$)",
    ):
        m = re.search(rx, raw, re.I)
        if m:
            cand = " ".join(w for w in m.group(1).split() if w.casefold() not in _GRAMMAR_STOP)
            if cand and not _is_non_shop_term(cand):
                shop_frag = cand
                explicit_cue = True
                break

    # Also check direct brand-group / restaurant-name match inside residual text without explicit "from"
    norm_raw = _norm_ascii(raw)
    if not shop_frag:
        # Try longest matching brand root or exact store name substring inside text
        for root in sorted(data.brand_groups, key=len, reverse=True):
            if len(root) >= 4 and re.search(rf"(?<!\w){re.escape(root)}(?!\w)", norm_raw):
                toks = set(root.split())
                if not (toks <= (data.dish_tokens | data.cuisine_tokens)) or len(root.split()) >= 2:
                    shop_frag = root
                    break
    if not shop_frag:
        # Check non-dish, non-grammar multi-char tokens against brand roots / store names via Layer 1
        words_clean = [
            w for w in norm_raw.split()
            if len(w) >= 4 and w not in _GRAMMAR_STOP and w not in data.dish_tokens and w not in data.cuisine_tokens and not w.isdigit()
            and not any(re.search(intent_pattern(arx), w) for arx in ALLERGENS.values())
        ]
        if words_clean:
            phrase = " ".join(words_clean[:3])
            if phrase and phrase != city.casefold():
                shop_frag = phrase

    return (shop_frag or None), explicit_cue


def match_brand_or_shop(
    city: str,
    shop_query: str,
    *,
    only_open: bool = True,
    min_score: float = 0.72,
) -> dict[str, Any]:
    """Match a shop/brand query dynamically against active city restaurants & brand groups."""
    cities = ensure_spatial_index()
    data = cities.get(city)
    qn = _norm_ascii(shop_query)
    if not data or not qn:
        return {"match_kind": "none", "brand_root": None, "stores": [], "score": 0.0}

    pool = [s for s in data.stores if not only_open or s["is_open"]]
    if not pool:
        return {"match_kind": "none", "brand_root": None, "stores": [], "score": 0.0}

    # 1. Exact full store name match (e.g. "Dosa Junction 97", "Chaat Hub 1")
    for s in pool:
        if _norm_ascii(s["name"]) == qn:
            return {
                "match_kind": "exact_outlet",
                "brand_root": data.store_brand_root[s["id"]],
                "stores": [s],
                "score": 1.0,
            }

    # 2. Exact brand root match (e.g. "Dosa Junction" -> [R007, R097])
    for root, members in data.brand_groups.items():
        open_members = [m for m in members if not only_open or m["is_open"]]
        if open_members and root == qn:
            return {
                "match_kind": "multi_branch" if len(open_members) > 1 else "exact_outlet",
                "brand_root": root,
                "stores": open_members,
                "score": 1.0,
            }

    # 3. Fuzzy / phonetic Layer 1 match against normalized brand roots (avoid matching pure dish names)
    q_toks = set(qn.split())
    if q_toks <= data.dish_tokens and len(q_toks) <= 2:
        # Pure dish query (like "masala dosa") without exact brand match -> not a shop
        return {"match_kind": "none", "brand_root": None, "stores": [], "score": 0.0}

    root_cands = [
        {"root": root, "label": root, "stores": [m for m in members if not only_open or m["is_open"]]}
        for root, members in data.brand_groups.items()
        if any(not only_open or m["is_open"] for m in members)
    ]
    hits = score_candidates(qn, root_cands, label_key="label", limit=3, min_score=min_score)
    if hits:
        top = hits[0]
        # Guard: if query ends with an explicit branch number that doesn't match any open store, don't cross-match wrong number
        q_nums = re.findall(r"\b\d+\b", qn)
        if q_nums:
            num_filtered = [m for m in top["stores"] if all(n in _norm_ascii(m["name"]).split() for n in q_nums)]
            if not num_filtered:
                return {"match_kind": "none", "brand_root": None, "stores": [], "score": 0.0}
            return {
                "match_kind": "exact_outlet" if len(num_filtered) == 1 else "multi_branch",
                "brand_root": top["root"],
                "stores": num_filtered,
                "score": top["score"],
            }
        return {
            "match_kind": "multi_branch" if len(top["stores"]) > 1 else "exact_outlet",
            "brand_root": top["root"],
            "stores": top["stores"],
            "score": top["score"],
        }

    return {"match_kind": "none", "brand_root": None, "stores": [], "score": 0.0}


def score_and_badge_outlets(
    stores: list[dict[str, Any]],
    pin_lat: float,
    pin_lng: float,
    menus_by_rid: dict[str, Any],
    locality_labels: dict[str, str],
    deadline_min: float | None = None,
    target_terms: set[str] | None = None,
) -> dict[str, Any]:
    """Compute real Haversine distance, ETA, badges (Closest, Best Rated, Fastest ETA, Deadline Pick)."""
    rows: list[dict[str, Any]] = []
    for s in stores:
        menu = menus_by_rid.get(s["id"])
        eligible_dishes = list(menu.dishes) if menu else []
        if target_terms and eligible_dishes:
            term_dishes = [
                d for d in eligible_dishes
                if target_terms <= set(_norm_ascii(d.name).split())
            ]
            use_dishes = term_dishes or eligible_dishes
        else:
            use_dishes = eligible_dishes

        dist_km = ml_location.haversine_km(pin_lat, pin_lng, float(s["lat"]), float(s["lng"]))
        travel_min = catalogue_travel(s, (pin_lat, pin_lng))
        if not use_dishes:
            rows.append(
                {
                    "restaurant_id": s["id"],
                    "name": s["name"],
                    "cuisine": s["cuisine"],
                    "locality_label": locality_labels.get(s["id"]) or format_coord_fallback(s["city"], float(s["lat"]), float(s["lng"])),
                    "distance_km": round(dist_km, 2),
                    "travel_min": travel_min,
                    "min_prep_min": None,
                    "eta_min": 999,
                    "rating": float(s["rating"]),
                    "eligible_dish_count": 0,
                    "fits_deadline": False,
                    "deadline_shortfall_min": int(round(deadline_min)) if deadline_min is not None else 0,
                    "slack_min": None,
                    "joint_score": -1.0,
                    "badges": [],
                    "recommended_reason": None,
                }
            )
            continue

        min_prep = min(int(d.prep_minutes) for d in use_dishes)
        eta_min = min_prep + travel_min
        fits = True if deadline_min is None else (eta_min <= deadline_min + 1e-3)
        shortfall = 0 if (deadline_min is None or fits) else max(1, math.ceil(eta_min - deadline_min - 1e-3))
        slack = None if deadline_min is None else round(deadline_min - eta_min, 1)

        joint_score = (
            0.30 * max(0.0, 1.0 - dist_km / 15.0)
            + 0.30 * (float(s["rating"]) / 5.0)
            + 0.40 * max(0.0, 1.0 - eta_min / 60.0)
            + (0.50 if (deadline_min is not None and fits) else 0.0)
        )
        rows.append(
            {
                "restaurant_id": s["id"],
                "name": s["name"],
                "cuisine": s["cuisine"],
                "locality_label": locality_labels.get(s["id"]) or format_coord_fallback(s["city"], float(s["lat"]), float(s["lng"])),
                "distance_km": round(dist_km, 2),
                "travel_min": travel_min,
                "min_prep_min": min_prep,
                "eta_min": eta_min,
                "rating": float(s["rating"]),
                "eligible_dish_count": len(eligible_dishes),
                "fits_deadline": fits,
                "deadline_shortfall_min": shortfall,
                "slack_min": slack,
                "joint_score": round(joint_score, 4),
                "badges": [],
                "recommended_reason": None,
            }
        )

    if not rows:
        return {"outlets": [], "all_miss_deadline": False, "shortfall_min": None}

    closest = min(rows, key=lambda r: (r["distance_km"], -r["rating"], r["restaurant_id"]))
    best_rated = max(rows, key=lambda r: (r["rating"], -r["distance_km"], -ord(r["restaurant_id"][-1])))
    fastest = min(rows, key=lambda r: (r["eta_min"], r["distance_km"], -r["rating"], r["restaurant_id"]))

    closest["badges"].append("Closest")
    best_rated["badges"].append("Best Rated")
    fastest["badges"].append("Fastest ETA")

    all_miss = False
    shortfall_min = None
    if deadline_min is not None:
        fitting = [r for r in rows if r["fits_deadline"]]
        if fitting:
            pick = max(fitting, key=lambda r: (r["joint_score"], -r["eta_min"], r["rating"]))
            pick["badges"].append("Deadline Pick")
            if pick["restaurant_id"] != closest["restaurant_id"] and not closest["fits_deadline"]:
                pick["recommended_reason"] = (
                    f"Faster kitchen ({pick['min_prep_min']} min prep vs {closest['min_prep_min']} min at {closest['name']}) — "
                    f"arrives in {pick['eta_min']} min, meeting your {int(round(deadline_min))} min deadline "
                    f"while Closest misses by {closest['deadline_shortfall_min']} min."
                )
            else:
                pick["recommended_reason"] = (
                    f"Arrives in {pick['eta_min']} min ({pick['min_prep_min']} min prep + {pick['travel_min']} min travel), "
                    f"with {max(0, int(round(deadline_min - pick['eta_min'])))} min buffer before deadline."
                )
        else:
            all_miss = True
            shortfall_min = fastest["deadline_shortfall_min"]

    rows.sort(key=lambda r: (-int("Deadline Pick" in r["badges"]), -r["joint_score"], r["eta_min"], r["distance_km"]))
    return {"outlets": rows, "all_miss_deadline": all_miss, "shortfall_min": shortfall_min}


# ---------------------------------------------------------------------------
# User Geo Session Persistence (area_fence, selected_outlet, voice_retry_count)
# ---------------------------------------------------------------------------

def load_geo_session(conn, uid: str) -> dict[str, Any]:
    row = conn.execute(select(user_geo_session).where(user_geo_session.c.user_id == uid)).mappings().first()
    if not row:
        return {"area_fence": None, "selected_outlet": None, "voice_retry_count": 0}
    return {
        "area_fence": dict(row["area_fence"]) if isinstance(row["area_fence"], dict) else None,
        "selected_outlet": dict(row["selected_outlet"]) if isinstance(row["selected_outlet"], dict) else None,
        "voice_retry_count": int(row["voice_retry_count"] or 0),
    }


def save_geo_session(
    conn,
    uid: str,
    *,
    area_fence: Any = ...,
    selected_outlet: Any = ...,
    voice_retry_count: int | None = None,
) -> dict[str, Any]:
    current = load_geo_session(conn, uid)
    next_fence = current["area_fence"] if area_fence is ... else area_fence
    next_outlet = current["selected_outlet"] if selected_outlet is ... else selected_outlet
    next_retry = current["voice_retry_count"] if voice_retry_count is None else int(voice_retry_count)
    now_iso = datetime.now(timezone.utc).isoformat()
    exists = conn.execute(
        select(user_geo_session.c.user_id).where(user_geo_session.c.user_id == uid)
    ).first()
    vals = dict(
        area_fence=next_fence,
        selected_outlet=next_outlet,
        voice_retry_count=next_retry,
        updated_at=now_iso,
    )
    if exists:
        conn.execute(user_geo_session.update().where(user_geo_session.c.user_id == uid).values(**vals))
    else:
        conn.execute(user_geo_session.insert().values(user_id=uid, **vals))
    return {"area_fence": next_fence, "selected_outlet": next_outlet, "voice_retry_count": next_retry}


# ---------------------------------------------------------------------------
# Feature 6 — Voice Disambiguation Engine
# ---------------------------------------------------------------------------

async def disambiguate_voice_query(
    uid: str,
    active_city: str,
    raw_text: str,
    retry_count_override: int | None = None,
    *,
    allow_osm: bool = True,
    domain: Literal["catalogue", "dish", "restaurant", "area", "saved_spot", "recipient", "local_index"] = "catalogue",
) -> dict[str, Any]:
    """Score voice transcript against active-city brands, spots, dishes & city-locked localities."""
    cities = ensure_spatial_index()
    data = cities.get(active_city)
    cleaned = " ".join(raw_text.strip().split())
    if not cleaned or not data:
        return {
            "status": "unresolved",
            "raw_heard": raw_text,
            "candidates": [],
            "actions": ["accept", "pick_map", "type_instead"],
            "retry_count": 0,
            "suggest_typing": False,
        }

    with engine.connect() as conn:
        from .migrations import saved_recipients
        # Distance comparisons can reference a saved address in another city.
        spot_query=select(saved_spot_nicknames).where(saved_spot_nicknames.c.user_id==uid)
        if domain!="saved_spot":
            spot_query=spot_query.where(saved_spot_nicknames.c.city==active_city)
        spot_rows=conn.execute(spot_query).mappings().all() if domain in ("saved_spot","area","local_index") else []
        people=conn.execute(select(saved_recipients.c.recipient_name,saved_recipients.c.nickname,
            saved_recipients.c.landmark_hint).where(saved_recipients.c.user_id==uid)).all() if domain=="recipient" else []
        cached_loc_rows = conn.execute(
            select(
                geo_locality_cache.c.short_label,
                geo_locality_cache.c.place_type,
                geo_locality_cache.c.lat,
                geo_locality_cache.c.lng,
            ).where(
                geo_locality_cache.c.city == active_city,
                geo_locality_cache.c.short_label.isnot(None),
                geo_locality_cache.c.lat.isnot(None),
                geo_locality_cache.c.lng.isnot(None),
            )
        ).mappings().all()

    local_cands: list[dict[str, Any]] = []
    for person in people:
        for name in person:
            if name:
                local_cands.append({"label":name, "canonical":name, "kind":"recipient"})
    seen_cached_locs: set[str] = set()
    for r in cached_loc_rows:
        lbl = str(r["short_label"] or "").strip()
        if not lbl or lbl.casefold() in seen_cached_locs:
            continue
        seen_cached_locs.add(lbl.casefold())
        local_cands.append({
            "label": lbl,
            "canonical": lbl,
            "kind": "landmark" if r["place_type"] == "landmark" else "locality",
            "lat": float(r["lat"]),
            "lng": float(r["lng"]),
        })
    for r in spot_rows:
        local_cands.append({"label": r["nickname"], "canonical": r["nickname"], "kind": "saved_spot", "lat": float(r["lat"]), "lng": float(r["lng"])})
    for root, members in data.brand_groups.items():
        open_m = [m for m in members if m["is_open"]]
        if open_m:
            local_cands.append({"label": open_m[0]["name"], "canonical": root.title(), "kind": "restaurant", "restaurant_id": open_m[0]["id"], "brand_root": root})
    for dn in data.dish_names:
        local_cands.append({"label": dn, "canonical": dn, "kind": "dish"})

    kinds = {"catalogue":{"restaurant","dish"}, "area":{"locality","landmark","saved_spot"}}.get(domain,{domain})
    if domain != "local_index":
        local_cands = [c for c in local_cands if c["kind"] in kinds]
    if domain == "area":
        # A cached neighbourhood cannot stand in for a more specific landmark.
        local_cands = [c for c in local_cands if len(c["label"].split()) == len(cleaned.split())]
    spans = [cleaned]

    best_auto: list[dict[str, Any]] = []
    drift_cands: list[dict[str, Any]] = []
    resolved_tokens: set[str] = set()
    raw_heard = cleaned

    for span in spans[:8]:
        sn = _norm_ascii(span)
        span_toks = set(sn.split())
        if span_toks and span_toks <= resolved_tokens:
            continue

        # Check exact match in local_cands first
        exact_local = next(
            (c for c in local_cands if c["label"].casefold()==span.casefold() or
             (sn and (_norm_ascii(c["label"]) == sn or _norm_ascii(c["canonical"]) == sn))),
            None,
        )
        if exact_local:
            best_auto.append({**exact_local, "raw_span": span, "score": 1.0})
            resolved_tokens.update(span_toks)
            continue

        # Fuzzy score against local DB targets (restaurants, saved spots, dishes)
        hits = score_candidates(span, local_cands, label_key="label", limit=3, min_score=0.60)
        high_hits = [h for h in hits if h["score"] >= 0.88]
        if high_hits:
            best_auto.extend({**h, "raw_span": span} for h in high_hits)
            resolved_tokens.update(span_toks)
            continue
        for h in hits:
            if 0.60 <= h["score"] <= 0.87:
                drift_cands.append({**h, "raw_span": span})

        if domain == "area" and allow_osm and not hits:
            osm_hit = await resolve_locality_in_city(
                span, active_city, uid=uid, allow_cross_city_fallback=False
            )
            if osm_hit.get("relation") in ("in_city_locality", "in_city_landmark", "saved_spot"):
                sc = hybrid_similarity(span, osm_hit["label"])
                cand = {
                    "label": osm_hit["label"],
                    "canonical": osm_hit["label"],
                    "kind": "landmark" if osm_hit["relation"] == "in_city_landmark" else "locality",
                    "score": round(sc, 3),
                    "lat": osm_hit["lat"],
                    "lng": osm_hit["lng"],
                    "raw_span": span,
                }
                if sc >= 0.88:
                    best_auto.append(cand)
                    resolved_tokens.update(span_toks)
                elif sc >= 0.60:
                    drift_cands.append(cand)

    # Deduplicate candidates cleanly
    seen_key: set[tuple[str, str]] = set()
    unique_drift: list[dict[str, Any]] = []
    for c in sorted(drift_cands, key=lambda x: -x["score"]):
        key = (c["kind"], str(c["canonical"]).casefold())
        if key in seen_key:
            continue
        seen_key.add(key)
        unique_drift.append(c)

    if unique_drift:
        raw_heard = unique_drift[0].get("raw_span") or cleaned
        with transaction() as db:
            sess = load_geo_session(db, uid)
            next_retry = retry_count_override if retry_count_override is not None else (sess["voice_retry_count"] + 1)
            next_retry = min(next_retry, 2)
            save_geo_session(db, uid, voice_retry_count=next_retry)
        return {
            "status": "confirm",
            "type": "voice_confirmation",
            "raw_heard": raw_heard,
            "candidates": [
                {k: v for k, v in c.items() if k != "raw_span"}
                for c in unique_drift[:4]
            ],
            "actions": ["accept", "pick_map", "type_instead"],
            "retry_count": next_retry,
            "suggest_typing": next_retry >= 2,
        }

    if best_auto:
        with transaction() as db:
            save_geo_session(db, uid, voice_retry_count=0)
        return {
            "status": "resolved",
            "raw_heard": cleaned,
            "candidates": [{k: v for k, v in c.items() if k != "raw_span"} for c in best_auto[:3]],
            "actions": ["accept"],
            "retry_count": 0,
            "suggest_typing": False,
        }

    with transaction() as db:
        sess = load_geo_session(db, uid)
        next_retry = retry_count_override if retry_count_override is not None else (sess["voice_retry_count"] + 1)
        next_retry = min(next_retry, 2)
        save_geo_session(db, uid, voice_retry_count=next_retry)
    return {
        "status": "unresolved",
        "type": "voice_confirmation",
        "raw_heard": cleaned,
        "candidates": [],
        "actions": ["pick_map", "type_instead"],
        "retry_count": next_retry,
        "suggest_typing": next_retry >= 2,
    }


# ---------------------------------------------------------------------------
# FastAPI Endpoints for Features 1, 3, 4, 6, 7, 8
# ---------------------------------------------------------------------------

def _effective_user_context(uid: str) -> tuple[Any, list[str], dict[str, Any], Limits, tuple[float, float]]:
    with locked(uid) as b:
        eff_lim = b.limits
        cart_snap = b.calculate()
        return b.profile, cart_snap.active_dislikes, b.prefs, eff_lim, b.pin


@router.post("/api/session/select-outlet")
async def select_outlet(request: Request, body: OutletSelectRequest):
    user = await run_in_threadpool(auth.owner, request)
    prefs = load_preferences(engine.connect(), user.id) if False else None

    def _apply():
        with locked(user.id) as b:
            store = b.stores.get(body.restaurant_id)
            if not store:
                raise HTTPException(404, f"Outlet '{body.restaurant_id}' was not found in {b.profile.city}.")
            if not store["is_open"]:
                raise HTTPException(422, f"{store['name']} is currently closed.")
            outlet_payload = {
                "restaurant_id": store["id"],
                "name": store["name"],
                "city": store["city"],
                "cuisine": store["cuisine"],
                "rating": float(store["rating"]),
                "lat": float(store["lat"]),
                "lng": float(store["lng"]),
                "selected_at": int(time.time()),
            }
            save_geo_session(b.conn, user.id, selected_outlet=outlet_payload)
            return outlet_payload, b.calculate().model_dump()

    outlet_payload, cart_data = await run_in_threadpool(_apply)
    return {"ok": True, "selected_outlet": outlet_payload, "cart": cart_data}


@router.post("/api/session/area-fence")
async def manage_area_fence(request: Request, body: AreaFenceRequest):
    user = await run_in_threadpool(auth.owner, request)

    def _current_ctx():
        with locked(user.id) as b:
            sess = load_geo_session(b.conn, user.id)
            return b.profile, b.limits, b.calculate().active_dislikes, sess["area_fence"]

    eff_profile, lim, active_dislikes, cur_fence = await run_in_threadpool(_current_ctx)
    active_city = eff_profile.city

    if body.action == "clear":
        def _clear():
            with locked(user.id) as b:
                save_geo_session(b.conn, user.id, area_fence=None)
                return b.calculate().model_dump()

        cart_data = await run_in_threadpool(_clear)
        return {"active_area_fence": None, "restaurant_count": None, "suggested_radius_km": None, "cart": cart_data}

    if body.action == "resize":
        if not cur_fence:
            raise HTTPException(422, "No active area fence to resize.")
        if body.radius_km is None:
            raise HTTPException(422, "Specify radius_km to resize the active area fence.")
        new_fence = {**cur_fence, "radius_km": round(float(body.radius_km), 2)}
    else:
        default_r = DEFAULT_LANDMARK_KM if body.mode == "landmark" else DEFAULT_AREA_FENCE_KM
        radius_km = round(float(body.radius_km or default_r), 2)
        if body.lat is not None and body.lng is not None:
            svc = ml_location.resolve_city_from_coordinates(body.lat, body.lng)
            if not svc["serviceable"] or svc["canonical_city"] != active_city:
                raise HTTPException(422, f"Selected fence coordinates lie outside {active_city}.")
            new_fence = {
                "label": (body.label or body.query or f"Pinned {body.mode}").strip(),
                "lat": round(float(body.lat), 6),
                "lng": round(float(body.lng), 6),
                "radius_km": radius_km,
                "mode": body.mode,
                "city": active_city,
                "source": "pin",
            }
        elif body.query and body.query.strip():
            resolved = await resolve_locality_in_city(
                body.query.strip(),
                active_city,
                uid=user.id,
                is_landmark_hint=(body.mode == "landmark"),
                allow_cross_city_fallback=False,
            )
            if resolved.get("relation") not in ("in_city_locality", "in_city_landmark", "saved_spot", "same_city"):
                raise HTTPException(422, f"Could not resolve '{body.query.strip()}' inside {active_city}.")
            new_fence = {
                "label": body.label or resolved["label"],
                "lat": round(float(resolved["lat"]), 6),
                "lng": round(float(resolved["lng"]), 6),
                "radius_km": radius_km,
                "mode": "landmark" if resolved.get("relation") == "in_city_landmark" else body.mode,
                "city": active_city,
                "source": resolved.get("source", "osm"),
            }
        else:
            raise HTTPException(422, "Provide coordinates or an in-city place query.")

    def _save_and_count():
        with locked(user.id) as b:
            save_geo_session(b.conn, user.id, area_fence=new_fence)
            menus = catalogue_read(
                b.profile,
                filters=Filters(),
                limits=b.limits,
                active_dislikes=b.calculate().active_dislikes,
                area_fence=new_fence,
            )
            cart_data = b.calculate().model_dump()
            return len(menus), cart_data

    count, cart_data = await run_in_threadpool(_save_and_count)
    suggested = LANDMARK_EXPAND_KM if (count == 0 and float(new_fence["radius_km"]) < LANDMARK_EXPAND_KM) else None
    return {
        "active_area_fence": new_fence,
        "restaurant_count": count,
        "suggested_radius_km": suggested,
        "cart": cart_data,
    }


@router.post("/api/voice/disambiguate")
async def api_voice_disambiguate(request: Request, body: VoiceDisambiguateRequest):
    auth.rate(request, "voice_disambiguate", 90)
    user = await run_in_threadpool(auth.owner, request)
    if body.reset:
        def _reset():
            with transaction() as db:
                save_geo_session(db, user.id, voice_retry_count=0)
        await run_in_threadpool(_reset)
        return {"status": "reset", "retry_count": 0, "suggest_typing": False}

    def _city():
        with locked(user.id) as b:
            return b.profile.city

    active_city = await run_in_threadpool(_city)
    return await disambiguate_voice_query(
        user.id, active_city, body.text, retry_count_override=body.retry_count, domain=body.domain
    )


@router.get("/api/spots")
def list_spots(request: Request):
    user = auth.owner(request)
    with engine.connect() as conn:
        rows = conn.execute(
            select(saved_spot_nicknames)
            .where(saved_spot_nicknames.c.user_id == user.id)
            .order_by(saved_spot_nicknames.c.created_at.desc(), saved_spot_nicknames.c.id)
        ).mappings().all()
    return {"spots": [_spot_row_to_dict(r) for r in rows]}


def remember_spot(uid: str, nickname: str, city: str, address: str, lat: float, lng: float) -> tuple[dict, bool]:
    """Save a named spot for Genie ("call this place pg"). Returns (row, already_existed).

    The row is the same one the manual Spots list reads and deletes. A name the user already has
    is moved to the new pin instead of being saved twice."""
    nick = " ".join(nickname.strip().split())
    nick_norm = _norm_ascii(nick) or "".join(c for c in nick.casefold() if c.isalnum())
    svc = ml_location.resolve_city_from_coordinates(lat, lng)
    values = {"nickname": nick, "nickname_norm": nick_norm, "city": svc.get("canonical_city") or city,
              "address": (address or "").strip(), "lat": round(float(lat), 6), "lng": round(float(lng), 6)}
    with transaction() as conn:
        old = conn.execute(select(saved_spot_nicknames.c.id).where(
            saved_spot_nicknames.c.user_id == uid, saved_spot_nicknames.c.nickname_norm == nick_norm)).first()
        if old:
            conn.execute(saved_spot_nicknames.update().where(saved_spot_nicknames.c.id == old.id).values(**values))
            return {"id": old.id, "user_id": uid, **values}, True
        row = {"id": uuid.uuid4().hex, "user_id": uid, "created_at": datetime.now(timezone.utc).isoformat(), **values}
        conn.execute(saved_spot_nicknames.insert().values(**row))
        return row, False


@router.post("/api/spots")
async def create_spot(request: Request, body: dict):
    from .entity_repair import repair_fields
    from pydantic import ValidationError
    user = await run_in_threadpool(auth.owner, request)
    raw, repairs, broken = repair_fields(body)
    try:
        body = SpotCreateRequest.model_validate(raw)
    except ValidationError as err:
        from .semantic_brain import retain_draft
        retain_draft(user.id, "spot", raw, [str(e["loc"][0]) for e in err.errors()], repairs)
        raise HTTPException(422, "Check spot details.") from err
    svc = ml_location.resolve_city_from_coordinates(body.lat, body.lng)
    if not svc["serviceable"] or not svc["canonical_city"]:
        raise HTTPException(422, "Spot coordinates are outside our 6 serviceable cities.")

    coord_city = svc["canonical_city"]
    if body.city and body.city.strip():
        res = await ml_location.resolve_city_name_async(body.city.strip())
        req_city = res.get("canonical_city")
        if not req_city:
            raise HTTPException(422, f"Unsupported city '{body.city}'.")
        if req_city != coord_city:
            raise HTTPException(422, f"Spot coordinates belong to {coord_city}, not {req_city}.")

    nick = " ".join(body.nickname.strip().split())
    nick_norm = _norm_ascii(nick) or "".join(c for c in nick.casefold() if c.isalnum())
    if not nick_norm:
        raise HTTPException(422, "Spot nickname must contain alphabetic or numeric characters.")

    sid = uuid.uuid4().hex
    now_iso = datetime.now(timezone.utc).isoformat()
    row = {
        "id": sid,
        "user_id": user.id,
        "nickname": nick,
        "nickname_norm": nick_norm,
        "city": coord_city,
        "address": (body.address or "").strip(),
        "lat": round(float(body.lat), 6),
        "lng": round(float(body.lng), 6),
        "created_at": now_iso,
    }

    def _insert():
        with transaction() as conn:
            conn.execute(saved_spot_nicknames.insert().values(**row))

    await run_in_threadpool(_insert)
    return {"spot": row, "repaired_fields": repairs}


@router.delete("/api/spots/{spot_id}")
def delete_spot(request: Request, spot_id: str):
    user = auth.owner(request)
    with transaction() as conn:
        existing = conn.execute(
            select(saved_spot_nicknames).where(
                saved_spot_nicknames.c.id == spot_id,
                saved_spot_nicknames.c.user_id == user.id,
            )
        ).mappings().first()
        if not existing:
            raise HTTPException(404, "Saved spot not found.")
        conn.execute(
            delete(saved_spot_nicknames).where(
                saved_spot_nicknames.c.id == spot_id,
                saved_spot_nicknames.c.user_id == user.id,
            )
        )
    return {"ok": True}


async def run_corridor_search_for_user(
    uid: str,
    start: GeoPointInput,
    end: GeoPointInput | None,
    corridor_width_km: float,
    query: str = "",
    cuisine: str = "",
    *,
    allow_network: bool = True,
) -> dict[str, Any]:
    """Execute corridor search intersected with active user's full diet/allergy/budget/deadline constraints."""
    def _load_ctx():
        with locked(uid) as b:
            cart_snap = b.calculate()
            return b.profile, b.limits, cart_snap.active_dislikes, b.pin, b.active_recipient

    eff_profile, lim, active_dislikes, pin, active_recip = await run_in_threadpool(_load_ctx)
    active_city = eff_profile.city

    async def resolve_pt(pt: GeoPointInput | None, default_to_home: bool) -> dict[str, Any]:
        if pt is None:
            if not default_to_home:
                raise HTTPException(422, "Start point is required for corridor search.")
            lbl = (active_recip.get("label") if active_recip else None) or "Home"
            return {"lat": round(float(pin[0]), 6), "lng": round(float(pin[1]), 6), "label": lbl}
        if pt.lat is not None and pt.lng is not None:
            svc = ml_location.resolve_city_from_coordinates(pt.lat, pt.lng)
            if not svc["serviceable"] or svc["canonical_city"] != active_city:
                raise HTTPException(422, f"Point '{pt.label or 'pin'}' lies outside {active_city}.")
            return {"lat": round(float(pt.lat), 6), "lng": round(float(pt.lng), 6), "label": pt.label or format_coord_fallback(active_city, pt.lat, pt.lng)}
        if pt.label and pt.label.strip():
            lbl_clean = pt.label.strip()
            if default_to_home and lbl_clean.casefold() in {"home", "ghar"}:
                return {"lat": round(float(pin[0]), 6), "lng": round(float(pin[1]), 6), "label": "Home"}
            res = await resolve_locality_in_city(lbl_clean, active_city, uid=uid, allow_cross_city_fallback=False)
            if res.get("relation") not in ("in_city_locality", "in_city_landmark", "saved_spot", "same_city"):
                raise HTTPException(422, f"Could not resolve '{lbl_clean}' inside {active_city}.")
            return {"lat": round(float(res["lat"]), 6), "lng": round(float(res["lng"]), 6), "label": res["label"]}
        raise HTTPException(422, "Provide coordinates or a place label.")

    s_pt = await resolve_pt(start, default_to_home=False)
    e_pt = await resolve_pt(end, default_to_home=True)

    def _compute():
        corridor_hits = query_corridor(
            active_city, s_pt["lat"], s_pt["lng"], e_pt["lat"], e_pt["lng"], corridor_width_km, only_open=True
        )
        hit_by_id = {h["id"]: h for h in corridor_hits}
        menus = catalogue_read(
            eff_profile,
            filters=Filters(query=query.strip(), cuisine=cuisine.strip()),
            limits=lim,
            active_dislikes=active_dislikes,
        )
        filtered_menus = [m for m in menus if m.restaurant_id in hit_by_id]
        return corridor_hits, hit_by_id, filtered_menus

    corridor_hits, hit_by_id, filtered_menus = await run_in_threadpool(_compute)
    store_dicts = [hit_by_id[m.restaurant_id] for m in filtered_menus]
    loc_labels = await get_restaurant_locality_labels(store_dicts, allow_network=allow_network)

    results: list[dict[str, Any]] = []
    total_dishes = 0
    for m in filtered_menus:
        h = hit_by_id[m.restaurant_id]
        total_dishes += len(m.dishes)
        top_dishes = [
            {
                "id": d.id,
                "name": d.name,
                "price": d.price,
                "eta_min": d.eta_min,
                "rating": d.rating,
                "veg_type": d.veg_type,
                "spice_level": d.spice_level,
            }
            for d in m.dishes[:3]
        ]
        results.append(
            {
                "restaurant_id": m.restaurant_id,
                "name": m.name,
                "cuisine": m.cuisine,
                "rating": m.rating,
                "lat": float(h["lat"]),
                "lng": float(h["lng"]),
                "locality_label": loc_labels.get(m.restaurant_id) or format_coord_fallback(active_city, float(h["lat"]), float(h["lng"])),
                "detour_km": h["detour_km"],
                "route_progress_pct": h["route_progress_pct"],
                "eta_min": min(d.eta_min for d in m.dishes),
                "eligible_dish_count": len(m.dishes),
                "top_dishes": top_dishes,
            }
        )
    results.sort(key=lambda r: (r["detour_km"], -r["rating"], r["eta_min"], r["restaurant_id"]))

    geo_ctx = {
        "mode": "corridor",
        "city": active_city,
        "start_lat": s_pt["lat"],
        "start_lng": s_pt["lng"],
        "end_lat": e_pt["lat"],
        "end_lng": e_pt["lng"],
        "corridor_width_km": corridor_width_km,
        "restaurant_ids": [r["restaurant_id"] for r in results],
    }
    plan = critic.plan_for("browse", {"city": active_city, "diet": eff_profile.diet, "allergens": eff_profile.allergens, "budget": lim.profile(eff_profile).budget})
    fake_cart = {
        "city": active_city,
        "diet": eff_profile.diet,
        "allergens": eff_profile.allergens,
        "budget": lim.profile(eff_profile).budget,
        "lines": [],
        "total": 0,
        "eta_min": 0,
        "limits": lim.model_dump(),
        "restrictions": [],
        "code": "OK",
    }
    geo_ok, geo_reason = critic.verify_geo_grounding(geo_ctx)
    verdict = critic.audit(fake_cart, plan, [{"name": "corridor_search", "code": "OK"}], geo_grounding=geo_ctx)

    return {
        "city": active_city,
        "start": s_pt,
        "end": e_pt,
        "corridor_width_km": round(float(corridor_width_km), 2),
        "route_polyline": [[s_pt["lat"], s_pt["lng"]], [e_pt["lat"], e_pt["lng"]]],
        "matches": total_dishes,
        "restaurant_count": len(results),
        "restaurants": results,
        "geo_grounding_verified": geo_ok,
        "geo_reason": geo_reason,
        "critic_verdict": verdict,
    }


@router.post("/api/location/corridor-search")
async def api_corridor_search(request: Request, body: CorridorSearchRequest):
    auth.rate(request, "geo_corridor", 90)
    user = await run_in_threadpool(auth.owner, request)
    return await run_corridor_search_for_user(
        user.id,
        body.start,
        body.end,
        body.corridor_width_km,
        query=body.query,
        cuisine=body.cuisine,
    )


# ---------------------------------------------------------------------------
# Chat / Genie Turn Helpers for Features 1, 2, 5
# ---------------------------------------------------------------------------

def match_pending_outlet(text: str, outlets: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Resolve user's follow-up outlet selection by ID, name, ordinal, or badge."""
    low = _norm_ascii(text)
    if not low or not outlets:
        return None
    for o in outlets:
        if low == o["restaurant_id"].casefold() or o["restaurant_id"].casefold() in low.split():
            return o
    for o in outlets:
        if _norm_ascii(o["name"]) in low or low == _norm_ascii(o["name"]):
            return o
    ord_map = {"1": 0, "first": 0, "pehle": 0, "ek": 0, "2": 1, "second": 1, "doosra": 1, "dusra": 1, "3": 2, "third": 2, "teesra": 2}
    for tok in low.split():
        if tok in ord_map and ord_map[tok] < len(outlets):
            return outlets[ord_map[tok]]
    badge_hints = (
        (("closest", "nearest", "paas"), "Closest"),
        (("best rated", "highest rated", "top rated"), "Best Rated"),
        (("fastest", "quickest", "jaldi"), "Fastest ETA"),
        (("deadline", "on time", "recommended"), "Deadline Pick"),
    )
    for cues, badge in badge_hints:
        if any(c in low for c in cues):
            hit = next((o for o in outlets if badge in (o.get("badges") or [])), None)
            if hit:
                return hit
    return None


async def build_branch_disambiguation(
    uid: str,
    stores: list[dict[str, Any]],
    *,
    brand_query: str,
    brand_root: str,
    deadline_min: float | None = None,
    target_terms: set[str] | None = None,
    allow_network: bool = True,
) -> dict[str, Any]:
    """Build verified branch disambiguation payload with real Haversine ETA & badges."""
    def _load():
        with locked(uid) as b:
            cart_snap = b.calculate()
            # Read hard-eligible dishes ignoring deadline/max_eta so slow kitchens' true prep_minutes are evaluated accurately.
            no_time_limits = b.limits.model_copy(update={"max_eta_min": None, "deadline": None})
            menus = catalogue_read(
                b.profile,
                filters=Filters(),
                limits=no_time_limits,
                active_dislikes=cart_snap.active_dislikes,
            )
            by_rid = {m.restaurant_id: m for m in menus}
            return b.pin, by_rid, b.profile.city

    pin, menus_by_rid, city = await run_in_threadpool(_load)
    loc_labels = await get_restaurant_locality_labels(stores, allow_network=allow_network)
    scored = score_and_badge_outlets(
        stores,
        float(pin[0]),
        float(pin[1]),
        menus_by_rid,
        loc_labels,
        deadline_min=deadline_min,
        target_terms=target_terms,
    )
    return {
        "brand_query": brand_query,
        "brand_root": brand_root,
        "city": city,
        "pin_lat": float(pin[0]),
        "pin_lng": float(pin[1]),
        "deadline_min": round(deadline_min, 1) if deadline_min is not None else None,
        **scored,
    }


async def build_wrong_locality_payload(
    uid: str,
    city: str,
    requested_loc: dict[str, Any],
    shop_query: str,
    matching_stores: list[dict[str, Any]],
    *,
    allow_network: bool = True,
) -> dict[str, Any]:
    """Build wrong_locality_guard payload comparing matching shop coordinates vs locality circle."""
    anchor_lat = float(requested_loc["lat"])
    anchor_lng = float(requested_loc["lng"])
    radius_km = WRONG_LOCALITY_THRESHOLD_KM

    def _compute():
        with locked(uid) as b:
            cart_snap = b.calculate()
            fence = {"city": city, "lat": anchor_lat, "lng": anchor_lng, "radius_km": radius_km}
            alt_menus = catalogue_read(
                b.profile,
                filters=Filters(),
                limits=b.limits,
                active_dislikes=cart_snap.active_dislikes,
                area_fence=fence,
            )
            in_loc_hits = {
                h["id"]: h for h in query_radius(city, anchor_lat, anchor_lng, radius_km, only_open=True)
            }
            nearest_store = None
            nearest_dist = None
            nearest_eta = None
            if matching_stores:
                nearest_store = min(
                    matching_stores,
                    key=lambda s: ml_location.haversine_km(anchor_lat, anchor_lng, float(s["lat"]), float(s["lng"])),
                )
                nearest_dist = round(
                    ml_location.haversine_km(anchor_lat, anchor_lng, float(nearest_store["lat"]), float(nearest_store["lng"])),
                    2,
                )
                shop_menus = catalogue_read(
                    b.profile,
                    filters=Filters(),
                    restaurant_id=nearest_store["id"],
                    limits=b.limits,
                    active_dislikes=cart_snap.active_dislikes,
                )
                if shop_menus and shop_menus[0].dishes:
                    nearest_eta = min(d.eta_min for d in shop_menus[0].dishes)
                else:
                    nearest_eta = 20 + catalogue_travel(nearest_store, b.pin)

            alts: list[dict[str, Any]] = []
            for m in alt_menus[:4]:
                h = in_loc_hits.get(m.restaurant_id)
                if not h:
                    continue
                top_d = m.dishes[0]
                alts.append(
                    {
                        "restaurant_id": m.restaurant_id,
                        "name": m.name,
                        "cuisine": m.cuisine,
                        "rating": m.rating,
                        "distance_km": h["distance_km"],
                        "eta_min": top_d.eta_min,
                        "eligible_dish_count": len(m.dishes),
                        "top_dish": {"id": top_d.id, "name": top_d.name, "price": top_d.price},
                    }
                )
            return nearest_store, nearest_dist, nearest_eta, alts

    nearest_store, nearest_dist, nearest_eta, alts = await run_in_threadpool(_compute)
    loc_labels = await get_restaurant_locality_labels([nearest_store] if nearest_store else [], allow_network=allow_network)

    if nearest_store:
        actual_loc = loc_labels.get(nearest_store["id"]) or format_coord_fallback(
            city, float(nearest_store["lat"]), float(nearest_store["lng"])
        )
        actions = [
            {
                "id": "order_actual",
                "label": f"Order from {nearest_store['name']} ({nearest_dist} km away, {nearest_eta} min)",
                "restaurant_id": nearest_store["id"],
            },
            {
                "id": "see_locality_spots",
                "label": f"See top eligible spots inside {requested_loc['label']}",
                "locality": requested_loc["label"],
                "lat": anchor_lat,
                "lng": anchor_lng,
                "radius_km": radius_km,
            },
        ]
        return {
            "shop_exists": True,
            "shop_query": shop_query,
            "restaurant_id": nearest_store["id"],
            "shop_name": nearest_store["name"],
            "actual_locality": actual_loc,
            "requested_locality": requested_loc["label"],
            "distance_km": nearest_dist,
            "eta_min": nearest_eta,
            "anchor_lat": anchor_lat,
            "anchor_lng": anchor_lng,
            "radius_km": radius_km,
            "out_of_locality_ids": [s["id"] for s in matching_stores],
            "alternatives_in_locality": alts,
            "actions": actions,
        }

    return {
        "shop_exists": False,
        "shop_query": shop_query,
        "restaurant_id": None,
        "shop_name": None,
        "actual_locality": None,
        "requested_locality": requested_loc["label"],
        "distance_km": None,
        "eta_min": None,
        "anchor_lat": anchor_lat,
        "anchor_lng": anchor_lng,
        "radius_km": radius_km,
        "out_of_locality_ids": [],
        "alternatives_in_locality": alts,
        "actions": [
            {
                "id": "see_locality_spots",
                "label": f"See top eligible spots inside {requested_loc['label']}",
                "locality": requested_loc["label"],
                "lat": anchor_lat,
                "lng": anchor_lng,
                "radius_km": radius_km,
            }
        ],
    }
