"""Multilingual NLP translation via the official Bhashini ULCA pipeline API."""
from __future__ import annotations

import os
import threading
import time
from typing import Literal

import httpx
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool

from . import auth

DEFAULT_CONFIG_URL = "https://meity-auth.ulcacontrib.org/ulca/apis/v0/model/getModelsPipeline"
DEFAULT_INFERENCE_URL = "https://dhruva-api.bhashini.gov.in/services/inference/pipeline"
DEFAULT_PIPELINE_ID = "64392f96daac500b11799a09"
CACHE_TTL = 900

LANGUAGES: dict[str, str] = {
    "en": "English",
    "hi": "हिन्दी (Hindi)",
    "bn": "বাংলা (Bengali)",
    "ta": "தமிழ் (Tamil)",
    "te": "తెలుగు (Telugu)",
    "kn": "ಕನ್ನಡ (Kannada)",
    "ml": "മലയാളം (Malayalam)",
    "gu": "ગુજરાતી (Gujarati)",
    "pa": "ਪੰਜਾਬੀ (Punjabi)",
    "or": "ଓଡ଼ିଆ (Odia)",
    "mr": "मराठी (Marathi)",
    "as": "অসমীয়া (Assamese)",
    "ur": "اردو (Urdu)",
}

SCRIPT_RANGES: tuple[tuple[int, int, str], ...] = (
    (0x0900, 0x097F, "hi"),  # Devanagari (Hindi / Marathi when not specified)
    (0x0980, 0x09FF, "bn"),  # Bengali / Assamese
    (0x0A00, 0x0A7F, "pa"),  # Gurmukhi (Punjabi)
    (0x0A80, 0x0AFF, "gu"),  # Gujarati
    (0x0B00, 0x0B7F, "or"),  # Odia
    (0x0B80, 0x0BFF, "ta"),  # Tamil
    (0x0C00, 0x0C7F, "te"),  # Telugu
    (0x0C80, 0x0CFF, "kn"),  # Kannada
    (0x0D00, 0x0D7F, "ml"),  # Malayalam
    (0x0600, 0x06FF, "ur"),  # Arabic / Urdu
)

SAME_SCRIPT_LANGS: dict[str, set[str]] = {
    "hi": {"hi", "mr"},
    "bn": {"bn", "as"},
}

LanguageCode = Literal[
    "auto", "en", "hi", "bn", "ta", "te", "kn", "ml", "gu", "pa", "or", "mr", "as", "ur"
]

router = APIRouter()
_cache_lock = threading.Lock()
_pipeline_cache: dict[tuple[str, str], tuple[float, str, str, str, str]] = {}


class TranslationError(RuntimeError):
    """Raised when Bhashini translation is unconfigured or fails."""


class TranslationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    text: str = Field(min_length=1, max_length=1000)
    source_lang: LanguageCode = "auto"
    target_lang: Literal["en", "hi", "bn", "ta", "te", "kn", "ml", "gu", "pa", "or", "mr", "as", "ur"] = "en"


class TranslationResult(BaseModel):
    text: str
    source_lang: str
    target_lang: str
    provider: str = "bhashini"


def bhashini_configured() -> bool:
    has_ulca = bool(os.getenv("BHASHINI_USER_ID") and os.getenv("BHASHINI_ULCA_API_KEY"))
    has_direct = bool(os.getenv("BHASHINI_INFERENCE_API_KEY"))
    return has_ulca or has_direct


def detect_script_language(text: str) -> str:
    """Detect Indic script by Unicode block; Latin/ASCII text stays 'en' (English/Hinglish)."""
    for ch in text:
        code = ord(ch)
        for lo, hi, lang in SCRIPT_RANGES:
            if lo <= code <= hi:
                return lang
    return "en"


def resolve_input_language(text: str, preferred: str = "auto") -> str:
    detected = detect_script_language(text)
    if detected == "en":
        return "en"
    if preferred in SAME_SCRIPT_LANGS.get(detected, set()):
        return preferred
    return detected


def clear_cache() -> None:
    with _cache_lock:
        _pipeline_cache.clear()


