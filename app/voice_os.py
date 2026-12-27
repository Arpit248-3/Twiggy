"""Agentic voice layer — HTTP glue (Milestone 2).

The decisions live in `app/voice_intent.py` (pure, unit-tested). This module adds the routes:

* `POST /api/voice/intent`  text (+ a little context) in -> what the voice agent should do:
  navigate / close / sleep / sign-in help / an app control / a payment option / hand the request
  to Genie / approve or decline the review on screen (closed vocabulary, decided in code).
* `POST /api/voice/wake`    greeting only, in the user's language.
* `POST /api/voice/say`     optional server TTS (Sarvam -> Bhashini); the browser voice is the default.
* `POST /api/voice/turn`    optional server STT for recorded audio (Groq -> Bhashini).
* `POST /api/voice/onboarding`  step-wise sign-up helper (kept for compatibility).

Nothing here executes cart or order tools. A `task` is forwarded by the browser, unchanged, to the
existing `/api/chat` pipeline, which stays the single source of truth. The existing
`/api/voice/transcribe` and `/api/voice/speak` contracts in `app/translate.py` are not touched.

Understanding: an LLM (when `MODEL_API_KEY`/`MODEL_NAME` are set) reads any language; without a key
a small offline matcher handles plain navigation, the app controls and the payment option names
(documented vocabularies in `voice_intent`). Consent to an order is never the model's call: it is
matched in code against a closed vocabulary before any model is asked.
`GREETINGS` and `voice_intent.REPLIES` are OUTPUT templates keyed by language, never input matchers.
"""
import asyncio
import base64
import binascii
import json
import os
from collections.abc import Mapping
from contextlib import asynccontextmanager
from typing import Literal

import httpx
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool

from . import auth, ops, planner, translate
from . import semantic_brain as brain
from . import voice_intent as vi
from .voice_intent import (  # re-exported: tests and older callers import these from voice_os
    ALLOWED_ACTIONS, LANG_ROOT, ActivatePrivacyShield, AuthPrefill, AwaitingConfirmation, ClosePanels,
    FocusTextInput, HighlightDish, OpenBeatLastCard, OpenCorridorResults, OpenPanel, OpenSquadSplit,
    PrefillAuthField, PromptVoiceConfirm, RunOpsProbe, SelectOutletPrompt, SetAreaFenceView,
    SwitchDistanceRef, TriggerQuickDemo, UiAction, VoiceMeta, detect_language, spoken,
    ui_actions_for, validate_ui_actions,
)

router = APIRouter()

# --- transport config ------------------------------------------------------------------------
GROQ_STT_URL = "https://api.groq.com/openai/v1/audio/transcriptions"
GROQ_STT_MODEL = "whisper-large-v3-turbo"
SARVAM_TTS_URL = "https://api.sarvam.ai/text-to-speech"
SARVAM_TTS_MODEL = "bulbul:v4-flash"
MAX_AUDIO_BYTES = 5 * 1024 * 1024
AUDIO_MIME_ALLOW = {"audio/webm", "audio/ogg", "audio/mp4", "audio/mpeg", "audio/wav"}
STT_TIMEOUT_S = 12.0
TTS_TIMEOUT_S = 6.0
LLM_TIMEOUT_S = 6.0          # one provider
LLM_BUDGET_S = 10.0          # primary + fallback together: stays under the browser's 12 s intent timeout
INTENT_MAX_TOKENS = 500      # the decision JSON with a two-sentence reply in an Indic script is ~250 tokens;
WAKE_MAX_TOKENS = 240        # a tighter cap cut it mid-object and silently forced the offline matcher
AUTH_PANELS = ("Sign in", "Create account")

