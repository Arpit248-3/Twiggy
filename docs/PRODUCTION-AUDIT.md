# Twiggy production audit · 23 December 2026

Reviewed the working tree based on `614f86b`. The fixes are local. The public deployment received only a read-only health check. Paid AI calls remain deferred at the owner's request.

## Findings and changed files

Line numbers refer to the patched source. Red indicates a safety or consent risk. Amber indicates a functional or verification gap.

| Priority | Location | Cause and change |
|---|---|---|
| Red | `app/intent.py:31–103` (new), `app/genie.py:167,341–437` | Conversational restrictions depended on a model choosing a limits tool. Extract explicit budget, dietary, allergen, time and spice restrictions before model access. Merge stricter limits and union exclusions. Submit a versioned MCP edit and emit the resulting cart and constraints. A different city requires changing the delivery pin. An ambiguous clock time requires clarification. |
| Red | `app/auth.py:69`, `app/main.py:45–75,220–234`, `app/catalogue.py:98–151,192`, `app/commerce.py:14–52,84–125,153`, `app/orders.py:109` | Catalogue and basket checks used different profile data. Resolve the owner's limits on each MCP request. Apply one effective profile to search, menu flags, basket and checkout. Keep diet and allergies through clear and successful checkout. Explicit target edits can remove session restrictions. Profile exclusions still apply. |
| Red | `app/intent.py:108–159`, `app/genie.py:31,448–470,524–603` | A model could substitute a different cuisine, stack after a decline or add while browsing. Bind additions to matching eligible dish IDs from this turn, separate kitchen names from dish terms, require explicit ordering intent and explicit addition to an existing basket. Reject model limit changes, unsupported edits and unsolicited previews. Keep human approval separate. |
| Amber | `app/genie.py:191,228,407–463,509–523` | Repeated searches and city ambiguity consumed the tool budget. Use SQL city and cuisine names, compare against the saved pin, deduplicate normalized query terms, stop on zero results and cap actual searches at two per turn. Explain a failed search before warning about existing items. |
| Red | `app/migrations.py:89`, `app/auth.py:166`, `app/commerce.py:126`, `app/orders.py:67`, `app/genie.py:341–397` | Previously a version check could reject a quote while its open status and chat handle remained. Invalidate open and second-stage quotes and pending reviews in the same transaction as a basket or profile write. Preserve stale-cart errors. Clear pending consent on translation failure and require original affirmative wording before translated assent. |
| Amber | `app/genie.py:223,260–273,559–604,632–655`, `web/src/Checkout.tsx:92–190,277–317`, `web/src/shop.css:37–42` | Preview could terminate the loop without a reply, the UI could replace the last reply, and sticky content could cover the notice. Generate and persist factual receipts from tool results, append each turn, wrap and scroll feedback into view. Distinguish a proposed swap from checkout and allow reviewing a remedy for a failing basket. |
| Amber | `app/intent.py:160`, `web/src/Checkout.tsx:190–265,302–318`, `web/src/Shop.tsx:12`, `web/src/main.tsx:397,567,584` | Decline retained lines without convenient controls. Added explicit remove and clear commands plus inline controls. Ambiguous removals require an ID. Display effective diet, allergens, budget, IST deadline and detected language. Refresh catalogue on basket version changes. Preserve existing exclusions when options are unavailable. |
| Amber | `app/genie.py:94,195,274–339`, `scripts/evaluate.py:26–46,80,116–122,166–187` | One missing usage record erased all costs. Normalize Responses, Chat Completions, Gemini and Groq metadata, sum known calls at supplied rates and expose coverage and denominator. Preserve missing usage as unknown. Back up existing outputs and protect run 1. A tool error alone no longer counts as a refusal. Retry transient network, timeout, 429 and 5xx failures once before switching provider if configured. |
| Amber | `app/data.py:40,174`, `app/main.py:85,118`, `app/auth.py:79` | Health previously rescanned catalogue data. Cache catalogue options at startup for liveness and parsing. Tighten loopback matching. Bound psycopg connection time, recycle connections, disable automatic preparation for pooled connections, retain pre-ping and hide SQL parameters. |
| Test isolation | `start.py:13`, `tests/support.py:51`, `tests/test_audit.py:1` (new), `web/e2e/constraints.spec.ts:1` (new) | Disable workspace dotenv loading in the test command and app import. Add eleven backend tests and one two-viewport browser scenario. Existing quote boundary, expiry, replay and race tests remain in force. |
| Records | `docs/PRODUCTION-AUDIT.md` (new), `HANDOFF.md`, `docs/AI-USAGE.md` | Record test results, unresolved gates, owner decisions and AI assistance. README wording below is proposed only. |

## Evidence and limits

