# TESTING_AND_DEPLOY.md — Tests, Harness, Assets & Deploy

## 1. Automated Test Suites (`package.json`)

- `package.json`: `"type": "module"`, `"test": "node --test tests/*.test.mjs"` (zero external npm dependencies; runs on Node's built-in `node:test` and `node:assert/strict`).
- **Fast check (a few seconds)**: `node --test tests/app-integration.test.mjs tests/online-match.test.mjs tests/presence.test.mjs tests/app-regressions.test.mjs tests/engine-regressions.test.mjs`
- **Full suite**: `npm test` (includes 600+ Monte Carlo simulations in `tests/ludo-engine.test.mjs`)

### `tests/app-integration.test.mjs`

Uses `createMockNode` (`L9-73`) and `installDomGlobals` (`L75-109`). Tests that exercise `js/app.js` populate a `byId` map with all `getElementById` IDs from `index.html` and dynamically import `../js/app.js?case=<unique>` for isolated module state per test.

| Test case | Line | Coverage |
|---|---|---|
| `HTML IDs match all app.js getElementById references` | `111` | Static sync check between `index.html` & `js/app.js` |
| `Free4Talk bridge handshake, message routing, and local aliases` | `121` | `[::1]`, apex `free4talk.com`, multi-origin `READY` retry, `srcdoc` XSS sanitization |
| `Sound engine master volume, mute suspension, and fetch retry` | `183` | `AudioContext.suspend`/`resume`, gain sync, transient fetch retry |
| `Board renderer rotation, hover preview, and animation cancellation` | `226` | `setRotation`, `#board-preview` lifecycle, `cancelAnimation` |
| `Free4Talk 2-3 player lobby removes default bots...` | `261` | Auto-seat, 2P/3P/4P presets, manual vs auto bot removal |
| `Board renderer corner labels and stacked token badges` | `435` | `.board-corner-pill`, no Roll button on the board, `xN` stack badges |
| `Quick Start, Seat Guests, and format preset pills reduce start friction` | `489` | `#btn-seat-room`, `#format-preset-row`, solo bot start |
| `Host can reclaim own seat from bot and deferred guest roll executes...` | `632` | `HAND_TO_BOT`, `RECLAIM_SEAT`, `deferredOwnerAction` |
| `POV bottom-left board orientation and You (Host) dropdown label` | `783` | `POV_BASE_ROTATION`, `You (Host)` `<option>` |
| `Reconnect & rejoin: host snapshot restore, forceSync on HELLO_REQUEST, auto-reclaim...` | `861` | `royal_ludo_host_snapshot`, `HELLO_REQUEST`, `offline`/`online` |

### `tests/online-match.test.mjs` and `tests/presence.test.mjs`

`online-match` boots the real `js/app.js` against a fake Free4Talk parent with mocked timers: the clock surviving tab switches, Rules and a host refresh; away, skip and rejoin; the cap on repeated leaving; removing a player; guests timing from milliseconds remaining; the host-away panel; and rematch. `presence` covers the engine's `skipTurn` and `removePlayer`.

### `tests/app-regressions.test.mjs` and `tests/engine-regressions.test.mjs`

One test per fixed bug. `app-regressions` boots the real `js/app.js` through `tests/helpers/app-harness.mjs`: a host tab that stops drawing frames, refocus and seat changes during a roll, the guest countdown, the online-only screens, a room that answers late, and Play Again. `engine-regressions` covers Rush and 2v2 ranking, Mystery effects, move legs, captures, lead changes and the lively dice (equal shares, trapped players, catching the leader).

### `tests/match-director.test.mjs` and `tests/tools/balance-sim.mjs`

`match-director` has one trigger and one non-trigger position for each of the 55 situations, plus the limits on the adaptive dice and messages. `balance-sim` is run by hand (not by `npm test`) after any change to `LIVELY`: `node tests/tools/balance-sim.mjs classic 4 1500 1 [--skill] [--teams] [--situations]`. It also reports how dull a match is: `rollsInDullStretches%` (stretches of 8+ rolls with no capture, home, entry, lead change, threat or escape), `longestQuietStretch` and `realChoice%`. Set `LUDO_ENGINE=/path/to/other/ludo-engine.js` to compare versions, and use several seeds.

### `tests/focus-roll.test.mjs`

Focus Roll meter, two different numbers, the refund, the unchanged mix of numbers, host and guest flow, sender checks, keyboard, timeout and refresh.

### `tests/ludo-engine.test.mjs`

| Function | Line | Coverage |
|---|---|---|
| `testBoardGeometry` | `34` | 52 unique cells, adjacency, home column entry alignment |
| `testStartAndTurnRotation` | `79` | Lobby validation, 2v2 seat requirements, turn cycle |
| `testCaptureAndSafeSquares` | `104` | Captures, safe stars/starts immunity |
| `testTripleSixForfeit` | `132` | 3 consecutive 6s pass turn |
| `testExactHomeAndWinCondition` | `151` | Exact roll to `56`, `rankings`, `'finished'` |
| `testMovePathCoords` | `173` | Step-by-step hop coordinates |
| `testFullBotSimulations` | `181` | 20 full 4P bot matches |
| `testFocusChargeChoiceRoll` | `217` | Charge gain, `applyChoiceRoll`, `selectChoiceDie` |
| `testBlockadeShieldRule` | `246` | Pair Shield blocking & capture immunity |
| `testOpenAndSprintFormats` | `270` | `open` & `sprint` starting token states |
| `testStakesRevengeAndNearMiss` | `289` | `getRollStakes` & `nearMiss` detection |
| `testSmartBotTacticsAndBenchmark` | `358` | Expectiminimax vs legacy/random bots + 3P style balance |
| `runMonteCarloComparison` | `558` | 150 games each across `fair`, `bag`, `director`, `open+charge+shield`, `sprint` (asserts face balance and `director` `p95Drought <= 8`) |
| `testRegressionFixes` | `648` | Triple-6 stake masking, `captureToHome` wrap, `rush` scoring, `teamMode` |
| `testPartyChaosSystem` | `871` | Mystery tiles, temp shields, leader Bounty, Greed penalty, `openingProfile` |

## 2. Local Dev Harness & Manual Testing

- Serve statically: `python3 -m http.server 8080`
- `http://localhost:8080/index.html` on its own only shows the "Play inside a Free4Talk room" screen.
- Simulated Free4Talk 2-client room: `http://localhost:8080/dev-harness.html`
  - Embeds two iframes (`./index.html?f4t-dev=1`): `host-001` (`OWNER`) and `guest-002` (`GUEST`).
  - Relays `READY`, `ME`, `PARTICIPANT_LIST`, `DISPLAY_MODE`, `MESSAGE` over `postMessage` on `window.location.origin`.
  - Toolbar toggles: `#toggle-guest-min` (tests `MINIMIZED` view + mute) and `#toggle-owner-leave` (tests host close/reopen recovery).

## 3. Assets & Cache-Busting Checklist

- **Icon**: `icon.png` (`48 x 48` 8-bit/color RGBA PNG, required by Free4Talk store).
- **Audio (`assets/sounds/`)**: 11 CC0 1.0 MP3 clips (`chip-lay-1.mp3`, `chips-collide.mp3`, `dice-shake-1.mp3`, `dice-shake-2.mp3`, `dice-throw-1.mp3`, `forfeit.mp3`, `home-chime.mp3`, `safe-chime.mp3`, `six-chime.mp3`, `turn-alert.mp3`, `victory.mp3`) + `CREDITS-CC0.txt`.
- **Cache-busting**. Keep eleven `?v=` values in sync. Update the icon, stylesheet and entry module in `index.html`, the six module imports in `js/app.js` including `dice-canvas.js`, and the engine imports in `js/ui-board.js` and `js/strategy.js`. Images and clips have independent versions.
- **Performance check**. In a two-human harness match with default labels, expect four profile iframes per client. Opening Settings alone should leave that count unchanged. Expand In this room to load the roster, then close Settings and check that the count returns to four. Check a multi-piece move after the initial pulse settles for continuous SVG layout work.

## 4. Free4Talk Deployment Constraints

- App Name: `Ludo Pro` (8/20 chars); App Description (in `README.md`): 132/150 chars.
- Must remain static (GitHub Pages compatible), zero external network/font/analytics calls, zero login/monetization, and mute all audio on `DISPLAY_MODE: "MINIMIZED"`.
- Live room testing URL flag: append `?app-store-dev=true` to a Free4Talk room URL and load the GitHub Pages URL via **Add New App**.
