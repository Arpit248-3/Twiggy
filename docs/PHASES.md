# The plan from 22 to 26 December 2026, IST

Use the 72-page playbook for context. Dates below are working targets. Submit before 26 December at 8 PM if possible. The public rules say 26 December at 11:59 PM, while the personal portal shows 27 December. The links lock on submission. The deadline is not the right time to discover a hosting issue.

Each prompt works in either editor. Give the implementing tool just one block, then use the audit prompt in a new session. Preserve one repository. No simultaneous writers on the same files.

## P0 · Tonight, 22 December · First connection, pages 13–25

Run the local starter. Inspect the first two tools with the real SDK audit. Connect Inspector to the exact /mcp path. Confirm what fails without a bearer. Create the new public repo for your own reviewed work, log AI involvement, check ignored files, and save a meaningful commit. Keep the supplied developer templates separate from your final competition claims.

**Audit.** Run the three commands in README. Change the price limit manually and compare search, counts and full menu. Use the audit skill. Inspect one randomly chosen dish and explain why a cuisine or price change affects the selection. First hosting test as soon as possible, well before final release.

**Prompt.** Read AGENTS.md and HANDOFF.md. Audit the existing read-only project. Identify how SQL results reach search_restaurants and get_menu, then the browser. Run the tests and explain any gaps. Keep P0 claims separate from the remaining project.

## P1 · 23 December, first block · Accounts and carts, pages 14–22 and 26

**Prompt.** Add normal signup, secure login/logout, saved delivery address with city and coordinates, diet, multiple exclusions and default budget. Use migrations and PostgreSQL. Keep POST /api/eval/token independent and fresh for each call. Replace temporary profiles in normal web use. Link every browser and MCP call to the verified owner. Add real add_to_cart and view_cart plus documented set/remove/swap/lock operations. Use a single transactional commerce service. Include typed schemas, per-cart versions, one restaurant per cart, authoritative totals and ETA. Stage candidate edits before writing. Never take the owner or price from the model. Add early deployment configuration. Generate no fake checkout buttons.

**Audit.** Use two real accounts A and B with identical profiles. A adds one item, B sees an empty cart. Attempt D0002 on a vegetarian account and D0010 with peanut excluded. Reject both before persistence. Replace an item with a disallowed dish and confirm the original survives. Reject a closed store, negative quantity, stale version and over-budget basket. Reload and restart. Verify quantity, owner and totals in SQL. Try the same calls on the deployment.

**Move on.** Server identity or unsafe writes block checkout. If only the React layout is unfinished, proceed with direct MCP tests and leave a visual ticket.

## P2 · 23 December, second block · Reliable checkout, pages 27–35

**Prompt.** Add preview_order, place_order, track_order and cancel_order through the same SDK server. Bind a short-lived single-use quote to the verified user, basket version, profile, address, lines, total and expiry. Recheck eligibility, restaurant, price and delivery just before placing. Distinguish a pending second approval above ₹2,000 from retries. Use a transaction and unique constraint to prevent duplicate purchase. Store item snapshots and event times. Implement PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED and terminal cancellation with a documented policy. Prove the full path in a real client. Do not label an unimplemented tool as available.

**Audit.** Run audit.py with --require-eight for discovery, then separately perform a real approved order. No ID, wrong owner, expiry, reuse, edits and two simultaneous placement attempts must yield no unintended order. Verify exact boundaries ₹2,000 and ₹2,001 using isolated fixtures with a high enough cap. The latter must require a second distinct user approval. Cancel and wait through a restart. Check that B cannot track or cancel A's order. Close the restaurant after preview. Test every injected description without blocking by ID.

**Move on.** If these invariants fail, isolate checkout. Continue with search UI, test harness and documentation on a separate branch. Do not ship checkout until the failing tests pass.

## P3 · 24 December · Real AI and first evaluation, pages 30–35 and 47–55