- The order path runs from Checkout through `/api/chat` to an initialized SDK session on `/mcp`. The browser receives a public review handle. The owner-scoped order transaction locks the basket, validates the quote, reprices, checks ETA, consumes the quote and writes order lines and the first event together. The SDK smoke test verified a ₹343 order, foreign-owner denial, replay rejection and cancellation. Regression tests cover ₹2,000 versus ₹2,001 and an invalidated second challenge.
- For “Chinese food bina soya, below 375” a separate read-only SQLite connection joined the turn to its persisted basket and verified ₹374, soy excluded and zero lines. On both screen sizes the chat flow checks the ₹399 cap for “under 400”, soy, no substituted items, a ₹343 preview, decline notice geometry, remove and clear. The eligible item used to test review was added through the real tools API. An AI selection was not simulated.
- The six seed cities are Bengaluru, Chennai, Delhi, Hyderabad, Mumbai and Pune. Two test pins in Bengaluru (12.9716, 77.5946 and 12.963, 77.507) yielded 358 matching dishes apiece. All 358 ETAs changed. The second pin gave 42 dishes within 30 minutes, matching an independent filter. City bounds are enforced by catalogue city. Travel uses Haversine at 20 km/h rounded up plus the longest prep. There is no separate kilometre cutoff or city polygon check.
- Reviewed scrypt hashes, expiring sessions, HttpOnly SameSite Strict cookies, Secure under HTTPS, trusted hosts, same-origin cookie writes, bearer-only MCP access and read-only guest credentials. Guest encryption survives restart with a configured preview or session secret. No broad cross-origin permission was added.
- SSE reconciles simulated PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED states from timestamps. Cancellation remains available through ACCEPTED and locks at PREPARING. The UI reconnects with a cursor. Memory requires opt-in, reprices delivered items and forgets suggestions via a cutoff while retaining orders.
- Browser tests exercise five themes, motion and reduced motion, menu details, keyboard checkout, SSE reconnect and speech failure handling. Speech transcripts stay editable. Provider failover, Bhashini translation, speech recognition and synthesis have controlled transport or browser coverage. Physical microphones, audio quality, live translation, all language variants and production failover remain unverified. The direct parser covers explicit wording and a subset of Indic forms. Server receipts are in English.
- The Dockerfile builds the frontend with Node 24, copies the app into Python 3.12 and runs as UID 10001. The build context excludes local data and credentials. A fresh database needs the official seed URL and a valid checksum. PostgreSQL tests use local psycopg. Remote SSL, Neon pool recovery and cold starts need a separate deployment check.

## Historical evaluations

The evidence files were read without modification. Run 1 recorded 26/40 and run 2 recorded 25/40. These scores predate the patch. The logs do not contain enough detail to recover exact provider errors or reconstruct every reply.

| Case | Eligible open rows under the stated filters | Run 1 → run 2 |
|---|---:|---|
| 7 · Bengaluru, vegetarian dinner without dairy | 169 | No observed outcome → pass |
| 13 · Bengaluru dessert | 36 | No observed outcome → pass |
| 23 · Pune Jain without gluten | 105 | Provider or tool error → pass |
| 27 · Delhi dessert | 22 | No observed outcome → error after an add call |
| 30 · Chennai Jain without gluten | 111 | No observed outcome plus error → pass |

These counts concern menu availability. For dinner they include all eligible dishes. There is no hard dinner category. The original evaluator expects a valid basket for these requests. A recommendation alone can still fail that criterion. The new consent policy leaves browse-only requests unmodified. The evaluator keeps the original basket requirement.

Chinese with soy excluded had zero eligible rows. Hyderabad had no open Chinese menu. Every open Chinese dish in Chennai (25), Bengaluru (75) and Mumbai (25) listed soy. Historical search counts for cases 10, 24, 31 and 38 were respectively 5/1, 6/6, 2/7 and 7/5 across runs. Only case 31 in run 2 passed. In a separate local HTTP replay with model access disabled, each sent only the profile and request to the app and produced `view_cart → edit_cart → search_restaurants`, a visible refusal, no items and no orders. The independent evaluator accepted all four refusals. This checks server behavior only.

Known v1 mismatches remain. Case 5 has no matching paneer biryani in Pune and requests ten portions within ₹400. Cases 15 and 29 have no chicken biryani in Delhi and Pune. Cases 20 and 34 have no open Desserts-category kitchen in Mumbai and Hyderabad. No exceptions were added.

Repricing archived usage with `price_usage` and `costs` at $0.30 input and $2.50 output per million gives estimates only. Run 1 originally had no rates. Its 40 priced cases total $0.2067004, mean $0.00516751. Run 2 had the rates but lacked usage for case 28. Known cost is $0.1436856 across 39 priced cases, mean $0.003684246 per priced case. Provider-specific billing cannot be inferred from these archives.

