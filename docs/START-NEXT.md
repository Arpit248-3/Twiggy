# From the five-theme menu to the first real cart

You are at P0, a working read-only catalogue. The three things that matter next are identity, safe cart changes and verified checkout. A model will be easier to connect once a direct MCP client can perform those actions.

## 1. Run the redesign on Windows

If you have the original starter or the 3D edition running, save the ZIP in Downloads, keep it zipped, stop the running server with Ctrl+C and run the following in PowerShell from the folder containing start.py. Run the second command only if the update succeeded.

```powershell
py -3.12 "$HOME\Downloads\Twiggy-Themes.zip"
py -3.12 start.py
```

The archive contains a small, readable Python installer in __main__.py. It works offline, checks the existing project, compares files against both earlier releases, and backs up replaced files next to the project. Only the web interface and accompanying docs are updated. The installer stops on conflicting frontend edits. It skips edited existing documents and leaves Python, Git, your environment, database and backend alone. Check the printed path if you want to restore an older file. You can also inspect the archive before running it.

If your browser renamed the ZIP or you prefer a separate preview, extract it into a new folder, open the included twiggy folder and run `py -3.12 start.py`. This creates a separate environment and database. Internet is needed for first-time Python dependencies. Use the correct copy for later development.

Open http://127.0.0.1:8000/ and press Ctrl+F5. Start at the top without the #explore suffix. Scroll slowly. Use the play button if your device starts in still mode. The animation can be paused. Try each of the four stats. Choose a dish and see the same dish ID in the full menu. The scooter illustrates delivery and does not represent a live order.

### Try the new design in one minute

1. Open **Theme** next to the city selector. On a phone, tap the palette icon. Choose a look, scroll slowly through the 3D scene, then change the theme and reload. The theme is saved in this browser if local storage is available.
2. Use **Explore menus**. Move the mouse across the corners of a number card to tilt it. Choose a sorting view. Open a kitchen or a dish. Compare the featured name and picture with the top of the viewer.
3. Hover over the enlarged food to magnify it. Click or tap to toggle 2×. Use − and + to step from 100% to 300%. Select the percentage to reset. On a touchscreen drag the zoomed image to pan. The upper right expand button opens a larger viewer. Escape closes one layer at a time.
4. Use **Full menu** or scroll below the picture. Choose any row to return to the picture and see the new dish's price, ETA, exclusions and listed allergens. The arrows beside the counter move to the previous or next item.
5. For keyboard use, Tab to a viewer control and press +, − (the minus key) or 0. The pause button suppresses tilt, automatic magnification and motion effects. Manual zoom remains available.
6. If you see a conflict, it means the full menu includes an item outside the profile. Opening its illustration is only an inspection. Each base recipe has one representative 3D illustration across all sizes. Ingredients and portion sizes cannot be verified from an image.

## 2. Verify the baseline

Keep the server running and open a second terminal. The first two lines need only your existing Python setup.

```powershell
py -3.12 start.py check
py -3.12 start.py test
git status --short
node --version
npm.cmd --version
```

The six missing tools are expected at P0. A Starlette deprecation warning may appear. Read the final result and exit status. If this is already your Git repository, use its existing history and branch. If Git reports no repository, initialise Git at the twiggy root and check the remote before connecting it to your own newly created competition repository. Inspect the files before staging. Avoid publishing .env, local databases, backups, logs, tokens and the dataset ZIP. Never backdate a commit.

For frontend changes install Node.js 24 LTS and perform the following from twiggy. The first and third npm-related commands install dependencies and a browser. After setup only rebuild before testing, unless dependencies change.

```powershell
Set-Location web
npm.cmd ci
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:e2e
Set-Location ..
```

