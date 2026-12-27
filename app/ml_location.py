"""Zero-dictionary ML + geographic city resolver, centroid serviceability check, and location proxy."""
from __future__ import annotations

from datetime import datetime, timezone
import json
import math
import os
import re
import threading
import time
from typing import Any
from urllib.parse import parse_qs, urlparse

import httpx
import numpy as np
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from . import auth
from .data import dishes, engine, restaurants
from .migrations import city_resolution_cache, culinary_embeddings, transaction

router = APIRouter()
METRO_RADIUS_KM = 45.0
PHOTON_URL = "https://photon.komoot.io/api/"
NOMINATIM_SEARCH_URL = "https://nominatim.openstreetmap.org/search"
NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse"
GEO_USER_AGENT = "TwiggyGenie/1.0 (https://twiggy-19eq.onrender.com)"
ALLOWED_MAP_LINK_HOSTS = {
    "google.com",
    "www.google.com",
    "maps.google.com",
    "maps.app.goo.gl",
    "goo.gl",
    "openstreetmap.org",
    "www.openstreetmap.org",
    "maps.apple.com",
}

_LOC_LOCK = threading.Lock()
_CENTROIDS: dict[str, dict[str, Any]] | None = None
_CITY_VEC: TfidfVectorizer | None = None
_CITY_NAMES: list[str] = []
_CITY_MAT: Any = None
_NON_CITY_TOKENS: set[str] | None = None
_HTTP_CACHE: dict[str, tuple[float, Any]] = {}
_CACHE_TTL_S = 300.0
_LAST_NOMINATIM_TS = 0.0


class LinkParseRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    input: str = Field(min_length=3, max_length=500)


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    y1, x1 = math.radians(lat1), math.radians(lng1)
    y2, x2 = math.radians(lat2), math.radians(lng2)
    hav = math.sin((y2 - y1) / 2) ** 2 + math.cos(y1) * math.cos(y2) * math.sin((x2 - x1) / 2) ** 2
    return 12742.0 * math.asin(min(1.0, math.sqrt(hav)))


def _ensure_city_models(force: bool = False) -> tuple[dict[str, dict[str, Any]], TfidfVectorizer | None, list[str], Any, set[str]]:
    global _CENTROIDS, _CITY_VEC, _CITY_NAMES, _CITY_MAT, _NON_CITY_TOKENS
    if _CENTROIDS is not None and not force:
        return _CENTROIDS, _CITY_VEC, _CITY_NAMES, _CITY_MAT, _NON_CITY_TOKENS or set()
    with _LOC_LOCK:
        if _CENTROIDS is not None and not force:
            return _CENTROIDS, _CITY_VEC, _CITY_NAMES, _CITY_MAT, _NON_CITY_TOKENS or set()
        with engine.connect() as conn:
            rows = conn.execute(select(restaurants.c.city, restaurants.c.lat, restaurants.c.lng, restaurants.c.cuisine)).mappings().all()
            dish_names = conn.scalars(select(dishes.c.name)).all()
        if not rows:
            return {}, None, [], None, set()

        grouped: dict[str, list[tuple[float, float]]] = {}
        food_tokens: set[str] = set()
        for r in rows:
            if r["city"] and r["lat"] is not None and r["lng"] is not None:
                grouped.setdefault(r["city"], []).append((float(r["lat"]), float(r["lng"])))
            for tok in re.findall(r"[a-z]{3,}", str(r["cuisine"] or "").casefold()):
                food_tokens.add(tok)
        for dn in dish_names:
            for tok in re.findall(r"[a-z]{3,}", str(dn or "").casefold()):
                food_tokens.add(tok)

        centroids: dict[str, dict[str, Any]] = {}
        for city, pts in sorted(grouped.items()):
            c_lat = sum(p[0] for p in pts) / len(pts)
            c_lng = sum(p[1] for p in pts) / len(pts)
            max_km = max(haversine_km(c_lat, c_lng, p[0], p[1]) for p in pts)
            centroids[city] = {
                "city": city,
                "centroid_lat": round(c_lat, 6),
                "centroid_lng": round(c_lng, 6),
                "max_store_km": round(max_km, 2),
                "radius_km": max(METRO_RADIUS_KM, round(max_km + 15.0, 2)),
            }

        names = sorted(centroids)
        vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), dtype=np.float32)
        mat = vec.fit_transform([c.casefold() for c in names]) if names else None
        _CENTROIDS, _CITY_VEC, _CITY_NAMES, _CITY_MAT, _NON_CITY_TOKENS = centroids, vec, names, mat, food_tokens
        return _CENTROIDS, _CITY_VEC, _CITY_NAMES, _CITY_MAT, _NON_CITY_TOKENS


