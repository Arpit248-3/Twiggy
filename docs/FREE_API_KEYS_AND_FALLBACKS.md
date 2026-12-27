# Keys you can add so Genie keeps answering (and so mail can be sent)

Genie needs one model that supports **function calling**. A free key has a small quota per minute and
per day; when it runs out the provider answers "429" and Genie falls back to its simple offline
understanding. The fix is more than one provider. This build tries them in order and leaves a
provider alone for 45 seconds after it refuses, so one exhausted key costs one failed call, not a
30-second wait on every sentence.

Order tried: `MODEL_*` (primary) → `FALLBACK_MODEL_*` → `LLM1_*` … `LLM8_*`.

## 1. Where to get keys

Limits and model names change often. Open each provider's own "models" page, pick a model that
lists **tool / function calling**, and copy its name exactly. Do not open several accounts with one
provider to multiply its free quota: that breaks their terms and they do block it. Use different
providers instead.

| # | Provider | Get a key at | Base URL to put in `.env` |
|---|---|---|---|
| 1 | Google AI Studio (Gemini) | aistudio.google.com → Get API key | `https://generativelanguage.googleapis.com/v1beta/openai` |
| 2 | Groq | console.groq.com → API Keys | `https://api.groq.com/openai/v1` |
| 3 | OpenRouter (has models marked free) | openrouter.ai → Keys | `https://openrouter.ai/api/v1` |
| 4 | Cerebras | cloud.cerebras.ai → API Keys | `https://api.cerebras.ai/v1` |
| 5 | Mistral | console.mistral.ai → API Keys | `https://api.mistral.ai/v1` |
| 6 | SambaNova Cloud | cloud.sambanova.ai → API | `https://api.sambanova.ai/v1` |
| 7 | NVIDIA build | build.nvidia.com → Get API key | `https://integrate.api.nvidia.com/v1` |
| 8 | Together AI | api.together.ai → Settings → API Keys | `https://api.together.xyz/v1` |
| 9 | GitHub Models | github.com/marketplace/models (a personal access token) | `https://models.github.ai/inference` |

I wrote these base URLs from memory of each provider's documentation and did not call them from
here. Step 3 below tests every one you add, in one command, before you rely on it.

## 2. Put them in `.env`

Keep your current primary and fallback as they are. Add the others as numbered groups. All three
lines are needed for a group to count.

```
LLM1_BASE_URL=https://api.groq.com/openai/v1
LLM1_API_KEY=paste-key-here
LLM1_MODEL=paste-a-tool-calling-model-name

LLM2_BASE_URL=https://openrouter.ai/api/v1
LLM2_API_KEY=paste-key-here
LLM2_MODEL=paste-a-tool-calling-model-name

LLM3_BASE_URL=https://api.cerebras.ai/v1
LLM3_API_KEY=paste-key-here
LLM3_MODEL=paste-a-tool-calling-model-name
```

Continue up to `LLM8_`. On Render or Vercel add the same names under Environment Variables.

## 3. Test every key before you deploy

```powershell
.\.venv\Scripts\python.exe scripts\check_providers.py
```

It prints one line per provider: `OK, function calling works`, `FAILED: HTTP 401` (wrong key),
`FAILED: HTTP 404` (wrong model name or base URL), `FAILED: HTTP 429` (quota used up), or
`ANSWERED WITHOUT A FUNCTION CALL` (that model cannot call functions: choose another model). Keys
are never printed. Remove or fix every line that is not OK; a failing provider only wastes a call.

## 4. Email (optional): slips, the group bill, "you were saved"

Mail is sent with ordinary SMTP, so any mailbox works. With Gmail:

1. Turn on 2-Step Verification for the Google account.
2. Open myaccount.google.com/apppasswords, create an app password, copy the 16 characters.
3. Add to `.env` (and to the host's environment variables):

```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=you@gmail.com
SMTP_PASSWORD=the-16-character-app-password
MAIL_FROM=you@gmail.com
PUBLIC_BASE_URL=https://your-live-site
```

`PUBLIC_BASE_URL` is the address people open in a browser; tracking links are built from it.
A free alternative that does not use your personal mailbox: brevo.com → SMTP & API → SMTP
(`SMTP_HOST=smtp-relay.brevo.com`, port 587, the login and key they show).

Without these settings nothing is mailed. Genie then says "Email is not set up on this server" and
gives the tracking links in the chat for you to pass on. It never claims a mail was sent that was not.

Who gets mail, and when:

| Mail | To | When |
|---|---|---|
| "You were saved as a recipient" | the person, if you gave their email | the turn their email is first saved |
| "People you saved" | your account email | the same turn, if at least one person was told |
| Order slip with tracking link | each person with an email and a placed order | when you say "send the slips" |
| Group bill with every order and the total | your account email | the same moment |

Real people receive these. Use addresses you are allowed to write to.

## 5. What a tracking link shows

`https://your-site/api/track/<order id>.<signature>` opens without sign-in and shows that one
order's status, dishes, total and expected time. It never shows an address, phone number or email.
The signature is made from `PREVIEW_SECRET` (or `SESSION_SECRET`), so keep those stable: changing
them breaks old links.
