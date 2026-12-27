# Windows: run this ZIP as a new, separate project (no merge)

This ZIP is the complete project. You do **not** extract it over your old folder. Everything below is
**Windows PowerShell**. Replace nothing except where it says so.

What the ZIP does not contain, on purpose: `.env` (your keys), `.venv`, `web\node_modules`,
`web\dist`, any database file, `.git`. It **does** contain `data\twiggy_genie_v1.zip` (the contest
menu data), so the app starts without your old folder.

## 0. Tools (once)

| Tool | Version | Check |
|---|---|---|
| Python | 3.12 | `py -3.12 --version` |
| Node.js | 22 or 24 LTS | `node --version` |
| Git | any recent | `git --version` |
| Chrome or Edge | current | needed for voice |

## 1. Unzip into a NEW folder

```powershell
Expand-Archive -Path "$HOME\Downloads\twiggy_genie_final.zip" -DestinationPath "$HOME\Downloads\twiggy-final"
```

```powershell
Set-Location "$HOME\Downloads\twiggy-final"
```

## 2. Your keys: copy ONE file from the old project

This is the only thing you take from the old folder. Change the first path to where your old
project is.

```powershell
Copy-Item "C:\Users\arpit\Downloads\Twiggy-Genie-Starter\twiggy\.env" ".\.env"
```

No new key is needed. If you have no old `.env`, copy `.env.example` to `.env` and fill in
`MODEL_API_KEY` (aistudio.google.com), `SESSION_SECRET` and `PREVIEW_SECRET` (any long random text).

## 3. Python

```powershell
py -3.12 -m venv .venv
```