def reset_location_state() -> None:
    global _CENTROIDS, _CITY_VEC, _CITY_NAMES, _CITY_MAT, _NON_CITY_TOKENS
    with _LOC_LOCK:
        _CENTROIDS = None
        _CITY_VEC = None
        _CITY_NAMES = []
        _CITY_MAT = None
        _NON_CITY_TOKENS = None
        _HTTP_CACHE.clear()


def get_city_centroids(force: bool = False) -> dict[str, dict[str, Any]]:
    centroids, _, _, _, _ = _ensure_city_models(force=force)
    return centroids


def get_city_pins() -> dict[str, list[float]]:
    centroids = get_city_centroids()
    return {
        c: [round(info["centroid_lat"], 4), round(info["centroid_lng"], 4)]
        for c, info in sorted(centroids.items())
    }


def resolve_city_from_coordinates(lat: float, lng: float) -> dict[str, Any]:
    centroids = get_city_centroids()
    if not centroids:
        return {"canonical_city": None, "nearest_city": None, "distance_km": 9999.0, "serviceable": False}
    best_city = None
    best_dist = float("inf")
    best_radius = METRO_RADIUS_KM
    for city, info in centroids.items():
        dist = haversine_km(lat, lng, info["centroid_lat"], info["centroid_lng"])
        if dist < best_dist:
            best_dist = dist
            best_city = city
            best_radius = float(info["radius_km"])
    serviceable = bool(best_city and best_dist <= best_radius)
    return {
        "canonical_city": best_city if serviceable else None,
        "nearest_city": best_city,
        "distance_km": round(best_dist, 2),
        "serviceable": serviceable,
    }


def _damerau(a: str, b: str) -> int:
    m, n = len(a), len(b)
    if not m:
        return n
    if not n:
        return m
    dp = [[0] * (n + 1) for _ in range(m + 1)]
    for i in range(m + 1):
        dp[i][0] = i
    for j in range(n + 1):
        dp[0][j] = j
    for i in range(1, m + 1):
        for j in range(1, n + 1):
            cost = 0 if a[i - 1] == b[j - 1] else 1
            val = min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost)
            if i > 1 and j > 1 and a[i - 1] == b[j - 2] and a[i - 2] == b[j - 1]:
                val = min(val, dp[i - 2][j - 2] + 1)
            dp[i][j] = val
    return dp[m][n]


def _city_skeleton(word: str) -> str:
    s = re.sub(r"[^a-z]", "", word.casefold())
    if not s:
        return ""
    s = (
        s.replace("ph", "f")
        .replace("bh", "b")
        .replace("kh", "k")
        .replace("gh", "g")
        .replace("dh", "d")
        .replace("th", "t")
        .replace("sh", "s")
        .replace("ch", "c")
        .replace("lh", "l")
    )
    s = re.sub(r"(ee|ea|ei|ie|iy)", "i", s)
    s = re.sub(r"(oo|ou|uu)", "u", s)
    s = re.sub(r"aa", "a", s)
    s = re.sub(r"(.)\1+", r"\1", s)
    head = s[0]
    rest = re.sub(r"[aeiouy]", "", s[1:])
    return (head + rest).replace(" ", "")