The Python server serves web/dist. Changes to web/src will not appear until you build it again. For deployment, run the build on the host or in CI and supply the official dataset privately. The repository intentionally ignores web/dist and data/*.zip.

## 3. Configure each editor once

- Open the same twiggy root in both editors. Keep one writer at a time. Start with the official OpenAI Codex extension in VS Code or open the project in Antigravity. Git, Python 3.12 and Node are sufficient for this milestone. Blender and a model key are unnecessary to run it.
- The repo contains .agents/skills/twiggy-ui/SKILL.md and .agents/skills/twiggy-audit/SKILL.md. Ask the agent to read them explicitly. Use the first for UI work and the second for an independent review. Read docs/TOOLS.md for references.
- The Python MCP SDK already powers Twiggy. Use the MCP Inspector steps in README.md to test the real endpoint with a temporary bearer. Never put the token in Git. Playwright Test already runs the browser suite. Microsoft's Playwright MCP is optional when an editor requires interactive browser control. Use an isolated test profile. A database-writing MCP, Blender server and extra AI frameworks are unnecessary.
- For P1 use a dedicated development PostgreSQL database, separate from production. Record database migrations. Keep credentials in the process environment or a secret store. The starter reads DATABASE_URL from the process. Copying a file named .env alone does not configure the current server. For P3 obtain one actual tool-calling model API credential for the backend, with quota and cost limits.

## 4. First task to paste in Codex or Antigravity

> Read AGENTS.md, HANDOFF.md, docs/START-NEXT.md, docs/PHASES.md P1, docs/AUDIT.md and both local SKILL.md files. Inspect the actual project and existing changes. Preserve the five themes, animated heroes, dish viewer, all four views, the eight required MCP names and the existing eval token contract. Explain how the catalogue reaches the screen in five lines. Implement P1 in small testable steps. First add failing integration tests for two distinct users, private carts and a rejected swap that must leave the prior cart intact. Add migrations, signup, sign-in, logout, saved address, city, coordinates, diet, multiple exclusions and budget. Keep temporary evaluator users separate. Use one transactional service for add_to_cart and view_cart, quantity edits and swaps, with server ownership, totals, ETA and version checks. Validate diet, allergen, closed kitchen, quantity, one-kitchen and budget rules in code. Wire an actual cart panel and show failures honestly. No checkout or AI yet. Use a disposable database. If PostgreSQL credentials are unavailable, write the migrations and run the local tests you can, then mark PostgreSQL pending. Do not replace the working catalogue or invent test results. Rebuild the web app, run the tests and update HANDOFF.md and docs/AI-USAGE.md with the exact evidence and gaps. Do not publish.

For a small first session, ask for just the two-user tests and authentication slice. Complete the cart slice in the next session. If your usage runs low, stop at a testable checkpoint and switch editors.

## 5. Independent audit and switch

> Read AGENTS.md, HANDOFF.md, docs/AUDIT.md and the diff. Act as reviewer first. Run the smallest relevant tests against real dependencies. Prove one allowed and one rejected operation. Try new user inputs and a changed price in a disposable database. Report actual results, untested behavior and the first shared cause of each failure group. Never use saved successful replies. When approved to fix, repair one root cause, rerun the smallest reproduction and the affected suite. Record any remaining blockers.

Before switching tools, finish writes, review git status and git diff, record the last test and remaining issue. Open the same folder in the other editor and paste this.

> Read AGENTS.md and HANDOFF.md, inspect git status and the diff, and continue only the next unverified behavior. Preserve existing work. State the next test before editing. After your changes, run the relevant suite, report failures and update the handoff.

If two attempts or about 25 minutes do not resolve a problem, record one reproduction and continue independent tasks. A formatting issue can wait. An ownership leak, unsafe food, incorrect total or missing approval blocks all dependent order actions until fixed. Re-run earlier phases after merging.

## 6. Finish in this order

| Phase | Work | What must be demonstrated |
|---|---|---|
| P1 | Accounts, profile, persistent cart and two cart tools | Two real owners, failed swap leaves cart unchanged, reload persists, no unsafe adds. Try a private deployment early. |
| P2 | preview_order, place_order, track_order, cancel_order | Eight tools discovered. Invalid, expired, stale, foreign and reused IDs fail. Test two requests at once and a second approval above ₹2,000. Check lifecycle and cancellation through restart. |
| P3 | One real tool-calling model, streaming, conversation state and eval script | New wording, multi-turn edit, one clarification, preview and explicit approval. Test provider failure. Score at least 25 sample intents end to end and report success, violations, calls, latency and cost. |
| P4 | Connect the design to real cart, chat, consent, history and updates | Browser controls call the same server logic, no secret traces, refresh and broken-network tests. |
| P5 | Deadline Guardian and one-change alternative, Hinglish and time-aware ranking | Use the supplied casebook separately from runtime. Recalculate quotes, preserve hard constraints, ask before swapping. Add voice or group ordering only when the core passes. |
| P6 | Deployment, README, ARCHITECTURE.md, evaluation evidence and walkthrough | Incognito and external MCP client on the public HTTPS URL with your laptop off. Keep the app working through 31 January. Check the portal before locking links. |

Detailed phase prompts and acceptance checks are in docs/PHASES.md. P0 tests cover catalogue behavior only. Rehearse one real failure and its fix, when Genie asks a question and why only the server can validate an order confirmation.
