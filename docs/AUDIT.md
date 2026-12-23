# Audit without spending all day on retries

## Paste after every phase

Act as a read-only reviewer. Read AGENTS.md, HANDOFF.md, the current phase and the actual diff. Use twiggy-audit. Do not trust the previous summary. Run the smallest meaningful checks against real dependencies. Trace one allowed operation and one denial from request to stored state. Vary the data in a disposable database or change a novel user phrase, and show the difference. List commands and results, what remains untested, evidence, failure severity, one likely shared root cause per group, and which tasks can proceed safely. Never invent a passing result. Do not edit until I switch to implementation.

## If several tests fail, paste this

Group failures by first shared cause, such as missing migration, broken authentication, wrong clock or schema mismatch. Reproduce the highest-impact group with one small test. Fix the underlying issue once. Rerun that test and all affected tests. Keep the original failure evidence. If two focused attempts or about 25 minutes do not resolve it, record the blocker and isolate the dependent feature. Continue independent tasks. Never weaken a test, skip safety or switch to a fake success. Restore the full test suite before release.

## Decision table

| Severity | Examples | Next action |
|---|---|---|
| Red | Leaked identity, unsafe food, unapproved order, duplicate charge/order, data loss, exposed secret, invalid test contract | Stop that path. Retain a reproduction and rollback to a known safe version if appropriate. Work on independent tasks only. Fix and recheck before release. |
| Amber | Missing required feature, model outage, broken streaming, wrong results, blocked public deployment or incomplete evaluation | Record as open. Fix before claiming the affected requirement. Continue unrelated tasks. An unavailable provider is not a passed AI test. |
| Green for progression | Cosmetic spacing, optional 3D issue, enhancement that is hidden from the release | Log it, proceed and batch polish later. Delete unsupported claims. |

## Checks already included

- py -3.12 start.py test uses a fresh SQLite database. It changes a real price, closes a restaurant and tests independent identities and unknown exclusions. It never reuses a supplied database.
- py -3.12 start.py check sends real HTTP and MCP traffic to the local service. For your authorised test deployment, append the base HTTPS URL without /mcp. Each run creates temporary profiles. One menu per city is chosen at random, so preserve the printed IDs with any failure.
- Add --require-eight only after P2. It checks names, not checkout behaviour. The starter correctly fails that stronger requirement.
- Browser tests are in web/e2e. They require a running genuine backend. Setup is in README. They currently cover the read-only explorer.
- The supplied audit verifies catalogue behaviour only. These are not the mandatory M6 end-to-end model evaluations.

## Final evidence

1. Run from a clean clone. The UI, auth, tested host, persisted DB, /api/eval/token and /mcp must work after restart, with your laptop off. Avoid caching profile responses across users.
2. Use a browser without an existing session, a separate MCP client, and two users. Include missing bearer, all eight schemas, correct seeded IDs and guarded direct calls. Test a new question outside the sample intents.
3. Log model, prompt revision, commit, date, declared speed and demo pin, case ID, timings, calls including retries, tokens, charged or estimated cost, final state and a redacted failure reason. Separate blocked attempts from real violations. Keep official and custom test results separate. Never pass expect or test fixtures to the runtime.
4. Include an honest feature matrix, test login instructions, seed setup, token example, deploy assumptions, test commands, diagram, data model, policy and trade-offs. Scan repository and history for secrets. Only claim verified features. Do not share a real account password.
5. Record the exact links and submitted commit. Verify both public links before the one submission. Rehearse why IDs are checked in code, how you decide to ask or act, one actual evaluation failure and how AI assisted you.

