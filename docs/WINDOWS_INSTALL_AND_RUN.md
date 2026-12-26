# Windows: install, apply this update, run, test

Everything here is for **Windows PowerShell**, run from the project root (the folder that holds
`start.py`). It replaces the older `docs/WINDOWS_RUN_GUIDE.md` for day-to-day use.

## 0. What you need installed (once)

| Tool | Version | Check | Get it |
|---|---|---|---|
| Python | 3.12 | `py -3.12 --version` | python.org → Windows installer (tick "Add to PATH") |
| Node.js | 22 or 24 LTS | `node --version` | nodejs.org → LTS installer |
| Git | any recent | `git --version` | git-scm.com |
| Chrome or Edge | current | | needed for the voice agent (speech recognition) |

No other software is required. PostgreSQL is **not** needed locally: without `DATABASE_URL` the app
uses a local SQLite file (`local.db`).

## 1. Apply the ZIP over your project

The ZIP holds the complete source tree. It does **not** hold `.env`, `.git`, `.venv`,
`web\node_modules`, `web\dist`, `local.db` or the dataset under `data\`. So extract it **over** your
existing project folder; do not delete the folder first.

```powershell
git status
```

Commit or stash anything of your own first, then:

```powershell
Expand-Archive -Path "$HOME\Downloads\twiggy_genie_brain_v2_full.zip" -DestinationPath . -Force
```

```powershell
git status --short
```

You should see the files listed in `HANDOFF.md` (top section). No file was renamed or deleted.

## 2. Python environment

`start.py` creates `.venv` and installs `requirements.txt` by itself the first time. This update
adds **no new Python package**.

```powershell
py -3.12 start.py test
```

That runs the whole Python suite (about 250 tests, 1 to 2 minutes). Expected: all pass. Where this
update was built (a Mac) the only failures were three memory-size checks (`rss_mb` in
`tests/test_audit.py` twice and `tests/test_top05_features.py` once), because macOS reports that
number in different units. If you see any other failure, stop and read it before going on.

To run only the new tests:

```powershell
.\.venv\Scripts\python.exe -m unittest tests.test_brain_v2 tests.test_eval_contract tests.test_hostile_filter tests.test_order_route -v
```

## 3. Build the web app (required after every update)

The server serves `web\dist`, so new screens do nothing until you rebuild. This update adds **no new
npm package**.

```powershell
Set-Location web
```

```powershell
npm.cmd ci
```

```powershell
npm.cmd run check
```

```powershell
npm.cmd run build
```

```powershell
npm.cmd run test:unit
```

```powershell
Set-Location ..
```

`npm.cmd run check` must print nothing after the `tsc --noEmit` line. `test:unit` should report
0 failures.

## 4. Your `.env`

Keep the `.env` you already have. Nothing new is required. Two optional switches exist now:

```
# GENIE_NARRATE=0            # turn off the translate-the-reply step (replies stay in English)
# MODEL_REASONING_EFFORT=none # only for Gemini: faster planning. Leave unset for other providers.
```

Full list and where to get each key: `docs/API_KEYS_ENV_AND_RENDER_GUIDE.md` and
`docs/GITHUB_AND_RENDER.md` section 4.

## 5. Run

```powershell
py -3.12 start.py
```

Open http://127.0.0.1:8000 in Chrome or Edge. Stop with Ctrl+C.

## 6. Ten-minute check (do these in order)

Sign in, then in the **Ask Genie** box (type first, then repeat by voice):

| # | Say or type | What must happen |
|---|---|---|
| 1 | `mujhe combo order karna hai` | Genie explains a combo and asks how many dishes (1 to 4) |
| 2 | `2` | Combo cards appear, each with a real total within your budget |
| 3 | `kuch chatpata dikhao 300 ke andar` | Numbered dishes, all at or under ₹300; the limits line shows `up to ₹300` |
| 4 | `ok ab 500 tak dikhao` | The same search again, now up to ₹500 (the old cap is replaced) |
| 5 | `doosra wala add kar do` | The second dish is added; cart total is stated |
| 6 | `change my diet to non veg` | A question. Your diet has **not** changed yet |
| 7 | `yes` | "Your diet is now nonveg." Profile page shows it |
| 8 | `place my order` | The **Cart** opens with the review and the payment choice |
| 9 | pick a payment mode, press **Approve** | **Orders** opens with the map and the scooter |
| 10 | `where is my order` | Status in words; Orders opens |
| 11 | `make yourself bigger` / `minimise` | The panel maximises / closes |
| 12 | `order for my friend in Pune` | Genie asks for the area; the recipient card opens with a map |
| 13 | `repeat that`, `explain more` | Repeats the last reply / explains the numbered options |

### Voice (Chrome or Edge, real microphone)

| # | Do | What must happen |
|---|---|---|
| V1 | Tap the Genie orb (bottom right), allow the microphone | The orb shows the genie; status "Say Hey Genie" |
| V2 | Say "Hey Genie" (or just "hello") | The page blurs, Genie rises from the lamp, waves move with your voice |
| V3 | Say a whole sentence with pauses: "mujhe kuch chatpata chahiye ... 300 ke andar" | It waits about a second after you stop, then one request is sent; "What Genie is doing" lists the steps |
| V4 | "add the first one" then "place my order" | Voice mode steps aside and the Cart opens with the review |
| V5 | "card" | The Card payment chip is selected (simulated) |
| V6 | "yes" | The order is placed; Orders opens with the map |
| V7 | "open my profile", "make it full screen", "minimise" | The page opens / the panel grows / it closes |
| V8 | "switch to Hindi" | The interface and the listening language change |
| V9 | Tap **Voice focus** in voice mode, then let someone talk from across the room | Their words are ignored; yours, close to the mic, are heard |

V9 is a loudness gate, not voice recognition: someone as close and as loud as you is still heard.
If the waves do not react to your voice, your browser refused the second microphone reader; voice
still works and voice focus then lets everything through.

Language: use the language button in the page header. English, Hindi and Hinglish are complete;
the other eight languages translate the most visible text and fall back to English elsewhere.

Things that are simulated and say so on screen: payment, delivery, the courier route.

## 7. If something fails

| Symptom | Cause and fix |
|---|---|
| Page looks unchanged | You did not rebuild. Run section 3 again, then hard-refresh (Ctrl+F5) |
| Genie answers in stiff English only | No model key loaded. Check `.env`, restart `start.py`. Look for `planner_failed` in the terminal |
| `planner_failed type=HTTPStatusError` | The model provider refused (bad key, quota, 429). The offline brain answered instead |
| `narration_rejected reason=...` | Normal. The translated reply failed a safety check, so the English reply was shown |
| Voice does nothing | Use Chrome or Edge, allow the microphone, and check the orb is not muted |
| `npm.cmd ci` fails | Delete `web\node_modules`, run it again. Check `node --version` is 22 or 24 |
| Port 8000 busy | `Get-NetTCPConnection -LocalPort 8000` then stop that process |
