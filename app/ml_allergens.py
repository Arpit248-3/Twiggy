"""Zero-dictionary 3-Layer ML classifier, semantic embedding similarity, and cached LLM culinary reasoner."""
from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
import gc
import json
import math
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
from .migrations import culinary_embeddings, culinary_inference_cache, ml_reports, transaction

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
    fitted_rows: dict
    probe: dict | None = None
    offline_predictions: list | None = None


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


class _Constant:
    """Single-class training folds have no logistic decision boundary."""
    def __init__(self,value,size):
        self.value=value
        self.coef_=np.zeros((1,size))

    def predict_proba(self,x):
        return np.tile([1-self.value,self.value],(x.shape[0],1))


def label_metrics(labels,y,pred):
    p,r,f,s=precision_recall_fscore_support(y,pred,average=None,zero_division=0)
    return {name:dict(precision=round(float(p[j]),4),recall=round(float(r[j]),4),
                     f1=round(float(f[j]),4),support=int(s[j]),threshold=.85)
            for j,name in enumerate(labels)}


class _FastOVR:
    def __init__(self, estimators: list[LogisticRegression]) -> None:
        self.estimators_ = estimators

    def predict_proba(self, X: Any) -> np.ndarray:
        return np.column_stack([est.predict_proba(X)[:, 1] for est in self.estimators_])


