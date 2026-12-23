"""Zero-dictionary 3-Layer ML classifier, semantic embedding similarity, and cached LLM culinary reasoner."""
from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
import gc
import json
import os
import re
import sys
import threading
import time
from typing import Any

import httpx
import numpy as np
from pydantic import BaseModel, ConfigDict, Field
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import precision_recall_fscore_support
from sklearn.metrics.pairwise import cosine_similarity
from sklearn.model_selection import GroupKFold, train_test_split
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.preprocessing import Normalizer
from sqlalchemy import select

from .data import CANONICAL_ALLERGENS, dishes, engine, normalize_custom_term, restaurants
from .migrations import culinary_embeddings, culinary_inference_cache, transaction

ADVISORY_FLOOR = 0.55
LLM_CONFIDENCE_MIN = 0.70
DEFAULT_EMBEDDING_MODEL = "gemini-embedding-001"

_LOCK = threading.Lock()
_STATE: _MLBundle | None = None


class CulinaryVerdict(BaseModel):
    model_config = ConfigDict(extra="ignore")
    dish_name: str = Field(min_length=1, max_length=180)
    is_derived: bool
    confidence: float = Field(ge=0.0, le=1.0)
    reason: str = Field(default="", max_length=240)


class CulinaryVerdictBatch(BaseModel):
    model_config = ConfigDict(extra="ignore")
    items: list[CulinaryVerdict] = Field(default_factory=list, max_length=120)


@dataclass
class _MLBundle:
    labels: tuple[str, ...]
    tfidf_vec: FeatureUnion
    classifier_vec: FeatureUnion
    classifier: "_FastOVR"
    feature_names: np.ndarray
    raw_feature_count: int
    thresholds: dict[str, float]
    metrics: dict[str, Any]
    semantic_vec: FeatureUnion
    dish_texts: list[str]
    dish_signatures: list[str]
    dish_matrix: Any


def dish_text(name: str, cuisine: str, veg_type: str, jain_friendly: bool) -> str:
    """Structured dish text excluding untrusted restaurant descriptions."""
    clean_name = name.strip()
    return f"{clean_name} {clean_name} {cuisine.strip()} {veg_type.strip()} {'jain' if jain_friendly else ''}".strip()


def dish_signature(name: str) -> str:
    return " ".join(name.strip().casefold().split())


def embedding_model_name() -> str:
    return os.getenv("EMBEDDING_MODEL", DEFAULT_EMBEDDING_MODEL).strip() or DEFAULT_EMBEDDING_MODEL


def _embedding_endpoint() -> tuple[str, str]:
    key = os.getenv("EMBEDDING_API_KEY", "").strip() or os.getenv("MODEL_API_KEY", "").strip()
    base = (
        os.getenv("EMBEDDING_BASE_URL", "").strip()
        or os.getenv("MODEL_BASE_URL", "").strip()
        or "https://api.openai.com/v1"
    ).rstrip("/")
    if "generativelanguage.googleapis.com" in base and not base.endswith("/openai"):
        base = base + "/openai"
    return f"{base}/embeddings", key


class _FastOVR:
    def __init__(self, estimators: list[LogisticRegression]) -> None:
        self.estimators_ = estimators

    def predict_proba(self, X: Any) -> np.ndarray:
        return np.column_stack([est.predict_proba(X)[:, 1] for est in self.estimators_])