def _offline_city_match(raw_query: str) -> dict[str, Any] | None:
    centroids, vec, names, mat, food_tokens = _ensure_city_models()
    if not centroids or vec is None or mat is None:
        return None
    norm = " ".join(re.sub(r"[^a-zA-Z\s]", " ", raw_query).strip().casefold().split())
    if not norm or len(norm) < 4 or " " in norm:
        return None
    if norm in food_tokens:
        return None

    qv = vec.transform([norm])
    sims = cosine_similarity(qv, mat)[0]
    q_skel = _city_skeleton(norm)
    best: tuple[float, str, float, int, int] | None = None
    for c, sim in zip(names, sims):
        cl = c.casefold()
        c_skel = _city_skeleton(cl)
        s_dl = _damerau(q_skel, c_skel)
        c_dl = _damerau(norm, cl)
        same_first = norm[0] == cl[0]
        skel_sim = 1.0 - (s_dl / max(len(q_skel), len(c_skel), 1))
        edit_sim = 1.0 - (c_dl / max(len(norm), len(cl), 1))
        score = 0.45 * float(sim) + 0.35 * skel_sim + 0.20 * edit_sim + (0.08 if same_first and s_dl <= 1 else 0.0)
        if not best or score > best[0]:
            best = (score, c, float(sim), s_dl, c_dl)

    if not best:
        return None
    score, city, char_sim, s_dl, c_dl = best
    # Strict phonetic+TF-IDF acceptance so Jaipur/Kolkata/Bombay/Madras are never false-guessed offline.
    strong_phonetic = s_dl == 0 and c_dl <= 3 and score >= 0.56
    strong_lexical = char_sim >= 0.65 and c_dl <= 2 and score >= 0.72
    if not (strong_phonetic or strong_lexical):
        return None
    info = centroids[city]
    return {
        "query": raw_query,
        "canonical_city": city,
        "relation": "phonetic_ml",
        "confidence": round(min(0.98, score), 3),
        "lat": info["centroid_lat"],
        "lng": info["centroid_lng"],
        "reason": f"Offline char n-gram TF-IDF + consonant skeleton matched {city} (score={score:.2f})",
        "source": "sklearn_phonetic",
        "serviceable": True,
    }


def _cache_read(norm_q: str) -> dict[str, Any] | None:
    with engine.connect() as conn:
        row = conn.execute(select(city_resolution_cache).where(city_resolution_cache.c.raw_query == norm_q)).mappings().first()
        if not row:
            return None
        return {
            "query": row["raw_query"],
            "canonical_city": row["canonical_city"],
            "relation": row["relation"],
            "confidence": float(row["confidence"]),
            "lat": row["lat"],
            "lng": row["lng"],
            "reason": row["reason"],
            "source": row["source"],
            "serviceable": bool(row["canonical_city"]),
        }


def _cache_write(norm_q: str, result: dict[str, Any]) -> None:
    if not norm_q:
        return
    now_iso = datetime.now(timezone.utc).isoformat()
    vals = dict(
        canonical_city=result.get("canonical_city"),
        relation=str(result.get("relation") or "unsupported"),
        confidence=float(result.get("confidence") or 0.0),
        lat=result.get("lat"),
        lng=result.get("lng"),
        reason=str(result.get("reason") or "")[:300],
        source=str(result.get("source") or "unknown")[:64],
        updated_at=now_iso,
    )
    with transaction() as db:
        exists = db.execute(select(city_resolution_cache.c.raw_query).where(city_resolution_cache.c.raw_query == norm_q)).first()
        if exists:
            db.execute(city_resolution_cache.update().where(city_resolution_cache.c.raw_query == norm_q).values(**vals))
        else:
            db.execute(city_resolution_cache.insert().values(raw_query=norm_q, **vals))


def resolve_city_name_sync(text_or_token: str) -> dict[str, Any]:
    """Signals 1-2 sync resolver (exact seed -> SQL cache -> sklearn char-TFIDF + phonetic)."""
    norm = " ".join(text_or_token.strip().casefold().split())
    centroids = get_city_centroids()
    if not norm or not centroids:
        return {"query": text_or_token, "canonical_city": None, "relation": "empty", "confidence": 0.0, "serviceable": False, "source": "seed", "reason": ""}

    for city, info in centroids.items():
        if city.casefold() == norm:
            return {
                "query": text_or_token,
                "canonical_city": city,
                "relation": "exact",
                "confidence": 1.0,
                "lat": info["centroid_lat"],
                "lng": info["centroid_lng"],
                "reason": "Exact canonical seeded city",
                "source": "seed",
                "serviceable": True,
            }

    cached = _cache_read(norm)
    if cached is not None:
        return cached

    offline = _offline_city_match(text_or_token)
    if offline is not None:
        return offline

    return {
        "query": text_or_token,
        "canonical_city": None,
        "relation": "unresolved",
        "confidence": 0.0,
        "lat": None,
        "lng": None,
        "reason": "No local city match",
        "source": "none",
        "serviceable": False,
    }


