# APP_AND_NETWORK.md — Controller, Free4Talk Bridge & Sound

Covers `js/app.js`, `js/free4talk.js`, and `js/sound.js`.

## 1. Free4Talk Integration (`js/free4talk.js`)

- Exports: `ROLE` (`OWNER`, `GUEST`), `DISPLAY_MODE` (`NORMAL`, `MINIMIZED`), `createFree4TalkBridge(handlers)`.
- **Origin resolution (`resolveParentOrigin`, `L57-82`)**:
  - Localhost `http://localhost:3456` -> `http://localhost:6969`; `?f4t-dev=1` on local host -> `window.location.origin` (`isLocalHarness = true`).
  - Otherwise checks `ancestorOrigins[0]` and `document.referrer` against `ALLOWED_F4T_ORIGINS` (`https://www.free4talk.com`, `https://free4talk.com`), defaulting to `https://www.free4talk.com`.
- **Handshake (`start`, `L224-265`)**:
  - Not embedded (`window.parent === window`) -> calls `onUnavailable('outside')` immediately.
  - Embedded -> sends `{ cmd: 'READY' }` immediately (to both F4T origins if parent origin unconfirmed), on `load`, and retries at `650ms` & `1500ms`. If no `ME` or `READY` arrives by `2400ms`, calls `onUnavailable('noanswer')` and keeps listening and asking every 3s, so a slow room still connects.
- **Inbound commands (`handleMessage`, `L161-217`)**: checks `event.source === window.parent` and `isValidSenderOrigin(event.origin)` (`ME`, `PARTICIPANT_LIST`, `DISPLAY_MODE`, `READY`, `MESSAGE`). Normalizes participant IDs to `String(p.id)`.
- **Outbound (`sendTcp`, `sendUdp`, `L266-281`, `L330-331`)**: filters out `me.id` and empty strings, deduplicates, joins `to` with `|`.
- **Profile iframes (`createClientIframe`, `L282-318`)**:
  - Keep the in-game avatar and corner name mounted through turn changes. Release lobby and dialog clients when hidden. The room roster mounts only while Settings and In this room are both open.
  - Production: `${parentOrigin}/external-app-client.html?type=<avatar|name>&id=...` with whitelisted `ALLOWED_STYLE_KEYS` (`L25-52`).
  - Local harness: safe `srcdoc` chip/label (sanitizes `id` and `color`), sets `colorScheme` based on light/dark text color.

## 2. Wire Protocol (`js/app.js`)

**Security rule**: `handleOwnerMessage(from, msg)` (`L2079`) ALWAYS uses `from` (injected from `event.data.from`), never any ID inside `msg`. `handleGuestMessage(from, msg)` (`L2298`) discards messages unless `from === findOwnerId()`.

| Direction | `msg.type` | Channel | Purpose & Guards |
|---|---|---|---|
| Guest -> Owner | `STATE_REQUEST` | TCP | Requests a private, forced state sync without changing seats. Sent after a missed turn update or unanswered action, with bounded retries. |
| Guest -> Owner | `HELLO_REQUEST` | TCP | Request `forceSync: true` `STATE_SYNC`; auto-reclaims bot-replaced seat if `seat.replacedOwnerId === from`, and clears `seat.away` |
| Guest -> Owner | `JOIN_SEAT` | TCP | Lobby only, `!seatsLocked`, target seat `empty`; vacates prior seat |
| Guest -> Owner | `LEAVE_SEAT` | TCP | Lobby only; clears own seat and label and adds `from` to `declinedAutoSeatIds` |
| Guest -> Owner | `LEAVE_MATCH` | TCP | Playing only; removes own seat via `executeRemovePlayer(color, { reason: 'left' })` |
| Guest -> Owner | `RENAME_SEAT` | TCP | Lobby only; sanitizes and sets `seat.label` on own seat (max 16 chars) |
| Guest -> Owner | `RECLAIM_SEAT` | TCP | Playing only; reclaims bot seat where `replacedOwnerId === from` |
| Guest -> Owner | `HAND_TO_BOT` | TCP | Playing only, `isBotsEnabled()`; hands own seat to bot (`reason: 'voluntary'`) |
| Guest -> Owner | `TRANSFER_SEAT` | TCP | Playing only; `{ color, targetId }` transfers own unfinished seat to a present, unseated viewer (host may also transfer bot/away seats locally) |
| Guest -> Owner | `ROLL_DICE` | TCP | `{ focus? }` (`true` spends a full Focus Roll meter; the engine rejects it otherwise). Playing + `turnPhase === 'roll'`; deferred via `runOrDeferOwnerTurnAction` if animating |
| Guest -> Owner | `CHOOSE_DIE` | TCP | `{ index }` `0` or `1`; playing + `turnPhase === 'choose_die'`, current seat owner only |
| Guest -> Owner | `MOVE_TOKEN` | TCP | Playing + `turnPhase === 'move'`, valid `tokenIndex` `0..3` |
| Owner -> Guest | `STATE_SYNC` | TCP | `{ sessionId, forceSync, state: sanitizeStateForGuest(app.state), history, turnLeftMs, rushLeftMs }` (milliseconds remaining, so device clocks do not matter) |
| Owner -> Guest | `TURN_TIMER` | TCP | `{ seq, turnLeftMs }` sent after host move animation finishes; queued behind guest animations |
| Acting host -> Owner | `HOST_HANDBACK` | TCP | `{ state, history, rushLeftMs }` after the host returns; see Host returns below |
| Guest -> Owner | `REMATCH` | TCP | Finished only; `{ ready }` from a seated player |
| Owner -> Guest | `REMATCH_STATUS` | TCP | `{ ready: Color[] }` |
| Owner -> Guest | `ROLL_START` | TCP | `{ suspense, rollCount, preview }` animates the saved public roll in parallel with the host. Only `STATE_SYNC` unlocks play. Guests also support older hosts sending suspense alone and request recovery after 3500ms. |
| Both (relayed) | `REACTION` | UDP | `{ reactionId, color? }`; `REACTION_LABELS`: `nice`, `oops`, `revenge`, `clutch`; 1500ms peer rate limit |