def store_report(layer,metrics,rows):
    # Bounded SQL snapshot, overwritten on refit. No user data or raw vectors.
    with transaction() as db:
        data=dict(metrics=metrics,predictions=rows,trained_at=int(time.time()))
        if db.scalar(select(ml_reports.c.layer).where(ml_reports.c.layer==layer)):
            db.execute(ml_reports.update().where(ml_reports.c.layer==layer).values(**data))
        else:
            db.execute(ml_reports.insert().values(layer=layer,**data))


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
            ("char", TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 5), max_features=1800, dtype=np.float32, sublinear_tf=True)),
        ])
        feat = FeatureUnion([
            ("raw", "passthrough"),
            ("svd", Pipeline([("r", TruncatedSVD(n_components=16, n_iter=2, random_state=42)), ("n", Normalizer())])),
        ])
        feat.set_params(transformer_weights={"raw":1.0,"svd":0.5})
        return tf, feat

    # Index equal rows once. Each vectorizer and decomposition sees its training split only.
    uniques = list(dict.fromkeys(texts))
    lookup = {t:i for i,t in enumerate(uniques)}
    ids = np.asarray([lookup[t] for t in texts])

    def design(train, test):
        unique = np.unique(ids[train])
        val, inv = np.unique(ids[test], return_inverse=True)
        tf, feat = make_featurizers()
        x = feat.fit_transform(tf.fit_transform([uniques[i] for i in unique]))
        v = feat.transform(tf.transform([uniques[i] for i in val])) if len(val) else None
        # Keep distinct label sets separate even for identical text.
        keys, rep, weights = np.unique(np.column_stack((ids[train],Y[train])),axis=0,
                                       return_index=True,return_counts=True)
        return tf, feat, x[np.searchsorted(unique,keys[:,0])], Y[train[rep]], weights, v, inv

    def fit(data, c):
        _, _, x, labels_y, weights, _, _ = data
        models = []
        for j in range(Y.shape[1]):
            y=labels_y[:,j]
            if y.min()==y.max():
                models.append(_Constant(y[0],x.shape[1]))
                continue
            models.append(LogisticRegression(class_weight="balanced",max_iter=250,tol=1e-3,
                          C=c,solver="liblinear",random_state=42).fit(x,y,sample_weight=weights))
        return _FastOVR(models)

    def predict(data, c):
        return fit(data,c).predict_proba(data[-2])[data[-1]]

    def tune(indices):
        inner=GroupKFold(2)
        settings=(0.35,1.5)
        probs=np.zeros((len(settings),len(indices),len(labels)),dtype=np.float32)
        for tr,te in inner.split(indices,groups=np.asarray(groups)[indices]):
            split=design(indices[tr],indices[te])
            for k,c in enumerate(settings):
                probs[k,te]=predict(split,c)
        y=Y[indices].astype(bool)
        candidates=[]
        for k,c in enumerate(settings):
            for th in (.3,.4,.5,.6):
                mask=probs[k]>=th
                f1=(2*(mask & y).sum(0)/np.maximum(1,mask.sum(0)+y.sum(0))).mean()
                candidates.append((f1,c,th))
        return max(candidates)[1:]

    idx_all=np.arange(len(rows))
    i_tr,i_te=train_test_split(idx_all,test_size=.2,random_state=42)
    P_te=predict(design(i_tr,i_te),1.5)
    Y_te=Y[i_te]
    thresholds={lbl:.85 for lbl in labels}
    per_allergen=label_metrics(labels,Y_te,P_te>=.85)
    oof_probs=np.zeros_like(Y,dtype=np.float32)
    selections=[]
    for tr,te in GroupKFold(2).split(idx_all,groups=groups):
        c,th=tune(tr)
        selections.append(dict(C=c,threshold=th))
        oof_probs[te]=predict(design(tr,te),c)>=th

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
    # Use the modal inner-fold regularization. Outer scores never select parameters.
    selected_c=max(sorted({s["C"] for s in selections}),key=lambda c:sum(s["C"]==c for s in selections))
    full=design(idx_all,idx_all[:0])
    prod_tf,prod_feat=full[:2]
    prod_clf=fit(full,selected_c)
    fitted=prod_clf.predict_proba(full[2])
    keys=np.unique(np.column_stack((ids,Y)),axis=0)
    predictions=[(uniques[row[0]],prob.tolist()) for row,prob in zip(keys,fitted)]
    # Reuse the final classifier's batch inference for unchanged catalogue items.
    # Keep the sparse raw features for explanations and use the normal path for new dishes.
    raw = full[2][:, :len(prod_tf.get_feature_names_out())].tocsr()
    fitted_rows = {text: (raw[i], fitted[i]) for i, (text, _) in enumerate(predictions)}
    del full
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
        "inner_selection": selections,
        "production_C": selected_c,
        "embedding_probe_unseen_macro_f1": None,
        "embedding_probe_status": "offline_fallback",
        "active_layer_stack": ["catalogue","tfidf_svd","semantic_similarity","cached_verdicts"],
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
        fitted_rows=fitted_rows,
    )
    bundle.offline_predictions=predictions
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
    from . import ml_eta
    bundle = ensure_trained(force=force)
    rss = measure_rss_mb()
    eta_m = ml_eta.get_eta_calibration_metrics()
    if bundle is None:
        return {"ready": False, "per_allergen": {}, "macro_f1": 0.0, "rss_mb": rss, **eta_m}
    return {"ready": True, **bundle.metrics, "rss_mb": rss, **eta_m}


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
    text = dish_text(name, cuisine, veg_type, jain_friendly)
    known = bundle.fitted_rows.get(text)
    if known is None:
        X_raw = bundle.tfidf_vec.transform([text])
        X_full = bundle.classifier_vec.transform(X_raw)
        probs_row = bundle.classifier.predict_proba(X_full)[0]
    else:
        X_raw, probs_row = known
    if bundle.probe:
        extra=bundle.probe.get((dish_signature(name),veg_type,jain_friendly,cuisine))
        if extra is not None:
            probs_row=np.maximum(probs_row,extra)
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
            indexed=sorted(body["data"],key=lambda r:r.get("index",0))
            if any("index" in row and row["index"]!=i for i,row in enumerate(indexed)):
                return {}
            vectors = [item.get("embedding") for item in indexed]
        elif isinstance(body.get("embeddings"), list):
            vectors = [item.get("values") for item in body["embeddings"]]
        if len(vectors)!=len(texts):
            return {}
        for txt, vec in zip(texts, vectors):
            if isinstance(vec, list) and vec and all(isinstance(v, (int, float)) and math.isfinite(v) for v in vec):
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
        from .genie import _resting          # a provider that just refused is left alone for a while
        providers = [p for p in providers if not _resting(p)]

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
                with transaction() as db:
                    for item in verdicts_out.items:
                        sig = dish_signature(item.dish_name)
                        base_k = dish_signature(item.dish_name.partition("(")[0].strip())
                        target_sigs = set(sigs_by_base.get(base_k, []))
                        if sig in unique_dishes:
                            target_sigs.add(sig)
                        if not target_sigs:
                            continue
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
                    # Missing outputs are unknown. Never infer a negative from omission.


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
    """Measure current process resident set size in MiB across Linux (Render) & Windows cleanly."""
    try:
        import psutil  # type: ignore
        return round(psutil.Process(os.getpid()).memory_info().rss / (1024 * 1024), 2)
    except Exception:
        pass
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
        with open("/proc/self/status", "r", encoding="utf8") as f:
            for line in f:
                if line.startswith("VmRSS:"):
                    parts = line.split()
                    if len(parts) >= 2:
                        return round(int(parts[1]) / 1024.0, 2)
    except Exception:
        pass
    try:
        with open("/proc/self/statm", "r", encoding="utf8") as f:
            pages = int(f.read().split()[1])
        return round(pages * os.sysconf("SC_PAGE_SIZE") / (1024 * 1024), 2)
    except Exception:
        pass
    try:
        import resource  # type: ignore
        return round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024.0, 2)
    except Exception:
        return 0.0