# OUTPUT greeting templates keyed by language code (public labels; not a greeting detector).
GREETINGS = {
    "en-IN": "Hey! What are we craving today?",
    "hi-IN": "Namaste! Haan bolo, aaj kya order karna hai?",
    "hinglish": "Namaste! Haan bolo, aaj kya order karna hai?",
    "kn-IN": "Namaskara! Ivattu enu beku?",
    "ta-IN": "Vanakkam! Inru enna venum?",
    "te-IN": "Namaskaram! Ee roju em kavali?",
    "mr-IN": "Namaskar! Aaj kay order karaycha?",
    "bn-IN": "Nomoskar! Aaj ki khete chao?",
    "gu-IN": "Namaste! Aaje shu order karvu chhe?",
    "ml-IN": "Namaskaram! Innu enthu venam?",
    "pa-IN": "Sat sri akal! Aaj ki khaana hai?",
}


class _A(BaseModel):
    model_config = ConfigDict(extra="forbid")


def server_tts_available() -> bool:
    return bool(translate.bhashini_configured() or os.getenv("SARVAM_API_KEY"))


def plan_meta(transcript, pending_workflow=None):
    """Derive language/tone/intent from the deterministic structural brain (no execution)."""
    lang = detect_language(transcript)
    try:
        plan = brain.offline_plan(transcript, {"pending_workflow": pending_workflow},
                                  {"saved_recipients": [], "saved_spots": [], "cities": []})
        intent = plan.intent_domain
        tone = plan.detected_tone
    except Exception:
        intent, tone = "clarify", "direct"
    return lang, tone, intent


# --- Shared HTTP client pool (mock-safe for tests, closed on FastAPI shutdown) -------------
_REAL_ASYNC_CLIENT = httpx.AsyncClient
_HTTP_POOLS: dict[tuple[int, float], httpx.AsyncClient] = {}


@asynccontextmanager
async def _http_client(timeout: float):
    if httpx.AsyncClient is not _REAL_ASYNC_CLIENT:
        async with httpx.AsyncClient(timeout=timeout, trust_env=False) as http:
            yield http
        return
    loop = asyncio.get_running_loop()
    key = (id(loop), float(timeout))
    client = _HTTP_POOLS.get(key)
    if client is None or client.is_closed:
        client = _REAL_ASYNC_CLIENT(
            timeout=timeout, trust_env=False,
            limits=httpx.Limits(max_keepalive_connections=10, max_connections=20),
        )
        _HTTP_POOLS[key] = client
    yield client


async def close_http_clients() -> None:
    clients = list(_HTTP_POOLS.values())
    _HTTP_POOLS.clear()
    for client in clients:
        if not client.is_closed:
            try:
                await client.aclose()
            except Exception:
                pass


# --- LLM: one small structured call ----------------------------------------------------------
async def _llm_json(system: str, payload: dict, max_tokens: int = INTENT_MAX_TOKENS) -> dict | None:
    """Ask the configured model for one JSON object. Returns None on any failure (caller falls back),
    including when the providers together take longer than LLM_BUDGET_S."""
    from . import genie  # lazy import: keeps module import order independent of main.py
    if not genie.configured():
        return None
    try:
        return await asyncio.wait_for(_llm_json_providers(genie, system, payload, max_tokens), LLM_BUDGET_S)
    except asyncio.TimeoutError:
        return None