## 3. Sync, Reconnect, Presence & Turn Automation

- **Turn clock (`turnKey`, `resolveTurnDeadline`, `startTurnTimer`, `L1001-1036`)**: the host fixes one deadline per turn in `app.turnClock = { key, endsAt, capAt }`. It never pauses; Rules and Settings show the time left and a `Back to board` button (`renderTurnReminders`). Tab switches and re-renders reuse the same deadline. On expiry the host rolls or moves for the player; with bots allowed, a remote guest with `>= 2` timeouts in a row is replaced by a bot.
- **Player leaves mid-match (`syncF4tPresenceAndSeats`, `markSeatAway`, `executeSkip`)**: `seat.away = true` is synced to everyone. They get `RECONNECT_GRACE_MS` (20s) to return, then their turns are skipped. Skipping stops when nobody present can play.
- **Player returns (`markSeatBack`)**: at least `REJOIN_MIN_MS` (8s) to act if it is their turn, never past `turnClock.capAt`, so repeated leaving cannot stretch a turn.
- **Removing a player (`executeRemovePlayer`)**: host only, offered on away seats, confirmed in `#remove-dialog`.
- **Host leaves**: guests set `ownerMissing = true` and see `#host-away-panel`. After `HOST_TAKEOVER_MS` (20s) the first seated player still present becomes acting host (`becomeActingHost`), then the next one 10s later if they do not. The acting host has full authority (`isAuthority`), bumps `state.hostEpoch` and treats the host's seat as away. Guests accept `STATE_SYNC` only from the host, or, once the host has been gone long enough, from one seated player. If Free4Talk does promote a guest to `OWNER`, that client clears animations and resumes as host.
- **Host returns**: the acting host steps down and sends `HOST_HANDBACK`. The host accepts it (`acceptHandback`) only after a real absence (`noteContactGap`), for the same `matchId`, with a higher `hostEpoch`, from a player seated in the host's own last copy of the match (`isTrustedHandback`). Never check the sender against seats in the message. The host's rules are kept. Guests ignore older states for `HANDBACK_WAIT_MS`. There is no server, so a modified client that is allowed to run the match can still cheat.
- **5-minute clock**: waits once a decision takes longer than `RUSH_FREE_DECISION_MS` (`isRushClockWaiting`); at zero the round is finished first (`rushLastRound`).
- **Timer settings** default to 12 seconds. `syncTurnTimerSetting` reflects the synced rule in Settings for both roles. A change leaves the current deadline intact.
- **Relaxed turns** (`turnTimerSec: 0`) last `RELAXED_TURN_SEC`, and one missed turn makes a player removable.
- **2v2**: a bot covers for a player who leaves while their teammate is playing (`coverForTeammate`).
- **Host snapshot (`L678-741`)**: active match state and `turnClock` are saved to `royal_ludo_host_snapshot` (20 minute TTL). Roll results are saved before the die animation, so refreshing cannot re-roll. After a refresh the host's own clock continues; a guest's turn gets fresh time.
- **Guest sync queue (`handleGuestMessage`, `applyGuestStateSync`)**: duplicates of `seq` + `phase` are dropped unless `forceSync` or a new `sessionId`. Rolls and moves animate in order. When several turns queue up, guests skip obsolete turns from the same match. Repeated move and die-choice taps are ignored while awaiting a reply. Seat-only changes do not replay the last roll.
- **Lobby auto-seating**: arriving participants fill `['ruby', 'saffron', 'emerald', 'sapphire']` unless seats are locked or they left a seat on purpose (`declinedAutoSeatIds`).
- **Network/tab recovery**: `offline`/`online` and `visibilitychange` trigger a forced broadcast (host) or a resync request with retries (guest).
- **Rematch (`renderRematch`)**: guests press `Play again` to say they are in; the host sees how many are ready and starts the match.
- **Automation (`scheduleAutomation`)**: bots, single legal moves, Focus Rolls with at most one playable number (`scheduleDieChoice`), and skips for away seats.

