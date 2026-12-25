"""Owner resolution and same-origin browser sessions. MCP always requires a bearer."""
import base64
import hashlib
import os
import secrets
import threading
import time
import uuid
from collections import deque

from cryptography.fernet import Fernet, InvalidToken
from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, delete
from sqlalchemy.exc import IntegrityError

from .data import engine, Profile, Delivery, normalize
from .migrations import invalidate_reviews, sessions, users, carts, transaction, user_preferences, user_geo_session
from . import ml_allergens, ml_location
from starlette.concurrency import run_in_threadpool

router = APIRouter()
COOKIE = "twiggy_session"
LIFETIME = 7200
lock = threading.Lock()
attempts = {}


def rate(request, group, limit):
    now = time.monotonic()
    key = (group, request.client.host)
    with lock:
        for k in list(attempts):
            if attempts[k][-1] <= now-60:
                del attempts[k]
        queue = attempts.setdefault(key, deque())
        while queue and queue[0] <= now-60:
            queue.popleft()
        if len(queue) >= limit:
            raise HTTPException(429, "Too many attempts. Wait a minute and retry.")
        queue.append(now)


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def password_hash(password, salt=None):
    salt = salt or secrets.token_hex(16)
    key = hashlib.scrypt(password.encode(), salt=bytes.fromhex(salt), n=2**15, r=8, p=3, maxmem=67108864)
    return salt + "." + key.hex()


def issue_session(conn, uid):
    token = secrets.token_urlsafe(32)
    conn.execute(sessions.insert().values(user_id=uid, token_hash=digest(token), expires=int(time.time())+LIFETIME))
    return token


def create(p, email=None, password=None):
    uid = uuid.uuid4().hex
    hashed = password_hash(password) if password else None
    with transaction() as conn:
        conn.execute(users.insert().values(id=uid, email=email, password_hash=hashed,
                                            profile=p.model_dump(), created=int(time.time())))
        conn.execute(carts.insert().values(user_id=uid))
        conn.execute(user_preferences.insert().values(user_id=uid, dietary_dislikes=[], exclusion_counts={}, active_recipient=None))
        return issue_session(conn,uid)


def resolve(auth):
    scheme, _, value = auth.partition(" ")
    if scheme.lower() != "bearer" or not value or len(value)>128:
        return None
    with engine.connect() as conn:
        return conn.execute(select(users.c.id, users.c.email, users.c.profile, carts.c.limits,
                                   user_preferences.c.dietary_dislikes,
                                   user_preferences.c.exclusion_counts,
                                   user_preferences.c.active_recipient,
                                   user_geo_session.c.area_fence,
                                   user_geo_session.c.selected_outlet,
                                   user_geo_session.c.voice_retry_count)
            .join(sessions,users.c.id==sessions.c.user_id)
            .join(carts,users.c.id==carts.c.user_id)
            .outerjoin(user_preferences,users.c.id==user_preferences.c.user_id)
            .outerjoin(user_geo_session,users.c.id==user_geo_session.c.user_id)
            .where(sessions.c.token_hash==digest(value),
                                  sessions.c.expires>int(time.time()))).mappings().first()


def is_https(request):
    host = request.headers.get("host","")
    if host.partition(":")[0].lower() in ("127.0.0.1","localhost"):
        return request.url.scheme == "https"
    return bool(os.getenv("PUBLIC_HOSTS")) or request.headers.get("x-forwarded-proto") == "https" or request.url.scheme == "https"


def same_origin(request):
    host = request.headers.get("host","")
    scheme = "https" if is_https(request) else "http"
    if request.headers.get("origin") != f"{scheme}://{host}":
        raise HTTPException(403,"Use the app from its own site.")


def authorization(request):
    bearer = request.headers.get("authorization")
    if bearer is not None:
        return bearer
    if request.method!="GET":
        same_origin(request)
    return "Bearer "+request.cookies.get(COOKIE,"")