def _throttle_nominatim() -> None:
    global _LAST_NOMINATIM_TS
    with _LOC_LOCK:
        now = time.monotonic()
        wait = 0.25 - (now - _LAST_NOMINATIM_TS)
        if wait > 0:
            time.sleep(min(wait, 0.25))
        _LAST_NOMINATIM_TS = time.monotonic()


def _format_photon_feature(feat: dict[str, Any]) -> dict[str, Any] | None:
    coords = (feat.get("geometry") or {}).get("coordinates") or []
    if len(coords) < 2:
        return None
    lng, lat = float(coords[0]), float(coords[1])
    props = feat.get("properties") or {}
    parts = [props.get("name"), props.get("street"), props.get("district") or props.get("locality"), props.get("city") or props.get("town") or props.get("state")]
    dedup = []
    for p in parts:
        if p and str(p) not in dedup:
            dedup.append(str(p))
    display = ", ".join(dedup) or f"{lat:.4f}, {lng:.4f}"
    short = ", ".join(dedup[:3]) or display
    svc = resolve_city_from_coordinates(lat, lng)
    return {
        "display_name": display,
        "short_address": short,
        "lat": round(lat, 6),
        "lng": round(lng, 6),
        "resolved_city": svc["canonical_city"],
        "nearest_city": svc["nearest_city"],
        "serviceable": svc["serviceable"],
        "distance_km": svc["distance_km"],
    }


def _format_nominatim_item(item: dict[str, Any]) -> dict[str, Any] | None:
    if "lat" not in item or "lon" not in item:
        return None
    lat, lng = float(item["lat"]), float(item["lon"])
    display = str(item.get("display_name") or "").strip() or f"{lat:.4f}, {lng:.4f}"
    addr = item.get("address") or {}
    parts = [
        item.get("name") or addr.get("road") or addr.get("neighbourhood") or addr.get("suburb"),
        addr.get("suburb") or addr.get("city_district") or addr.get("town"),
        addr.get("city") or addr.get("state_district") or addr.get("state"),
    ]
    dedup = []
    for p in parts:
        if p and str(p) not in dedup:
            dedup.append(str(p))
    short = ", ".join(dedup) or ", ".join(display.split(",")[:3]).strip()
    svc = resolve_city_from_coordinates(lat, lng)
    return {
        "display_name": display,
        "short_address": short,
        "lat": round(lat, 6),
        "lng": round(lng, 6),
        "resolved_city": svc["canonical_city"],
        "nearest_city": svc["nearest_city"],
        "serviceable": svc["serviceable"],
        "distance_km": svc["distance_km"],
    }


async def _geocode_india(http: httpx.AsyncClient, query: str) -> tuple[float, float, str, str] | None:
    headers = {"User-Agent": GEO_USER_AGENT, "Accept": "application/json"}
    try:
        r = await http.get(PHOTON_URL, params={"q": f"{query}, India", "limit": 3}, headers=headers, timeout=3.0)
        if r.status_code == 200:
            feats = (r.json() or {}).get("features") or []
            for f in feats:
                coords = (f.get("geometry") or {}).get("coordinates") or []
                if len(coords) >= 2:
                    props = f.get("properties") or {}
                    label = ", ".join(str(x) for x in (props.get("name"), props.get("city"), props.get("country")) if x)
                    return float(coords[1]), float(coords[0]), label or query, "photon"
    except Exception:
        pass

    try:
        await run_in_threadpool(_throttle_nominatim)
        r = await http.get(
            NOMINATIM_SEARCH_URL,
            params={"q": f"{query}, India", "format": "jsonv2", "limit": 3, "countrycodes": "in"},
            headers=headers,
            timeout=3.0,
        )
        if r.status_code == 200:
            items = r.json() or []
            if isinstance(items, list) and items:
                lat, lon = float(items[0]["lat"]), float(items[0]["lon"])
                label = str(items[0].get("display_name") or query)
                return lat, lon, label, "nominatim"
    except Exception:
        pass
    return None


