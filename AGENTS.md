# AGENTS.md — Ludo Game (Free4Talk External App)

Vanilla ES-module web app (~13.8k lines total). **Do not read full source files (`js/app.js`, `js/ludo-engine.js`, `styles.css`, `js/ui-board.js`) upfront.** Read only the matching doc below first, then inspect only the cited line ranges.

## Context Router

| Task area | Read first | Source files covered (lines) |
|---|---|---|
| Rules, geometry, dice modes, Party Chaos, bots | [docs/ENGINE.md](docs/ENGINE.md) | `js/ludo-engine.js` (2722) |
| State controller, Free4Talk sync, reconnect, audio | [docs/APP_AND_NETWORK.md](docs/APP_AND_NETWORK.md) | `js/app.js` (3668), `js/free4talk.js` (338), `js/sound.js` (317) |
| SVG board, POV rotation, DOM IDs, CSS tokens/responsive | [docs/UI_AND_STYLES.md](docs/UI_AND_STYLES.md) | `index.html` (448), `styles.css` (2374), `js/ui-board.js` (1298) |
| Tests, local dev harness, cache-busting, deploy | [docs/TESTING_AND_DEPLOY.md](docs/TESTING_AND_DEPLOY.md) | `tests/*.test.mjs` (2711), `dev-harness.html` (204), `package.json` |

## Commands

- Fast UI/protocol/sync suite (a few seconds): `node --test tests/app-integration.test.mjs tests/online-match.test.mjs tests/presence.test.mjs tests/app-regressions.test.mjs tests/engine-regressions.test.mjs`
- Full suite + Monte Carlo benchmarks (~43s): `npm test`
- Engine suite only: `node --input-type=module -e "import('./tests/ludo-engine.test.mjs')"`
- Local dev server: `python3 -m http.server 8080` -> `dev-harness.html` (Owner + Guest). `index.html` on its own only shows how to reach a room

## Non-Negotiable Invariants

1. **Host authority & sender trust**: In Free4Talk mode (`app.mode === 'f4t'`), only one device mutates game state (`isAuthority()`): `ROLE.OWNER`, or the acting host while the owner is away (see docs/APP_AND_NETWORK.md). Always validate sender via `event.data.from` from `postMessage`, never payload IDs; guests accept state only from `findOwnerId()`.
2. **State secrecy**: Strip hidden fields via `sanitizeStateForGuest(state)` (`diceBags`, `director`) before sending `STATE_SYNC`.
3. **Pure engine**: `js/ludo-engine.js` must remain free of DOM/`window`/`document` globals so Node tests import it directly.
4. **Cache-busting parity**: Whenever editing `styles.css` or any `js/*.js`, bump the `?v=...` query string in lockstep across all 8 references (`index.html` lines 8, 9, 446; `js/app.js` lines 30-33; `js/ui-board.js` line 22).
5. **DOM ID parity**: Every `document.getElementById(...)` in `js/app.js` must exist in `index.html` (verified by test at `tests/app-integration.test.mjs:111`).
6. **Platform & style rules**: Zero emojis anywhere in UI, copy, comments, or docs. Zero external CDN requests (system fonts + bundled `assets/sounds/*.mp3`). Respect `DISPLAY_MODE.MINIMIZED` hard audio mute and `prefers-reduced-motion`.
7. **The turn clock never pauses**: one deadline per turn (`app.turnClock`, keyed by `turnKey`). Opening a dialog, switching tabs, refreshing or reconnecting must not buy a present player more time. A roll, once made, can never be taken back.
8. **Mobile & short-iframe board invariant**: Free4Talk mobile iframes can be as short as `~280px–340px`. Never size `--board-side` with an unclamped `calc(100dvh - Npx)` — always wrap it in `clamp(minPx, ..., maxPx)`. Below `720px` wide and `500px` tall, switch to side-docked compact vertical pods so the board stays playable instead of collapsing. Verify layout changes at both tall portrait and short mobile iframe sizes (`~390x300`).