## Verification commands and observed output

Commands ran in PowerShell from the repository root. These are the commands for the final verification, excluding shell wrappers for background processes, cleanup and log redirection. The local servers used separate ignored SQLite databases. Model, fallback and translation credentials were disabled for those processes. No workspace dotenv file was loaded.

```powershell
.venv\Scripts\python.exe start.py test
# Ran 49 tests in 149.411s
# OK

$env:PG_BIN="C:/Program Files/PostgreSQL/17/bin"
.venv\Scripts\python.exe scripts/test_postgres.py
# Ran 49 tests in 104.980s
# OK
# server stopped

.venv\Scripts\python.exe scripts/evaluate_deadlines.py --output evidence/private/audit-deadlines.json
# Synthetic clock only {'OFFER_SWAP': 10, 'NO_SINGLE_SWAP': 9, 'KEEP_CART': 40} failures []
.venv\Scripts\python.exe -m pip check
# No broken requirements found.
```

For the local HTTP checks, use a separate terminal per server and set the port to 8000 for MCP or 8784 for the final UI run. Use a fresh test database on repeat runs.

```powershell
$port=8000
$env:PYTHON_DOTENV_DISABLED='1'
$env:MODEL_API_KEY=''
$env:FALLBACK_MODEL_API_KEY=''
$env:BHASHINI_USER_ID=''
$env:PUBLIC_HOSTS=''
$env:DATABASE_URL="sqlite:///evidence/private/audit-$port.db"
.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port $port --no-access-log
```

```powershell
.venv\Scripts\python.exe audit.py --require-eight http://127.0.0.1:8000
# 21 PASS lines including
# PASS all eight names discovered
# PASS all eight typed schemas
.venv\Scripts\python.exe -m tests.live_checkout 8000
# PASS independent SDK checkout, owner isolation, replay and cancellation

Set-Location web
$env:TWIGGY_URL='http://127.0.0.1:8784'
$env:CHROME_BIN="$env:LOCALAPPDATA\ms-playwright\chromium_headless_shell-1259\chrome-headless-shell-win64\chrome-headless-shell.exe"
$env:TWIGGY_SCREENSHOTS='../evidence/private/after'
npm.cmd run check
# tsc --noEmit
npm.cmd run build
# 2130 modules transformed.
# dist/assets/index-XlQn5Rcu.css 74.42 kB
# dist/assets/index-BUpqKx2Z.js 420.59 kB
# built in 9.69s
npm.cmd run test:e2e -- --workers=1
# 34 passed (4.2m)
```

All commands above completed successfully, with test servers stopped after use. Nonfatal diagnostics included a Starlette TestClient deprecation, ignored Motion module directives during Vite bundling and a Playwright color environment warning. The new chat scenarios assert zero page and console errors. The suite does not assert a clean console for every other page. Local logs and decline screenshots are under ignored `evidence/private/`.

Two early backend assertions comparing an add result to a fresh view failed when catalogue options were attached only to the view. Keeping options in application state restored identical cart payloads. The new existing-cart refusal test initially hit a stacking warning before checking availability. Moving the warning after the scoped search fixed it. Full SQLite and PostgreSQL runs followed both corrections.

Additional read-only health requests returned HTTP 200 and six cities in 0.015 s locally and about 0.294 s on the existing public Render service. These single samples measure liveness only. Docker and Podman were unavailable. The Docker image, a clean-clone deploy, live Neon, external language services and the paid 40-case rerun are outstanding. No publishing or remote mutations were performed.

```powershell
git status --short --branch
git diff --check
git diff --cached --name-only
git diff --exit-code -- evidence/
git ls-files -- .env
git check-ignore -v .env evidence/private/audit-8000.db web/test-results/.last-run.json
```

The local branch was `main...origin/main`. The working tree contained only the paths listed above. No staged files, tracked dotenv file, evidence changes or whitespace errors were reported. The ignored paths matched .gitignore rules 1, 18 and 15 respectively. No credentials were added. Git commands used a process-local safe-directory setting for the workspace.

## Proposed README replacement for stale verification counts and evaluation status

> Local audit of changes based on 614f86b, 23 December 2026. SQLite and disposable PostgreSQL 17 each passed 49 tests. The independent catalogue audit passed 21 checks including all eight typed MCP tools. SDK checkout, TypeScript, Vite, 34 Chromium scenarios across 1366×900 and 390×844, and 59 isolated deadline cases passed. Delivery is simulated. Archived AI runs scored 26/40 and 25/40 before these changes. A fresh paid evaluation, live provider checks, Docker build and deployed verification remain pending. See [the audit report](docs/PRODUCTION-AUDIT.md) for scope and reproduction steps.
