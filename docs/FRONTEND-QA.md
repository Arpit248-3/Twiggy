# Read-only milestone · five-theme update, 23 December 2026

Checked in the build environment with Python 3.12, a disposable SQLite database, the supplied v1 dataset, the actual FastAPI and MCP service and a headless Chromium browser. The checks did not contact a real food service or a model provider.

| Check | Observed |
|---|---|
| Frontend build | TypeScript and Vite production build passed. Motion emits non-fatal bundler warnings. |
| Catalogue | 19 PASS lines using HTTP and the MCP SDK. Two tools discovered. |
| Python unit tests | 3 passed including an actual price update and closed-store exclusion in a separate database. A Starlette deprecation warning remains. |
| Playwright | 18 passed across 1366 × 900 and 390 × 844. A system Chromium executable was selected via CHROME_BIN. |
| Viewing checks | Hero and catalogue reviewed in Chromium, including all five themes at 1366 × 665 and 390 × 844. |
| User's filter case | Bengaluru, Vegetarian, No peanut, ≤30 min and Spicy 4+ yielded four at ₹299 and zero at ₹271. |
| Failure test | Browser denied the sequence frames, verified that at least one request was denied and kept the poster and working menu. |

Additional checks verified the scroll angle for all five heroes, retention of the budget when switching, theme preference after reload, the relationship between each card and its enlarged dish, hover magnification, zoom limits, keyboard controls, previous and next actions, menu selection, tilt and focus return. A separate Chromium touch simulation checked switching all five themes, dragging at 2× zoom and selecting a conflicting row. Geometry checks on 12 viewport widths from 320 to 1,920 pixels found no horizontal page overflow or header collisions in the sampled layouts.

A first phone run failed when the theme chooser was activated quickly. The document could scroll while a moving menu option received focus. Keeping the option positions stable with an opacity transition and pinning the small-screen popover to the viewport resolved this. The regression check remains in e2e/themes.spec.ts.

The original image check only examined base names. The first viewer lookup missed 77 listings with two parenthesised labels. The lookup now separates the base name from both labels without changing the displayed name. The browser suite opens a Delhi coastal thali by its full title. A separate archive check ran the actual foodUrl function on all 3,000 original names and verified the resulting 46 thumbnails and 46 large illustrations in both the source folder and the compiled build.

Reproduce with the commands in START-NEXT.md. The browser suite checks four actions, per-dish time and price order, preparation and travel, keyboard activation and focus return, motion on/off and persistence, scrolling forward and backward, reduced motion, card hover tilt, city switching, opening a menu and recovering from empty results. It uses the real service. The failed-frame check intercepts image requests only.

An early fallback test could pass too soon. Its first URL pattern missed the animation files. The revised version requires evidence of blocked requests and a visible poster. The phone layout also needed explicit image positioning to keep the bowl centred.

Remaining checks include your Windows browser, hardware performance, browsers other than Chromium, PostgreSQL and public deployment. No ordering, AI or full M6 results are claimed.
