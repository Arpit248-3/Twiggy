# Tool selection and handoff

## Install only for a current need
1. Git for project history. Python 3.12 for the starter. Node.js 24 LTS with npm for frontend edits. A recent supported browser. Use the official Codex editor extension or CLI in a supported environment and open the same folder in Antigravity. Neither needs the other to run.
2. Shared repo standards live in AGENTS.md. The two local SKILL.md files under .agents/skills are tailored to this project. They provide a process, not proof. Ask each tool to read them explicitly if discovery differs by surface. Review any downloaded instructions before trusting them.
3. React, TypeScript, Vite, Motion and Lucide are already selected. Optional shadcn/ui components can help with a drawer or dialog. Keep the existing design tokens. Avoid wholesale dashboard templates.
4. Python MCP SDK powers the application. MCP Inspector tests the deployed MCP contract from outside. No developer plugin can replace the actual Twiggy server.
5. Playwright Test provides repeatable browser checks. Microsoft Playwright MCP is optional if your coding assistant needs interactive browser control. Do not install both it and another browser controller for the same job. Use a dedicated test profile with synthetic data. Keep your normal browsing profile and secrets separate.
6. No database MCP is required. Use migrations and a disposable test DB. Prefer restricted test roles over broad write access. If a documentation server is used, keep it read-only. Review source and permissions and pin trusted package versions. Do not give either editor a production database, real order access or unsolicited publishing rights.
7. A coding assistant subscription is separate from your deployed app. P3 needs its own tool-calling provider credential, server-only environment settings, rate limits and a funded account. Never log keys.

## Browser control and component servers
In Codex, use MCP settings or the CLI and the official Microsoft README. In Antigravity, use its MCP settings for your installed surface. Prefer built-in browsing when sufficient. If configuring an optional local server, choose stdio, executable npx and arguments from the verified provider documentation. Use an explicitly reviewed version of @playwright/mcp and an isolated browser. Do not put API keys in committed JSON. Browser control is optional. The npm test script works without this connection.

## Switching editors
- Before a switch, ask the current editor to stop modifying files, run the smallest test, show git status --short and git diff --stat, and update HANDOFF.md. Review the diff yourself. Commit an understandable milestone, including unfinished work if clearly marked on a work branch. Never fabricate history.
- In the other editor open the same local project root or use the same committed branch. Start a fresh conversation. Do not send the entire 72-page PDF or previous chats to every task. Work on one feature or failing test.
- Paste this message in the new tool.

Read AGENTS.md and HANDOFF.md. Inspect git status and the last diff. Read only the relevant phase, skill and test. In five lines, state the last verified behaviour, the first failure, affected files, next test and first change. Then implement that bounded task. Preserve unfinished changes. Update HANDOFF.md with commands and evidence. Never rewrite the app or invent missing results.

## Verified references
- Codex repo instructions https://developers.openai.com/codex/guides/agents-md/
- Codex skills https://developers.openai.com/codex/skills/
- Codex MCP https://developers.openai.com/codex/mcp/
- Google Antigravity rules https://antigravity.google/docs/rules/
- Antigravity skills https://antigravity.google/docs/skills/
- Antigravity MCP https://antigravity.google/docs/mcp/
- MCP Python SDK https://github.com/modelcontextprotocol/python-sdk
- Inspector https://modelcontextprotocol.io/docs/tools/inspector
- Browser automation https://github.com/microsoft/playwright
- Optional browser MCP https://github.com/microsoft/playwright-mcp
- Components https://ui.shadcn.com/docs/mcp
- Motion https://motion.dev/docs/react
- 3D viewer https://modelviewer.dev/
- Transaction design https://cheatsheetseries.owasp.org/cheatsheets/Transaction_Authorization_Cheat_Sheet.html
- Prompt injection https://cheatsheetseries.owasp.org/cheatsheets/LLM_Prompt_Injection_Prevention_Cheat_Sheet.html
- Competition rules https://acciojob.com/aiopen/rules
- Event overview https://acciojob.com/aiopen