async def _resolve_via_llm_geo(http: httpx.AsyncClient, raw_query: str) -> dict[str, Any] | None:
    from .genie import _extract_json_object, _fallback_provider, _primary_provider, configured
    from .ml_allergens import _cosine_numpy, _fetch_gemini_embeddings, embedding_model_name

    if not configured():
        return None
    centroids = get_city_centroids()
    cities = sorted(centroids)
    emb_model = embedding_model_name()

    # Optional Layer 3a: check gemini-embedding-001 semantic vector proximity against "<City>, India"
    q_label = f"{raw_query.strip()}, India"
    c_labels = [f"{c}, India" for c in cities]
    vecs = await _fetch_gemini_embeddings(http, [q_label, *c_labels], emb_model)
    best_emb_city = None
    best_emb_score = 0.0
    if q_label in vecs:
        qv = vecs[q_label]
        for c, cl in zip(cities, c_labels):
            if cl in vecs:
                cos = _cosine_numpy(qv, vecs[cl])
                if cos > best_emb_score:
                    best_emb_score = cos
                    best_emb_city = c

    sys_prompt = (
        "You resolve Indian delivery locations against exactly 6 serviceable cities: "
        f"{', '.join(cities)}. Given a raw user query/token, return ONLY valid JSON: "
        '{"canonical_city": "<exact one of the 6 or null>", '
        '"relation": "historical_name|neighborhood|colloquial|unsupported", '
        '"confidence": 0.95, "reason": "short factual reason"}. '
        "Return canonical_city=null with relation='unsupported' for cities outside those 6 metros (e.g. Jaipur, Kolkata)."
    )
    user_payload = json.dumps({"query": raw_query, "embedding_hint": best_emb_city if best_emb_score >= 0.78 else None})
    providers = [_primary_provider()]
    fb = _fallback_provider()
    if fb:
        providers.append(fb)
    from .genie import _resting              # a provider that just refused is left alone for a while
    providers = [p for p in providers if not _resting(p)]

    for prov in providers:
        headers = {"Authorization": "Bearer " + prov["api_key"]}
        base, model = prov["base_url"], prov["model"]
        try:
            if prov["format"] == "chat_completions":
                resp = await http.post(
                    base + "/chat/completions",
                    headers=headers,
                    json={"model": model, "messages": [{"role": "system", "content": sys_prompt}, {"role": "user", "content": user_payload}], "max_tokens": 180, "temperature": 0},
                    timeout=5.0,
                )
                resp.raise_for_status()
                raw = resp.json()["choices"][0]["message"].get("content") or ""
            else:
                resp = await http.post(
                    base + "/responses",
                    headers=headers,
                    json={"model": model, "input": [{"role": "developer", "content": sys_prompt}, {"role": "user", "content": user_payload}], "max_output_tokens": 180, "store": False, "stream": False},
                    timeout=5.0,
                )
                resp.raise_for_status()
                body = resp.json()
                raw = body.get("output_text") or ""
                if not raw and isinstance(body.get("choices"), list):
                    raw = (body["choices"][0].get("message") or {}).get("content") or ""
                if not raw:
                    for item in body.get("output", []):
                        if item.get("type") == "message":
                            raw += "".join(p.get("text", "") for p in item.get("content", []) if isinstance(p, dict))
            obj = _extract_json_object(raw)
            if not obj:
                continue
            conf = float(obj.get("confidence") or 0.0)
            canon = obj.get("canonical_city")
            if canon not in centroids:
                canon = None
            rel = str(obj.get("relation") or ("unsupported" if canon is None else "colloquial"))
            reason = str(obj.get("reason") or "")
            if canon and conf >= 0.75:
                info = centroids[canon]
                return {
                    "query": raw_query,
                    "canonical_city": canon,
                    "relation": rel,
                    "confidence": round(conf, 3),
                    "lat": info["centroid_lat"],
                    "lng": info["centroid_lng"],
                    "reason": reason or f"LLM geographic match -> {canon}",
                    "source": "llm_reasoner",
                    "serviceable": True,
                }
            if canon is None and conf >= 0.75:
                return {
                    "query": raw_query,
                    "canonical_city": None,
                    "relation": "unsupported",
                    "confidence": round(conf, 3),
                    "lat": None,
                    "lng": None,
                    "reason": reason or "Outside 6 serviceable cities",
                    "source": "llm_reasoner",
                    "serviceable": False,
                }
        except Exception:
            continue
    return None


