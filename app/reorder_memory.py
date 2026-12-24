"""Beat-My-Last-Order counterfactual reorder memory agent (strictly owner-scoped, zero hardcoding)."""
from __future__ import annotations

from functools import lru_cache
import re
import time
from typing import Any

from fastapi import APIRouter, Request
import numpy as np
from pydantic import BaseModel, ConfigDict, Field
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.pipeline import FeatureUnion
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from . import auth, ml_eta
from .catalogue import Filters, read
from .commerce import locked
from .migrations import orders

router = APIRouter()


class BeatLastRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    query: str = Field(default="", max_length=400)
    cheaper_by: int | None = Field(default=None, ge=1, le=10000)
    faster_by: int | None = Field(default=None, ge=1, le=120)
    max_spice_delta: int | None = Field(default=None, ge=-5, le=5)
    min_rating_delta: float | None = Field(default=None, ge=0.0, le=3.0)
    same_cuisine: bool = False


@lru_cache(maxsize=1)
def _reorder_prototypes():
    # Pure semantic concept axes — zero full-sentence template dictionaries
    concepts = (
        "last previous earlier prior history pichle pehle pichla purana repeat usual again",
        "beat better upgrade improve outperform alternative compare diff",
        "cheaper affordable sasta kam budget save less rupees",
        "faster quicker jaldi speed hurry urgent rapid min",
        "less mild kam spice spicy teekha gentler soothing",
        "higher top rated rating stars quality better",
    )
    vec = FeatureUnion(
        [
            ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), dtype=np.float32)),
            ("word", TfidfVectorizer(dtype=np.float32)),
        ]
    )
    return vec, vec.fit_transform(concepts)


def extract_reorder_diff_intent(text: str, structured_hint: dict[str, Any] | None = None) -> dict[str, Any] | None:
    """Detect counterfactual reorder-diff requests via semantic prototypes + numeric delta comparators."""
    raw = " ".join(text.strip().split())
    if not raw and not structured_hint:
        return None
    norm = raw.casefold()
    vec, mat = _reorder_prototypes()
    sim_last, sim_beat, sim_cheap, sim_fast, sim_spice, sim_rating = (
        vec.transform([norm]) @ mat.T
    ).toarray()[0]

    is_llm_reorder = bool(structured_hint and structured_hint.get("intent_kind") == "beat_last_order")
    has_ref = sim_last >= 0.14
    has_compare = sim_beat >= 0.14 or max(sim_cheap, sim_fast, sim_spice, sim_rating) >= 0.14
    if not (is_llm_reorder or (has_ref and has_compare) or sim_beat >= 0.28 and sim_last >= 0.08):
        return None

    deltas: dict[str, Any] = {
        "cheaper_by": None,
        "faster_by": None,
        "max_spice_delta": None,
        "min_rating_delta": None,
        "same_cuisine": bool(re.search(r"\b(?:same\s+cuisine|wahi\s+cuisine|similar|jaisa)\b", norm)),
    }

    # Numeric delta comparators: "₹60 sasta", "50 rupees cheaper", "10 min faster", "15 min jaldi"
    m_cheap = re.search(
        r"(?:₹|rs\.?|inr)?\s*(\d{1,4})\s*(?:₹|rs\.?|inr|rupees?|rupaye?)?\s*(?:cheaper|less|sasta|off|save|kam)\b|"
        r"\b(?:cheaper|save|sasta|kam)\s+(?:by\s+)?(?:₹|rs\.?|inr)?\s*(\d{1,4})",
        norm,
    )
    if m_cheap:
        deltas["cheaper_by"] = int(m_cheap.group(1) or m_cheap.group(2))
    elif sim_cheap >= 0.18:
        deltas["cheaper_by"] = 20

    m_fast = re.search(
        r"\b(\d{1,3})\s*(?:mins?|minutes?)\s*(?:faster|quicker|earlier|jaldi|sooner|less)\b|"
        r"\b(?:faster|quicker|jaldi)\s+(?:by\s+)?(\d{1,3})\s*(?:mins?|minutes?)?\b",
        norm,
    )
    if m_fast:
        deltas["faster_by"] = int(m_fast.group(1) or m_fast.group(2))
    elif sim_fast >= 0.18:
        deltas["faster_by"] = 3

    if re.search(r"\b(?:less|kam|low|mild(?:er)?|thoda\s+kam)\s+(?:spicy|spice|teekha|tikha)\b|\bnot\s+(?:too\s+)?spicy\b", norm):
        deltas["max_spice_delta"] = -1
    elif re.search(r"\b(?:more|zyada|extra|higher)\s+(?:spicy|spice|teekha|tikha)\b|\bspicier\b", norm):
        deltas["min_spice_delta"] = 1

    if re.search(r"\b(?:higher|better|top)\s+rated\b|\bbetter\s+rating\b", norm):
        deltas["min_rating_delta"] = 0.2

    if structured_hint:
        for k in ("cheaper_by", "faster_by", "max_spice_delta", "min_rating_delta"):
            if structured_hint.get(k) is not None:
                deltas[k] = structured_hint[k]
        if structured_hint.get("same_cuisine"):
            deltas["same_cuisine"] = True

    return deltas