def _train_sync() -> _MLBundle | None:
    with engine.connect() as conn:
        rows = conn.execute(
            select(
                dishes.c.name,
                dishes.c.veg_type,
                dishes.c.jain_friendly,
                dishes.c.allergens,
                restaurants.c.cuisine,
            )
            .join(restaurants, restaurants.c.id == dishes.c.restaurant_id)
            .order_by(dishes.c.id)
        ).mappings().all()
    if not rows:
        return None

    t0 = time.perf_counter()
    labels = CANONICAL_ALLERGENS
    texts = [
        dish_text(r["name"], r["cuisine"] or "", r["veg_type"] or "veg", bool(r["jain_friendly"]))
        for r in rows
    ]
    groups = [r["name"].partition("(")[0].strip().casefold() for r in rows]
    label_idx = {lbl: j for j, lbl in enumerate(labels)}
    Y = np.zeros((len(rows), len(labels)), dtype=np.int8)
    for i, r in enumerate(rows):
        for tag in r["allergens"] or []:
            j = label_idx.get(tag)
            if j is not None:
                Y[i, j] = 1

    def make_featurizers():
        tf = FeatureUnion([
            ("word", TfidfVectorizer(ngram_range=(1, 2), max_features=1600, dtype=np.float32, sublinear_tf=True)),
            ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), max_features=1400, dtype=np.float32, sublinear_tf=True)),
        ])
        feat = FeatureUnion([
            ("raw", "passthrough"),
            ("svd", Pipeline([("r", TruncatedSVD(n_components=32, n_iter=2, random_state=42)), ("n", Normalizer())])),
        ])
        return tf, feat

    def fit_subset(tr_idx: Any, y_tr: np.ndarray) -> tuple[FeatureUnion, FeatureUnion, _FastOVR]:
        tf, feat = make_featurizers()
        M_raw_sub = tf.fit_transform([texts[int(i)] for i in tr_idx])
        uniq: dict[tuple[str, bytes], list[int]] = {}
        for k, idx_row in enumerate(tr_idx):
            uniq.setdefault((texts[int(idx_row)], y_tr[k].tobytes()), []).append(k)
        rep = [v[0] for v in uniq.values()]
        weights = np.array([len(v) for v in uniq.values()], dtype=np.float32)
        M_u = feat.fit_transform(M_raw_sub[rep])
        Y_u = y_tr[rep]
        ests = [
            LogisticRegression(class_weight="balanced", max_iter=250, tol=1e-3, C=1.5, solver="liblinear").fit(
                M_u, Y_u[:, j], sample_weight=weights
            )
            for j in range(len(labels))
        ]
        del M_raw_sub, M_u
        return tf, feat, _FastOVR(ests)

    idx_all = np.arange(len(texts))
    _, _, Y_tr, Y_te, i_tr, i_te = train_test_split(texts, Y, idx_all, test_size=0.2, random_state=42)
    val_tf, val_feat, val_clf = fit_subset(i_tr, Y_tr)
    P_te = val_clf.predict_proba(val_feat.transform(val_tf.transform([texts[int(i)] for i in i_te])))

    thresholds: dict[str, float] = {}
    per_allergen: dict[str, dict[str, Any]] = {}
    candidates = [0.85, 0.82, 0.80, 0.88, 0.90, 0.92, 0.95, 0.75, 0.70, 0.65, 0.60, 0.55]
    for j, lbl in enumerate(labels):
        support = int(Y_te[:, j].sum())
        p5, r5, f5, _ = precision_recall_fscore_support(
            Y_te[:, j], (P_te[:, j] >= 0.5).astype(int), average="binary", zero_division=0
        )
        best_th, best_p, best_r, best_f1 = 0.85, float(p5), float(r5), float(f5)
        found = False
        for floor_prec in (0.95, 0.85):
            best_score = -1.0
            for th in candidates:
                pred = (P_te[:, j] >= th).astype(int)
                if not pred.any():
                    continue
                p, r, f1, _ = precision_recall_fscore_support(Y_te[:, j], pred, average="binary", zero_division=0)
                if p >= floor_prec:
                    pref_bonus = 0.0002 if abs(th - 0.85) < 0.01 else (0.0001 if 0.80 <= th <= 0.88 else 0.0)
                    score = float(f1) + pref_bonus
                    if score > best_score:
                        best_score = score
                        best_th, best_p, best_r, best_f1 = th, float(p), float(r), float(f1)
                        found = True
            if found:
                break
        thresholds[lbl] = best_th
        per_allergen[lbl] = {
            "precision": round(best_p, 4),
            "recall": round(best_r, 4),
            "f1": round(best_f1, 4),
            "support": support,
            "threshold": best_th,
        }

    del val_tf, val_feat, val_clf, P_te, Y_tr, Y_te, i_tr, i_te

    # True unseen-dish out-of-fold validation grouped strictly by normalized base dish family.
    gkf = GroupKFold(n_splits=2)
    oof_probs = np.zeros_like(Y, dtype=np.float32)
    for g_tr, g_te in gkf.split(texts, Y, groups):
        g_tf, g_feat, g_clf = fit_subset(g_tr, Y[g_tr])
        oof_probs[g_te] = g_clf.predict_proba(g_feat.transform(g_tf.transform([texts[int(i)] for i in g_te])))
        del g_tf, g_feat, g_clf

    unseen_p, unseen_r, unseen_f1, unseen_sup = precision_recall_fscore_support(
        Y, (oof_probs >= 0.5).astype(int), average=None, zero_division=0
    )
    unseen_per_allergen = {
        lbl: {
            "precision": round(float(unseen_p[j]), 4),
            "recall": round(float(unseen_r[j]), 4),
            "f1": round(float(unseen_f1[j]), 4),
            "support": int(unseen_sup[j]),
        }
        for j, lbl in enumerate(labels)
    }
    unseen_dish_macro_f1 = round(float(np.mean(unseen_f1)), 4)
    del oof_probs

    # Fit final production classifier on full 3,000-row dataset and discard raw sparse matrix.
    prod_tf, prod_feat, prod_clf = fit_subset(idx_all, Y)
    del Y, idx_all

    # Fit lightweight offline Layer 2 semantic vector index over distinct dish signatures (~230 rows).
    unique_map: dict[str, str] = {}
    for r in rows:
        sig = dish_signature(r["name"])
        if sig not in unique_map:
            unique_map[sig] = f"{r['name']} {r['cuisine'] or ''}".strip()
    dish_signatures = sorted(unique_map)
    dish_texts = [unique_map[sig] for sig in dish_signatures]
    semantic_vec = FeatureUnion([
        ("word", TfidfVectorizer(ngram_range=(1, 2), max_features=2000, dtype=np.float32)),
        ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), max_features=2000, dtype=np.float32)),
    ])
    dish_matrix = semantic_vec.fit_transform(dish_texts)

    train_seconds = round(time.perf_counter() - t0, 3)
    row_macro_f1 = round(sum(v["f1"] for v in per_allergen.values()) / max(1, len(per_allergen)), 4)
    metrics = {
        "train_seconds": train_seconds,
        "dataset_rows": len(rows),
        "holdout_rows": max(1, int(round(len(rows) * 0.2))),
        "unique_dish_signatures": len(dish_signatures),
        "unique_base_families": len(set(groups)),
        "macro_f1": row_macro_f1,
        "row_macro_f1": row_macro_f1,
        "unseen_dish_macro_f1": unseen_dish_macro_f1,
        "unseen_validation_scheme": "GroupKFold(n_splits=2) grouped by base dish family",
        "per_allergen": per_allergen,
        "unseen_per_allergen": unseen_per_allergen,
    }
    feature_names = prod_tf.get_feature_names_out()
    bundle = _MLBundle(
        labels=labels,
        tfidf_vec=prod_tf,
        classifier_vec=prod_feat,
        classifier=prod_clf,
        feature_names=feature_names,
        raw_feature_count=len(feature_names),
        thresholds=thresholds,
        metrics=metrics,
        semantic_vec=semantic_vec,
        dish_texts=dish_texts,
        dish_signatures=dish_signatures,
        dish_matrix=dish_matrix,
    )
    gc.collect()
    return bundle