def fit_probe(vectors,meta,y,groups):
    """Cross-fit on distinct signatures with fold-local TruncatedSVD(<=32) & fast liblinear."""
    from sklearn.preprocessing import OneHotEncoder,normalize
    from sklearn.multiclass import OneVsRestClassifier
    dense=normalize(np.asarray(vectors,dtype=np.float32))
    meta=np.asarray(meta)
    predictions=np.zeros_like(y)
    def run(tr,te):
        enc=OneHotEncoder(handle_unknown="ignore",sparse_output=False,dtype=np.float32)
        enc.fit(meta[tr])
        k=min(32,max(2,len(tr)-1))
        if dense.shape[1]>k:
            svd=TruncatedSVD(n_components=k,random_state=0).fit(dense[tr])
            emb_tr=normalize(svd.transform(dense[tr]).astype(np.float32))
            emb_te=normalize(svd.transform(dense[te]).astype(np.float32))
        else:
            emb_tr=dense[tr]
            emb_te=dense[te]
        def feat_block(emb_block,idx):
            return np.column_stack([emb_block,enc.transform(meta[idx])])
        clf=OneVsRestClassifier(LogisticRegression(class_weight="balanced",C=1.5,solver="liblinear",max_iter=300,random_state=0))
        return clf.fit(feat_block(emb_tr,tr),y[tr]).predict_proba(feat_block(emb_te,te))
    for train,test in GroupKFold(2).split(dense,groups=groups):
        if set(groups[train]) & set(groups[test]):
            raise ValueError("Family overlap")
        predictions[test]=run(train,test)>=.5
    score=precision_recall_fscore_support(y,predictions,average="macro",zero_division=0)[2]
    indices=np.arange(len(y))
    return float(score),run(indices,indices)


def refresh_probe(bundle):
    model=embedding_model_name()
    with engine.connect() as db:
        q=select(culinary_embeddings.c.text_key,culinary_embeddings.c.vector_json).where(
            culinary_embeddings.c.model_name==model,culinary_embeddings.c.text_key.like("dish:%"))
        cache={k[5:]:np.asarray(v,np.float32) for k,v in db.execute(q)}
        if not set(bundle.dish_signatures)<=cache.keys():
            return False
        rows=db.execute(select(dishes.c.name,dishes.c.veg_type,dishes.c.jain_friendly,
            restaurants.c.cuisine,dishes.c.allergens).join(restaurants)).all()
    distinct=list(dict.fromkeys((dish_signature(r.name),r.veg_type,r.jain_friendly,r.cuisine,
                                tuple(sorted(r.allergens))) for r in rows if r.allergens is not None))
    vecs=[cache.get(r[0]) for r in distinct]
    if any(v is None or v.ndim!=1 or len(v)!=len(vecs[0]) or not np.isfinite(v).all()
           or not np.linalg.norm(v) for v in vecs):
        return False
    meta=[r[1:4] for r in distinct]
    groups=np.array([r[0].partition("(")[0].strip() for r in distinct])
    y=np.array([[t in r[4] for t in bundle.labels] for r in distinct],dtype=np.int8)
    started=time.monotonic()
    score,prob=fit_probe(vecs,meta,y,groups)
    bundle.probe={r[:4]:p for r,p in zip(distinct,prob)}
    bundle.metrics.update(embedding_probe_status="cached",embedding_probe_unseen_macro_f1=round(score,4),
        embedding_probe_train_seconds=round(time.monotonic()-started,3),
        active_layer_stack=[*bundle.metrics["active_layer_stack"],"embedding_probe"])
    store_report(model,bundle.metrics,[(list(k),p.tolist()) for k,p in bundle.probe.items()])
    _predict_cached.cache_clear()
    gc.collect()
    return True


async def warm_embeddings():
    import asyncio
    bundle=await asyncio.to_thread(ensure_trained)
    if not bundle or bundle.probe:
        return bool(bundle)
    await asyncio.to_thread(store_report,"offline",bundle.metrics,bundle.offline_predictions)
    model=embedding_model_name()
    with engine.connect() as db:
        existing=set(db.scalars(select(culinary_embeddings.c.text_key).where(
            culinary_embeddings.c.model_name==model)))
    missing=[s for s in bundle.dish_signatures if "dish:"+s not in existing]
    if missing and not _embedding_endpoint()[1]:
        return False
    async with httpx.AsyncClient(timeout=8,trust_env=False) as http:
        for i in range(0,len(missing),32):
            batch=missing[i:i+32]
            vectors=await _fetch_gemini_embeddings(http,batch,model)
            if not vectors:
                return False
            with transaction() as db:
                for sig,v in vectors.items():
                    if not np.isfinite(v).all() or not np.linalg.norm(v):
                        continue
                    key="dish:"+sig
                    if not db.scalar(select(culinary_embeddings.c.text_key).where(
                        culinary_embeddings.c.model_name==model,culinary_embeddings.c.text_key==key)):
                        db.execute(culinary_embeddings.insert().values(text_key=key,model_name=model,
                            vector_json=v,updated_at=int(time.time())))
    return await asyncio.to_thread(refresh_probe,bundle)