def owner(request):
    user = resolve(authorization(request))
    if not user:
        raise HTTPException(401,"Session expired. Sign in again.")
    return user


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(max_length=254, pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
    password: str = Field(min_length=10, max_length=128)


class Signup(Credentials):
    profile: Delivery


def signed(token,secure=False):
    response = JSONResponse({"ok": True})
    response.set_cookie(COOKIE,token, max_age=LIFETIME, httponly=True, samesite="strict",
                        secure=secure, path="/api")
    return response


@router.post("/api/signup")
async def signup(request: Request, data: Signup):
    same_origin(request)
    rate(request,"signup",30)
    resolved = await ml_location.resolve_city_name_async(data.profile.city)
    if resolved.get("canonical_city"):
        data.profile.city = resolved["canonical_city"]
    def _create_tx():
        return create(normalize(data.profile), data.email.casefold(), data.password)
    try:
        tok = await run_in_threadpool(_create_tx)
        return signed(tok, is_https(request))
    except IntegrityError:
        raise HTTPException(409,"Email unavailable. Try signing in.")


@router.post("/api/login")
def login(request: Request, data: Credentials):
    same_origin(request)
    rate(request,"login",20)
    with engine.connect() as conn:
        user=conn.execute(select(users).where(users.c.email==data.email.casefold())).mappings().first()
    saved=user.password_hash if user else ""
    if not secrets.compare_digest(password_hash(data.password,saved.partition(".")[0]),saved):
        raise HTTPException(401,"Check your email and password.")
    with transaction() as conn:
        return signed(issue_session(conn,user.id),is_https(request))


@router.post("/api/logout")
def logout(request: Request):
    token=authorization(request).partition(" ")[2]
    with transaction() as conn:
        conn.execute(delete(sessions).where(sessions.c.token_hash==digest(token)))
    response=JSONResponse({"ok":True})
    response.delete_cookie(COOKIE,path="/api")
    return response


@router.get("/api/session")
def session_status(request: Request):
    return profile(request) if resolve(authorization(request)) else None


@router.get("/api/profile")
def profile(request: Request):
    user=owner(request)
    from .preferences import normalize_prefs_row
    prefs = normalize_prefs_row(user)
    return {
        "profile": user.profile,
        "email": user.email,
        "dietary_dislikes": prefs["dietary_dislikes"],
        "exclusion_counts": prefs["exclusion_counts"],
        "active_recipient": prefs["active_recipient"],
    }


@router.post("/api/profile")
async def save(request: Request, p: dict):
    from pydantic import ValidationError
    from .entity_repair import repair_fields
    from .semantic_brain import retain_draft
    user = await run_in_threadpool(owner, request)
    raw, repairs, broken = repair_fields(p)
    try:
        p = Delivery.model_validate(raw)
    except ValidationError as err:
        broken.extend(str(e["loc"][0]) for e in err.errors())
    if broken:
        retain_draft(user.id,"profile",raw,broken,repairs)
        raise HTTPException(422,"Check " + ", ".join(broken))
    if not user.email:
        raise HTTPException(403,"Sign in to save a delivery address.")
    resolved = await ml_location.resolve_city_name_async(p.city)
    if resolved.get("canonical_city"):
        p.city = resolved["canonical_city"]
    await run_in_threadpool(normalize, p)

    def _save_tx():
        with transaction() as conn:
            from .semantic_brain import load_memory, save_memory, stage_allergies
            previous=conn.scalar(select(users.c.profile).where(users.c.id==user.id).with_for_update())
            removed=set(previous.get("allergens",[])+previous.get("custom_allergens",[]))-set(p.allergens+p.custom_allergens)
            if removed:
                memory=load_memory(conn,user.id)
                stage_allergies(memory,removed)
                save_memory(conn,user.id,memory)
                p.allergens=sorted(set(p.allergens)|set(previous.get("allergens",[])))
                p.custom_allergens=sorted(set(p.custom_allergens)|set(previous.get("custom_allergens",[])))
            invalidate_reviews(conn,user.id)
            conn.execute(users.update().where(users.c.id==user.id).values(profile=p.model_dump()))
            conn.execute(carts.update().where(carts.c.user_id==user.id).values(
                version=carts.c.version+1,updated=int(time.time())))

    await run_in_threadpool(_save_tx)
    await ml_allergens.warm_term_intelligence([*(p.allergens or []), *(p.custom_allergens or [])])
    return {"profile": p, "email": user.email, "repaired_fields":repairs}

# Expiring read-only guest filters. Uses PREVIEW_SECRET (or SESSION_SECRET SHA-256 fallback)
# so guest tokens survive restarts whenever a secret env var is configured.
def _preview_key() -> bytes:
    secret = os.getenv("PREVIEW_SECRET", "").strip()
    if secret:
        try:
            Fernet(secret.encode())
            return secret.encode()
        except Exception:
            return base64.urlsafe_b64encode(hashlib.sha256(f"preview/v1/{secret}".encode()).digest())
    session_secret = os.getenv("SESSION_SECRET", "").strip()
    if session_secret:
        return base64.urlsafe_b64encode(hashlib.sha256(f"preview/v1/{session_secret}".encode()).digest())
    return Fernet.generate_key()


preview_cipher = Fernet(_preview_key())


@router.post("/api/guest")
async def guest(request:Request,p:Profile):
    rate(request,"guest",180)
    resolved = await ml_location.resolve_city_name_async(p.city)
    if resolved.get("canonical_city"):
        p.city = resolved["canonical_city"]
    signed=await run_in_threadpool(lambda: preview_cipher.encrypt(normalize(p).model_dump_json().encode()))
    return {"token":"preview."+signed.decode()}


def transport_identity(credential):
    if not credential.startswith("Bearer preview."):
        return resolve(credential)
    try:
        profile=Profile.model_validate_json(preview_cipher.decrypt(credential[15:].encode(),ttl=LIFETIME))
        return {"id":None,"profile":profile.model_dump()}
    except (InvalidToken,ValueError):
        return None


def owner_id(ctx):
    uid=ctx.request_context.request.state.user_id
    if not uid:
        raise ValueError("Sign in to use this tool.")
    return uid