def ensure_trained(force: bool = False) -> _MLBundle | None:
    global _STATE
    if _STATE is not None and not force:
        return _STATE
    with _LOCK:
        if _STATE is not None and not force:
            return _STATE
        _STATE = _train_sync()
        return _STATE


def get_ml_metrics(force: bool = False) -> dict[str, Any]:
    bundle = ensure_trained(force=force)
    if bundle is None:
        return {"ready": False, "per_allergen": {}, "macro_f1": 0.0}
    return {"ready": True, **bundle.metrics}


def reset_ml_state() -> None:
    global _STATE
    with _LOCK:
        _STATE = None
    _predict_cached.cache_clear()


@lru_cache(maxsize=1024)
def _predict_cached(
    name: str, cuisine: str, veg_type: str, jain_friendly: bool
) -> tuple[tuple[tuple[str, float], ...], tuple[tuple[str, tuple[str, ...]], ...]]:
    bundle = ensure_trained()
    if bundle is None:
        return (), ()
    X_raw = bundle.tfidf_vec.transform([dish_text(name, cuisine, veg_type, jain_friendly)])
    X_full = bundle.classifier_vec.transform(X_raw)
    probs_row = bundle.classifier.predict_proba(X_full)[0]
    probs_items = tuple((lbl, float(probs_row[j])) for j, lbl in enumerate(bundle.labels))
    attr_items: list[tuple[str, tuple[str, ...]]] = []
    nz_indices = X_raw.nonzero()[1]
    if len(nz_indices):
        x_vals = X_raw.toarray()[0]
        for j, lbl in enumerate(bundle.labels):
            p_val = float(probs_row[j])
            if p_val < ADVISORY_FLOOR:
                continue
            est = bundle.classifier.estimators_[j]
            coefs = est.coef_[0][: bundle.raw_feature_count]
            scored = []
            for idx in nz_indices:
                contrib = float(x_vals[idx] * coefs[idx])
                if contrib > 0:
                    feat = str(bundle.feature_names[idx]).split("__", 1)[-1]
                    scored.append((contrib, feat))
            scored.sort(reverse=True)
            attr_items.append((lbl, tuple(f for _, f in scored[:4])))
    return probs_items, tuple(attr_items)


def predict_dish_allergens(
    name: str, cuisine: str, veg_type: str, jain_friendly: bool
) -> tuple[dict[str, float], dict[str, list[str]]]:
    """Return {label: prob} and top learned TF-IDF feature attributions per allergen."""
    probs_items, attr_items = _predict_cached(name, cuisine, veg_type, bool(jain_friendly))
    return dict(probs_items), {k: list(v) for k, v in attr_items}


def _word_boundary_match(term: str, haystack: str) -> bool:
    parts = [re.escape(p) for p in term.split() if p]
    if not parts:
        return False
    phrase_rx = r"\s+".join(parts)
    return bool(re.search(rf"(?<!\w){phrase_rx}(?:e?s)?(?!\w)", haystack.casefold()))


def _cosine_numpy(a: list[float] | np.ndarray, b: list[float] | np.ndarray) -> float:
    va = np.asarray(a, dtype=np.float32)
    vb = np.asarray(b, dtype=np.float32)
    denom = float(np.linalg.norm(va) * np.linalg.norm(vb))
    if denom <= 1e-8:
        return 0.0
    return float(np.dot(va, vb) / denom)


def _offline_semantic_hits(
    bundle: _MLBundle,
    term: str,
    unseen_sigs: list[str] | None = None,
    unseen_txts: list[str] | None = None,
    unseen_matrix: Any = None,
) -> dict[str, float]:
    """Offline TF-IDF cosine + anti-substring guard (never matches 'egg' in 'Veggie Wrap')."""
    q = bundle.semantic_vec.transform([term])
    sims = cosine_similarity(q, bundle.dish_matrix)[0]
    hits: dict[str, float] = {}
    words_in_term = [w for w in term.casefold().split() if w]
    min_tok_len = min((len(w) for w in words_in_term), default=0)
    for sig, txt, score in zip(bundle.dish_signatures, bundle.dish_texts, sims):
        val = float(score)
        if _word_boundary_match(term, txt):
            hits[sig] = max(val, 0.85)
        elif min_tok_len > 4 and val >= 0.45:
            hits[sig] = val
    if unseen_sigs and unseen_txts and unseen_matrix is not None:
        u_sims = cosine_similarity(q, unseen_matrix)[0]
        for sig, txt, score in zip(unseen_sigs, unseen_txts, u_sims):
            val = float(score)
            if _word_boundary_match(term, txt):
                hits[sig] = max(hits.get(sig, 0.0), max(val, 0.85))
            elif min_tok_len > 4 and val >= 0.45:
                hits[sig] = max(hits.get(sig, 0.0), val)
    return hits


