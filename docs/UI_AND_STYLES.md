# UI_AND_STYLES.md — `index.html`, `styles.css` & `js/ui-board.js`

## 1. SVG Board Renderer (`js/ui-board.js`)

- `createBoardRenderer(container, onTokenSelect, callbacks = {})` (`L164`) returns `{ render, animateMove, cancelAnimation, setRotation, getRotation, showCallout, clearCallout, showReaction, fireVictoryConfetti, isAnimating }`.
- `PIECE_PALETTE` (`L27-56`): `ruby` `#EE1D17`, `emerald` `#009B3F`, `saffron` `#F8DA16`, `sapphire` `#1EA7F2` (with `pinLight`, `deep`, `ring`, `mark`).
- **Stage DOM hierarchy**:
  - `.board-stage` -> `<svg viewBox="0 0 15 15" class="ludo-svg">` + `.board-overlay` (legal `.token-hit-btn` buttons) + `.board-confetti-layer` + `.board-callout-layer` + `.board-reaction-layer` + `.board-corner-layer` (`.board-corner-pill`).
  - SVG `<g>` layers in draw order: `#board-static` (wraps `#board-static-rot` rotated by `rotation * 90` around `7.5, 7.5`), `#board-last-move`, `#board-stakes`, `#board-fx-back`, `#board-preview`, `#board-highlights`, `#board-tokens`, `#board-fx-front`.
- **Rotation (`rot(x, y)`)**: Quarter turns `0..3` rotate `#board-static-rot` via SVG transform and transform dynamic coords in JS (`0:[x,y]`, `1:[15-y,x]`, `2:[15-x,15-y]`, `3:[y,15-x]`).
- **Stacking & Visual Overlays**:
  - `computeCellStacks`: fans 2/3/4+ tokens sharing a track/home cell; emits `colorStacks` (`>=2` same-color tokens) rendered as `xN` badges.
  - `#board-stakes` renders in order: `xN` stack badges -> `SH` Pair Shield rectangles -> purple `?` Mystery tile rings -> sky-blue temp shield halos -> amber `BNTY` leader ring -> (roll phase only) yellow `prey-ring` warnings & red `hunter-ring` capture reticles with die badges (`1/6`).
  - `#board-tokens` renders 16 glossy teardrop pins sorted by `y` for depth overlap; unused format tokens (`i >= limit`) use `display: none`; empty seats dim (`0.68` lobby, `0.12` playing).
  - `renderCornerHud(state)`: seat name pills at the board corners based on rotated yard centers. The single Roll button moves into the current player’s pod during play. Corner labels update active styling in place.
- **Animations**:
  - Legal move rings stay visible. Only the pins briefly pulse. Roll arrows and hand cues settle after two cycles. The low-time warning settles into a steady highlight.
  - `animateMove` hops step-by-step via `animateArc` (`72ms` normal, `118ms` high-payoff crescendo; yard entry `240ms`) + `squashBounce` (`110ms`) + `spawnRipple`. Captures trigger `spawnBurst('capture')`, `.board-frame.is-shaking` (`triggerShake`), `70ms` hitstop, and `260ms` victim return arcs.
  - `showCallout` (`1800ms–3000ms`, toggleable in Settings via `#set-callouts`), `showReaction` (1600ms, anchored to rotated yard corner `is-tl|tr|bl|br`), `fireVictoryConfetti` (40 spans, 2900ms).
  - `isReducedMotion()` skips particle bursts, ripples, shake, confetti, and step hops.

## 2. `index.html` Key IDs

All `getElementById` refs in `js/app.js` are verified by test against `index.html`:

- **Header**: `#match-mode-badge`, `#conn-status`, `#btn-performance`, `#btn-sound`, `#btn-rules`, `#btn-supporters`, `#btn-settings`, `#btn-lobby`.
- **Notice & minimized**: `#notice-banner`, `#minimized-view` (`#min-emblem`, `#min-title`, `#min-sub`, `#min-die`).
- **Board & connection states**: `#board-mount`, `#table-rail`, `#loading-panel` (`#connect-title`, `#connect-note`, `#btn-retry-connect`, `#btn-open-f4t`), `#host-away-panel` (`#host-away-note`).
- **Turn controls** include `#board-pods-top`, `#board-pods-bottom` and `#move-picker`.
- **Turn card**: `#turn-panel`, `#turn-emblem`, `#turn-player`, `#rush-clock`, `#turn-timer` (`#turn-timer-label`, `#turn-timer-val`, `#turn-timer-fill`), `#dice-zone` (`#btn-roll`, `#die-face`, `#roll-primary`, `#roll-secondary`), `#turn-status` (visible line under the die: what to do next), `#btn-show-results`, `#turn-hint`, `#reactions-row` (online only).
- **Lobby**: `#btn-seat-room`, `#lobby-note`, `#player-count-row`, `#format-preset-row`, `#format-note`, `#lobby-seats`, `#rules-accordion` ("More rules": `#opt-triple-six`, `#opt-capture-to-home`, `#opt-first-winner`, `#opt-team-mode`, `#opt-seats-locked`, `#opt-enable-bots`), `#lobby-error`, `#btn-how`, `#btn-start`.
- **Players**: `#players-panel` (`#player-list`). Away seats show `Away` and, for the host, `Remove`.
- **Dialogs**: `#victory-dialog` (`#standings-list`, `#rematch-status`, `#btn-play-again`, `#btn-rematch`), `#rules-dialog` (`#rules-turn`, `#btn-rules-turn`), `#supporters-dialog` (`#supporters-turn`, `#btn-supporters-turn`, `#supporters-list`), `#settings-dialog` (`#settings-turn`, `#btn-settings-turn`, theme, board direction, `#opt-turn-timer`, `#room-roster-details`, `#set-callouts`, sound, `#settings-history`, `#settings-room`, `#btn-resync`, `#settings-stats`), `#confirm-lobby-dialog`, `#remove-dialog`, `#leave-dialog`, `#live-announcer`.