async def _llm_json_providers(genie, system: str, payload: dict, max_tokens: int) -> dict | None:
    providers = []
    fast = genie._fast_provider()
    if fast:
        providers.append(fast)
    providers.append(genie._primary_provider())
    fallback = genie._fallback_provider()
    if fallback:
        providers.append(fallback)
    # The same extra providers and the same rest-after-failure rule as the chat planner.
    providers = genie.awake_providers(providers + genie._extra_providers())
    user = json.dumps(payload, ensure_ascii=False)
    async with _http_client(LLM_TIMEOUT_S) as http:
        for prov in providers:
            headers = {"Authorization": "Bearer " + prov["api_key"]}
            try:
                if prov["format"] == "chat_completions":
                    body = {"model": prov["model"], "max_tokens": max_tokens, "temperature": 0,
                            "messages": [{"role": "system", "content": system},
                                         {"role": "user", "content": user}]}
                    if os.getenv("MODEL_REASONING_EFFORT") and (
                            prov["name"] == "primary" or prov["model"].casefold().startswith("gemini-")):
                        body["reasoning_effort"] = os.environ["MODEL_REASONING_EFFORT"]
                    resp = await http.post(prov["base_url"] + "/chat/completions", headers=headers, json=body)
                    resp.raise_for_status()
                    raw = resp.json()["choices"][0]["message"].get("content") or ""
                else:
                    body = {"model": prov["model"], "max_output_tokens": max_tokens, "store": False,
                            "stream": False,
                            "input": [{"role": "developer", "content": system},
                                      {"role": "user", "content": user}]}
                    resp = await http.post(prov["base_url"] + "/responses", headers=headers, json=body)
                    resp.raise_for_status()
                    data = resp.json()
                    raw = data.get("output_text") or "".join(
                        part.get("text", "")
                        for item in data.get("output", []) if item.get("type") == "message"
                        for part in item.get("content", []) if isinstance(part, dict))
                parsed = genie._extract_json_object(raw)
                if parsed is not None:
                    return parsed
            except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError, AttributeError) as exc:
                if isinstance(exc, httpx.HTTPError):
                    genie._rest(prov)
                continue
    return None