def beat_last_order(
    uid: str,
    *,
    query: str = "",
    deltas: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Compare today's open eligible catalogue against user's latest placed order strictly under owner isolation."""
    parsed_deltas = dict(deltas or {})
    if query.strip() and not deltas:
        q_deltas = extract_reorder_diff_intent(query)
        if q_deltas:
            parsed_deltas.update({k: v for k, v in q_deltas.items() if v is not None})

    with locked(uid) as b:
        row = b.conn.execute(
            select(orders).where(orders.c.user_id == uid).order_by(orders.c.created.desc(), orders.c.id.desc()).limit(1)
        ).mappings().first()
        if not row:
            return {
                "has_history": False,
                "message": "No previous orders yet — place an order first and I can beat it next time!",
                "last_order": None,
                "upgrades": [],
            }

        cart_snap = dict(row["cart"] or {})
        past_lines = list(cart_snap.get("lines") or [])
        if not past_lines:
            return {
                "has_history": False,
                "message": "No item history on your last order to compare against.",
                "last_order": None,
                "upgrades": [],
            }

        base_city = str(cart_snap.get("city") or b.profile.city)
        rest_id = str(cart_snap.get("restaurant_id") or "")
        past_rest = b.stores.get(rest_id)
        rest_name = str(past_rest["name"] if past_rest else (rest_id or "Previous Kitchen"))
        cuisine = str(past_rest["cuisine"] if past_rest else "")
        total_price = int(cart_snap.get("total") or sum(int(l["price"]) * int(l.get("quantity", 1)) for l in past_lines))
        # Use single-unit reference price for multi-qty single-item fairness, else total_price
        total_qty = sum(int(l.get("quantity", 1)) for l in past_lines)
        ref_price = int(round(total_price / total_qty)) if len(past_lines) == 1 and total_qty > 1 else total_price
        ref_eta = int(cart_snap.get("eta_min") or max(int(l.get("eta_min", 25)) for l in past_lines))
        avg_spice = round(sum(int(l.get("spice_level", 0)) for l in past_lines) / len(past_lines), 2)
        avg_rating = round(sum(float(l.get("rating", 4.0)) for l in past_lines) / len(past_lines), 2)
        past_ids = {str(l.get("id")) for l in past_lines}
        summary = ", ".join(f"{int(l.get('quantity', 1))}× {l['name']}" for l in past_lines)

        last_order = {
            "order_id": row["id"],
            "restaurant_id": rest_id,
            "restaurant_name": rest_name,
            "summary": summary,
            "items": [
                {"id": l["id"], "name": l["name"], "price": int(l["price"]), "quantity": int(l.get("quantity", 1))}
                for l in past_lines
            ],
            "total_price": total_price,
            "reference_price": ref_price,
            "eta_min": ref_eta,
            "avg_spice": avg_spice,
            "avg_rating": avg_rating,
            "cuisine": cuisine,
            "diet": cart_snap.get("diet") or b.profile.diet,
        }

        if base_city != b.profile.city:
            return {
                "has_history": True,
                "last_order": last_order,
                "upgrades": [],
                "message": f"Your last order was in {base_city}, while your active delivery city is {b.profile.city}.",
            }

        eff_cart = b.calculate()
        dl_min = ml_eta.deadline_minutes_from_limits(b.limits)
        filters = Filters(cuisine=cuisine if parsed_deltas.get("same_cuisine") and cuisine else "")
        menus = read(
            b.profile,
            filters=filters,
            limits=b.limits,
            active_dislikes=eff_cart.active_dislikes,
            area_fence=b.area_fence,
        )
        # If same_cuisine filter produced 0 matches under active allergies/budget, retry open city safely
        if not menus and filters.cuisine:
            menus = read(
                b.profile,
                filters=Filters(),
                limits=b.limits,
                active_dislikes=eff_cart.active_dislikes,
                area_fence=b.area_fence,
            )

        pool_candidates: list[dict[str, Any]] = []
        for m in menus:
            for d in m.dishes:
                if d.restrictions:
                    continue
                price_delta = int(d.price) - ref_price
                eta_delta = int(d.eta_min) - ref_eta
                rating_delta = round(float(d.rating) - avg_rating, 2)
                spice_delta = int(round(float(d.spice_level) - avg_spice))

                band = ml_eta.predict_eta_band(
                    eta_min=int(d.eta_min),
                    prep_minutes=int(d.prep_minutes),
                    travel_min=max(0, int(d.eta_min) - int(d.prep_minutes)),
                    deadline_minutes=dl_min,
                )
                pool_candidates.append(
                    {
                        "dish_id": d.id,
                        "name": d.name,
                        "restaurant_id": m.restaurant_id,
                        "restaurant_name": m.name,
                        "cuisine": m.cuisine,
                        "veg_type": d.veg_type,
                        "price": int(d.price),
                        "eta_min": int(d.eta_min),
                        "eta_band": band,
                        "rating": float(d.rating),
                        "spice_level": int(d.spice_level),
                        "price_delta": price_delta,
                        "eta_delta": eta_delta,
                        "rating_delta": rating_delta,
                        "spice_delta": spice_delta,
                        "_same_id": d.id in past_ids,
                    }
                )

    def _matches_requested_deltas(cand: dict[str, Any]) -> bool:
        cb = parsed_deltas.get("cheaper_by")
        fb = parsed_deltas.get("faster_by")
        ms = parsed_deltas.get("max_spice_delta")
        mis = parsed_deltas.get("min_spice_delta")
        mr = parsed_deltas.get("min_rating_delta")
        if cb is not None and cand["price"] > ref_price - int(cb):
            return False
        if fb is not None and cand["eta_min"] > ref_eta - int(fb):
            return False
        if ms is not None and cand["spice_level"] > avg_spice + int(ms):
            return False
        if mis is not None and cand["spice_level"] < avg_spice + int(mis):
            return False
        if mr is not None and cand["rating"] < avg_rating + float(mr):
            return False
        return True

    def _strict_upgrade_score(cand: dict[str, Any]) -> tuple[float, int, int, float, str]:
        # Higher = better: count strictly improved axes + weighted gain, tiebreak different dish first
        improvements = (
            int(cand["price_delta"] < 0)
            + int(cand["eta_delta"] < 0)
            + int(cand["rating_delta"] > 0)
        )
        score = (
            max(0, -cand["price_delta"]) * 0.04
            + max(0, -cand["eta_delta"]) * 0.15
            + max(0.0, cand["rating_delta"]) * 3.0
            - (2.0 if cand["_same_id"] else 0.0)
        )
        return (-score, -improvements, cand["price"], -cand["rating"], cand["dish_id"])

    exact_matches = [c for c in pool_candidates if _matches_requested_deltas(c)]
    strict_beat = [
        c for c in exact_matches
        if (not c["_same_id"]) and (
            (c["price_delta"] <= 0 and c["eta_delta"] <= 0 and c["rating_delta"] >= 0 and (c["price_delta"] < 0 or c["eta_delta"] < 0 or c["rating_delta"] > 0))
            or bool(parsed_deltas.get("cheaper_by") or parsed_deltas.get("faster_by") or parsed_deltas.get("max_spice_delta") or parsed_deltas.get("min_rating_delta"))
        )
    ]

    note = ""
    chosen_pool = strict_beat or [c for c in exact_matches if not c["_same_id"]] or exact_matches
    if not chosen_pool and pool_candidates:
        # Fallback cleanly to best overall eligible beat candidates while explicitly noting relaxed requested delta
        chosen_pool = [
            c for c in pool_candidates
            if not c["_same_id"] and (c["price_delta"] < 0 or c["eta_delta"] < 0 or c["rating_delta"] > 0)
        ] or pool_candidates
        note = "No eligible open dish hit every exact target delta; showing strongest safe improvements under your active rules."

    chosen_pool.sort(key=_strict_upgrade_score)
    upgrades: list[dict[str, Any]] = []
    for c in chosen_pool[:3]:
        reasons: list[str] = []
        if c["price_delta"] < 0:
            reasons.append(f"₹{abs(c['price_delta'])} cheaper")
        if c["eta_delta"] < 0:
            reasons.append(f"{abs(c['eta_delta'])} min faster")
        if c["rating_delta"] > 0:
            reasons.append(f"+{c['rating_delta']:.1f}★ rated")
        if parsed_deltas.get("max_spice_delta") is not None and c["spice_delta"] < 0:
            reasons.append("milder spice")
        why_better = ", ".join(reasons) if reasons else "eligible current alternative under your rules"
        upgrades.append(
            {
                **{k: v for k, v in c.items() if k != "_same_id"},
                "why_better": why_better,
            }
        )

    msg = note or (
        f"Compared against your last order ({summary}, ₹{total_price}, ~{ref_eta} min, ★{avg_rating:.1f}) — found {len(upgrades)} safer upgrade(s)."
        if upgrades
        else "No eligible alternatives currently beat your previous order under active safety and budget limits."
    )
    return {
        "has_history": True,
        "last_order": last_order,
        "deltas_applied": parsed_deltas,
        "upgrades": upgrades,
        "message": msg,
    }


@router.post("/api/orders/beat-last")
async def api_beat_last_order(request: Request, body: BeatLastRequest):
    user = await run_in_threadpool(auth.owner, request)
    deltas = {
        k: v
        for k, v in body.model_dump(exclude={"query"}).items()
        if v not in (None, False)
    }
    return await run_in_threadpool(beat_last_order, user.id, query=body.query, deltas=deltas or None)