async def resolve_city_name_async(text_or_token: str) -> dict[str, Any]:
    """Full 4-signal resolver: Exact/Cache -> Offline TFIDF/Phonetic -> OSM/Photon+Haversine -> Embeddings/LLM."""
    from . import ops
    t_city = time.perf_counter()
    sync_hit = await run_in_threadpool(resolve_city_name_sync, text_or_token)
    if sync_hit["relation"] in ("exact", "phonetic_ml") or sync_hit["source"] != "none":
        if sync_hit.get("source") == "cache":
            ops.record_event(
                event_type="city_resolution",
                route="city_cache",
                latency_ms=(time.perf_counter() - t_city) * 1000.0,
                cache_hit=True,
                meta={"relation": sync_hit.get("relation")},
            )
        return sync_hit

    norm = " ".join(text_or_token.strip().casefold().split())
    if not norm:
        return sync_hit

    async with httpx.AsyncClient(timeout=5.0, trust_env=False) as http:
        geo = await _geocode_india(http, text_or_token.strip())
        if geo is not None:
            lat, lng, label, src = geo
            svc = resolve_city_from_coordinates(lat, lng)
            if svc["serviceable"]:
                res = {
                    "query": text_or_token,
                    "canonical_city": svc["canonical_city"],
                    "relation": "geo_centroid",
                    "confidence": 0.94,
                    "lat": round(lat, 6),
                    "lng": round(lng, 6),
                    "reason": f"{label} within {svc['distance_km']} km of {svc['canonical_city']} centroid",
                    "source": src,
                    "serviceable": True,
                }
            else:
                res = {
                    "query": text_or_token,
                    "canonical_city": None,
                    "relation": "unsupported",
                    "confidence": 0.92,
                    "lat": round(lat, 6),
                    "lng": round(lng, 6),
                    "reason": f"{label} is {svc['distance_km']} km from nearest serviceable city ({svc['nearest_city']})",
                    "source": src,
                    "serviceable": False,
                }
            await run_in_threadpool(_cache_write, norm, res)
            ops.record_event(
                event_type="city_resolution",
                route=str(src),
                latency_ms=(time.perf_counter() - t_city) * 1000.0,
                cache_hit=False,
                meta={"relation": res.get("relation")},
            )
            return res

        llm_res = await _resolve_via_llm_geo(http, text_or_token.strip())
        if llm_res is not None:
            await run_in_threadpool(_cache_write, norm, llm_res)
            ops.record_event(
                event_type="city_resolution",
                route="llm_reasoner",
                latency_ms=(time.perf_counter() - t_city) * 1000.0,
                cache_hit=False,
                meta={"relation": llm_res.get("relation")},
            )
            return llm_res

    return sync_hit


async def search_places(query: str, city_bias: str = "") -> dict[str, Any]:
    norm_key = f"search:{query.strip().casefold()}|{city_bias.strip().casefold()}"
    now = time.monotonic()
    with _LOC_LOCK:
        cached = _HTTP_CACHE.get(norm_key)
        if cached and cached[0] > now:
            return cached[1]

    search_q = f"{query.strip()}, {city_bias.strip()}, India" if city_bias.strip() else f"{query.strip()}, India"
    headers = {"User-Agent": GEO_USER_AGENT, "Accept": "application/json"}
    results: list[dict[str, Any]] = []
    degraded = False
    async with httpx.AsyncClient(timeout=4.0, trust_env=False) as http:
        try:
            r = await http.get(PHOTON_URL, params={"q": search_q, "limit": 6}, headers=headers, timeout=3.5)
            if r.status_code == 200:
                for feat in (r.json() or {}).get("features") or []:
                    item = _format_photon_feature(feat)
                    if item:
                        results.append(item)
        except Exception:
            degraded = True

        if not results:
            try:
                await run_in_threadpool(_throttle_nominatim)
                r = await http.get(
                    NOMINATIM_SEARCH_URL,
                    params={"q": search_q, "format": "jsonv2", "limit": 6, "countrycodes": "in", "addressdetails": 1},
                    headers=headers,
                    timeout=3.5,
                )
                if r.status_code == 200:
                    degraded = False
                    for raw in r.json() or []:
                        item = _format_nominatim_item(raw)
                        if item:
                            results.append(item)
            except Exception:
                degraded = True

    payload = {"results": results, "degraded": degraded and not results}
    if results:
        with _LOC_LOCK:
            _HTTP_CACHE[norm_key] = (now + _CACHE_TTL_S, payload)
    return payload