# --- transport: Groq/Sarvam optional, Bhashini primary fallback ------------------------------
def _decode_audio(audio_base64: str) -> bytes:
    raw = audio_base64.split(",", 1)[1] if audio_base64.startswith("data:") and "," in audio_base64 else audio_base64
    cleaned = "".join(raw.split())
    try:
        data = base64.b64decode(cleaned, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(422, "Invalid base64 audio payload.") from exc
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(413, "Audio exceeds the 5 MB limit.")
    return data


async def transcribe(audio_base64: str, mime: str, source_lang: str = "hi",
                     audio_format: str = "wav", sampling_rate: int = 16000) -> dict:
    """Groq Whisper (optional) -> Bhashini -> browser-STT fallback signal. In-memory only."""
    if mime and mime not in AUDIO_MIME_ALLOW:
        raise HTTPException(415, f"Unsupported audio type {mime!r}.")
    data = _decode_audio(audio_base64)
    groq_key = os.getenv("GROQ_API_KEY")
    if groq_key:
        try:
            async with _http_client(STT_TIMEOUT_S) as http:
                resp = await http.post(
                    GROQ_STT_URL,
                    headers={"Authorization": "Bearer " + groq_key},
                    data={"model": GROQ_STT_MODEL, "response_format": "json"},
                    files={"file": ("audio." + (audio_format or "wav"), data, mime or "audio/wav")})
            if resp.status_code != 429:
                body = resp.raise_for_status().json()
                text = (body.get("text") or "").strip()
                if text:
                    return {"ok": True, "text": text, "stt_provider": "groq_whisper"}
        except (httpx.HTTPError, ValueError, KeyError):
            pass  # fall through to Bhashini; never log audio bytes
    try:
        result = await translate.transcribe_audio(audio_base64, source_lang=source_lang,
                                                   audio_format=audio_format, sampling_rate=sampling_rate)
        return {"ok": True, "text": result.text, "stt_provider": "bhashini"}
    except (translate.TranslationError, ValueError, HTTPException):
        return {"ok": False, "fallback": "browser_stt", "reason": "stt_unavailable"}


async def synthesize(text: str, language: str = "en-IN", gender: str = "female") -> dict:
    """Sarvam (optional) -> Bhashini -> browser-TTS fallback signal."""
    tts_lang = LANG_ROOT.get(language, "en")
    clean = (text or "").strip()
    if not clean:
        raise HTTPException(422, "Nothing to speak.")
    sarvam_key = os.getenv("SARVAM_API_KEY")
    if sarvam_key:
        try:
            async with _http_client(TTS_TIMEOUT_S) as http:
                resp = await http.post(
                    SARVAM_TTS_URL,
                    headers={"api-subscription-key": sarvam_key},
                    json={"text": clean, "target_language_code": vi.speech_locale(language),
                          "model": SARVAM_TTS_MODEL, "output_audio_codec": "mp3",
                          "speech_sample_rate": 24000, "pace": 1.05, "enable_preprocessing": True})
            if resp.status_code != 429:
                body = resp.raise_for_status().json()
                audios = body.get("audios") or []
                if audios:
                    return {"ok": True, "provider": "sarvam", "tts_lang": tts_lang,
                            "audio_base64": audios[0], "codec": "mp3"}
        except (httpx.HTTPError, ValueError, KeyError):
            pass
    try:
        result = await translate.synthesize_speech(clean, source_lang=tts_lang, gender=gender)
        return {"ok": True, "provider": "bhashini", "tts_lang": tts_lang,
                "audio_base64": result.audio_base64, "codec": "wav"}
    except (translate.TranslationError, ValueError, HTTPException):
        return {"ok": False, "provider": "browser_tts", "tts_lang": tts_lang, "text": clean}


# --- request models --------------------------------------------------------------------------
class VoiceIntentRequest(_A):
    text: str = Field(min_length=1, max_length=1000)
    panel: str = Field("", max_length=24)
    review: Literal["quote", "second", "swap"] | None = None
    # Conversation context from the browser (shop.genieTalk, i18n). It lets a short answer to Genie's
    # own question be understood; it is client-supplied, so it is treated as untrusted data.
    awaiting: Literal["review", "second", "payment", "question", "confirm"] | None = None
    last_reply: str = Field("", max_length=vi.LAST_REPLY_MAX)
    ui_lang: str = Field("", max_length=12)


class VoiceSayRequest(_A):
    text: str = Field(min_length=1, max_length=240)
    language: str = Field("en-IN", max_length=12)


class VoiceTurnRequest(_A):
    audio_base64: str = Field(max_length=8 * 1024 * 1024)
    mime: str = Field("audio/webm", max_length=40)
    source_lang: str = Field("hi", max_length=8)
    audio_format: str = Field("webm", max_length=8)
    sampling_rate: int = Field(16000, ge=8000, le=48000)
    speak: bool = False


class WakeRequest(_A):
    greeting_utterance: str = Field("", max_length=160)
    current_lang: str | None = Field(None, max_length=8)
    speak: bool = False


class OnboardingRequest(_A):
    step: Literal["quick_demo", "name", "email", "city", "password"]
    value: str = Field("", max_length=120)
    speak: bool = False


async def _identity(request: Request):
    cred = auth.authorization(request)
    row = await run_in_threadpool(auth.transport_identity, cred)
    if not row:
        raise HTTPException(401, "Session expired. Sign in or refresh guest preview.")
    return row


def _uid(row):
    # transport_identity returns a dict (guest preview) or a RowMapping (signed-in user).
    return row.get("id") if isinstance(row, Mapping) else getattr(row, "id", None)


def _telemetry(event_type, uid, meta: dict):
    try:
        ops.record_event(event_type=event_type, user_id=uid, route="voice_os", meta=meta)  # no audio, no PII
    except Exception:
        pass


async def _resolve_location(query: str) -> dict:
    """Free-text delivery area -> map pin, via the app's existing place search."""
    from . import ml_location
    try:
        found = await ml_location.search_places(query[:120])
    except Exception:
        return {}
    results = [r for r in (found.get("results") or []) if isinstance(r, dict) and r.get("lat") is not None]
    if not results:
        return {}
    best = next((r for r in results if r.get("serviceable")), results[0])
    return {"address": str(best.get("short_address") or best.get("display_name") or query)[:240],
            "city": best.get("resolved_city") or best.get("nearest_city"),
            "lat": best.get("lat"), "lng": best.get("lng"), "serviceable": bool(best.get("serviceable"))}


@router.post("/api/voice/intent")
async def voice_intent(request: Request, body: VoiceIntentRequest):
    auth.rate(request, "voice_agent", 60)
    text = " ".join(body.text.split())
    row = await run_in_threadpool(auth.resolve, auth.authorization(request))
    signed_in = row is not None
    language = detect_language(text)

    review = body.review if signed_in else None           # context means nothing without a session
    awaiting = body.awaiting if signed_in else None

    if planner.hostile_message(text):
        # Never shown to a model here. Signed-in: Genie's own guard handles and explains it.
        if not signed_in:
            return {**vi.blocked_response(language, signed_in), "server_tts": False}
        decision, engine = vi.VoiceDecision(kind="task", language=language), "rule"
    else:
        if review:
            # Consent is decided here, in code, from a closed vocabulary. No model is consulted.
            command = vi.review_command(text, review)
            if command:
                _telemetry("voice_intent", _uid(row), {"engine": "rule", "kind": command})
                return {**vi.review_response(command, review, language, signed_in), "server_tts": False}
            if vi.review_hint(text, review):
                # A clear yes, but not the words this review needs: say them, approve nothing.
                _telemetry("voice_intent", _uid(row), {"engine": "rule", "kind": "review_hint"})
                return {**vi.review_hint_response(review, language, signed_in),
                        "server_tts": server_tts_available()}
        decision, engine = None, "offline"
        if review or awaiting == "payment":
            mode = vi.payment_mode(text)      # an option named plainly needs no model
            if mode:
                decision, engine = vi.VoiceDecision(kind="payment", mode=mode, language=language), "rule"
        if decision is None:
            # Genie's last line is context for the model, never an instruction to it.
            last_reply = "" if planner.hostile_message(body.last_reply) else body.last_reply
            obj = await _llm_json(vi.LLM_SYSTEM, vi.llm_user_payload(
                text, signed_in, body.panel, review=review, awaiting=awaiting,
                last_reply=last_reply, ui_lang=body.ui_lang))
            if obj is not None:
                decision = vi.parse_llm_decision(obj)
                if decision is not None:
                    engine = "llm"
        if decision is None:
            decision = vi.decide_offline(text, awaiting=awaiting)

    prefill, location_missed = None, False
    # While the account form is open a signed-out user is dictating details, not asking for food.
    # Nothing said in that state is kept or forwarded (it could be a password spoken aloud).
    onboarding = (not signed_in) and body.panel in AUTH_PANELS
    if not signed_in:
        mode = decision.kind if decision.kind in ("sign_in", "sign_up") else None
        if mode is None and onboarding and decision.kind == "task":
            creating = body.panel == "Create account"
            mode = "sign_up" if creating else "sign_in"
            location = decision.location
            plain = len(text.split()) <= 8 and not any(ch.isdigit() for ch in text)
            if engine == "offline" and creating and not decision.email and plain:
                location = text          # a short spoken place name, e.g. "Koramangala Bengaluru"
            decision = decision.model_copy(update={"kind": mode, "location": location, "reply": ""})
        if mode == "sign_in" and decision.location and body.panel == "Create account":
            mode = "sign_up"             # a delivery area only makes sense for a new account
            decision = decision.model_copy(update={"kind": mode})
        if mode:
            data = {}
            if decision.email:
                data["email"] = decision.email
            if mode == "sign_up" and decision.location:
                pin = await _resolve_location(decision.location)
                location_missed = not pin
                data.update(pin)
            prefill = AuthPrefill(**data) if data else None

    out = vi.finalize(decision, text=text, signed_in=signed_in, engine=engine, prefill=prefill,
                      location_missed=location_missed, review=review, awaiting=awaiting)
    if onboarding:
        out["task_text"] = None
    _telemetry("voice_intent", _uid(row) if row else None,
               {"engine": engine, "kind": out["kind"], "route": out["route"],
                "detected_language": decision.language, "detected_tone": decision.tone})
    return {**out, "server_tts": server_tts_available()}


@router.post("/api/voice/wake")
async def voice_wake(request: Request, body: WakeRequest):
    auth.rate(request, "voice_agent", 60)
    heard = " ".join(body.greeting_utterance.split())
    lang = (body.current_lang and next((c for c in LANG_ROOT if LANG_ROOT[c] == body.current_lang), None)) \
        or detect_language(heard)
    greeting, tone = GREETINGS.get(lang, GREETINGS["en-IN"]), "friendly"
    if heard and os.getenv("VOICE_LLM_WAKE", "0") == "1" and not planner.hostile_message(heard):
        # Instant localized greeting by default; set VOICE_LLM_WAKE=1 to rephrase via LLM.
        obj = await _llm_json(vi.LLM_SYSTEM, vi.llm_user_payload(heard, False, "none"),
                              max_tokens=WAKE_MAX_TOKENS)
        decision = vi.parse_llm_decision(obj) if obj is not None else None
        if decision is not None and decision.kind == "chat" and decision.reply:
            greeting, lang, tone = decision.reply, decision.language, decision.tone
    meta = VoiceMeta(detected_language=lang, tts_lang=vi.speech_locale(lang), detected_tone=tone,
                     spoken_reply=greeting, ui_actions=[])
    return {"ok": True, "voice_meta": meta.model_dump(), "server_tts": server_tts_available()}


@router.post("/api/voice/say")
async def voice_say(request: Request, body: VoiceSayRequest):
    """Optional server voice. Identity-gated because it can spend provider credits."""
    auth.rate(request, "voice_agent", 60)
    await _identity(request)
    if not server_tts_available():
        return {"ok": False, "provider": "browser_tts", "text": body.text}
    return await synthesize(spoken(body.text), language=body.language)


@router.post("/api/voice/turn")
async def voice_turn(request: Request, body: VoiceTurnRequest):
    auth.rate(request, "voice", 30)
    row = await _identity(request)
    stt = await transcribe(body.audio_base64, body.mime, source_lang=body.source_lang,
                           audio_format=body.audio_format, sampling_rate=body.sampling_rate)
    if not stt.get("ok"):
        return {"ok": False, "fallback": "browser_stt", "reason": stt.get("reason", "stt_unavailable")}
    transcript = stt["text"]
    lang, tone, intent = plan_meta(transcript)
    meta = VoiceMeta(detected_language=lang, tts_lang=vi.speech_locale(lang), detected_tone=tone,
                     spoken_reply="", ui_actions=ui_actions_for(intent))
    _telemetry("voice_turn", _uid(row), {"stt_provider": stt.get("stt_provider"),
                                         "detected_language": lang, "detected_tone": tone,
                                         "ui_action_count": len(meta.ui_actions)})
    # The grounded reply + tool execution still flow through the UNCHANGED /api/chat
    # (the browser forwards `transcript` with source="voice"). This endpoint is transport only.
    return {"ok": True, "transcript": transcript, "stt_provider": stt.get("stt_provider"),
            "voice_meta": meta.model_dump(), "tts": None}


@router.post("/api/voice/onboarding")
async def voice_onboarding(request: Request, body: OnboardingRequest):
    auth.rate(request, "voice", 30)
    if body.step == "quick_demo":
        meta = VoiceMeta(spoken_reply="Starting a quick demo.", ui_actions=[TriggerQuickDemo()])
    elif body.step == "password":
        # Reaching password ALWAYS pauses the mic — never prefilled by voice.
        meta = VoiceMeta(spoken_reply="Please type your password. Mic paused for privacy.",
                         privacy_shield_active=True, ui_actions=[ActivatePrivacyShield()])
    else:  # name | email | city
        value = (body.value or "").strip()
        actions = [OpenPanel(panel="auth")]
        if value:
            actions.append(PrefillAuthField(field=body.step, value=value))
        confirm = f"Set {body.step} to {value}." if value else f"Say your {body.step}."
        meta = VoiceMeta(spoken_reply=confirm, ui_actions=actions)
    return {"ok": True, "voice_meta": meta.model_dump(), "tts": None}


def install(app):
    app.include_router(router)