```powershell
.\.venv\Scripts\python.exe -m pip install --upgrade pip
```

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-local.txt
```

## 4. Web app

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

`check` prints nothing after `tsc --noEmit`. `test:unit` must say `fail 0` (149 tests).

## 5. Tests on the server side (about 2 minutes)

```powershell
.\.venv\Scripts\python.exe -m unittest tests.test_brain_v2 tests.test_sharing tests.test_eval_contract tests.test_static_cache
```

All must pass. The full suite is `.\.venv\Scripts\python.exe -m unittest discover -s tests -t .`

## 5b. More model keys and mail (recommended before you deploy)

Read `docs\FREE_API_KEYS_AND_FALLBACKS.md`. Add two or three more providers as `LLM1_...`, `LLM2_...`
in `.env`, then test them all:

```powershell
.\.venv\Scripts\python.exe scripts\check_providers.py
```

Every line must say `OK, function calling works`. Mail (`SMTP_...`) is optional.

## 6. Run

```powershell
.\.venv\Scripts\python.exe start.py
```

Open http://127.0.0.1:8000 in Chrome. A new `local.db` is created; your old accounts are not in it,
so create an account again.

## 7. Check these by hand (real microphone, Chrome)

| # | Do | Must happen |
|---|---|---|
| 1 | Tap the lamp (bottom right), allow the microphone, say "Genie" or "Hey Genie" | It wakes. "hello" and "namaste" still work too |
| 2 | Say "show me paneer under 300", wait for the answer, then say "add the first one" **without tapping** | The second sentence is heard. If not, press F12 → Console, run `window.__genieVoice.diagnostics()` and keep the line |
| 3 | Type or say your four-person sentence (friend, mum, dad, nani with names and cities) | "Saved 4 people ...", the Profile page opens at Saved Recipients with the four rows, and Genie lists what is still needed |
| 4 | "rahul ka number 98765 hai" | Genie refuses it: a phone number needs 10 digits |
| 5 | Give each person's diet, allergies (or "koi allergy nahi") and price limit; say "papa ko rehne do" | Papa is left out; "Everyone is ready ... shall I suggest food" |
| 6 | "sabke liye khana suggest karo" | One short list per person, each under that person's own city, diet and limit |
| 7 | "mumma ke liye pehla wala", then "place the order", choose a payment option, say or tap yes | A simulated order for Mumma in her city. Then do the next person |
| 8 | "group bill" | Each person's order, status and the total placed so far |
| 8b | "send the slips" (after at least one order is placed) | With mail set up: "Sent the slip and tracking link to ..." and the bill in your inbox. Without: "Email is not set up ..." and the links in chat. Open a link in a private window: the order shows with no address |
| 8c | "paneer aur rice ka combo, butter nahi", then "add combo 1" | Up to three combos, each from one kitchen; both dishes go into the basket |
| 8d | "paneer ke saath plain roti" | "roti is not on the ... menu" and paneer dishes: the contest menu has no roti |
| 9 | "mujhe delhi mein biryani chahiye" (when your city is not Delhi) | "Delhi is not your delivery city ... ordering for someone else?" |
| 10 | "back karo", "chat section mein chalo" | The previous screen; the chat |
| 11 | On your phone (Chrome): tap the lamp, speak, wait for the answer, speak again without tapping | It listens again by itself; after a silence it rests and shows "Tap to speak" |

If Genie answers slowly (20 s or more) or shows "The language model did not answer just now", your
model key is being rate-limited. That is the provider, not the code. A second provider key in
`FALLBACK_MODEL_API_KEY` (console.groq.com) helps; so does not sending many requests in one minute.

## 8. New GitHub repository

Create an empty repository on github.com first (no README), then:

```powershell
git init
```

```powershell
git add -A
```

```powershell
git status --short | Select-String -Pattern "\.env$|local\.db|node_modules|web/dist"
```

That last command must print nothing (`.env.example` is fine). `data\twiggy_genie_v1.zip` is kept
out of Git by `.gitignore`, exactly as in your current repository.

```powershell
git commit -m "Twiggy Genie: people intake, group food, voice wake and always-on listening"
```

```powershell
git branch -M main
```

```powershell
git remote add origin https://github.com/YOUR-USER/YOUR-NEW-REPO.git
```

```powershell
git push -u origin main
```

## 9. Deploy

I could not see how your Vercel project is set up: the GitHub copy has no `vercel.json`, and your
Vercel site answers `/api/...` and `/mcp` but returns 404 for `/health`. So this ZIP changes
nothing about deployment. Connect the new repository **exactly the way the current one is
connected** (same build settings, same environment variables, same rewrites or backend URL).

Three things to check after it is live (replace the host):

```powershell
Invoke-RestMethod -Method Post -Uri https://YOUR-APP/api/eval/token -ContentType "application/json" -Body '{"diet":"veg","allergens":[],"city":"Bengaluru","budget":500}'
```

It must return `{"token":"..."}`.

```powershell
.\.venv\Scripts\python.exe audit.py --require-eight https://YOUR-APP
```

It must end with all eight tools found. If it fails only on `/health`, add `/health` to the same
rule that forwards `/api` and `/mcp` to your backend.

Because the menu data file is not in Git, the deployed backend gets it the way it does today
(`TWIGGY_SEED_URL` or however you provided it). Keep that setting.

Open the site, press Ctrl+F5, and run rows 1 to 3 of section 7.

## 10. If something fails

| Symptom | Fix |
|---|---|
| `Missing official dataset at data\twiggy_genie_v1.zip` | The ZIP was not fully extracted; the file is inside it under `data\` |
| `Cannot find module 'three'` | Run `npm.cmd ci` inside `web` |
| Page looks old | `npm.cmd run build` inside `web`, restart `start.py`, Ctrl+F5 |
| `Use the app from its own site` (403) | Open the app at the address `start.py` prints, not through another port or a file |
| Voice wakes but hears nothing | Close Teams, Zoom or OBS; wait 3 s (it repairs itself); then `window.__genieVoice.diagnostics()` |
| Genie says it could not reach the language model | Provider rate limit or bad key. Check `.env`, wait a minute, try again |
