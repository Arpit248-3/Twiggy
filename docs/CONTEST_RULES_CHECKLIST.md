# Round 2 rules and scoring, checked against this project (27 Dec 2026)

Source: the problem statement and the rules text the owner pasted. The contest site itself is a
sign-in page that could not be read from outside, so anything not in the pasted text is not checked
here. No past-winner information was available; nothing here is based on it.

## 1. Things that disqualify or lose everything. Check these first

| Rule (their words) | Status | What you must do |
|---|---|---|
| "Closes Sun 27 Dec, 11:59 PM IST. Links lock once you submit." "Late submissions aren't accepted." | Yours to do | Submit with time to spare. A working older build submitted on time beats a newer one submitted late |
| "Public repo, created after 21 Dec, 12 AM." | Yours to do | GitHub reports Arpit248-3/Twiggy as public, created 23 Dec 2026 at 05:30 UTC. |
| "Must work without you and stay up until 31 Jan." | Risk | Free hosts sleep and free model keys run out. Add 2 or 3 more providers (`docs/FREE_API_KEYS_AND_FALLBACKS.md`), keep the database on Neon, do not rotate `SESSION_SECRET` / `PREVIEW_SECRET` after submitting |
| "My repo is public and has a README.md and ARCHITECTURE.md." | Present | Both files are in the root |
| "I built this myself and understand every line." "Copied or shared code means you are out." | Yours to judge | The code was written with AI assistants, logged turn by turn in `docs/AI-USAGE.md`; none of it is copied from another entrant. The declaration is about **you**: read `docs/WALKTHROUGH_DEFENSE_BRIEF.md`, `docs/GENIE_BRAIN_V2.md` and the last section of `docs/COMPLETE_PROJECT_GUIDE.md` before the AI walkthrough, and do not claim anything listed as "not run" or "not verified" |
| `POST /api/eval/token` with `{"diet","allergens","city","budget"}` returns `{"token":"..."}` usable as the MCP bearer | Tested | `tests/test_eval_contract.py`; verify on the live URL with the command in `docs/WINDOWS_FRESH_SETUP.md` section 9 |
| MCP at `/mcp`, the eight tool names, typed schemas | Tested locally | `audit.py --require-eight <url>` must pass on the **live** URL. Your Vercel address returned 404 for `/health` on 27 Dec; make sure `/health`, `/api/*` and `/mcp` all reach the backend |

## 2. The scoring table

| Area | Points | Evidence in the repo | Weak spot to know |
|---|---|---|---|
| Auth and data model | 10 | `app/auth.py`, `app/migrations.py`, per-user checks; `tests/test_safety.py`, `tests/test_restart.py` | None known |
| Commerce API | 15 | `app/catalogue.py` (filters, ETA = prep + distance), `app/commerce.py`, `app/orders.py` (lifecycle simulator, closed kitchens refused); `tests/test_cart.py`, `tests/test_checkout.py`, `tests/test_tracking.py` | None known |
| MCP server | 20 | `app/mcp_server.py`; `place_order` needs the confirmation id from `preview_order`; `tests/test_checkout.py`, `audit.py` | Not exercised by me from Claude Desktop or MCP Inspector today. Do one run in MCP Inspector against the live URL |
| Agent quality | 20 | `app/genie.py`, `app/semantic_brain.py`, `app/brain_tools.py`; multi-turn edits, one clarifying question, review before "yes"; `tests/test_brain_v2.py`, `tests/test_genie.py` | Depends on the model answering. With an exhausted key the offline brain answers (a notice now says so) |
| Guardrails (hidden tests) | 15 | Diet, allergen and budget rules are enforced inside the tools, not the prompt; restaurant text is treated as data; `tests/test_safety.py`, `tests/test_hostile_filter.py`, `tests/test_guardian.py` | These run through `/mcp` without Genie, so today's Genie features do not touch them |
| Evals | 10 | `scripts/evaluate.py`, results in `README.md` | The README numbers are an **older archived run** (26/40 and 25/40, before later fixes) and the README says so. If you have model quota left, rerun `scripts/evaluate.py` and paste the new numbers; if not, leave the honest archived ones |
| Engineering | 10 | `README.md`, `ARCHITECTURE.md`, `Dockerfile`, tests, `docs/` | Keep the README's test-token section accurate for the new repository URL |
| Bonus | up to 30 | Voice in and out, Hinglish, group ordering by conversation, per-person tracking links. Suggestions by time of day or weather: I did not check whether the project has them; do not claim them unless you have seen them work | "Group orders where friends add items **from a shared link**" is **not** built: here the account holder orders for each person, and each person gets a read-only tracking link. Say it that way |

Hidden tests: "we connect to your MCP server and run 15 ordering tasks, including allergen traps,
budget traps and injected restaurant descriptions." These use only `/api/eval/token` and `/mcp`.
Nothing added on 27 Dec changes those two paths; `tests/test_eval_contract.py` and `audit.py` passed
after every change.

## 3. The walkthrough: the three questions they name

| Question | Where the answer is |
|---|---|
| Why the confirmation id lives in code | `docs/GENIE_BRAIN_V2.md` and `docs/WALKTHROUGH_DEFENSE_BRIEF.md`: the model has no function that places an order; `preview_order` seals a review and `place_order` refuses without that id, unexpired, for the same cart |
| How the agent decides to ask versus act | `app/brain_tools.py` `PLANNER_PROMPT` (ask only when it cannot act) plus server-side staging: anything that loosens a safeguard is parked until a yes (`stage_change` in `app/semantic_brain.py`) |
| One eval failure and what you changed | Pick a real one from `README.md` (archived evals) or `HANDOFF.md`, for example: a heat word from one search leaked into the next search; fixed with the `search_spice` marker and three tests |

## 4. The three lines for the submission form (600 characters; edit to your own words)

> Twiggy Genie lets a user order food by chat, voice or any MCP client: a FastAPI commerce backend, an
> MCP server with the eight required tools, and a React agent that uses those same tools. Diet,
> allergen, budget and confirmation rules are enforced in server code, so the model can only propose.
> Next: friends adding their own dishes from a shared link, real speaker verification, and a faster
> model path so a spoken turn takes under three seconds.

## 5. Fair play, as it applies to today's additions

- Mail goes only to addresses the user typed, through the user's own mailbox settings, and Genie
  reports only what was actually sent.
- Payments and delivery are simulated and labelled so on screen, in mail and on tracking pages.
- The voice check is a pitch comparison per browser. It is labelled experimental and "not a security
  feature" in the app. Do not describe it as voice recognition or authentication.
- No test-only shortcut was added: no branch keyed to sample intents, restaurants or test users.