def preload_safety_context(
    conn,
    canonical_allergens: list[str],
    custom_allergens: list[str],
    active_dislikes: list[str],
    extra_dishes: list[tuple[str, str]] | None = None,
) -> dict[str, Any]:
    """Load DB Layer 2 embeddings and Layer 3 cached LLM culinary verdicts once per request pass."""
    bundle = ensure_trained()
    all_terms = sorted(
        {
            normalize_custom_term(t.replace("_", " ")) or t.casefold()
            for t in ([*canonical_allergens, *custom_allergens, *active_dislikes])
            if t
        }
    )
    if not all_terms:
        return {"bundle": bundle, "terms": [], "verdicts": {}, "semantic": {}}

    verdict_rows = (
        conn.execute(
            select(culinary_inference_cache).where(
                culinary_inference_cache.c.excluded_term.in_(all_terms)
            )
        )
        .mappings()
        .all()
    )
    # Index verdicts as (term, dish_signature) -> row (keep highest-confidence active verdict).
    verdicts: dict[tuple[str, str], dict[str, Any]] = {}
    for row in verdict_rows:
        key = (row["excluded_term"], row["dish_signature"])
        prev = verdicts.get(key)
        if prev is None or row["updated_at"] >= prev["updated_at"]:
            verdicts[key] = dict(row)

    emb_model = embedding_model_name()
    term_keys = [f"term:{t}" for t in all_terms]
    term_vecs_rows = (
        conn.execute(
            select(culinary_embeddings).where(
                culinary_embeddings.c.model_name == emb_model,
                culinary_embeddings.c.text_key.in_(term_keys),
            )
        )
        .mappings()
        .all()
    )
    term_vecs = {r["text_key"][5:]: r["vector_json"] for r in term_vecs_rows}
    dish_vecs: dict[str, list[float]] = {}
    if term_vecs:
        dish_emb_rows = (
            conn.execute(
                select(culinary_embeddings).where(
                    culinary_embeddings.c.model_name == emb_model,
                    culinary_embeddings.c.text_key.like("dish:%"),
                )
            )
            .mappings()
            .all()
        )
        dish_vecs = {r["text_key"][5:]: r["vector_json"] for r in dish_emb_rows}

    unseen_sigs: list[str] = []
    unseen_txts: list[str] = []
    unseen_matrix = None
    if bundle and extra_dishes:
        known = set(bundle.dish_signatures)
        seen_extra: set[str] = set()
        for sig, txt in extra_dishes:
            if sig not in known and sig not in seen_extra:
                seen_extra.add(sig)
                unseen_sigs.append(sig)
                unseen_txts.append(txt)
        if unseen_txts:
            unseen_matrix = bundle.semantic_vec.transform(unseen_txts)

    semantic: dict[str, dict[str, float]] = {}
    for term in all_terms:
        hits = _offline_semantic_hits(bundle, term, unseen_sigs, unseen_txts, unseen_matrix) if bundle else {}
        t_vec = term_vecs.get(term)
        if t_vec and dish_vecs:
            for sig, d_vec in dish_vecs.items():
                cos = _cosine_numpy(t_vec, d_vec)
                if cos >= 0.74:
                    hits[sig] = max(hits.get(sig, 0.0), cos)
        semantic[term] = hits

    return {
        "bundle": bundle,
        "terms": all_terms,
        "canonical_set": set(canonical_allergens),
        "custom_set": set(custom_allergens),
        "dislike_set": set(active_dislikes),
        "verdicts": verdicts,
        "semantic": semantic,
    }


