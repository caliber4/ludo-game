# Ludo Pro (Free4Talk External App)

A colorful, lacquered-tabletop Ludo game built specifically for the Free4Talk External App Store (`https://github.com/daoquangphuong/app-store`).

## Features

- Harmonious classic four-color palette (**Red** `#EE1D17`, **Green** `#009B3F`, **Yellow** `#F8DA16`, **Blue** `#1EA7F2`) on crisp Daylight and Evening Midnight themes.
- Color-blind accessible piece marks (**Diamond**, **Triangle**, **Circle**, **Square**) on both board tokens and player controls.
- Full Free4Talk `postMessage` integration (`ME`, `PARTICIPANT_LIST`, `DISPLAY_MODE`, `READY`, `MESSAGE` over TCP).
- Host-authoritative turn validation using `event.data.from` (never trusting sender IDs inside payloads).
- Automatic audio muting whenever Free4Talk sends `DISPLAY_MODE: "MINIMIZED"`.
- Uses Free4Talk profile iframes (`external-app-client.html`) for participant names and avatars with zero personal data collection, no login, and no monetization.
- Online only: opened outside a Free4Talk room it explains where to play, and it keeps retrying when a room is slow to answer. Guests see a waiting screen if the host closes the app.
- Fast start opens with one piece on the track. Full game starts all four in the yard. Sprint uses three pieces each with two players and two each with more players.
- One fixed clock per turn (12s by default) that never pauses. Players who disconnect get 20 seconds to return, then their turns are skipped until they do; the host can remove them.
- Bundled CC0 1.0 Public Domain sound effects (`assets/sounds/`) from Kenney's Casino Audio and Music Jingles packs (dice shake, dice throw, piece hops, capture knock, chimes, victory fanfare) with Web Audio fallback and automatic muting when `DISPLAY_MODE` is `MINIMIZED`.
- Tumbling dice anticipation (~730ms), configurable turn countdown timer (`Relaxed (2 minutes)` / `10s` / `12s` / `15s` / `20s` / `30s`) with auto-roll/auto-move, parabolic hop physics with squash-and-stretch, capture hitstop + return-to-yard arc, board callout banners, safe-star shimmer, and home/victory confetti bursts.
- Keyboard support (`Space` or `R` to roll, `F` for Focus Roll, `1` or `2` to keep a die, `Tab`/`Enter` or `1` to `4` to move, `Escape` to close dialogs) and `prefers-reduced-motion` support.

## Free4Talk Publishing Metadata

| Field | Value |
|---|---|
| App Name | `Ludo Pro` (8 / 20 chars) |
| Author | `kidnapper` (User ID: `O0Q3LBK07464`) |
| App Description | `Roll the dice, race your 4 pieces around the board, and knock rivals back to start. First to get all pieces home wins! (2-4 players)` (132 / 150 chars) |
| Required files | `index.html`, `icon.png` (48 x 48 RGBA PNG) |

## Files

- `index.html`: Main app loaded in the Free4Talk iframe.
- `icon.png`: App icon (exact 48 x 48 pixels PNG).
- `styles.css`: Design tokens, Daylight and Evening themes, responsive layouts (mobile, tablet, desktop, minimized).
- `js/ludo-engine.js`: Pure deterministic Ludo rules engine and bot AI.
- `js/ui-board.js`: 15 x 15 SVG lacquered board renderer and accessible token controls.
- `js/free4talk.js`: Free4Talk `postMessage` bridge and connection status.
- `js/sound.js`: Synthesized Web Audio effects with automatic minimize muting.
- `js/app.js`: Game state controller, OWNER sync, lobby UI, and dialogs.
- `dev-harness.html`: Local developer tool for testing Owner + Guest multiplayer sync side by side (optional, not linked from `index.html`).
- `tests/ludo-engine.test.mjs`: Node.js unit test suite for geometry, rules, captures, safe squares, exact home, triple-6 forfeit, and 20 simulated full bot games.
- `tests/app-integration.test.mjs`, `tests/online-match.test.mjs`, `tests/presence.test.mjs`: UI, sync, turn clock, disconnect and rematch tests.

## Local Testing

1. Run engine unit tests:
   ```bash
   node --input-type=module -e "import('./tests/ludo-engine.test.mjs')"
   ```
2. Start a local static server:
   ```bash
   python3 -m http.server 8080
   ```
3. Open `http://localhost:8080/dev-harness.html` to test simulated Free4Talk Owner and Guest clients side by side.

## Deploying to Free4Talk

1. Push this directory to a public GitHub repository and enable GitHub Pages.
2. Verify `https://<username>.github.io/<repo>/index.html` and `icon.png` load cleanly.
3. Open any Free4Talk room with `?app-store-dev=true`, open App Store, select **Add New App**, and enter your GitHub Pages URL to test live inside a voice room.
4. Submit to `free4talk.help@gmail.com` following `Publish.md` in `daoquangphuong/app-store`.

## Design Decisions (R-31)

- **Color palette**: Classic vibrant Ludo colors (Red `#EE1D17`, Green `#009B3F`, Yellow `#F8DA16`, Sky Blue `#1EA7F2`) sit on pure white cells with glossy teardrop pin tokens for instant classic recognition.
- **Chrome accent**: Royal sky-cobalt (`#0A6BB5` light / `#38B0F2` dark) marks primary non-turn buttons; the Roll button adopts the active player's color with verified WCAG AA text contrast.
- **Typography**: System serif (`Iowan Old Style` / `Palatino`) for display titles and humanist sans (`Avenir Next` / `Segoe UI`) for HUD controls avoid external font tracking and keep iframe startup instant.
- **Elevation & radii**: Shadows are reserved for the board frame and modal dialogs; radii step down from board (`16px`) to panels (`12px`), buttons (`10px`), and controls (`8px`).
- **Accessibility**: Every token color carries a unique geometric mark (diamond, triangle, circle, square), every legal token renders a native `<button>`, and every text pairing was checked to meet WCAG AA.