**Prompt.** Choose one provider that supports structured tool calls, with server-only credentials and funded deployment access. Implement a bounded model loop. Use the actual MCP tool list and typed results through the existing client path. The LLM interprets intent and proposes tool calls. No alternate direct database path for the agent. Keep active constraints, pending question, selected dish, cart version and approval state by account and conversation. Clarify one material ambiguity. Separate accepting a swap from an explicit yes to a fresh preview. Restrict placement until verified approval. Stream assistant text and redacted real tool events. Show failure/retry on model timeout. Do not leak model reasoning, API keys, bearer or raw confirmation IDs. Implement an independent evaluator that loads only profile and text into a fresh session, then scores expect outside the model.

**Audit.** Run at least 25 supplied intents end to end with a real provider on a test environment and aim for all 40. Preserve per-case logs, version and failures. Measure task success, violations, average tool calls, latency and cost. Add novel phrasing, reordered restrictions and one negation. Test “make it two” in empty, selected and ambiguous contexts. “Yes, but change the address” invalidates approval. Disable the provider in testing. Confirm honest error, intact state and zero new orders. Missing model access blocks AI claims. Keep working on deterministic tests and UI.

## P4 · 24–25 December · Product experience, pages 10–12 and 41–44

**Prompt.** Read docs/DESIGN.md and use the twiggy-ui skill. Extend the existing visual system into profile, Genie chat, live cart, order review and order history. Connect every visible control to real state. Use an expandable, redacted trace, streamed replies, editable constraint chips, desktop cart and a mobile bottom sheet. Distinguish a proposed change from a confirmed one. Add private, reconnectable live status events in chat and later opt-in usual orders with revalidation and a forget control. Respect keyboard focus and reduced motion. Add Playwright tests against a running test backend with no success intercepts.

**Audit.** Run npm run build and npm run test:e2e with the service running. Capture desktop and phone before and after edits. Test keyboard-only checkout, reduced motion, reload, empty results, stale sessions, declines and broken network. Compare UI totals and event order against MCP and database. No stuck progress or double order after refresh. A missing shimmer can wait. A stale price or wrong confirmation cannot.

## P5 · 25 December · Signature demo and bonuses, pages 36–46 and 56–59

**Prompt.** Build the one-change cart optimiser and Deadline Guardian from general constraints. Lock chosen items, search compatible substitutions, recompute full basket, expose a precise change in rupees, minutes, rating and portion, and wait for explicit acceptance and a fresh checkout approval. Enforce arrival at server placement. Add a session-scoped test clock only in a clearly marked isolated simulation, separate from security expiry. Add Hinglish intent interpretation and time-of-day ranking over eligible rows. No code keyed to sample dish IDs or times. Consume the 59 test inputs separately from their expected outputs. Explain a rejected plan and never relax a dietary exclusion.

**Audit.** Test different budgets, cities, pins, times and locks. The documented fixed model has 40 keep, 10 offer and 9 conflict cases. Check individual IDs. Also generate fresh permutations. Compare 12:38 and 12:41 on the example cart. The outcome is a proposal to save ₹46 and seven minutes, no automatic substitution. Verify D2710 and D2716 are distinct choices. Repeat in Hinglish using new phrasing and demonstrate different ranking at two local times.

**Only after the core passes.** Voice needs speech input, spoken output, correction, text fallback and approval. Shared carts need scoped revocable invites, individual permissions, host-only order, version invalidation and changed-line tests from two browsers. Keep weather, Meal Wallet, group consensus, chat import and reliability dashboard as future work unless fully working live. No points are guaranteed per bonus.

## P6 · 26 December · Release and rehearsal, pages 60–72

**Prompt.** Freeze feature work. Reproduce setup in a clean clone. Verify public HTTPS from a separate network, browser and real MCP client. Run the complete checklist in docs/AUDIT.md. Fix release blockers only. Generate README.md, ARCHITECTURE.md, .env.example, a truthful status matrix, evaluation table, three-line draft under 600 characters and a redacted AI usage log from actual work. Prepare one real failure with its reproduction and fix. Leave competition submission and the ownership declaration to me.

**Audit.** Record commit, host, build version, actual results, fallback behaviour and unresolved risks. Rehearse the two-minute demonstration on page 72 and the independent backup on page 71. The AI walkthrough is a separate 15–20 minute, one-attempt session with camera and microphone. Maintain public access and credits through 31 January 2027.

