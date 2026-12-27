# API Keys, Environment & Render Guide

How to configure and deploy Twiggy Genie. Env var names below are the ones actually read in
`app/` (verified by grep). Required-vs-optional is inferred from the `Dockerfile` CMD and code
paths; **confirm secret handling before a production deploy** — defaults may be dev-only.

**The ₹0 promise:** with **no** API keys set, the app still runs fully — offline semantic brain
(TF-IDF), browser STT/TTS voice (Chrome), the complete 120-restaurant catalogue, cart,
simulated checkout, ML allergen layers 1–2, and geo. Keys only *upgrade* quality.

---

## 1. Environment variables

### Required for a real deployment
| Var | Purpose | Notes |
|-----|---------|-------|
| `DATABASE_URL` | Postgres (Neon) connection | **Enforced at boot** — the `Dockerfile` CMD refuses to start without it. Local dev uses SQLite automatically when unset + the seed ZIP is present. |
| `PUBLIC_HOSTS` | comma-separated public hostnames | **Enforced at boot.** Feeds `TrustedHostMiddleware` + MCP DNS-rebinding allowlist (`app/main.py:30`). |

### Strongly recommended (secure sessions)
| Var | Purpose |
|-----|---------|
| `SESSION_SECRET` | server-side session/credential sealing (`app/auth.py`). Set a strong random value in prod. |
| `PREVIEW_SECRET` | seals the opaque checkout preview/quote handle (`app/genie.py`). Set in prod. |

### LLM providers (optional — enables LLM-first planning; offline brain used if absent)
| Var | Purpose |
|-----|---------|
| `MODEL_API_KEY`, `MODEL_BASE_URL`, `MODEL_NAME`, `MODEL_API_FORMAT` | Primary provider (Gemini-class, structured tool calls). |
| `GROQ_API_KEY` | Groq failover for the chat model; also optional Whisper transcription for `POST /api/voice/turn`. |
| `FALLBACK_MODEL_API_KEY`, `FALLBACK_MODEL_BASE_URL`, `FALLBACK_MODEL_NAME` | Secondary provider failover. |
| `LLM_RETRY_BACKOFF_S` | retry backoff seconds. |

### Embeddings (optional — richer culinary similarity; cached to DB)
`EMBEDDING_API_KEY`, `EMBEDDING_BASE_URL`, `EMBEDDING_MODEL`.

### Voice server path (optional — Bhashini; browser fallback otherwise)
`BHASHINI_CONFIG_URL`, `BHASHINI_INFERENCE_URL`, `BHASHINI_PIPELINE_ID`, `BHASHINI_USER_ID`,
`BHASHINI_ULCA_API_KEY`, `BHASHINI_INFERENCE_API_KEY`.
`SARVAM_API_KEY` (optional): server voice for the voice agent (`POST /api/voice/say`), tried before
Bhashini.

### What the hands-free voice agent needs
| Need | Service | Key? |
|------|---------|------|
| Hearing you (speech → text) | The browser's speech recognition (Chrome / Edge). The browser sends audio to its vendor's speech service. | none |
| Speaking (text → speech) | The browser's built-in voices | none |
| Understanding any language, same-language replies, voice sign-up | Your chat model (`MODEL_API_KEY`, `MODEL_NAME`, `MODEL_BASE_URL`) — one small extra call per spoken sentence | **yes, recommended** |
| Turning a spoken area into a map pin (voice sign-up) | Photon / Nominatim (OpenStreetMap), already used by the map picker | none |
| Better Indian-language voices | `SARVAM_API_KEY` and/or `BHASHINI_*` | optional |

With no keys at all the agent still wakes, navigates ("open my cart", "orders dikhao"), hands food
requests to the offline Genie brain and speaks English replies.

### Operational flags
| Var | Purpose |
|-----|---------|
| `TWIGGY_SKIP_DOTENV=1` | skip `.env` load; used for isolated/offline tests (forces offline brain). |
| `TWIGGY_SEED_URL` | override catalogue seed source. |
| `PORT` | server port (default 8000, Render sets it). |
| `GENIE_NARRATE` | `0` turns off the translate-the-reply step of Genie brain v2 (replies stay in English). Default on when a model key is set. |
| `MODEL_REASONING_EFFORT` | Optional, primary provider only. `none` with a Gemini model makes planning faster. Leave unset for OpenAI/Groq. |

**Languages without Bhashini (26 Dec 2026).** `BHASHINI_*` is not needed any more for Hindi, Hinglish
or the other Indian languages in chat and voice: the planner model reads them directly and the
server-written reply is translated by the same model, then checked in code. See
`docs/GENIE_BRAIN_V2.md` and `docs/GITHUB_AND_RENDER.md` section 4.

---

## 2. Free-tier quota reality (plan around these)
| Provider | Free limit (approx.) | Consequence when exceeded |
|----------|----------------------|---------------------------|
| Groq | ~10 RPM / 100 RPD / limited audio-minutes | fall back to offline brain / browser STT |
| Gemini (primary) | RPM spikes throttle | failover to Groq/fallback, then offline |
| Bhashini | pipeline rate limits | fall back to browser STT/TTS |
| OSM Nominatim / Photon | strict rate limits (reverse-geocode) | coordinate-fallback labels (no crash) |
| Render Free | 512 MB RAM, ~0.1 CPU, 1 worker, cold starts | low concurrency; first request after idle is slow |
| Neon Free | connection/compute ceiling | pool connections; keep heavy reads off request path |

See `docs/LIMITATIONS_FAILURES_AND_REALWORLD_GAPS.md` §4 for the full analysis.

---

## 3. Local setup
```bash
# 1. Python 3.12 + deps
py -3.12 start.py            # creates venv, installs requirements-local.txt, runs the app
# or manually:
python3.12 -m venv .venv && . .venv/bin/activate
pip install -r requirements-local.txt

# 2. Optional .env (same dir as app/), e.g.:
#   MODEL_API_KEY=...            # omit to run the offline brain
#   DATABASE_URL=postgresql://... # omit to use local SQLite + seed ZIP
#   PUBLIC_HOSTS=localhost

# 3. Run
python -m uvicorn app.main:app --port 8000
```
With the official seed ZIP present and a local SQLite DB, migrations run automatically through
**v13** on boot (`app/migrations.py migrate`). Offline tests: `TWIGGY_SKIP_DOTENV=1`.

---

## 4. Render deployment
The `Dockerfile` is multi-stage: Node 24 builds `web/` → `web/dist`, then `python:3.12-slim`
serves via Uvicorn (`--workers 1 --no-access-log`, non-root UID 10001). The CMD **requires**
`PUBLIC_HOSTS` and `DATABASE_URL` to be set.

1. Create a **Neon** Postgres DB → copy its `DATABASE_URL`.
2. Render → New Web Service → from this repo (Docker).
3. Set env: `DATABASE_URL`, `PUBLIC_HOSTS=<your-app>.onrender.com`, `SESSION_SECRET`,
   `PREVIEW_SECRET`, and any optional provider keys.
4. Deploy. On first boot, `migrate()` brings Neon up to v13 (advisory-locked, idempotent).
5. Verify `GET /health` and `POST /api/eval/token` from a separate network + a real MCP client
   against `https://<host>/mcp` (bearer required).

**Render Free caveats:** single worker + sync DB blocks cap concurrency (Limitations §0.3, §4.1);
cold starts rebuild the spatial index + ML calibration (~179 MB RSS peak observed). For real
traffic: paid instance, multiple workers, async DB, Redis.
