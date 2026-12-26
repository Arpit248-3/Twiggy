# What to do next to place higher (written 26 Dec 2026)

Ordered by points per hour. The scoring table gives 65 of 100 to things a judge checks without
opening your UI: Auth 10, Commerce 15, MCP 20, Guardrails 15, Evals 10 (the hidden MCP ordering
tasks). The voice and visual work helps Agent 20, Engineering 10 and the +30 bonus.

## Before you submit (do these, in this order)

1. **Deploy and run the contract from outside.** `docs/GITHUB_AND_RENDER.md` section 3. A token
   endpoint that 422s on a judge's profile loses every hidden task at once. This update makes it
   accept everyday spellings; confirm on the live URL, not only locally.
2. **Run `py -3.12 start.py check https://YOUR-APP.onrender.com --require-eight`** (the existing
   audit script: health, token, `/mcp`, all eight typed tools).
3. **Wake the Render instance before the deadline window** and keep a tab open. A cold start that
   times out a judge's first call looks like a broken submission.
4. **Speak the ten-minute check** in `docs/WINDOWS_INSTALL_AND_RUN.md` section 6 with a real
   microphone in Chrome. Voice was built without one.
5. **Read `docs/GENIE_BRAIN_V2.md` and section 8 of the walkthrough brief twice.** "I built this and
   understand every line" is a rule. Open each file named there once.
6. **Record a 2-minute video**: Hinglish voice order end to end, the allergy-removal question, the
   translated reply, the tracking map. Judges skim.

## Highest-value work if you have hours left

| Idea | Why it scores | Size |
|---|---|---|
| Run the hidden-task shapes yourself through a real MCP client (Claude Desktop or MCP Inspector): allergen trap, budget trap, injected description, cross-city cart | MCP 20 + Guardrails 15 + Evals 10 depend on exactly this path, and it never touches the chat UI | 1 to 2 h |
| Add 15 to 20 scripted MCP evals of your own with expected outcomes and publish the pass rate in the README | "Evals 10" rewards showing you measured | 2 h |
| A provider-outage drill in the walkthrough: unset the key, show the offline brain answering safely | Engineering honesty; few entrants show a failure on purpose | 30 min |
| Rate-limit backoff with a visible "Genie is busy, retrying" state | The first thing that breaks under load is the provider's 429 | 1 to 2 h |

## Features users ask for most (pick at most one)

- **Reorder in one sentence**: "same as last Friday" (the data is already there: `reorder_memory`).
- **Group order with a share link**: each friend adds their own dish and limits from their phone.
- **Scheduled order**: "at 8 pm" with the Deadline Guardian checking it is still possible.
- **Allergy card on the order**: a printable line the kitchen sees. Cheap, and it shows care.

## Practical ideas, for users and for a delivery company (brainstorm, 27 Dec)

None of these is built. Each uses data the app already has, so none needs a new key.

| Idea | Who gains | What it would use | Size |
|---|---|---|---|
| "The usual": one sentence reorders the last order for this place nickname ("the usual at pg") | user: 5 s orders | `reorder_memory` + saved spots | 2 to 3 h |
| Split the bill: Genie says each person's share in a group order | user | group workflow lines already carry the recipient | 2 h |
| Late-order promise: if the simulator passes the ETA band, Genie tells you first and offers cancel | user trust; company: fewer support calls | `track_order` events + Deadline Guardian | 3 h |
| "Why not this one?": ask why a dish was excluded and hear the rule | user; shows the guardrails to a judge | `excluded[].restrictions` is already returned | 1 h |
| Budget for the week: "keep me under ₹2000 this week" with a running total | user | orders table | 3 h |
| Kitchen load view: orders per kitchen per 15 min, to delay offers to a busy kitchen | company | orders + prep minutes | 4 h |
| Missed-demand report: searches that found nothing, by area and hour ("desserts near Koramangala, 11 pm") | company: where to open or onboard | turns + area fence | 3 h |
| Allergy-safe badge audit: dishes whose description mentions an allergen the tags lack | company: liability | the injection/allergen scanner already reads descriptions | 2 h |
| Voice order receipt read back with a one-word undo inside 60 s | user | `cancel_order` | 2 h |

Pick by what you can explain in the walkthrough, not by count.

## UI refinements worth an hour

- Dish cards inside voice mode (name, price, photo) instead of a long spoken list.
- One language button that opens the same picker as the header, instead of cycling 11 languages.
- First-run tour of three steps: say "Hey Genie", review, approve.
- Check every page at 390 px wide in Hindi and Tamil; long words overflow first there.

## Do not spend time on

- Real payments, real delivery partners, real speaker identification: out of scope and risky to claim.
- More themes or more languages. Depth in two beats breadth in eleven.
- Anything that needs a new paid key the night before.
