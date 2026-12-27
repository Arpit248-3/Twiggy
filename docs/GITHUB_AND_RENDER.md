# Push to GitHub and see it on Render

Do this only after `docs/WINDOWS_INSTALL_AND_RUN.md` sections 2, 3 and 6 pass on your laptop.
All commands are PowerShell from the project root.

## 1. Before you commit: three checks

```powershell
git status --short
```

```powershell
git check-ignore -v .env local.db web/dist web/node_modules
```

Every one of those four paths must be listed as ignored. **Never commit `.env`.** If `.env` shows up
in `git status`, stop and fix `.gitignore` first.

```powershell
git diff --stat
```

Read the list. It should match the file list in `HANDOFF.md`.

## 2. Commit and push

Work on a branch, so `main` (and your live Render app) only changes when you choose.

```powershell
git checkout -b feat/genie-brain-v2
```

```powershell
git add -A
```

```powershell
git commit -m "Genie brain v2: tool-calling planner, staged profile changes, voice mode, tracking map"
```

```powershell
git push -u origin feat/genie-brain-v2
```

When you are happy with it:

```powershell
git checkout main
```

```powershell
git merge --no-ff feat/genie-brain-v2
```

```powershell
git push origin main
```

Commit dates must be real. Do not amend or backdate; the fair-play rules check history.

## 3. Render picks it up

Your Render web service builds from the `Dockerfile` on the branch it watches (normally `main`).

1. Open the Render dashboard → your web service → **Events**. A new deploy starts within a minute of
   the push. If auto-deploy is off: **Manual Deploy → Deploy latest commit**.
2. The build runs `npm ci` + `npm run build` for `web/`, then installs `requirements-local.txt`. The
   27 Dec update adds one npm package (`three`); it is in `package-lock.json`, so Render installs it
   by itself. Commit **both** `web/package.json` and `web/package-lock.json`. Before that update: no new
   packages were added in this update, so the build time is unchanged.
3. Wait for **Live**. Free instances sleep; the first request after a sleep takes about a minute.

Then verify from your laptop (replace the host):

```powershell
Invoke-RestMethod https://YOUR-APP.onrender.com/health
```

```powershell
Invoke-RestMethod -Method Post -Uri https://YOUR-APP.onrender.com/api/eval/token -ContentType "application/json" -Body '{"diet":"veg","allergens":["peanuts"],"city":"bangalore","budget":"500"}'
```

The second call must return `{"token":"..."}`. Before this update it returned 422 for `"peanuts"`,
`"bangalore"` spelled loosely was fine but a string budget was refused.

Open the site, hard-refresh (Ctrl+F5) and run the table in section 6 of the Windows guide.

## 4. Environment variables on Render

Render → your service → **Environment**. Values you already set stay as they are.

| Variable | Needed | Where it comes from |
|---|---|---|
| `DATABASE_URL` | **required** | Neon (neon.tech) → your project → connection string |
| `PUBLIC_HOSTS` | **required** | your Render hostname, e.g. `your-app.onrender.com` |
| `SESSION_SECRET` | **required in practice** | any long random string; keep it stable or everyone is signed out |
| `PREVIEW_SECRET` | **required in practice** | any long random string; keep it stable |
| `MODEL_API_KEY`, `MODEL_BASE_URL`, `MODEL_NAME`, `MODEL_API_FORMAT` | strongly recommended | Google AI Studio (aistudio.google.com) for a Gemini key. Format `chat_completions`, base URL `https://generativelanguage.googleapis.com/v1beta/openai` |
| `FALLBACK_MODEL_API_KEY`, `FALLBACK_MODEL_BASE_URL`, `FALLBACK_MODEL_NAME` | recommended | Groq (console.groq.com), base URL `https://api.groq.com/openai/v1` |
| `MODEL_REASONING_EFFORT` | optional | set to `none` only with a Gemini primary model (faster planning) |
| `GENIE_NARRATE` | optional | `0` turns off the translate-the-reply step |
| `BHASHINI_*`, `SARVAM_API_KEY` | optional | not needed. Languages work without them (see below) |

Generate a secret in PowerShell:

```powershell
-join ((48..57)+(65..90)+(97..122) | Get-Random -Count 48 | ForEach-Object {[char]$_})
```

### Languages without Bhashini

Nothing extra to buy or wait for:

- **Hearing**: the browser's own speech recognition (Chrome/Edge) in the language you pick.
- **Understanding**: your chat model reads Hindi, Hinglish, Tamil, Telugu, Kannada, Marathi, Bengali,
  Gujarati, Malayalam and Punjabi directly and proposes the same functions as for English.
- **Replying**: the server writes the reply from verified facts, then asks the model to translate
  that exact text. Code rejects the translation if it adds a number, drops a price, adds a question
  or claims an order was placed; the English reply is shown instead.
- **Speaking**: the browser's built-in voices. Windows has Hindi voices; other Indian languages
  depend on the voices installed (Settings → Time & language → Speech → Add voices).
- **Screen text**: the language switch in the header translates the interface.

Cost: one extra small model call per non-English reply. On Gemini's and Groq's free tiers that is
within quota for a demo; watch for 429s in the Render logs under load.

## 5. If the deploy fails

| Render log says | Fix |
|---|---|
| `test -n "$PUBLIC_HOSTS"` failed / exits at once | `PUBLIC_HOSTS` or `DATABASE_URL` is missing |
| `npm ci` lockfile error | `web/package-lock.json` is out of step with `web/package.json`. Run `npm.cmd install` in `web`, commit the lockfile |
| Health is fine but Genie is "offline" | `MODEL_API_KEY` missing or wrong; check **Logs** for `planner_failed` |
| 400 "Invalid host header" | add the exact hostname to `PUBLIC_HOSTS` (comma separated, no `https://`) |
| Old page still shown | hard-refresh; Render serves the new `web/dist` only after the deploy is **Live** |

## 6. The 27 Dec update on Render: what to expect

- **No new environment variable. No database change.** Push, wait for Live, hard-refresh (Ctrl+F5).
- Scripts and styles are now cached for a year by file name and the page itself is always
  re-checked, so after a deploy one normal refresh shows the new version.
- Check it is the new build: open the site, press F12 → Console, run
  `typeof window.__genieVoice.diagnostics`. It must print `"function"`.
- One throwaway eval user was created on your Render app on 26 Dec (with your permission) to measure
  it: voice intent 2 to 4 s, chat 4 to 8.5 s, each tool call 0.5 to 0.8 s. It placed one simulated
  order. Nothing else was touched.
- Free Render instances sleep. Open the site a few minutes before a judge might, and keep the tab.
