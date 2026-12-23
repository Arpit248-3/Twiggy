---
name: twiggy-ui
description: Build or review Twiggy's responsive visual system, live states and accessible motion without invented metrics.
---

Read docs/DESIGN.md. Start from the existing React app. Map every value and action to its live source before drawing a component. Keep the main task visible on both phone and desktop. Design loading, empty, failure, stale, success and declined states together. Use Motion for subtle transitions and CSS for focus and hover. Respect reduced motion. Avoid new dependencies unless they solve a named problem. Run the TypeScript build, verify changed flows at 390 and 1366 pixels and capture evidence. Report any design-only controls or values as unfinished and remove them from the release path.