def evaluate_dish_safety(
    d: dict[str, Any],
    r: dict[str, Any],
    p: Any,
    safety_ctx: dict[str, Any] | None = None,
) -> tuple[list[str], list[str], list[str]]:
    """Evaluate Layers 1-3 cleanly after authoritative labels. Returns (blocks, signals, advisories)."""
    blocks: list[str] = []
    signals: list[str] = []
    advisories: list[str] = []
    sig = dish_signature(d["name"])
    dish_tags = set(d.get("allergens") or [])
    canon_excluded = set(getattr(p, "allergens", []) or [])
    custom_excluded = list(getattr(p, "custom_allergens", []) or [])

    if safety_ctx is None:
        bundle = ensure_trained()
        verdicts: dict[tuple[str, str], dict[str, Any]] = {}
        semantic: dict[str, dict[str, float]] = {}
        dislike_set: set[str] = set()
        if bundle:
            for t in custom_excluded:
                semantic[t] = _offline_semantic_hits(bundle, t, [(sig, f"{d['name']} {r.get('cuisine', '')}")])
    else:
        bundle = safety_ctx.get("bundle")
        verdicts = safety_ctx.get("verdicts") or {}
        semantic = safety_ctx.get("semantic") or {}
        dislike_set = set(safety_ctx.get("dislike_set") or ())

    # Layer 1: Trained scikit-learn Classifier on untagged canonical allergen gaps
    if bundle and canon_excluded:
        probs, attrs = predict_dish_allergens(
            d["name"], r.get("cuisine") or "", d.get("veg_type") or "veg", bool(d.get("jain_friendly"))
        )
        for lbl in sorted(canon_excluded):
            if lbl in dish_tags:
                continue
            prob = probs.get(lbl, 0.0)
            th = bundle.thresholds.get(lbl, 0.85)
            feat_str = ", ".join(attrs.get(lbl, [])[:3]) or "model weights"
            if prob >= th:
                if "Excluded by ML allergen guard" not in blocks:
                    blocks.append("Excluded by ML allergen guard")
                signals.append(f"ml_classifier:{lbl}={prob:.2f} ({feat_str})")
            elif prob >= ADVISORY_FLOOR:
                advisories.append(f"ML advisory: {lbl} ({prob:.2f}; learned features: {feat_str})")

    # Layers 2 + 3: Check canonical missing labels, custom permanent allergies, and active dislikes
    hay_untrusted = " ".join([str(d["name"]), str(r.get("cuisine") or ""), str(r.get("description") or "")]).casefold()
    hay_clean = f"{d['name']} {r.get('cuisine') or ''}".casefold()

    def check_term(term: str, is_dislike: bool) -> None:
        norm = normalize_custom_term(term.replace("_", " ")) or term.casefold()
        verdict = verdicts.get((norm, sig))
        if verdict is not None:
            if verdict["is_derived"] and float(verdict["confidence"]) >= LLM_CONFIDENCE_MIN:
                label = "Excluded by dietary dislike" if is_dislike else "Excluded culinary derivative"
                if label not in blocks:
                    blocks.append(label)
                signals.append(f"semantic_culinary_cache:{norm} ({verdict['reason'] or 'culinary derivation'})")
                return
            # Authoritative Layer 3 negative verdict prevents false vector lookalike blocks (e.g. Almond Milk for dairy)
            if not verdict["is_derived"] and float(verdict["confidence"]) >= LLM_CONFIDENCE_MIN:
                return

        if not is_dislike and _word_boundary_match(norm, hay_untrusted):
            if "Excluded custom allergen" not in blocks:
                blocks.append("Excluded custom allergen")
            signals.append(f"semantic_match:{norm}")
            return
        if is_dislike and _word_boundary_match(norm, hay_clean):
            if "Excluded by dietary dislike" not in blocks:
                blocks.append("Excluded by dietary dislike")
            signals.append(f"semantic_match:{norm}")
            return

        sim = (semantic.get(norm) or {}).get(sig, 0.0)
        if sim >= 0.45:
            label = "Excluded by dietary dislike" if is_dislike else "Excluded custom allergen"
            if label not in blocks:
                blocks.append(label)
            signals.append(f"semantic_vector:{norm}={sim:.2f}")

    for lbl in sorted(canon_excluded):
        if lbl not in dish_tags:
            verdict = verdicts.get((lbl, sig))
            if verdict and verdict["is_derived"] and float(verdict["confidence"]) >= LLM_CONFIDENCE_MIN:
                if "Excluded culinary derivative" not in blocks:
                    blocks.append("Excluded culinary derivative")
                signals.append(f"semantic_culinary_cache:{lbl} ({verdict['reason']})")
            elif _word_boundary_match(lbl.replace("_", " "), hay_clean) and not (
                verdict and not verdict["is_derived"] and float(verdict["confidence"]) >= LLM_CONFIDENCE_MIN
            ):
                if "Excluded custom allergen" not in blocks:
                    blocks.append("Excluded custom allergen")
                signals.append(f"semantic_match:{lbl}")

    for term in custom_excluded:
        check_term(term, is_dislike=False)

    for term in sorted(dislike_set):
        check_term(term, is_dislike=True)

    return blocks, signals, advisories


def top_inferred_matches_for_term(conn, term: str, limit: int = 3) -> list[str]:
    """Return top matching distinct dish names from cached verdicts + Layer 2 vectors for 4x prompts."""
    norm = normalize_custom_term(term.replace("_", " ")) or term.casefold()
    bundle = ensure_trained()
    rows = conn.execute(select(dishes.c.name, restaurants.c.cuisine).join(restaurants, restaurants.c.id == dishes.c.restaurant_id)).mappings().all()
    by_sig: dict[str, str] = {}
    for r in rows:
        sig = dish_signature(r["name"])
        by_sig.setdefault(sig, r["name"])

    verdict_rows = (
        conn.execute(
            select(culinary_inference_cache).where(
                culinary_inference_cache.c.excluded_term == norm,
                culinary_inference_cache.c.is_derived.is_(True),
            )
        )
        .mappings()
        .all()
    )
    picks: list[str] = []
    for vr in verdict_rows:
        dn = by_sig.get(vr["dish_signature"])
        if dn and dn not in picks:
            picks.append(dn)
        if len(picks) >= limit:
            return picks

    if bundle:
        ctx = preload_safety_context(conn, [], [norm], [], [(dish_signature(r["name"]), f"{r['name']} {r['cuisine']}") for r in rows])
        sims = ctx["semantic"].get(norm) or {}
        for sig, _score in sorted(sims.items(), key=lambda kv: -kv[1]):
            dn = by_sig.get(sig)
            if dn and dn not in picks:
                picks.append(dn)
            if len(picks) >= limit:
                break
    return picks[:limit]