async def _fetch_pipeline_config(
    http: httpx.AsyncClient, source_lang: str, target_lang: str
) -> tuple[str, str, str, str]:
    pair = (source_lang, target_lang)
    now = time.monotonic()
    with _cache_lock:
        cached = _pipeline_cache.get(pair)
        if cached and cached[0] > now:
            return cached[1], cached[2], cached[3], cached[4]

    direct_key = os.getenv("BHASHINI_INFERENCE_API_KEY", "").strip()
    if direct_key and not (os.getenv("BHASHINI_USER_ID") and os.getenv("BHASHINI_ULCA_API_KEY")):
        endpoint = os.getenv("BHASHINI_INFERENCE_URL", DEFAULT_INFERENCE_URL).strip()
        service_id = os.getenv("BHASHINI_SERVICE_ID", "").strip()
        return endpoint, "Authorization", direct_key, service_id

    user_id = os.getenv("BHASHINI_USER_ID", "").strip()
    ulca_key = os.getenv("BHASHINI_ULCA_API_KEY", "").strip()
    if not (user_id and ulca_key):
        raise TranslationError("Bhashini translation credentials are not configured.")

    config_url = os.getenv("BHASHINI_CONFIG_URL", DEFAULT_CONFIG_URL).strip()
    pipeline_id = os.getenv("BHASHINI_PIPELINE_ID", DEFAULT_PIPELINE_ID).strip()
    payload: dict = {
        "pipelineTasks": [
            {
                "taskType": "translation",
                "config": {
                    "language": {
                        "sourceLanguage": source_lang,
                        "targetLanguage": target_lang,
                    }
                },
            }
        ],
    }
    if pipeline_id:
        payload["pipelineRequestConfig"] = {"pipelineId": pipeline_id}

    headers = {
        "Content-Type": "application/json",
        "userID": user_id,
        "ulcaApiKey": ulca_key,
    }
    resp = await http.post(config_url, headers=headers, json=payload)
    resp.raise_for_status()
    data = resp.json()

    endpoint_info = data.get("pipelineInferenceAPIEndPoint") or {}
    callback_url = endpoint_info.get("callbackUrl") or os.getenv(
        "BHASHINI_INFERENCE_URL", DEFAULT_INFERENCE_URL
    )
    key_info = endpoint_info.get("inferenceApiKey") or {}
    header_name = key_info.get("name") or "Authorization"
    header_value = key_info.get("value") or direct_key
    service_id = os.getenv("BHASHINI_SERVICE_ID", "").strip()
    if not service_id:
        for task in data.get("pipelineResponseConfig") or []:
            if task.get("taskType") == "translation" and task.get("config"):
                service_id = task["config"][0].get("serviceId", "")
                break

    if not callback_url or not header_value or not service_id:
        raise TranslationError(
            f"Bhashini has no active translation pipeline for {source_lang}->{target_lang}."
        )

    with _cache_lock:
        _pipeline_cache[pair] = (now + CACHE_TTL, callback_url, header_name, header_value, service_id)
    return callback_url, header_name, header_value, service_id


async def translate(text: str, source_lang: str = "auto", target_lang: str = "en") -> TranslationResult:
    cleaned = text.strip()
    if not cleaned:
        return TranslationResult(text="", source_lang="en", target_lang=target_lang)
    src = resolve_input_language(cleaned, source_lang) if source_lang == "auto" else source_lang
    if src == target_lang:
        return TranslationResult(text=cleaned, source_lang=src, target_lang=target_lang)
    if not bhashini_configured():
        raise TranslationError("Bhashini translation is not configured on the server.")

    try:
        async with httpx.AsyncClient(timeout=15, trust_env=False) as http:
            callback_url, header_name, header_value, service_id = await _fetch_pipeline_config(
                http, src, target_lang
            )
            task_config: dict = {
                "language": {"sourceLanguage": src, "targetLanguage": target_lang}
            }
            if service_id:
                task_config["serviceId"] = service_id
            compute_payload = {
                "pipelineTasks": [{"taskType": "translation", "config": task_config}],
                "inputData": {"input": [{"source": cleaned}]},
            }
            headers = {"Content-Type": "application/json", header_name: header_value}
            resp = await http.post(callback_url, headers=headers, json=compute_payload)
            if resp.status_code in (401, 403):
                with _cache_lock:
                    _pipeline_cache.pop((src, target_lang), None)
            resp.raise_for_status()
            body = resp.json()
    except TranslationError:
        raise
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        raise TranslationError("Bhashini translation request failed. Please retry.") from exc

    try:
        target_text = body["pipelineResponse"][0]["output"][0]["target"]
    except (KeyError, IndexError, TypeError) as exc:
        raise TranslationError("Bhashini returned an unexpected response.") from exc
    if not isinstance(target_text, str) or not target_text.strip():
        raise TranslationError("Bhashini returned an empty translation.")
    return TranslationResult(text=target_text.strip(), source_lang=src, target_lang=target_lang)


@router.get("/api/languages")
def list_languages():
    return {"configured": bhashini_configured(), "provider": "bhashini", "languages": LANGUAGES}


@router.post("/api/translate")
async def translate_endpoint(request: Request, body: TranslationRequest) -> TranslationResult:
    auth.rate(request, "translate", 60)
    credential = auth.authorization(request)
    if not await run_in_threadpool(auth.transport_identity, credential):
        raise HTTPException(401, "Session expired. Sign in or refresh guest preview.")
    try:
        return await translate(body.text, body.source_lang, body.target_lang)
    except TranslationError as exc:
        raise HTTPException(503, str(exc)) from exc