## 4. `localStorage` Keys, Online-Only Flow & Shortcuts

- Storage keys (`L48-57`): `royal_ludo_theme`, `royal_ludo_muted`, `royal_ludo_volume`, `royal_ludo_rotation`, `royal_ludo_rules_v3` (older saved rules are ignored on purpose), `royal_ludo_stats`, `royal_ludo_host_snapshot`. Note: `seatsLocked` and `allowBots` are intentionally NOT persisted across matches (`saveRulesToStorage`, `L534`).
- **Online only**: there is no offline, same-device or practice mode. `app.mode` is `connecting`, `noanswer`, `outside` or `f4t`; everything except `f4t` shows `#loading-panel` (`renderConnectPanel`) and has no authority to start or play. Bots exist only as seats the room host allows.
- **POV Rotation (`L1527`)**: `POV_BASE_ROTATION`: `{ ruby: 3, emerald: 2, saffron: 1, sapphire: 0 }` (places local player's home yard bottom-left); effective rotation = `(base + app.rotationOffset) % 4`.
- **Keyboard Shortcuts (`L6021`)**: Ignore Ctrl, Command, Alt, key repeats, composition and already handled events. Blocked when minimized, inside `<dialog>`, or focused on editable content, `INPUT`/`SELECT`/`TEXTAREA`:
  - `R` or `Space`: Roll die (`turnPhase === 'roll'`).
  - `F`: Focus Roll when the meter is full.
  - `1`-`4`: Move token `0..3`, or `1`/`2` to keep a Focus Roll number.

## 5. Audio Engine (`js/sound.js`)

- 9 registered CC0 MP3s in `./assets/sounds/` (`CLIP_FILES`, `L8-20`), lazy-fetched on `unlock()`, retried on later plays if a fetch failed, with synthesized Web Audio `tone(...)` fallback (`L136-156`).
- `isEffectivelyMuted() = userMuted || minimizedMuted`; muting calls `ctx.suspend()` and sets `masterGain.gain.value = 0`.
- Public API (`L157-344`): `unlock`, `setUserMuted`, `setMinimizedMuted`, `setVolume`, `getVolume`, `isUserMuted`, `isMuted`, `playDiceShake`, `playDiceLand`, `playRoll`, `playStep`, `playCapture`, `playSafe`, `playHome`, `playVictory`, `playForfeit`, `playTurnAlert`, `playTick`, `playNearMiss`, `playLeadChange`, `playChargeReady`, `playReaction`.

## 6. Line-Range Index (`js/app.js`)

| Section / Functions | Lines |
|---|---|
| Imports, constants, DOM cache and app state | `1-485` |
| Storage, theme and Settings | `486-677` |
| Snapshot and resync | `678-772` |
| Turn clock, handback, Rush and broadcasts | `773-1386` |
| Profile clients, labels, rotation and board | `1387-1611` |
| Presence, away handling and bridge | `1612-2078` |
| Host messages and guest state sync | `2079-2583` |
| Reactions, rolls, moves and automation | `2584-3299` |
| Lobby and turn card | `3300-3834` |
| Transfers and corner pods | `3835-4345` |
| Player list, room roster, results and rematch | `4346-4858` |
| Minimized display, move picker and renderAll | `4859-5166` |
| Event bindings, settings, seat management and kickoff | `5167-6020` |
| Keyboard shortcuts and boot | `6021-6086` |

## No-dice turns

`STRATEGY_ACTION` carries the match ID, host epoch, turn number and action. The host derives the acting color from the bridge sender. It validates decisions against the current state and deadline. Picking a number before tapping a piece is local. A submitted simultaneous pick or arena move is final for that authority. Locking a pick or changing a pact leaves the turn deadline unchanged.

The host keeps `strategyPrivate` in its local match snapshot. Guests receive individually addressed public snapshots with only their own `myPick` or `myTarget`. Spectators receive neither. This protects normal player views. The authoritative device can inspect the underlying choices.

A new authority cannot recover other players' private data from a public snapshot. On an authority change, the interrupted simultaneous round reopens on its existing deadline. Secret Assassin requests fresh private targets or codes from surviving players. One Life spectator predictions are local to the page and reset on a reload. Ordinary guest reconnects to the same host preserve locks and targets.
