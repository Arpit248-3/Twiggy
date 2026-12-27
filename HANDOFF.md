# Current checkpoint

## 27 December 2026 · Codex release integration

Branch
elease/genie-dec27 starts at d9c2d6b. The incoming tree matched 53ec7fb outside the changed files. Merged both voice and checkout files against that base to retain the live status HUD and streaming updates. See [release checks](docs/VERCEL_RELEASE.md). Use a separate empty Preview database for all mutation tests. The owner approved merging and deploying to the existing Vercel project on 27 December. Use the production database and existing session secret.

## Earlier checkpoints

## 27 December 2026 (evening) · Provider chain, mail and tracking links, named combos, voice check (Claude Code)

Working tree only. **Nothing committed or pushed.** Same base and same standalone ZIP name as the
section below (`twiggy_genie_final.zip`, rebuilt). Read `docs/CONTEST_RULES_CHECKLIST.md` first: it
maps the contest's rules and scoring table to this project and lists what you must do yourself.
Keys: `docs/FREE_API_KEYS_AND_FALLBACKS.md`. Details and limits of each item: last section of
`docs/COMPLETE_PROJECT_GUIDE.md`.

- `app/genie.py`: `provider_chain`, `_extra_providers` (`LLM1_` … `LLM8_`), `_rest` / `_resting`
  (`LLM_COOLDOWN_S`, default 45). `tests/support.py` sets it to 0 so the older provider tests keep
  their retry order; `ProviderChain` turns it on.
- `app/sharing.py` (new): tracking tokens, public order view, SMTP mail. Route `GET /api/track/{token}`.
- `app/semantic_brain.py`: `GroupShare`, `ComboAdd`, `named_combo`, `MealPlan.must_have`, the
  `people_saved` frame, mail on first saved email.
- Web: `voicePrint.js` + wiring in `VoiceOrb.tsx` and `voiceAudio.ts` (sub-agent), fresh-row writing
  effect in `Shop.tsx`, `Checkout.tsx`, `shop.css` (sub-agent), three i18n files.
- One of my own tests asserted a landmark was resolved; that lookup goes to OpenStreetMap and failed
  in a full run. The test now supplies the landmark answer itself.

**Not verified:** real microphone, phone, Windows, the live deployment, a real mailbox (mail was
tested with a stand-in SMTP server only), the extra providers' base URLs (written from memory;
`scripts/check_providers.py` tests them).

## 27 December 2026 (afternoon) · People intake, group food, voice wake, always-on listening (Claude Code)

Working tree only. **Nothing committed or pushed.** Base: the owner's GitHub download of 27 Dec (their
own tap-to-talk, status card, connection pooling and fast-narration changes on top of the morning
ZIP). Delivered as a **standalone** ZIP, `twiggy_genie_final.zip`: it is unzipped into a new folder,
not over the old one. Guide: `docs/WINDOWS_FRESH_SETUP.md`. Everything about this round, with the
test for each item and the list of what was asked but not built, is the last section of
`docs/COMPLETE_PROJECT_GUIDE.md`.

Short version:

- Voice: "Genie" in the spellings a recogniser really produces now wakes it (by sound, plus the
  recogniser's other guesses); a silent session is replaced after 45 s; phones listen again after
  each answer. Unit-tested only; no real microphone or phone was available.
- `people_intake`: several people in one sentence are saved at once and Genie asks for what is
  missing (address or landmark, phone with 10 digits, diet, allergies, price limit).
- `group_food`: suggestions per person under that person's own rules, pick, and a group bill.
  People are ordered one at a time because a basket is one kitchen in one city.
- Repeated refusal of one ingredient (4 searches) → one offer to always avoid it.
- Another city with nobody named → "not your delivery city; ordering for someone else?".
- `open_chat`, `go_back`; a notice when the model did not answer.
- One assertion in `tests/test_brain_v2.py` (`PlannerTransport`) was failing in the owner's copy
  because their change adds a notice before the listing for a non-veg diner shown veg dishes. The
  assertion now checks the translated reply keeps the listing after that notice. Said here so it is
  not mistaken for a weakened test.

Files changed: `app/semantic_brain.py`, `app/brain_tools.py`, `app/genie.py`, `web/src/voiceAgentCore.js`,
`web/src/VoiceOrb.tsx`, `web/src/Shop.tsx`, `tests/test_brain_v2.py`, `web/e2e/voiceAgentCore.test.js`,
docs. New: `docs/COMPLETE_PROJECT_GUIDE.md`, `docs/WINDOWS_FRESH_SETUP.md`. Nothing renamed or deleted.

**Not built:** emails and per-person tracking links, voice-print check, typing animation, a combo
that must contain a named item, any model training. **Not run:** real microphone, real phone,
Windows, the Vercel deployment, Playwright.

## 27 December 2026 (early morning) · "Genie does not respond on Render", 3D genie, nicknames (Claude Code)

Working tree only. **Nothing committed or pushed.** Same setup as the section below (Mac, scratch
Python 3.12 venv, scratch Node, scratch SQLite). The owner's `.env` is not in the delivered ZIP.
ZIP: `twiggy_genie_v3_full.zip`. Apply it with `docs/WINDOWS_INSTALL_AND_RUN.md`.

### What the owner reported, and what was found

"After merging and deploying, Genie is not responding" (voice wakes, then no answer).

| Checked | Result |
|---|---|
| Render serves the new build, `/health`, `/api/chat` auth | Yes, 200, 401 without a session (correct) |
| Database shape | This update added no column or table, so nothing to migrate on Neon |
| One throwaway eval user on Render (owner's permission), intent + chat + a simulated order | Works. Intent 2 to 4 s, chat 4 to 8.5 s, each tool 0.5 to 0.8 s. A spoken turn is 8 to 14 s end to end |
| New code against a scratch **copy** of the owner's old `local.db` (accounts with saved state) | One real failure, row 1 below |
| The voice screen with a real microphone | **Could not be run here.** Rows 3 and 4 are fixes for the two faults that fit the symptom; they are not confirmed as the cause |

### Bug → cause → fix

| # | Symptom | Cause | Fix | Test |
|---|---|---|---|---|
| 1 | First message after signing in again fails with "Genie could not finish" | An order review left open in an earlier sign-in is sealed with that sign-in's key; `decline_open` raised `InvalidToken` | `Session.unseal` + `Session.expire_unreadable` in `app/genie.py`: the review is closed, the user is told nothing was ordered | `test_a_review_left_open_before_signing_in_again_does_not_break_the_next_message` |
| 2 | "Something spicy", then "show me desserts" finds nothing | The heat range of one search stayed on the cart for every later search | `search_spice` marker in the person's memory (`app/semantic_brain.py`): a new dish or cuisine starts from the full range; "keep everything at spice 2" is a standing rule and survives | `test_a_heat_word_belongs_to_that_search_not_to_the_next_one`, `..._does_not_follow_me_into_a_new_chat`, `..._standing_rule_survives_a_new_search` |
| 3 | Voice wakes, then hears nothing | The wave meter opens a second microphone reader exactly when the voice screen opens. On some Windows audio drivers the speech recogniser then goes deaf or ends with `audio-capture` (which used to switch the whole agent off) | `voiceAgentCore.js`: sound without words for 2 s, three quick wordless sessions, or `audio-capture` now release the meter (`host.releaseMic`) and restart the recogniser; the screen says so (`voice.error.mic_shared_off`) and remembers it for the tab | three "mic clash" tests in `web/e2e/voiceAgentCore.test.js` |
| 4 | Genie answers once, then never listens again | Chrome stops a long spoken reply after about 15 s without reporting the end; the mic stayed closed for up to 60 s | `useVoiceGenie.speak` reads in pieces of at most 170 characters, each with its own time limit, and keeps a reference to the utterance | "speech: a long reply is read in short pieces" |
| 5 | Nothing on screen while the model works | No progress shown for 8 to 14 s | Thought cloud over the genie, the running step under it, and "Still working on it · n s" after 3 s | seen in the browser |
| 6 | "Near pg" search that finds nothing reads as "not on the city menu" | The reply did not say the search was limited to an area | The empty reply names the area and how to clear it | `test_an_empty_search_near_a_named_place_says_it_only_looked_there` |
| 7 | Reply clipped by the typing box on a 768 px high screen | The 3D genie box was taller than the old drawing | Smaller box on short screens; new words scroll into view (`GenieStage.tsx`) | seen in the browser |

If voice still fails on Windows, open the browser console (F12) and run
`window.__genieVoice.diagnostics()`. It reports the state, whether the mic is open, how many results
the recogniser has produced, the last recogniser error and the last server call. Send that line.

### New in this update

- **3D genie** (`web/src/Genie3D.tsx`, three.js, no model file): lamp, smoke tail, arms, turban,
  blinking eyes, talking mouth. One look per state: standby indigo with folded arms, listening teal
  with a hand to the ear, thinking amber with a thought cloud, speaking coral with a moving mouth,
  paused grey. Loaded only when voice mode first opens (its own 148 kB gzip chunk). Falls back to
  the SVG genie when WebGL2 is missing or the context is lost. **No Blender asset**: it is built from
  code, so there is nothing to download or license.
- **Nicknames** (`remember_name`): "call me Captain" (used in greetings),
  "call this place pg" (saved as a Spot, the same row the location picker's saved-spots list shows; "near pg" then
  searches around it), "call Priya chhoti" (the saved person's nickname, the same column Genie's group-order form
  writes). A name is letters only, at most four words; anything else is refused.
- **Faster reloads**: `app/main.py` `CachedStatic` gives hashed scripts and styles a one-year cache
  and the page itself `no-cache`, so a redeploy is picked up at once (`tests/test_static_cache.py`).
- **Lazy screens** (`web/src/lazyParts.tsx`): How it works, the Inspect drawer and the three maps
  load when opened. Layout fixes for phones and narrow laptops in `shop.css`, `themes.css`,
  `gallery.css`, `style.css`.

### Files

New: `web/src/Genie3D.tsx`, `web/src/lazyParts.tsx`, `tests/test_static_cache.py`.
Changed (backend): `app/genie.py`, `app/semantic_brain.py`, `app/brain_tools.py`,
`app/geo_spatial.py`, `app/main.py`.
Changed (web): `GenieStage.tsx`, `GenieCharacter.tsx`, `VoiceOrb.tsx`, `useVoiceGenie.ts`,
`voiceAgentCore.js`, `voiceAgentCore.d.ts`, `Shop.tsx`, `Checkout.tsx`, `CorridorPanel.tsx`,
`main.tsx`, the four style sheets above, `i18n/en.ts`, `i18n/hi.ts`, `i18n/hinglish.ts`,
`package.json`, `package-lock.json` (adds `three`, `@types/three`).
Tests: `tests/test_brain_v2.py` (+10), `web/e2e/voiceAgentCore.test.js` (+5).
No file was renamed or deleted.

### What was run (on the Mac), and the result

- `python -m unittest discover -s tests -t .`: see the count in `docs/AI-USAGE.md` (top entry). The
  only failures are the three that read process memory in a Mac-only unit (`tests/test_audit.py` ×2,
  `tests/test_top05_features.py` ×1); they failed the same way before any change.
- `npm run check` clean, `npm run build` clean, `npm run test:unit` 134 of 134.
- `audit.py --require-eight` against the local server: all eight tools and typed schemas pass.
- Browser, scripted speech (no microphone in that browser): all four genie looks, the thought cloud,
  the step list, "call me Captain" by voice then "hello" typed → "Hello Captain!", "is jagah ko pg
  bolo" → a Spot named pg, phone width 375 px with no sideways scroll.

### Not run, not built (say this if asked)

- **No real microphone or speaker, no Windows machine, no Playwright suite.** Rows 3 and 4 above are
  unit-tested logic only.
- Speed is bound by the model: two model calls per spoken turn plus a translation. Not changed.
- The 3D genie is stylised (mitten hands, simple arms). Its reaction to mic level was not seen.
- A place nickname is a search anchor ("near pg"), not a delivery-address switch.
- Still not built: undo of a chat action, editing a saved person's address by chat, Google Maps
  links, speaker identification (voice focus is a loudness gate).
- An English sentence can be answered in Hinglish when the previous turn was Hinglish.

## 26 December 2026 (evening) · Genie brain v2, voice ordering, voice mode, languages (Claude Code)

Working tree only. **Nothing committed or pushed.** Built from the owner's full project ZIP
(HEAD `f8c4c61`) on a Mac with a scratch Python 3.12 venv and a scratch Node; the owner's `.env`
was used only to run the app locally against a scratch SQLite file and is not in the delivered ZIP.

**Read first:** `docs/GENIE_BRAIN_V2.md` (what the model may and may not do, with the test for each
rule), `docs/WINDOWS_INSTALL_AND_RUN.md` (apply, build, ten-minute check),
`docs/GITHUB_AND_RENDER.md` (push, deploy, env keys), `docs/TOP20_NEXT_STEPS.md`.

### What changed, by the bug it answers

| Reported | Cause found | Now |
|---|---|---|
| Eval token refused ordinary profiles | strict enum validation | `data.lenient_profile` folds everyday spellings; unknown allergy words become custom exclusions |
| "combo order karna hai" then nothing useful; Genie "not intelligent" | the planner asked a small model for one large strict JSON document; it failed validation and the turn fell to the keyword brain | function-calling planner (`app/brain_tools.py`), typed conversion, server-written replies |
| ₹300 shows nothing, ₹500 shows dishes under ₹300 | the smaller of old and new cap was kept; empty results were not explained | new price replaces old, capped by saved budget; `why_empty` names the cheapest real price |
| Cannot change diet, allergies, budget, arrival time by voice or chat | no action existed | `update_profile`, `set_order_limits`; loosening is staged and needs a yes |
| Other city: "ordering for someone else?" then stops | flow ended at the question | `recipient` action: saved person, new place with area prompt, map or Google Maps link only if the place is not recognised; another city's basket is never emptied without a yes |
| "place my order" does not open the cart | no navigation from Genie | `ui_command open_cart` + review; simulated payment mode chosen by chip or voice; spoken yes on the review |
| No tracking map | not built | route derived from the two real pins and the server clock, marked simulated (`orders.route_progress`, `OrderTrackMap.tsx`) |
| Sidebar chatbot look | drawer only | maximise/restore, chats list (new, reopen, delete), "What Genie did" steps per reply, full-screen voice mode with the genie, waves, live steps |
| No Bhashini credentials | translation depended on it | the model reads the language; replies are translated by it and checked in code; interface in 11 languages |
| Other people talking | none | browser echo cancellation and noise suppression, plus an optional loudness gate ("voice focus"). **Not** speaker identification |

### Files

- New backend: `app/brain_tools.py`. New tests: `tests/test_brain_v2.py`, `test_eval_contract.py`,
  `test_hostile_filter.py`, `test_order_route.py`.
- Changed backend: `app/{genie,semantic_brain,data,main,planner,orders,voice_intent,voice_os}.py`.
- New frontend: `web/src/{GenieStage,GenieCharacter,VoiceWaves,HowItWorks,OrderTrackMap,LanguageSwitch}.tsx`,
  `web/src/{voiceAudio.ts,voiceFocus.js,voiceFocus.d.ts,orderRoute.js,orderRoute.d.ts,i18n.ts}`,
  `web/src/i18n/*`, four CSS files, `web/e2e/{voiceFocus,orderRoute,i18n}.test.js`.
- Changed frontend: `Checkout.tsx`, `Shop.tsx`, `VoiceOrb.tsx`, `main.tsx`, `Hero.tsx`, `Decisions.tsx`,
  `voiceAgentCore.js/.d.ts`, `useVoiceAgent.ts`, `useVoiceGenie.ts`, `voiceWake.ts`, `shop.css`, and the
  components that now render through `t()`; `web/package.json` (`test:unit` list only).
- Untouched: the eight MCP tools and their schemas, `/mcp`, the review seal and order transaction,
  the database schema (no migration), `requirements.txt`, npm dependencies, `Dockerfile`.

### Owner tests changed on purpose (not weakened to pass)

- `tests/test_change.py::test_unsupported_allergen`: an unknown allergy word now yields 200 and a
  token with the word kept as a custom exclusion (it was 422).
- `tests/test_production_brain.py::test_strict_planning_transport…`: planning now makes two primary
  calls before the fallback; the assertion lists that order.
- `tests/test_voice_intent.py`, `tests/test_voice_os.py`, `web/e2e/voiceAgentCore.test.js`: natural
  affirmatives ("yes", "place my order", "haan kar do") approve a **normal** review; high-value and
  swap reviews keep their exact phrases. End-of-turn timing in tests moved from 10 ms to 1300 ms.

### Behaviour changes to know before the walkthrough

- A spoken sentence is acted on 1.2 s after you stop (0.7 s for short answers). A bare "hello" wakes Genie.
- Genie's reply follows the app language when the chat language is on Auto.
- The "Bhashini translation is not configured" notice appears only when no model key is set.
- English replies are server templates and are never rewritten by the model.
- Planning sends about 4,500 input tokens per turn (mostly the function list).
- A dish word ("dosa") now lists only dishes with that word in their name, not other dishes from a
  kitchen called "Dosa Junction". When a cap hides every match, the reply names the cheapest real price.
- Hindi typed in Latin letters is answered in Latin letters.
- A chat turn brings only the three newest orders up to date (`orders.history(uid, 3)`); the Orders
  page and the event feed still update all of them.

### Verified by real runs on the build machine (26 Dec, Mac)

- Python suite: 249 tests, 246 pass. The 3 failures are the `rss_mb` assertions in `tests/test_audit.py`
  (two) and `tests/test_top05_features.py` (one): macOS reports that number in other units.
- `npm run check` clean, `npm run build` builds, `npm run test:unit` 129 of 129.
- `audit.py http://127.0.0.1:8766 --require-eight`: all checks pass, eight typed tools found.
- With your model keys and a scratch database, in a browser with scripted speech recognition:
  Hinglish and Hindi search, combo question and combos, cap replaced, empty result naming the
  cheapest real price, diet change with yes and with no, "place my order" opening the cart, payment
  chosen by chip and by voice, a spoken yes placing the simulated order, the tracking map, and
  full-screen voice mode in English and Hindi.

### Not verified (do these on Windows, in this order)

1. `py -3.12 start.py test`, then `npm.cmd run check`, `build`, `test:unit` in `web`.
2. The ten-minute check in `docs/WINDOWS_INSTALL_AND_RUN.md` section 6, typed and then **spoken**.
   No real microphone or speaker was available: voice was driven with scripted speech recognition.
3. Voice focus with a second person talking; whether Chrome allows the second microphone reader.
4. The Playwright suite (`npm.cmd run test:e2e`). It was **not run**. Specs that click the old small
   orb or expect exact English labels may need updating: the orb now shows the genie and a
   full-screen stage opens on wake.
5. Regional-language screens other than Hindi and Tamil were not looked at; no table was reviewed by
   a native speaker.
6. Render deploy and the live `/api/eval/token` + `/mcp` check.

### Known gaps

- Without a model key the fallback brain handles checkout words, app navigation, greetings and plain
  dish searches; combos, taste words and multi-person orders need the model.
- "Revert a chat action" is not built: chats can be reopened and deleted, and each reply shows its steps.
- A recipient's saved address cannot be edited by chat; Genie opens the Recipients form.
- One sentence needing two functions ("add it and order") sometimes does only the first; the reply says what to say next.
- Old overlay ZIPs and `CLAUDE_HANDOFF_GIT_STATE.txt` in the project root are leftovers; delete them
  yourself if you do not want them committed (nothing was deleted for you).

## 26 December 2026 · Voice agent rebuilt (Claude Code) — NOT yet run on the owner's machine

Branch `feat/production-brain-voice-os`, working tree only (nothing committed or pushed).

**Why.** The first voice layer detected speech but did nothing. Cause: the hook parsed `/api/chat`
itself, read `frame.text` (the server sends `delta`), rendered nothing, and waited for a `voice_meta`
field that endpoint never sends.

**What it is now.** The browser hears "…Genie"; `POST /api/voice/intent` decides (model if a key is
set, offline matcher otherwise) whether to open a screen, help with sign-in, or hand the sentence
to the unchanged Genie chat. Design: `docs/VOICE_OS_ARCHITECTURE.md`.

- New: `app/voice_intent.py`, `web/src/voiceAgentCore.js` (+ `.d.ts`), `web/src/voiceActivity.ts`, `tests/test_voice_intent.py`,
  `web/e2e/voiceAgentCore.test.js`, `docs/WINDOWS_RUN_GUIDE.md`.
- Changed: `app/voice_os.py`, `web/src/{useVoiceAgent.ts,VoiceOrb.tsx,voiceWake.ts,useVoiceGenie.ts,Shop.tsx,Checkout.tsx,main.tsx}`,
  `web/package.json` (`test:unit`), `tests/test_voice_os.py`, `web/e2e/{voiceWake.test.ts,phase12-voice-os.spec.ts}`, docs.
- Untouched: `/api/chat`, the eight MCP tools, `/api/voice/{transcribe,speak}`, schema, `requirements.txt`.

**Verified by real runs (on a Mac without Node or the package indexes):** decision core 24/24,
`voice_os.py` handlers 22/22 with stand-ins for FastAPI/httpx, controller 30/30 in Chromium.

**Not verified — do these first (`docs/WINDOWS_RUN_GUIDE.md`):**
1. `cd web; npm.cmd run check; npm.cmd run build` — first real compile of the React/TypeScript glue.
2. `.\.venv\Scripts\python.exe -m unittest tests.test_voice_intent tests.test_voice_os -v`
3. `cd web; node --test e2e/voiceAgentCore.test.js; npx.cmd playwright test e2e/phase12-voice-os.spec.ts --workers=1`
4. `py -3.12 start.py`, then the spoken script in the guide with a real microphone.
5. Full regression: `start.py test` and the whole Playwright suite (the orb now renders on every page).

**Listening language.** EN / हिं button beside the orb (`agent.setLang`, remembered in localStorage).
Spoken "confirm order" is only guaranteed in English listening.

**Open items.** No model key was available: the LLM path is tested only with scripted responses.
"gene" wakes it. Stress Pillar 13 not added. `ARCHITECTURE.md` does not mention the voice
agent yet (`README.md` has a short section).

## 24 December 2026 · Top-0.5% Differentiator Sprint & Production Polish (Turns 1 & 2 Complete & Pushed)

Starting revision `57ed710`. Completed both Turn 1 (Polish Addendum + 5 Backend Engines + Migration v12 + 48-case Benchmark + SQLite/PostgreSQL 17 suites) and Turn 2 (`qrcode` + `@types/node` + 5-Theme UI across `ember`/`candy`/`garden`/`wok`/`dosa` + `web/e2e/phase9-top05.spec.ts` + live MCP QA + full 50/50 Playwright + docs). `data/twiggy_genie_v1.zip` (SHA-256 `C05D33D4...68F`) and `.env` remain untouched; `Twiggy-Genie-Implementation-Playbook (1).pdf` remains untracked.

- **Specs & Scorecard:** [docs/TOP05_ARCHITECTURE_AND_PLAN.md](docs/TOP05_ARCHITECTURE_AND_PLAN.md), [docs/BENCHMARK_SCORECARD.md](docs/BENCHMARK_SCORECARD.md), [evidence/agent_benchmark.json](evidence/agent_benchmark.json).
- **Backend (`app/`):** Live `rss_mb` (`measure_rss_mb`) + fold-safe `TruncatedSVD(<=32)`/`liblinear` probe (`app/ml_allergens.py`), Migration v12 `agent_ops_events` (`app/migrations.py`), two-sided split-conformal ETA bands & tight-margin advisories (`app/ml_eta.py`, `app/guardian.py`, `app/catalogue.py`, `app/commerce.py`, `app/decisions.py`), AgentOps `/api/ops/metrics` + read-only `/api/ops/probe` + `twiggy://ops/metrics` (`app/ops.py`, `app/mcp_server.py`), counterfactual `POST /api/orders/beat-last` (`app/reorder_memory.py`, `app/genie.py`), Hamilton proportional `compute_squad_split_bill` & NPCI `upi://pay` (`app/solvers.py`), and `scripts/benchmark_agent.py`.
- **Frontend (`web/`):** Installed `@types/node` + `web/e2e/tsconfig.json` (resolving `node:crypto` TS diagnostics across `web/e2e/*.ts`) and `qrcode` + `@types/qrcode`; implemented [EtaBadge.tsx](web/src/EtaBadge.tsx), [AgentOpsDrawer.tsx](web/src/AgentOpsDrawer.tsx) (conditional `<dialog>` mount + `.opsDrawer` outside `.shopBar` to keep existing locator guarantees clean), [BeatLastCard.tsx](web/src/BeatLastCard.tsx), [SplitBillCard.tsx](web/src/SplitBillCard.tsx), and 5-theme responsive styles in [shop.css](web/src/shop.css).
- **Post-Final-Edit Verification (All Exited `0`):**
  - `cd web && npx.cmd tsc -p e2e/tsconfig.json --noEmit && npm.cmd run test:unit && npm.cmd run check && npm.cmd run build`: `E2E_TSC=0`, `2/2` unit, `tsc --noEmit` exit `0`, Vite `2,194` modules in `7.82s`.
  - `.\.venv\Scripts\python.exe scripts\benchmark_agent.py`: **48/48 PASS (`100.0%`, `0.9067` conformal coverage, `rss=161.3 MB`)**.
  - `.\.venv\Scripts\python.exe start.py test` (SQLite): **86/86 OK (`168.819s`)**.
  - `$env:PG_BIN="C:\Program Files\PostgreSQL\17\bin"; .\.venv\Scripts\python.exe scripts\test_postgres.py` (PostgreSQL 17): **86/86 OK (`185.985s`)**.
  - `.\.venv\Scripts\python.exe scripts\evaluate_deadlines.py`: **59/59 PASS** (`OFFER_SWAP=10`, `NO_SINGLE_SWAP=9`, `KEEP_CART=40`).
  - Isolated Uvicorn (`TWIGGY_SKIP_DOTENV=1`, port `18770`, stopped): `rss_mb=170.36 MB`, `audit.py --require-eight` **21/21 PASS**, `tests.live_checkout` **PASS**, `npx.cmd playwright test --workers=1 --reporter=line` **50/50 PASS (`7.0m`)** across `1366×900` & `390×844`.
  - Hygiene: `ZERO_DICT_HITS=0`, `SECRET_HITS=0`, `NATIVE_SELECT_HITS=0`, seed SHA-256 unchanged.

## Earlier 24 December 2026 · Geo-Spatial, Multi-Branch & Voice-Resilience Upgrade (Turns 1 & 2 Complete — Ready for Review)

Starting revision `72d5d93`. Built and verified the zero-dictionary 5-layer geo-spatial & voice disambiguation engine (`app/geo_spatial.py`, Migration v11, `app/critic.py`, `app/*`), bespoke 5-theme UI/UX controls (`web/src/*`), and automated Playwright E2E + live MCP QA suite. `data/twiggy_genie_v1.zip` (SHA-256 `C05D33D4...68F`) and `.env` are untouched; `Twiggy-Genie-Implementation-Playbook (1).pdf` remains untracked.

- **Architecture, Feature Specs & Phase Tracker:** [docs/GEO_VOICE_ARCHITECTURE.md](docs/GEO_VOICE_ARCHITECTURE.md), [docs/GEO_VOICE_FEATURES.md](docs/GEO_VOICE_FEATURES.md), [docs/GEO_VOICE_PHASE_PLAN.md](docs/GEO_VOICE_PHASE_PLAN.md).
- **Turn 1 Backend & ML/DB Highlights:**
  - Pinned only `rapidfuzz==3.13.0` (`requirements.txt`), added Migration v11 (`geo_locality_cache`, `restaurant_geo_cache`, `saved_spot_nicknames`, `user_geo_session` in `app/migrations.py`), implemented `app/geo_spatial.py` (`BallTree(metric="haversine")`, spherical corridor projection, Hinglish phonological transducer + `rapidfuzz` + `char_wb` TF-IDF, city-locked Photon/Nominatim geocoder, algorithmic brand root grouping + deadline scoring, voice rescue + 2-retry cap, owner-scoped `/api/spots`), and integrated `geo_grounding_verified` in `app/critic.py`.
- **Turn 2 Fixes & 5-Theme UI Highlights:**
  - Resolved `test_learning` wall-clock flakiness cleanly in `tests/test_top1_features.py` (passes deterministically across `09:00` and `14:00` IST).
  - Implemented multi-branch disambiguation card, active Area-Fence/Landmark pill + `L.circle` preview map, honest Wrong-Locality Guard card, 2-retry Voice Rescue strip (`Yes, use`, `Other match`, `Pick on Map`, `Type instead`), Saved Informal Spot nicknames (`Profile` & `MapLocationPicker.tsx`), dynamic Check denominator (`Decisions.tsx`), and shared `On My Way` Corridor Search (`CorridorPanel.tsx` in Explore & Genie).
  - Live `playwright` MCP visual inspection & full Playwright run caught & fixed 4 real issues: prevented unauthenticated extra 401 calls in `Shop.tsx`, styled Explore `.corridorPanel` buttons/ratings in `shop.css`, blocked Hinglish budget/filler false-positive OSM matches (`400 mein`, `pet bhar`, `mujhe`) in `app/geo_spatial.py` + reset stale `fromVoice` state on replaced text in `web/src/useVoiceGenie.ts`, and eliminated Leaflet unmount `_leaflet_pos` race in `web/src/MapLocationPicker.tsx`.
- **Full Post-Final-Edit Verification Suite (All Exited `0`):**
  - `cd web && npm.cmd run test:unit && npm.cmd run check && npm.cmd run build`: `2/2` unit tests, `tsc --noEmit`, Vite `2,141` modules in `7.50s` (`index-C2VITJR-.js 666.97 kB`, `index-0j4c7nTe.css 121.33 kB`).
  - `.\.venv\Scripts\python.exe start.py test` (SQLite): **81/81 passed in 162.005s**.
  - `$env:PG_BIN="C:\Program Files\PostgreSQL\17\bin"; .\.venv\Scripts\python.exe scripts\test_postgres.py` (PostgreSQL 17): **81/81 passed in 169.273s**.
  - `.\.venv\Scripts\python.exe scripts\evaluate_deadlines.py`: **59/59 passed** (`OFFER_SWAP=10`, `NO_SINGLE_SWAP=9`, `KEEP_CART=40`, `failures []`).
  - Isolated Uvicorn (`TWIGGY_SKIP_DOTENV=1`, port `8792`, cleanly stopped): `GET /api/ml/metrics` reported `BOOT_RSS_MB=170.06` & `POST_CHECKOUT_RSS_MB=61.7` (`< 220 MB`), `audit.py --require-eight` **21/21 PASS**, `tests.live_checkout` **PASS**, `npx.cmd playwright test --workers=1 --reporter=line` **48/48 passed in 7.3m** (`laptop` `1366×900` & `phone` `390×844`).
  - Security & hardcoding hygiene: `ZERO_DICT_HITS=0`, `SECRET_HITS=0`, seed ZIP untouched. Mocked E2E boundaries (`/api/location/*`, `SpeechRecognition`, and selective `/api/chat` NDJSON for seeded-unique multi-branch/wrong-locality cards) & skipped external checks (live Render deploy re-audit, physical audio, live `BHASHINI_*`, paid 40-intent eval) are documented in [docs/LIVE_E2E_REPORT.md](docs/LIVE_E2E_REPORT.md).

## 24 December 2026 · Decision tools and audited checkout

Starting revision `725cfad`. Follow [the engineering contract](docs/TOP1_ENGINEERING_SPEC.md) for the acceptance ledger. The official IDs and original MCP schemas remain in place. Use a disposable SQL database, one Uvicorn worker and the project virtual environment.

1. Offline grouped validation, optional background probe and owner-specific LinUCB are in place. Model reports are snapshots. Production blocking still uses a conservative threshold, not the exploratory threshold used in grouped evaluation. Paid OpenAI and Gemini runs remain pending by owner request.
2. The three solvers consume filtered SQL menus. Independent enumeration and a catalogue price change exercised optimality and stale-offer rejection. Reproduce with `tests.test_audit.ProductionAudit.test_optimization_against_enumeration` and `test_blocked_group_message_and_budget_floor`.
3. The SDK exposes owner-scoped resources and prompts. Chat and preview record the audit. Pasted instructions are separated from checkout. A proposal loads only into an empty cart and cannot place an order.
4. The new drawer controls use all five themes. Early filter input during session initialization and sign-out during MCP discovery exposed two races. The latest build cancels superseded searches and maps revoked sessions to 401.
5. All 73 tests passed on each database. All 46 browser scenarios, 59 deadline cases and 21 MCP checks passed. Independent checkout and cancellation passed. The largest isolated solver median was 2.862 ms. Under concurrent tests two solvers exceeded 10 ms. One Windows socket reset callback appeared in the final server log.
6. Verification evidence and outstanding work are recorded in [the E2E report](docs/LIVE_E2E_REPORT.md). Private logs and screenshots stay ignored. The owner's separate playbook PDF is outside the change.

7. Published code revision `3336ec5` to origin main and verified the remote reference. Render served the matching frontend bundle and six-city health response. The public offline metrics sample was 176.37 MiB RSS, 4.306 s training and 0.4794 grouped macro F1. No provider benchmark or live mutation tests were performed. See the [read-only deployment check](docs/LIVE_E2E_REPORT.md#read-only-render-verification-after-the-push).

### Earlier checkpoints

## 23 December 2026 · Zero-Dictionary ML+Geo City Resolver, Leaflet Map Picker & Unseen-Dish ML Generalization
- **Phase 1 — Zero-Dictionary 4-Signal ML+Geo City Resolver (`app/ml_location.py`, `app/migrations.py`, `app/data.py`, `app/intent.py`, `app/genie.py`, `app/auth.py`, `app/preferences.py`, `app/main.py`)**:
  - Version 8 migration creates `city_resolution_cache(raw_query TEXT PK, canonical_city, relation, confidence, lat, lng, reason, source, updated_at)`.
  - Dynamically computes the 6 canonical seeded city centroids & metro bounds (`45 km`) from `restaurants` (`get_city_centroids()`, `get_city_pins()` returned in `/api/options`); `resolve_city_from_coordinates()` distinguishes serviceable pins (Dr. AIT -> `Bengaluru`) from out-of-bounds spots (Jaipur -> `nearest_city="Delhi", serviceable=False`).
  - `resolve_city_name_sync` / `resolve_city_name_async`: Signal 1 Exact/SQL cache -> Signal 2 `char_wb` `TfidfVectorizer` + consonant-skeleton phonetic / Damerau scorer (`Bangalore->Bengaluru`, `Poona->Pune`, `Dilli->Delhi`, `Hydrabad->Hyderabad`, rejecting `Jaipur`/`Kolkata`) -> Signal 3 Photon/Nominatim India geocoding + Haversine centroid distance (`Madras->Chennai`, `Bombay->Mumbai`, `Koramangala->Bengaluru`) -> Signal 4 `gemini-embedding-001` + structured LLM geo reasoner (`Bambai->Mumbai`, SQL-cached).
  - Removed `CITY_ALIASES`, `CITY_DEMO_PINS`, and `GENIE_DEMO_PINS` across `app/` & `web/src/` (`ZERO_DICT_HITS=0`); normalized `/mcp` `search_restaurants`, `app/genie.py` same-city vs cross-city (`recipient_switch_prompt`) vs unsupported-city notices cleanly without infinitive false-positives (`to fit` -> safe stopword/preposition filter in `app/intent.py`).
- **Phase 2 — Interactive Map Location Picker (`web/src/MapLocationPicker.tsx`, `web/src/Shop.tsx`, `web/src/Checkout.tsx`, `web/src/shop.css`, `web/src/main.tsx`, `.env.example`)**:
  - Installed `leaflet` & `@types/leaflet`; added zero-API-key Leaflet + OpenStreetMap picker with `ResizeObserver` + `<dialog>` `invalidateSize()`, debounced `/api/location/search` combobox, click/drag `/api/location/reverse`, browser GPS, `/api/location/parse-link` (host allowlist rejecting SSRF `422`), out-of-bounds serviceability banner, and optional `VITE_GOOGLE_MAPS_API_KEY` env placeholder — synced cleanly with controlled `Delivery address`/`Latitude`/`Longitude` inputs in Profile & Recipient Mode, plus dynamic `/api/location/resolve` voice chips in `Checkout.tsx`.
- **Phase 3 — Out-of-Database ML Generalization (`app/ml_allergens.py`) & Dotenv Opt-Out (`start.py`, `app/main.py`)**:
  - Upgraded `app/ml_allergens.py` with L2-normalized `TruncatedSVD(n_components=32)` + weighted unique-row `LogisticRegression` (`train_seconds: 1.27s–1.39s < 2.0s`, live server `rss_mb: 165.39 MB < 220 MB`), added true `GroupKFold(n_splits=2)` `unseen_dish_macro_f1: 0.364` + `unseen_per_allergen` alongside `row_macro_f1: 1.0` in `GET /api/ml/metrics`, and integrated `clarify_out_of_catalogue_query()` in `app/genie.py`. Added `TWIGGY_SKIP_DOTENV=1` opt-out in `start.py` & `app/main.py` for offline isolated E2E verification.
- **Verification**:
  - Added 3 backend test suites (`tests/test_audit.py`: `test_ml_geo_city_resolution_web_and_mcp`, `test_location_proxy_endpoints_and_ssrf_guard`, `test_unseen_dish_generalization_and_out_of_catalogue_clarification`) and `web/e2e/phase6-location-ml.spec.ts`.
  - Post-code-edit checks: `npm run test:unit` (`2/2`), `npm run check && npm run build` (`11.90s`, exit `0`), `start.py test` (`63/63`), `scripts/test_postgres.py` (`63/63`), `scripts/evaluate_deadlines.py` (`59/59`), isolated local server `audit.py --require-eight` (`21/21`, `rss_mb: 165.39`), `tests.live_checkout` (`PASS`), and Playwright E2E (`44/44` across `1366×900` & `390×844`, `5.5m`, exit `0`).

## Earlier 23 December 2026 · Zero-Dictionary 3-Layer ML Allergen Engine, Dislikes + 4x Habit Flow, and Recipient Mode
- **Phase 1 — Zero-Dictionary 3-Layer ML + Embedding + Cached LLM Engine (`app/ml_allergens.py`, `app/migrations.py`, `app/data.py`, `app/intent.py`, `app/catalogue.py`, `web/src/voiceNormalize.ts`)**:
  - Removed all hand-written food/synonym/derivative lookup dicts (`ALLERGEN_FOLD`, `JAIN_IMPLICIT_EXCLUSIONS`, `SAFE_FOOD_WORDS`, food aliases in `ALLERGENS` and `voiceNormalize.ts`; `ZERO_DICT_HITS=0`).
  - Layer 1: Trained `FeatureUnion` (`word` ngram 1-2 + `char_wb` ngram 3-5, `<=4000` `float32` features) + `OneVsRestClassifier(LogisticRegression(class_weight="balanced", max_iter=500, solver="liblinear", C=2.0))` on the `3,000` seeded dishes (`1.051s`, `macro_f1: 1.0`, calibrated threshold `0.85` across all 7 labels, `[0.55, 0.85)` `ml_advisory` with learned TF-IDF feature attributions; `lru_cache(1024)` + batched offline semantic transforms keep `/api/browse` at `29.4ms`, live Uvicorn server RSS `161.63 MB < 220 MB`).
  - Layer 2 & 3: Version 5 migration adds `culinary_embeddings` (`gemini-embedding-001` when `MODEL_API_KEY` is set + offline TF-IDF cosine & anti-substring word-boundary fallback) and `culinary_inference_cache` storing bounded JSON LLM culinary verdicts (`tamarind -> Imli Chutney` blocked `is_derived=True`, `Almond Milk` negative lookalike `is_derived=False` for `dairy`) enforced consistently across web & direct `/mcp`.
- **Phase 2 & 3 — Permanent Allergies vs Toggleable Dislikes, 4x Habit Promotion & Recipient Mode (`app/preferences.py`, `app/commerce.py`, `app/orders.py`, `app/genie.py`, `app/auth.py`, `app/main.py`)**:
  - Version 6 & 7 migrations add `user_preferences` (`dietary_dislikes`, `exclusion_counts`, `active_recipient`) and `saved_recipients`.
  - Endpoints: `GET /api/ml/metrics`, `POST /api/profile/dislikes/toggle`, `POST /api/profile/dislikes/delete`, `POST /api/profile/preference-decision`, `GET /api/recipients`, `POST /api/recipients`, `DELETE /api/recipients/{id}`, `POST /api/session/recipient` (owner-scoped `404` on foreign IDs, `409 CROSS_CITY_CART`, quote invalidation, Home profile untouched, recipient snapshot on `orders`).
  - Genie emits `preference_prompt` after 4x chat exclusions and `recipient_switch_prompt` on cross-city requests (with 0 silent searches/mutations), while allowing session dislike pausing (`"include <term> today"`) and refusing to relax permanent allergies.
- **Phase 4 & 5 — 5-Theme UI Polish & Post-Edit Verification**:
  - Added `<RecipientBanner>` (`Ordering for: <Name> (<Label>) · <City>` + `Back to Self` with cross-city cart confirmation), toggleable Dislikes strip, 4x Habit Confirmation Card, Cross-City Recipient Switch Card, Profile `Saved Recipients` hub, and `ML + Semantic Guard` badges in `web/src/Shop.tsx`, `Checkout.tsx`, `main.tsx`, and `shop.css` (`0` native `<select>` elements; non-dropping queued actions in `useShop()`).
  - Verified post-final-edit: `npm run test:unit` (`2/2`), `npm run check && npm run build` (`6.12s`, `dist/assets/index-DL9jx9zA.js 472.46 kB`, exit `0`), `start.py test` (`60/60`, `159.200s`), `scripts/test_postgres.py` (`60/60`, `143.038s`), `scripts/evaluate_deadlines.py` (`59/59`, `failures []`), isolated server `audit.py --require-eight` (`21/21`, `rss_mb: 161.63`), `tests.live_checkout` (`PASS`), and Playwright E2E (`42/42` across `1366×900` & `390×844`, `4.3m`, exit `0`).
  - Skipped/External: local Docker CLI absent (`docker` build `SKIPPED`), physical mic/speaker (`SKIPPED`), live `BHASHINI_*` (`SKIPPED`), post-patch paid 40-intent eval (`SKIPPED`); Render re-audit needed once pushed commit deploys (`21/21` previously verified at `0f1ac7d`).

## 23 December 2026 · 5-Theme UI/UX Redesign, Custom Allergens, Stale-Deadline Clear & ThemedSelect
- **UI/UX Redesign (`web/src/`)**:
  - Replaced every native `<select>` across the entire frontend with accessible custom `ThemedSelect` listboxes (`web/src/ThemedSelect.tsx`: Hero city switcher, Explore filters, Profile delivery city, Cart swap selector, Genie language & stricter diet; verified `0` native `<select>` elements in Playwright).
  - Created distinct visual languages across all 5 themes (`ember`, `candy`, `garden`, `wok`, `dosa`) in `web/src/themes.css`, `web/src/shop.css`, `web/src/ThemeAccents.tsx` (`ThemeAmbience`, `GenieAvatar`, `AnimatedScooter`, `VoiceEqualizer`, `ChefSteam`), `Hero.tsx`, `main.tsx`, `Shop.tsx`, and `Checkout.tsx`, preserving `prefers-reduced-motion` and the top-bar pause-motion toggle.
  - Upgraded Genie (header avatar/status pill, icon micro-badge `Interpreted constraints`, 1-click expired deadline reset, visual dish/preview cards, tool timeline, starter prompts, `VoiceEqualizer` dock), KPI metric cards, Orders (5-stage stepper + sliding scooter + `Your usual` spotlight card), Profile (location helper card, visual Diet selector cards, 7 dataset allergens + `Add custom allergen` hub), Cart (animated empty scooter, live Budget Usage Progress Bar), and universal backdrop-click + `Escape` dismissal with focus restoration.
- **Custom Allergens, Stale-Deadline Clear & Hinglish Question Guard (`app/`)**:
  - Added `custom_allergens` persistence & deterministic checks across `app/data.py`, `app/catalogue.py`, `app/commerce.py`, `app/orders.py`, `app/intent.py`, and `app/genie.py`: folds known ingredient synonyms (`cashew`/`almond` -> `tree_nut`, `milk`/`paneer`/`ghee` -> `dairy`, `prawn`/`shrimp` -> `shellfish`, etc.), maps `onion`/`garlic` exclusions to `jain_friendly=True`, blocks dishes matching unlisted terms (`mushroom`, `sesame`, etc.) in name/cuisine/description (`ALLERGEN_CONFLICT`), and attaches honest `unverified_custom_allergens` notices in Genie & Checkout preview without auto-ordering.
  - Auto-clears expired past clock deadlines cleanly (`Cleared expired deadline; showing current menu options.`), adds Hinglish question/modal stopwords (`kuchh`, `kya`, `ho`, `paega`, `milega`) in `app/intent.py`, and covers everything with `test_custom_allergens_stale_deadline_and_kuchh_tikha` (`tests/test_audit.py`) plus `web/e2e/ui-redesign.spec.ts`.
- **Verified Post-Edit Gate (all clean)**:
  - `cd web && npm.cmd run test:unit`: `2/2` (`6.3456ms`, `3.6456ms`), exit `0`; `npm.cmd run check && npm.cmd run build`: exit `0` (`dist/assets/index-BhFHG4iy.css` 90.09 kB, `dist/assets/index-prA_wlMn.js` 456.20 kB, `5.64s`).
  - `.\.venv\Scripts\python.exe start.py test` (SQLite): `56/56` passed (`142.327s`), exit `0`.
  - `$env:PG_BIN="C:\Program Files\PostgreSQL\17\bin"; .\.venv\Scripts\python.exe scripts\test_postgres.py`: `56/56` passed (`103.754s`), exit `0`.
  - `.\.venv\Scripts\python.exe scripts\evaluate_deadlines.py`: `59/59` passed (`OFFER_SWAP=10`, `NO_SINGLE_SWAP=9`, `KEEP_CART=40`, `failures []`), exit `0`.
  - Isolated local server (`http://127.0.0.1:8787`, `PYTHON_DOTENV_DISABLED=1`): `audit.py --require-eight` (`21/21`, exit `0`), `python -m tests.live_checkout 8787` (`PASS`, exit `0`), `npx.cmd playwright test --workers=1 --reporter=line` (`40/40` across `1366×900` & `390×844`, `4.9m`, exit `0`).
  - Untouched/Skipped: `evidence/local-intents*.json` untouched; physical mic/speaker audio, unconfigured live `BHASHINI_*`, post-patch paid 40-intent eval (`SKIPPED`); Render re-audit needed after pushing this release (`21/21` previously verified at `0f1ac7d`). Note: untracked `Twiggy-Genie-Implementation-Playbook (1).pdf` in repo root is intentionally left untracked.

## 23 December 2026 · Hybrid Hinglish/Gen-Z Extraction, Algorithmic Voice Chips, Playbook Audit & ASGI Stream Fix

See [docs/LIVE_E2E_REPORT.md](docs/LIVE_E2E_REPORT.md) and [docs/PRODUCTION-AUDIT.md](docs/PRODUCTION-AUDIT.md) for the complete Playbook (`M1–M6`, `G1–G3`), E2E checklist (`1.1`–`10.2`), exact commands, and proofs.

- Key engineering additions (zero hardcoded intent/dish/typo rules):
  - **Layer 1 & 2 Constraint Extraction (`app/intent.py`, `app/genie.py`, `app/main.py`):** Added elongation collapse, compositional Hindi/English numerals with verb guards (`bhej do`, `badha do`), clock/duration/spice/quantity disambiguation, clause-scoped allergens without food false positives, explicit allergen removal, explicit chat budget relaxation (`99 -> 449` and `budget ... badha do` `500 -> 620`), spice polarity flipping, and bounded Layer 2 `SemanticConstraints` extraction + deterministic non-weakening safety gate.
  - **Pure ASGI No-Store Middleware (`app/main.py`):** Replaced `@app.middleware("http")` (`BaseHTTPMiddleware`) with `PrivateNoStoreMiddleware`, eliminating Starlette `RuntimeError: Attempted to exit a cancel scope` `500` crashes on aborted SSE/NDJSON streams while keeping `Cache-Control: no-cache` on streaming endpoints.
  - **Algorithmic Voice Mishearing Correction Chips (`web/src/voiceNormalize.ts`, `web/src/useVoiceGenie.ts`, `web/src/Checkout.tsx`, `web/src/shop.css`):** Added Damerau-Levenshtein + consonant-skeleton matching against dynamic cities/allergens/diets with stopword guards (`0` false positives), one-tap `[Use ...]` / `[Keep "..."]` chips (never auto-sending), pre-send voice check, and immediate `Budget`/`Spice` pill sync.
- Verified locally after final code/test edits:
  - `cd web && npm.cmd run test:unit && npm.cmd run check && npm.cmd run build`: `2/2` unit tests + typecheck + Vite build (`index-DhvLrpeG.js` 429.18 kB, `index-D57vzN-u.css` 74.94 kB, exit `0`)
  - `.\.venv\Scripts\python.exe start.py test` (SQLite): `55/55` passed (`75.772s`, exit `0`)
  - `.\.venv\Scripts\python.exe scripts\evaluate_deadlines.py`: `59/59` passed (`OFFER_SWAP=10`, `NO_SINGLE_SWAP=9`, `KEEP_CART=40`, `failures=[]`, exit `0`)
  - `$env:PG_BIN="C:\Program Files\PostgreSQL\17\bin"; .\.venv\Scripts\python.exe scripts\test_postgres.py` (PostgreSQL 17): `55/55` passed (`82.930s`, exit `0`)
  - Isolated local server (`http://127.0.0.1:8787`, `PYTHON_DOTENV_DISABLED=1`): `audit.py --require-eight`: `21/21` PASS checks (`exit 0`); `python -m tests.live_checkout 8787`: `PASS` (`exit 0`); `npx playwright test --workers=1 --reporter=line`: `38/38` passed (`3.4m`, `1366×900` & `390×844`, `exit 0`)
- Live Render verification on commit `0f1ac7d` (`https://twiggy-19eq.onrender.com`): `GET /health` returned `200 {"service":"twiggy","cities":6}` and `.\.venv\Scripts\python.exe audit.py --require-eight https://twiggy-19eq.onrender.com` passed `21/21` checks with all 8 typed tools (`exit 0`). Finalized [README.md](README.md) and [docs/LIVE_E2E_REPORT.md](docs/LIVE_E2E_REPORT.md).
- External/hardware boundaries accurately marked `SKIPPED`: physical mic/speaker capture in headless CI, unconfigured `BHASHINI_*` live keys, and post-patch paid 40-intent AI rerun.

## Earlier checkpoint · 23 December 2026 · Complete Automated Audit, Render Live Verification & README Finalized

See [docs/LIVE_E2E_REPORT.md](docs/LIVE_E2E_REPORT.md) and [docs/PRODUCTION-AUDIT.md](docs/PRODUCTION-AUDIT.md) for the full checklist (`1.1`–`10.2`), exact commands, and proofs.

- Verified locally after final code/test updates:
  - `npm run check` (`tsc --noEmit`) and `npm run build` (`vite build`): exit `0`
  - `start.py test` (SQLite): `52/52` passed (`81.991s`, exit `0`)
  - `scripts/test_postgres.py` (PostgreSQL 17): `52/52` passed (`73.266s`, exit `0`)
  - `scripts/evaluate_deadlines.py`: `59/59` passed (`OFFER_SWAP=10`, `NO_SINGLE_SWAP=9`, `KEEP_CART=40`, exit `0`)
  - `audit.py --require-eight http://127.0.0.1:8787`: `21/21` PASS checks, all 8 typed MCP tools (exit `0`)
  - `python -m tests.live_checkout 8787`: `PASS` (exit `0`)
  - `npx playwright test --workers=1` (`1366×900` & `390×844`): `36/36` passed (`3.4m`, exit `0`)
- Verified live on `https://twiggy-19eq.onrender.com`:
  - `GET /health`: `200 {"service":"twiggy","cities":6}` in `0.219s`; HTTP -> HTTPS `301`; forged `Host` rejected (`403`); `/mcp` without/invalid bearer rejected (`401`)
  - `audit.py --require-eight https://twiggy-19eq.onrender.com`: `21/21` PASS checks, all 8 typed tools (exit `0`)
  - Stateless guest `/api/browse` across all 6 cities (`Bengaluru` `291`, `Chennai` `260`, `Delhi` `250`, `Hyderabad` `253`, `Mumbai` `232`, `Pune` `290`) and incognito Chromium 5-theme UI check (`1366×900` & `390×844`, `overflow=false`, `pageErrs=[]`, `consoleErrs=[]`)
- External/hardware boundaries accurately marked `SKIPPED` in [docs/LIVE_E2E_REPORT.md](docs/LIVE_E2E_REPORT.md): hardware mic/speaker capture in headless CI, unconfigured `BHASHINI_*` live keys, and post-patch paid 40-intent AI rerun (archived pre-patch runs: `26/40`, `25/40`, 5 known v1 seed mismatches).

## 23 December 2026 · Production audit of main at 614f86b

Local changes and the proposed README update are documented in [the production audit](docs/PRODUCTION-AUDIT.md). No commit or deployment was made. The recorded Render health response applies to the previous deployment.

- P0–P2 rechecked with real SDK calls, disposable SQLite and PostgreSQL 17. Both suites passed 49/49. Catalogue audit passed 21/21. Independent checkout, isolation, replay rejection and cancellation passed.
- P3 chat now persists explicit restrictions through MCP, blocks cross-city and unrequested substitutions, bounds searches and presents server-backed review explanations. Four Chinese and soy cases refused after one real search each with the provider disabled. OpenAI Responses and Chat Completions paths remain configured through server environment settings. Paid runs are deferred by owner request. The archived 26/40 and 25/40 results are unchanged.
- P4 and P5 passed type-check, production web build, 34/34 Chromium tests and 59/59 synthetic deadline checks. All five themes remain. See the audit for language, voice and provider coverage limits.
- P6 remains open. Docker was unavailable. Verify the image, live provider behavior, clean startup with a test PostgreSQL database, proxy cookies, public MCP and SSE on an authorized test deployment. Do not run mutation tests against production. No secrets or provider credentials are needed to reproduce the local tests.

## Earlier checkpoint before the production audit

P5D Voice Agent, Failover, UX & Proxy Streaming verified locally · 23 Dec 2026 · Windows, main

Verified locally:
- Deliverable 1: `python-dotenv==1.2.4` in `requirements.txt`/`.venv`, `load_dotenv(..., override=False)` in `start.py` and `app/main.py`, deterministic Fernet `preview_cipher` from `PREVIEW_SECRET` (or SHA-256 fallback from `SESSION_SECRET`) in `app/auth.py`, complete `.env.example` placeholders, and clean test isolation in `tests/support.py`.
- Deliverable 2: Multi-provider failover (`FALLBACK_MODEL_API_KEY`, `FALLBACK_MODEL_BASE_URL`, `FALLBACK_MODEL_NAME`) on HTTP 429/503/timeout/connect error in `app/genie.py` (1 short backoff retry before failing over with preserved MCP tool schemas & normalized conversation history), refined general `SYSTEM` prompt rules, and `--delay` CLI flag on `scripts/evaluate.py`.
- Deliverable 3: Proxy-safe `{"Cache-Control": "no-cache", "Connection": "keep-alive", "X-Accel-Buffering": "no"}` headers on `/api/events` and `/api/chat` (with `private` middleware in `app/main.py` using `setdefault` so streaming `no-cache` is preserved), SSE `retry: 500`, and exact non-redirecting `/mcp` ASGI routing before static/root mounts.
- Deliverable 4: Theme-aware Hero **"Ask Genie"** prompt bar + mic button in `web/src/Hero.tsx` (with secondary `Explore menus`), pre-cart **Interpreted Constraints Bar** (City, Diet, Allergens, Budget, Deadline, Language) in `web/src/Checkout.tsx`, and chat `edit_cart(action="unlock")` routing in `app/genie.py`.
- Deliverable 5: Bidirectional voice hook `web/src/useVoiceGenie.ts` (Web Speech API STT mapped to Indian locales, `speechSynthesis` TTS reply/total/ETA/approval readback with Mute/Stop toggle, editable transcript safety review highlight with zero auto-ordering, unsupported/denied mic fallback), plus Bhashini `POST /api/voice/transcribe` (`asr`) and `POST /api/voice/speak` (`tts`) endpoints in `app/translate.py` returning `503` when unconfigured.

Checks run on final code:
- `cd web && npm.cmd run build` -> exit `0` (`dist/assets/index-WIVz9O0B.js` 419.53 kB, `dist/assets/index-soVykXXQ.css` 73.89 kB)
- `.\.venv\Scripts\python.exe start.py test` (SQLite) -> exit `0` (`38/38` passed in `43.023s`)
- `$env:PG_BIN="C:\Program Files\PostgreSQL\17\bin"; .\.venv\Scripts\python.exe scripts\test_postgres.py` (PostgreSQL 17) -> exit `0` (`38/38` passed in `45.640s`)
- `.\.venv\Scripts\python.exe scripts\evaluate_deadlines.py` -> exit `0` (`59/59`: `{'OFFER_SWAP': 10, 'NO_SINGLE_SWAP': 9, 'KEEP_CART': 40}`, `failures []`)
- `.\.venv\Scripts\python.exe audit.py --require-eight http://127.0.0.1:8772` (isolated temp DB server) -> exit `0` (`21/21` PASS checks, 8 typed tools)
- `cd web && npx.cmd playwright test --workers=1 --reporter=line` (`TWIGGY_URL=http://127.0.0.1:8772`) -> exit `0` (`32/32` passed across `laptop` 1366×900 and `phone` 390×844)
- Secret scan -> `0` hits; `.env` not committed (`Test-Path .env` -> `False`).

Blocked / pending owner action:
1. Supply funded LLM credentials (`MODEL_API_KEY` and `MODEL_NAME`, plus optional `FALLBACK_MODEL_*` / `BHASHINI_*`) in `.env` or hosting env vars, then run `.\.venv\Scripts\python.exe scripts\evaluate.py --allow-paid --limit 40 --delay 1.5 --output evidence/local-intents.json`.
2. Deploy to a persistent HTTPS host with PostgreSQL + `PUBLIC_HOSTS` + `SESSION_SECRET` / `PREVIEW_SECRET` + `TWIGGY_SEED_URL`, then verify `audit.py --require-eight <https-url>`.