async def reverse_place(lat: float, lng: float) -> dict[str, Any]:
    svc = resolve_city_from_coordinates(lat, lng)
    key = f"rev:{round(lat, 5)},{round(lng, 5)}"
    now = time.monotonic()
    with _LOC_LOCK:
        cached = _HTTP_CACHE.get(key)
        if cached and cached[0] > now:
            return {**cached[1], "resolved_city": svc["canonical_city"], "nearest_city": svc["nearest_city"], "serviceable": svc["serviceable"], "distance_km": svc["distance_km"]}

    address = f"Pinned location ({lat:.4f}, {lng:.4f})"
    degraded = False
    headers = {"User-Agent": GEO_USER_AGENT, "Accept": "application/json"}
    async with httpx.AsyncClient(timeout=4.0, trust_env=False) as http:
        try:
            await run_in_threadpool(_throttle_nominatim)
            r = await http.get(
                NOMINATIM_REVERSE_URL,
                params={"lat": lat, "lon": lng, "format": "jsonv2", "zoom": 18, "addressdetails": 1},
                headers=headers,
                timeout=3.5,
            )
            if r.status_code == 200:
                body = r.json() or {}
                formatted = _format_nominatim_item({**body, "lat": lat, "lon": lng})
                if formatted:
                    address = formatted["short_address"] or formatted["display_name"]
        except Exception:
            degraded = True

    out = {
        "address": address,
        "lat": round(lat, 6),
        "lng": round(lng, 6),
        "resolved_city": svc["canonical_city"],
        "nearest_city": svc["nearest_city"],
        "serviceable": svc["serviceable"],
        "distance_km": svc["distance_km"],
        "degraded": degraded,
    }
    if not degraded:
        with _LOC_LOCK:
            _HTTP_CACHE[key] = (now + _CACHE_TTL_S, out)
    return out


def parse_coords_from_link_or_text(raw: str) -> tuple[float, float]:
    txt = raw.strip()
    if txt.casefold().startswith(("http://", "https://")):
        parsed = urlparse(txt)
        host = (parsed.hostname or "").casefold()
        if host not in ALLOWED_MAP_LINK_HOSTS:
            raise HTTPException(422, "Only Google Maps, OpenStreetMap, or Apple Maps links and lat/lng coordinates are allowed.")
        qs = parse_qs(parsed.query)
        for key in ("q", "ll", "query", "center"):
            if key in qs:
                m = re.search(r"(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)", qs[key][0])
                if m:
                    return _checked_coords(float(m.group(1)), float(m.group(2)))
        if "mlat" in qs and "mlon" in qs:
            return _checked_coords(float(qs["mlat"][0]), float(qs["mlon"][0]))

    m_at = re.search(r"@(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)", txt)
    if m_at:
        return _checked_coords(float(m_at.group(1)), float(m_at.group(2)))

    m_plain = re.search(r"^\s*(-?\d{1,3}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*$", txt)
    if m_plain:
        return _checked_coords(float(m_plain.group(1)), float(m_plain.group(2)))

    raise HTTPException(422, "Paste coordinates like '12.9716, 77.5946' or a map link containing '@lat,lng'.")


def _checked_coords(lat: float, lng: float) -> tuple[float, float]:
    if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
        raise HTTPException(422, "Latitude must be within [-90, 90] and longitude within [-180, 180].")
    return lat, lng


@router.get("/api/location/resolve")
async def api_resolve_city(request: Request, q: str):
    auth.rate(request, "geo_resolve", 120)
    cleaned = q.strip()[:120]
    if not cleaned:
        raise HTTPException(422, "Provide a city or area query.")
    res = await resolve_city_name_async(cleaned)
    return {**res, "cities": sorted(get_city_centroids())}


@router.get("/api/location/search")
async def api_search_places(request: Request, q: str, city: str = ""):
    auth.rate(request, "geo_search", 90)
    cleaned = q.strip()
    if len(cleaned) < 2 or len(cleaned) > 120:
        raise HTTPException(422, "Search query must be 2-120 characters.")
    return await search_places(cleaned, city)


@router.get("/api/location/reverse")
async def api_reverse_place(request: Request, lat: float, lng: float):
    auth.rate(request, "geo_reverse", 90)
    lat_c, lng_c = _checked_coords(lat, lng)
    return await reverse_place(lat_c, lng_c)


@router.post("/api/location/parse-link")
async def api_parse_link(request: Request, body: LinkParseRequest):
    auth.rate(request, "geo_parse", 90)
    lat, lng = parse_coords_from_link_or_text(body.input)
    return await reverse_place(lat, lng)
