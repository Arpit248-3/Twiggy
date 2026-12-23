---
name: twiggy-audit
description: Verify a Twiggy phase independently with real requests, changed data, negative tests and a concise handoff.
---

Read docs/AUDIT.md. In the review pass, inspect the diff before editing. List which claims are verified, failed, blocked and untested. Trace one action from React through MCP to the committed state. Vary inputs, including an unseen wording or menu change in a disposable database. Check visible UI against the API and a separate persisted-state read. Include at least one negative test. For styling, inspect phone and desktop widths and keyboard use.

Use real commands and capture exit status, failing test names and a minimal reproduction without tokens. Never accept a mocked success as end-to-end evidence. Return only the first root cause per symptom group, priority, affected files, proposed fix, rerun command and what can safely proceed. Mark work complete only after rechecking the relevant acceptance criteria.