## 3. `styles.css` Tokens, Themes & Breakpoints

The local theme preference supports Dark, Light, Classic Wood, Midnight and OLED Black. Theme tokens control track squares, seat hues, pin shells and the frame. Classic Wood uses the bundled `assets/wood-grain.svg`. Changing themes restores timer visibility with the existing deadline. The Performance button and its visibility preference are separate local settings.

The lobby How to play button and toolbar Rules button share a mode-specific guide and example. When the host changes formats, an open guest guide follows the new format.

- **Tokens**:
  - Surfaces: `--bg-table`, `--bg-panel`, `--bg-sunken`, `--border-subtle`, `--border-strong`, `--board-frame`, `--board-frame-edge`, `--board-frame-bevel`.
  - Inks & chrome: `--ink-primary`, `--ink-secondary`, `--ink-muted`, `--accent-solid` (`#0a6bb5` light / `#38b0f2` dark), `--accent-hover`, `--accent-ink`, `--focus-ring`.
  - Seat colors (`ruby`, `emerald`, `saffron`, `sapphire`): `--<c>-solid`, `--<c>-deep`, `--<c>-tint`, `--<c>-text`, `--<c>-on-solid`.
  - Fonts (zero external requests): `--font-display` (`Iowan Old Style`/`Palatino`/serif), `--font-ui` (`Avenir Next`/`Segoe UI`/sans).
- **Dark-mode iframe pitfall**: Cross-origin Free4Talk name/avatar iframes set `color-scheme: light; background: transparent;` on `.player-avatar-slot iframe` and `.player-name-slot iframe` so browsers don't paint an opaque white backdrop over dark mode; `applyTheme` calls `iframeCache.clear()` to re-request name iframes with updated text color.
- **2x2 Corner Seat Grid POV Sync**: `.seats-setup-list[data-pov-rot='0..3']` reorders `.seat-setup-row--<color>` with CSS `order: 1..4` so the active user's corner card always mirrors bottom-left (`order: 3`).
- **Layout and breakpoints**
  - The lobby hides its board below 900px. During play, the turn status and move picker sit below the board.
  - At 720px and wider the player pods sit beside the board. Narrower layouts stack them above and below it except in short iframes.
  - At 719px or narrower, or 520px or shorter, the header uses icons to keep the action row visible.

### Mobile & Short-Iframe Invariants

- **Never use unclamped `calc(100dvh - Npx)` for `--board-side`**: Free4Talk mobile iframes can be as short as `~280px–340px`, where `calc(100dvh - 246px)` collapses the board into a `~40px` thumbnail and squishes `.board-pods` with it. Always wrap `--board-side` in `clamp(minPx, ..., maxPx)` (`240px` floor on desktop and tall mobile; `190px` floor on short mobile iframes).
- **Short mobile iframe layout (`max-width: 719px` and `max-height: 499px`)**: stack pods vertically on the left and right edges (`tl | board | tr` / `bl | board | br`) instead of above/below the board, so the board gets the full vertical height between header and bottom status pill.
- **Keep `.board-pods` usable width**: on vertical stacks, use `width: max(var(--board-side), min(280px, calc(100vw - 16px)))` and `min-width: 0` on flex/grid children so pods never collapse or overflow horizontally.
- **Mobile scroll safety**: on `lobby`, `finished`, and `connecting` phases below `520px` (or portrait `< 900px`), allow `.app-shell` to scroll (`height: auto; min-height: 100dvh; overflow-y: auto; -webkit-overflow-scrolling: touch; touch-action: pan-y;`), and keep `.lobby-setup-step` and `.app-dialog` touch-scrollable.
- **Mobile animation timing (`js/dice-canvas.js`)**: never compute `now - performance.now()` on frame 1 of `requestAnimationFrame` — mobile WebView vsync timestamps can be earlier than `performance.now()`, producing negative `u` and `NaN` from `Math.pow(u, 0.85)`. Always initialize `start` inside the first `rAF` callback, clamp `elapsed >= 0`, cap DPR at `2`, and include a `setTimeout` completion fallback.
- **Required visual checks**: whenever modifying layout CSS, verify screenshots in headless Chrome across desktop (`1080x590`), split-screen (`640x680`), tall mobile (`390x780`), and short mobile iframe (`390x300` rendered inside an `<iframe>` so desktop Chrome's minimum window width does not mask mobile bugs).

## 4. CSS Section Line Index (`styles.css`)

| Section | Starts at |
|---|---|
| Tokens and dark theme | `1` |
| Header and notices | `315` |
| Board, legal moves and rail | `572` |
| Turn card, die, callouts and timer | `834` |
| Buttons and lobby | `1539` |
| Player list and history | `2282` |
| Minimized view and dialogs | `2626` |
| Corner labels and clocks | `3154` |
| Responsive header and lobby | `3362` |
| Player pods and turn controls | `3734` |
| Desktop, mobile and short iframe | `4443-4751` |
| Match players dialog | `4752` |
| Turn cues, Focus Roll and first move | `4961` |