async def _fetch_gemini_embeddings(http: httpx.AsyncClient, texts: list[str], model: str) -> dict[str, list[float]]:
    endpoint, key = _embedding_endpoint()
    if not key or not texts:
        return {}
    out: dict[str, list[float]] = {}
    try:
        resp = await http.post(
            endpoint,
            headers={"Authorization": f"Bearer {key}"},
            json={"model": model, "input": texts},
            timeout=5,
        )
        resp.raise_for_status()
        body = resp.json()
        vectors = []
        if isinstance(body.get("data"), list):
            vectors = [item.get("embedding") for item in body["data"]]
        elif isinstance(body.get("embeddings"), list):
            vectors = [item.get("values") for item in body["embeddings"]]
        for txt, vec in zip(texts, vectors):
            if isinstance(vec, list) and vec and all(isinstance(v, (int, float)) for v in vec):
                out[txt] = [float(v) for v in vec]
    except Exception:
        return {}
    return out


async def warm_term_intelligence(terms: list[str]) -> None:
    """When MODEL_API_KEY is configured, lazily cache Layer 2 embeddings & Layer 3 LLM verdicts."""
    from .genie import _extract_json_object, _fallback_provider, _is_retryable_llm_error, _primary_provider, configured

    clean_terms = sorted({normalize_custom_term(t.replace("_", " ")) for t in terms if t})
    clean_terms = [t for t in clean_terms if t]
    if not clean_terms:
        return
    bundle = ensure_trained()

    # Collect unique base dish names from live SQL table cleanly before releasing connection.
    with engine.connect() as conn:
        live_rows = conn.execute(
            select(dishes.c.name, restaurants.c.cuisine)
            .join(restaurants, restaurants.c.id == dishes.c.restaurant_id)
            .order_by(dishes.c.id)
        ).mappings().all()
        unique_dishes: dict[str, str] = {}
        sigs_by_base: dict[str, list[str]] = {}
        base_rep_name: dict[str, str] = {}
        for r in live_rows:
            sig = dish_signature(r["name"])
            unique_dishes.setdefault(sig, r["name"])
            base = r["name"].partition("(")[0].strip()
            base_sig = dish_signature(base)
            sigs_by_base.setdefault(base_sig, [])
            if sig not in sigs_by_base[base_sig]:
                sigs_by_base[base_sig].append(sig)
            base_rep_name.setdefault(base_sig, base)

        emb_model = embedding_model_name()
        needed_emb_keys = [f"term:{t}" for t in clean_terms] + [f"dish:{s}" for s in unique_dishes]
        existing_emb = set(
            conn.scalars(
                select(culinary_embeddings.c.text_key).where(
                    culinary_embeddings.c.model_name == emb_model,
                    culinary_embeddings.c.text_key.in_(needed_emb_keys),
                )
            ).all()
        )
        to_embed: list[tuple[str, str]] = []
        for t in clean_terms:
            k = f"term:{t}"
            if k not in existing_emb:
                to_embed.append((k, t))
        for sig, name in unique_dishes.items():
            k = f"dish:{sig}"
            if k not in existing_emb:
                to_embed.append((k, name))

        primary_model = os.getenv("MODEL_NAME", "").strip() or "llm"
        existing_verdicts = {
            (r["excluded_term"], r["dish_signature"])
            for r in conn.execute(
                select(culinary_inference_cache.c.excluded_term, culinary_inference_cache.c.dish_signature).where(
                    culinary_inference_cache.c.excluded_term.in_(clean_terms),
                    culinary_inference_cache.c.model_name == primary_model,
                )
            ).mappings()
        }

    if not configured():
        return

    async with httpx.AsyncClient(timeout=8, trust_env=False) as http:
        if to_embed:
            for start in range(0, min(len(to_embed), 300), 100):
                chunk = to_embed[start : start + 100]
                raw_inputs = list(dict.fromkeys(raw for _, raw in chunk))
                vectors_by_raw = await _fetch_gemini_embeddings(http, raw_inputs, emb_model)
                if vectors_by_raw:
                    now = int(time.time())
                    with transaction() as db:
                        for key, raw in chunk:
                            vec = vectors_by_raw.get(raw)
                            if not vec:
                                continue
                            row = db.execute(
                                select(culinary_embeddings).where(
                                    culinary_embeddings.c.text_key == key,
                                    culinary_embeddings.c.model_name == emb_model,
                                )
                            ).first()
                            if row:
                                db.execute(
                                    culinary_embeddings.update()
                                    .where(culinary_embeddings.c.text_key == key, culinary_embeddings.c.model_name == emb_model)
                                    .values(vector_json=vec, updated_at=now)
                                )
                            else:
                                db.execute(
                                    culinary_embeddings.insert().values(
                                        text_key=key, model_name=emb_model, vector_json=vec, updated_at=now
                                    )
                                )

        # Layer 3: evaluate uncached base dish families + dynamic dishes per term in ONE bounded JSON LLM call
        providers = [_primary_provider()]
        fb = _fallback_provider()
        if fb:
            providers.append(fb)

        for term in clean_terms:
            uncached_bases = [
                b_sig
                for b_sig, child_sigs in sigs_by_base.items()
                if any((term, cs) not in existing_verdicts for cs in child_sigs)
            ]
            if not uncached_bases:
                continue
            if bundle:
                with engine.connect() as conn:
                    ctx = preload_safety_context(conn, [], [term], [], [(b, base_rep_name[b]) for b in uncached_bases])
                sims = ctx["semantic"].get(term) or {}
                uncached_bases.sort(key=lambda s: (-sims.get(s, 0.0), s))
            batch_names = [base_rep_name[s] for s in uncached_bases[:60]]
            if not batch_names:
                continue

            sys_prompt = (
                "You are a culinary allergen and ingredient analyst. Given an excluded term and candidate dish names, "
                "determine which dishes genuinely contain or culinarily derive from that term in Indian or global cuisine "
                "(accounting for regional culinary ingredients and derived sauces/pastes). "
                "Explicitly set is_derived=false for false lookalikes (such as plant milks for 'dairy', "
                "or vegetable items for 'egg'). Return ONLY valid JSON matching "
                '{"items":[{"dish_name":"...","is_derived":true,"confidence":0.95,"reason":"short reason"}]}.'
            )
            user_prompt = json.dumps({"excluded_term": term, "dishes": batch_names})
            verdicts_out: CulinaryVerdictBatch | None = None
            used_model = primary_model
            for idx, prov in enumerate(providers):
                headers = {"Authorization": "Bearer " + prov["api_key"]}
                base = prov["base_url"]
                model = prov["model"]
                used_model = model
                try:
                    if prov["format"] == "chat_completions":
                        resp = await http.post(
                            base + "/chat/completions",
                            headers=headers,
                            json={
                                "model": model,
                                "messages": [{"role": "system", "content": sys_prompt}, {"role": "user", "content": user_prompt}],
                                "max_tokens": 700,
                                "temperature": 0,
                            },
                        )
                        resp.raise_for_status()
                        raw = resp.json()["choices"][0]["message"].get("content") or ""
                    else:
                        resp = await http.post(
                            base + "/responses",
                            headers=headers,
                            json={
                                "model": model,
                                "input": [{"role": "developer", "content": sys_prompt}, {"role": "user", "content": user_prompt}],
                                "max_output_tokens": 700,
                                "store": False,
                                "stream": False,
                            },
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
                    if obj:
                        verdicts_out = CulinaryVerdictBatch.model_validate(obj)
                        break
                except Exception as exc:
                    if idx == 0 and fb and _is_retryable_llm_error(exc):
                        continue
                    verdicts_out = None
                    break

            if verdicts_out and verdicts_out.items:
                now = int(time.time())
                evaluated_bases = {dish_signature(n) for n in batch_names}
                with transaction() as db:
                    seen_sigs: set[str] = set()
                    for item in verdicts_out.items:
                        sig = dish_signature(item.dish_name)
                        base_k = dish_signature(item.dish_name.partition("(")[0].strip())
                        target_sigs = set(sigs_by_base.get(base_k, []))
                        if sig in unique_dishes:
                            target_sigs.add(sig)
                        if not target_sigs:
                            continue
                        seen_sigs.update(target_sigs)
                        vals = dict(
                            is_derived=item.is_derived,
                            confidence=float(item.confidence),
                            reason=item.reason or "LLM culinary inference",
                            verified_by="llm_reasoner",
                            updated_at=now,
                        )
                        for ts in target_sigs:
                            for m_name in ({primary_model, used_model} - {""}):
                                exists = db.execute(
                                    select(culinary_inference_cache).where(
                                        culinary_inference_cache.c.excluded_term == term,
                                        culinary_inference_cache.c.dish_signature == ts,
                                        culinary_inference_cache.c.model_name == m_name,
                                    )
                                ).first()
                                if exists:
                                    db.execute(
                                        culinary_inference_cache.update()
                                        .where(
                                            culinary_inference_cache.c.excluded_term == term,
                                            culinary_inference_cache.c.dish_signature == ts,
                                            culinary_inference_cache.c.model_name == m_name,
                                        )
                                        .values(**vals)
                                    )
                                else:
                                    db.execute(
                                        culinary_inference_cache.insert().values(
                                            excluded_term=term, dish_signature=ts, model_name=m_name, **vals
                                        )
                                    )
                    # Record negative cache for evaluated bases omitted from positive JSON items if partial list returned.
                    for b_sig in evaluated_bases:
                        for ts in sigs_by_base.get(b_sig, []):
                            if ts in seen_sigs:
                                continue
                            for m_name in ({primary_model, used_model} - {""}):
                                exists = db.execute(
                                    select(culinary_inference_cache).where(
                                        culinary_inference_cache.c.excluded_term == term,
                                        culinary_inference_cache.c.dish_signature == ts,
                                        culinary_inference_cache.c.model_name == m_name,
                                    )
                                ).first()
                                if not exists:
                                    db.execute(
                                        culinary_inference_cache.insert().values(
                                            excluded_term=term,
                                            dish_signature=ts,
                                            model_name=m_name,
                                            is_derived=False,
                                            confidence=0.80,
                                            reason="Not derived in evaluated batch",
                                            verified_by="llm_reasoner",
                                            updated_at=now,
                                        )
                                    )


async def clarify_out_of_catalogue_query(
    query_text: str,
    profile_dict: dict[str, Any],
    active_dislikes: list[str],
    eligible_menus: list[dict[str, Any]],
) -> dict[str, Any]:
    """Check out-of-database dish requests against ML/Embeddings/LLM rules & suggest closest eligible matches."""
    bundle = ensure_trained()
    clean_q = " ".join(query_text.strip().split())
    canon_excluded = sorted({str(a) for a in (profile_dict.get("allergens") or [])})
    custom_excluded = sorted({str(a) for a in (profile_dict.get("custom_allergens") or [])})
    dislikes = sorted({str(a) for a in active_dislikes})

    conflict_reasons: list[str] = []
    if bundle and canon_excluded:
        probs, attrs = predict_dish_allergens(clean_q, "", str(profile_dict.get("diet") or "veg"), False)
        for lbl in canon_excluded:
            p_val = probs.get(lbl, 0.0)
            if p_val >= 0.50:
                feat_str = ", ".join(attrs.get(lbl, [])[:3]) or "learned TF-IDF weights"
                conflict_reasons.append(f"ml_classifier: {lbl} risk ({p_val:.2f}; {feat_str})")

    # Also check Layer 2 word-boundary / semantic similarity and Layer 3 cache against all active exclusions.
    all_terms = sorted({normalize_custom_term(t.replace("_", " ")) or t.casefold() for t in (*canon_excluded, *custom_excluded, *dislikes) if t})
    sig_q = dish_signature(clean_q)
    if all_terms:
        with engine.connect() as conn:
            verdicts = conn.execute(
                select(culinary_inference_cache).where(
                    culinary_inference_cache.c.excluded_term.in_(all_terms),
                    culinary_inference_cache.c.dish_signature == sig_q,
                )
            ).mappings().all()
            for v in verdicts:
                if v["is_derived"] and float(v["confidence"]) >= LLM_CONFIDENCE_MIN:
                    conflict_reasons.append(f"semantic_culinary_cache: {v['excluded_term']} ({v['reason']})")
            for term in all_terms:
                if _word_boundary_match(term, clean_q):
                    conflict_reasons.append(f"semantic_match: contains '{term}'")
                elif bundle:
                    q_vec = bundle.semantic_vec.transform([clean_q])
                    t_vec = bundle.semantic_vec.transform([term])
                    cos = float(cosine_similarity(q_vec, t_vec)[0, 0])
                    if cos >= 0.45 and min((len(w) for w in term.split()), default=0) > 4:
                        conflict_reasons.append(f"semantic_vector: '{term}' cosine={cos:.2f}")

    # Rank closest eligible in-city dishes strictly among ALREADY-ELIGIBLE items in candidate_menus.
    eligible_dishes = [
        {"restaurant": m["name"], "cuisine": m["cuisine"], **d}
        for m in eligible_menus
        for d in m.get("dishes", [])
        if not d.get("restrictions")
    ]
    closest: list[dict[str, Any]] = []
    if bundle and eligible_dishes:
        q_vec = bundle.semantic_vec.transform([clean_q])
        cand_texts = [f"{d['name']} {d['cuisine']}" for d in eligible_dishes]
        c_mat = bundle.semantic_vec.transform(cand_texts)
        sims = cosine_similarity(q_vec, c_mat)[0]
        ranked = sorted(
            zip(sims, eligible_dishes),
            key=lambda pair: (-float(pair[0]), -float(pair[1]["rating"]), int(pair[1]["price"]), int(pair[1]["eta_min"])),
        )
        seen_names: set[str] = set()
        for score, item in ranked:
            base = item["name"].partition("(")[0].strip()
            if base in seen_names:
                continue
            seen_names.add(base)
            closest.append({**item, "similarity": round(float(score), 3)})
            if len(closest) >= 3:
                break

    dedup_conflicts = list(dict.fromkeys(conflict_reasons))
    return {
        "query": clean_q,
        "conflict": bool(dedup_conflicts),
        "conflict_reasons": dedup_conflicts,
        "closest_eligible": closest,
    }


def measure_rss_mb() -> float:
    """Measure current process resident set size in MiB across Windows & Linux cleanly."""
    if sys.platform == "win32":
        import ctypes
        from ctypes import wintypes

        class PROCESS_MEMORY_COUNTERS(ctypes.Structure):
            _fields_ = [
                ("cb", wintypes.DWORD),
                ("PageFaultCount", wintypes.DWORD),
                ("PeakWorkingSetSize", ctypes.c_size_t),
                ("WorkingSetSize", ctypes.c_size_t),
                ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPagedPoolUsage", ctypes.c_size_t),
                ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
                ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                ("PagefileUsage", ctypes.c_size_t),
                ("PeakPagefileUsage", ctypes.c_size_t),
            ]

        pmc = PROCESS_MEMORY_COUNTERS()
        pmc.cb = ctypes.sizeof(pmc)
        k32 = ctypes.windll.kernel32
        k32.GetCurrentProcess.restype = wintypes.HANDLE
        k32.K32GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.POINTER(PROCESS_MEMORY_COUNTERS), wintypes.DWORD]
        k32.K32GetProcessMemoryInfo.restype = wintypes.BOOL
        proc = k32.GetCurrentProcess()
        if k32.K32GetProcessMemoryInfo(proc, ctypes.byref(pmc), pmc.cb):
            return round(pmc.WorkingSetSize / (1024 * 1024), 2)
        return 0.0
    try:
        with open("/proc/self/statm", "r", encoding="utf8") as f:
            pages = int(f.read().split()[1])
        return round(pages * os.sysconf("SC_PAGE_SIZE") / (1024 * 1024), 2)
    except Exception:
        return 0.0
