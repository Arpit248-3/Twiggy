# Twiggy Genie • Phase 0 · Five-theme 3D menu

Start with [the Windows guide and P1 prompts](docs/START-NEXT.md). See [what was checked](docs/FRONTEND-QA.md).

An AI-assisted, read-only implementation for Arpit's India AI Open Round 2 project. Study, change and verify it yourself. The competition requires solo work and an honest explanation. Do not submit this starter unchanged. It is not an ordering app yet.

## First ten minutes on Windows
1. Extract the whole archive, including the hidden .agents folder. Open the extracted twiggy folder in your editor. This folder contains start.py. Keep it separate from any unrelated projects.
2. Install Python 3.12 if needed. With a clean terminal and no DATABASE_URL set, run the following. First run creates a local .venv, installs requirements from PyPI, imports the official dataset into local.db and serves the prebuilt UI. An internet connection is needed for dependency installation. No model key or Node installation is needed to preview.

```powershell
py -3.12 start.py
```

Open http://127.0.0.1:8000 after startup. Keep this terminal running. Open a second terminal in the same folder.

```powershell
py -3.12 start.py check
py -3.12 start.py test
```

Try Bengaluru / Vegetarian / No peanut / ₹299 / 30 min / Spicy 4+. Expect four matches. Change ₹299 to ₹271 and expect zero. If the page is already open after a server restart, reload. To stop use Ctrl+C. If Python is available as python instead of py, use python start.py. An existing DATABASE_URL overrides the local database default, so use only a clean database dedicated to this project.

## Continue with the editors
Read HANDOFF.md and docs/PHASES.md now. The first prompt is in HANDOFF.md. Use docs/AUDIT.md after every phase and docs/TOOLS.md on a switch. See docs/DESIGN.md for UI and motion details. The screenshots in docs are retained as historical references for the initial design. Open Theme in the header to switch between five illustrated scenes. Select any kitchen or dish to magnify the featured image, then scroll to the full menu. These planning files are not final submission documentation.

## Frontend source and repeatable tests
The ZIP includes a compiled web/dist preview so you can start quickly. Rebuild after editing web/src. Node 24 and npm are recommended. With the Python service running perform the following in a separate terminal.

```powershell
Set-Location web
npm ci
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser tests use desktop and mobile viewports. For an existing Chromium installation you may set CHROME_BIN to its executable. TWIGGY_URL can point the browser tests to an authorised test host. The Python test only uses a temporary SQLite database. A Starlette notice about its test client can appear. Check the actual test exit status.

## Verify the public contract locally
- The evaluation route accepts veg, jain, eggetarian or nonveg. Defaults to ₹500 if a sample lacks budget. Unsupported labels fail validation. It returns a different temporary user for every call. Tokens expire after two hours. No regular sign-in or permanent customer account yet.
- To connect Inspector use a disposable token from the following PowerShell session. Keep the token private and do not record it.

```powershell
$body = @{diet='veg'; city='Bengaluru'; allergens=@('peanut'); budget=500} | ConvertTo-Json
$session = Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8000/api/eval/token' -ContentType 'application/json' -Body $body
npx @modelcontextprotocol/inspector
```

Use Streamable HTTP at http://127.0.0.1:8000/mcp. Supply the token from $session.token as bearer auth. If using a raw header, the header name is Authorization and its value is Bearer followed by a space and the token. Check get_menu with {"restaurant_id":"R001"} and search_restaurants with {"max_price":299,"spice_min":4,"max_eta_min":30}. The automated audit uses the official MCP client, without needing Inspector.

## Design and limitations
- SQLAlchemy uses SQLite by default and accepts a dedicated PostgreSQL DATABASE_URL with psycopg. Seed runs only on an empty catalogue. Test against PostgreSQL before relying on concurrency. Add migrations before schema changes. The local launch script listens only on loopback.
- app/data.py imports the two JSON tables. app/catalogue.py computes current restrictions, time and figures. app/main.py exposes the real HTTP/MCP tools. The browser gateway uses the official SDK in-process. audit.py calls the actual HTTP endpoint. Searches are structured filters and substring matches. Language understanding is not implemented.
- Demo city coordinates use the playbook Bengaluru pin and a calculated restaurant centroid in other cities. Haversine distance at an assumed 20 km/h with rounded-up travel, plus dish preparation. The price filter is inclusive per dish. For “under ₹300” use ₹299 for integer-rupee prices. Allergen data is supplied label information, never a kitchen safety guarantee.
- The UI tests a single exclusion and recreates the temporary evaluator profile on a profile change. Its full menu can show ineligible rows with labels. There is no checkout. Replace the temporary browser flow with real sign-in and profile editing before persistence of baskets. P0 has two of eight mandatory tools. Missing six, public hosting, AI, production controls, evaluations and submission remain open.
- The original official ZIP is bundled locally. Default Git exclusions avoid republishing it or the compiled preview unintentionally. On a clean clone provision data/twiggy_genie_v1.zip and build web/dist before startup. Use the organiser's data download or a permitted private build asset. Make a real public GitHub repository for your own reviewed work. Check ignored files before the first push. Record actual usage in docs/AI-USAGE.md.
- Official source https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip
- Original SHA-256 c05d33d4d9099778d618b759b38c6c995690047e83b50cb12ba56ad35ce5c68f
- tests/Twiggy-Deadline-Tests.json is a separate synthetic casebook. No model evaluations have run. The local fonts include OFL licences. The current visual assets are original Blender renders and the old lunch illustration remains available at its original URL. See docs/THIRD-PARTY.txt for bundled frontend licences.

