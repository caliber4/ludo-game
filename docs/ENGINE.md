# ENGINE.md — `js/ludo-engine.js` Reference

Pure deterministic state engine (`2722` lines, zero DOM dependencies). All exported state transitions clone input state via `cloneState(state)` and return `{ state, error, event }` (except `resetToLobby(state)` which returns `next` directly).

## 1. Colors, Geometry & Coordinates

- `COLORS` (`L6`): `['ruby', 'emerald', 'saffron', 'sapphire']` (display names: `Red`, `Green`, `Yellow`, `Blue`).
- `COLOR_META` (`L8-125`): per-color config:
  - `ruby`: `shape: 'diamond'`, `startIndex: 0`, `arrowDir: 'right'` from `[0, 7]`, yard `[0..5, 0..5]`
  - `emerald`: `shape: 'triangle'`, `startIndex: 13`, `arrowDir: 'down'` from `[7, 0]`, yard `[9..14, 0..5]`
  - `saffron`: `shape: 'circle'`, `startIndex: 26`, `arrowDir: 'left'` from `[14, 7]`, yard `[9..14, 9..14]`
  - `sapphire`: `shape: 'square'`, `startIndex: 39`, `arrowDir: 'up'` from `[7, 14]`, yard `[0..5, 9..14]`
- `MAIN_TRACK` (`L128-153`): 52 clockwise `[col, row]` cells on a `0..14` grid (`[1,6]` at idx `0` -> `[0,6]` at idx `51`).
- `SAFE_TRACK_INDICES` (`L156`): `Set([0, 8, 13, 21, 26, 34, 39, 47])` (4 starts + 4 stars).
- `STAR_TRACK_INDICES` (`L157`): `Set([8, 21, 34, 47])`.
- Token `pos` domain (`TOKENS_PER_PLAYER = 4`, `HOME_COL_START = 51`, `FINISH_POS = 56`, `L159-161`):
  - `-1`: in yard (`COLOR_META[color].yardCells[tokenIndex]`, center `+ 0.5`)
  - `0..50`: on main track (`globalIdx = (startIndex + pos) % 52`)
  - `51..55`: colored home column (`COLOR_META[color].homeColumn[pos - 51]`)
  - `56`: finished in center (`COLOR_META[color].finishCluster[tokenIndex]`)

## 2. Constants & Rules Schema (`L163-226`)

- `DICE_MODES`: `['lively', 'bag', 'fair', 'director']`. The app always uses `lively`.
- `MATCH_FORMATS`: `['classic', 'open', 'sprint', 'rush']` (`Full game`, `Fast start`, `Sprint`, `5-minute`).
- `BOT_STYLES`: `['hunter', 'sprinter', 'guardian']` (`DEFAULT_BOT_STYLE_BY_COLOR`: ruby/emerald=`hunter`, saffron=`sprinter`, sapphire=`guardian`).
- `RUSH_DURATION_SEC = 300`, `MAX_CHARGE = 3`.
- `TEAM_PARTNER`: `{ ruby: 'saffron', saffron: 'ruby', emerald: 'sapphire', sapphire: 'emerald' }`.
- `DEFAULT_RULES` (`L187-205`):
  `tripleSixForfeit: true`, `autoMoveSingle: true`, `captureBonus: true`, `finishBonus: true`, `turnTimerSec: 20` (`0|10|15|20|30`), `diceMode: 'lively'`, `matchFormat: 'sprint'`, `captureToHome: false`, `chargeEnabled: true` (Focus Roll), `blockadeEnabled: false`, `firstWinnerEnds: false`, `teamMode: false`, `seatsLocked: false`, `allowBots: false`, `bountyEnabled: false`, `mysteryTilesEnabled: false`, `greedPenaltyEnabled: false`.

## 3. State Schema (`createLobbyState`, `L588-620`)

```
phase: 'lobby' | 'playing' | 'finished'
seq: number
rules: { ...DEFAULT_RULES }
seats: { [color]: { color, type: 'human'|'bot'|'empty', ownerId, label, botStyle, ready?, replacedOwnerId?, away? } }
tokens: { [color]: [p0, p1, p2, p3] }          // sprint initializes p2=p3=56; open/rush initializes p0=0
turnOrder: Color[]
currentColor: Color
turnPhase: 'roll' | 'choose_die' | 'move'
dice: number | null
pendingChoice: { dice:[d1,d2], legalCounts:[n1,n2], hasCapture:[b1,b2], hasFinish:[b1,b2] } | null
consecutiveSixes: number
rankings: Color[]
lastEvent: object | null
lastMove: { color, tokenIndex, fromPos, toPos, dice, captured, capturedFrom, finishedToken, isRevenge?, bountyClaimed?, bountyJailbreakToken?, mystery?, captureStreak?, greedSlip?, seq } | null
rollCount: number
skipCount?: number
capturesCount: ZeroMap
charge: ZeroMap
diceBags: { [color]: number[] }                 // HIDDEN from guests
director: { mode, cooldownTurns, turnsSinceEvent, tension, sparksUsed, lastArc, openingProfile, openingRollsLeft } // HIDDEN
telemetry: { rollHistogram, yardDrought, longestDrought, nemesis, lastCapturer, leaderColor, leadChanges, minRankWhilePlaying, captureStreak, bountiesClaimed, mysteryHits, biggestHeartbreak, score, stakes }
mysteryTiles: Array<{ globalIdx, ttl }>
tempShields: { [color]: number[] }              // tokenIndices shielded until player's next turn starts
bountyTarget: { color, tokenIndex, globalIdx } | null
rushDoublePoints: boolean
```

## 4. Core Rules & Party Chaos Mechanics

**Not reachable from the app**: Party Director and Classic Fair dice, Pair Shield, Mystery Tiles, Leader Bounty and the Greed Penalty. The setup screen no longer offers them and saved values are forced to the defaults. The code remains because the bots and the engine tests still use it.

- **Absent players**: `skipTurn(state)` passes the turn without rolling and increments `skipCount`. `removePlayer(state, color)` empties the seat and ends the match when one unfinished player remains; in 2v2 the other team wins at once.
- **Dice Modes (`drawDieValue`)**:
  - `lively` (default, `drawLively`): draws from the player's own bag, so every player is dealt the same mix. The first two sets of six are even; after that every `BIG_SET_EVERY`-th set swaps a 1 or a 2 for an extra 5 or 6 (`nextSet`), which makes about 41% of rolls a 5 or 6. Counts stay within 4 of that mix. Only the order leans. `readMatch` reads the match from public facts plus `director.heat`, and the `LIVELY` weights apply in lanes:
    - Thrill (catch or get within 6 of the leader, revenge, escape danger, second 6), multiplied by `push = target - heat`. The target rises with match progress; heat rises with captures, homes and lead changes and fades every roll, so quiet play is pushed up and several shocks bring plain dice back.
    - Opening: a 6 is likelier for a player with one or two pieces out, fading over `OPENING_TURNS`. Players with one piece out or none keep a smaller lean all match (`backIn`).
    - Capture pressure: every capturing number gets `LIVELY.capture * match.pressure * huntShare`. Pressure grows with rolls since the last capture (from `story.lastHitAt`) and drops to 0 after one. There is no quota or cap on captures. `huntShare` and `HUNT` soften it for advanced pieces, a player's only piece, late play and when the leader is hunting.
    - Long catches and threats: about half the time, a capture from `LONG_STRIKE` or more squares away gets `longStrike` extra pressure. Chasers also sometimes lean toward stopping within 6 of any rival (`stalkAnyone`, scaled by `push`). Steps per roll never change.
    - Parked pieces: `noteRisks` adds 1 to `story.risks[color][tokenIndex]` when the owner leaves an endangered piece although that roll could have taken it out of reach. Capturing, going home or saving another piece is never a mistake; moving or losing the piece clears it. Each mistake adds `LIVELY.parked` to a roll that catches it, up to `RISK_MAX`.
    - Finish: whoever is ahead gets no `reachHome` bonus once the match is late, so endings stay open.
    - Progress (leave a full yard, reach home; for players behind also star, home lane, 5 or 6): not scaled.
    - Rescue (a 6 for a yard piece, the first piece home) once a rival has at most `RESCUE_SHARE` of the race left: never turned down.
    - Spare: late captures of a player already far behind are rarer, never impossible.
    - Limits: weights stay between `LIVELY.min` and `LIVELY.max`; a third 6 is never boosted; the leader gets no chase, revenge or rescue bonus and half the capture pressure, but is never made worse off; partners are never hunted. Near misses are never made more likely, on purpose. Players are told how the dice lean in the Rules dialog; keep that text true if this changes.
  - `bag`: 12-tile per-color shuffled bag (`[1..6, 1..6]`), refills `[1..6]` + reshuffles when `length <= 3`.
  - `fair`: uniform `1..6`.
  - `director`: Story-Arc Party Director atop Smooth Bag. On `startGame`, picks `openingProfile`: `fast_break` (42%), `wild_clash` (33%), or `sleeper` (25%). Enforces hard escape valve `drought >= 8` -> `6`, `escape_spark` at `drought >= 4`, tension build (`>=68` or `turnsSinceEvent >= 8`), fake-out `quiet` (35%), `comeback_spark` (trailing >=24, max 2/player), `hunter_window`, `high_voltage`, then cooldown.
- **Triple-6 & Greed Penalty**: If `tripleSixForfeit && sixCount >= 3`, forfeits turn; if `greedPenaltyEnabled`, furthest track token (`0..50`) slips back `min(pos, 6)` steps (`greedSlip`).
- **Capture-to-Home (`isHomeUnlocked`, `getLegalMoves`)**: If `captureToHome`, `capturesCount[color] === 0` blocks entering `51` (`HOME_COL_START`) and wraps `target > 51` via `target -= 52`.
- **Pair Shield (`blockadeEnabled`)**: 2+ matching non-teammate tokens on a non-safe track square block opponents from landing/capturing there.
- **Focus Roll (`chargeEnabled`, on by default)**: everyone starts at `START_CHARGE` (2 of 3). `no_moves` or `nearMiss` (by 1 on match point or capture) grants `+1`; getting captured grants `CAPTURED_CHARGE` (2). The two numbers always differ, the one not taken goes back into the player's bag (so the mix of numbers never changes, only the order), and the meter is kept when neither number can move. Events after a pick carry `fromChoice`. Keep the Focus Roll text in the Rules dialog true if this changes. Spend 3 via `applyChoiceRoll` -> `choose_die` -> `selectChoiceDie(state, 0|1)`.
- **Mystery Tiles**: 2 rotating non-safe track squares (`ttl` 14..22 rolls; `fast_break`/`wild_clash` seed 1 tile `2..7` steps ahead of a start). Effects: `turbo` (+3 steps + captures), `slip` (-2 steps), `jailbreak` (free yard exit), `bonus_roll`, `shield` (1 round immunity in `tempShields`), `swap` (trade places with furthest exposed opponent).
- **Leader Bounty (`computeBountyTarget`)**: Active when leader leads by `>=28` progress or has `>=2` finished while another has `0`; targets leader's furthest unshielded exposed track token. Capturer earns `+30*mult` Rush pts + free jailbreak (or `+2` charge if no yard piece).
- **5m Rush (`finishRushMatch`)**: `open` start (`[0,-1,-1,-1]`, starts with `1` pt). Scoring (`scoreMult = rushDoublePoints ? 2 : 1`): `+steps`, `+15` capture, `+30` bounty, `+25` token home, `+50` all finished. Ties break on team score (if 2v2) -> score -> progress -> captures.
- **Win conditions**: `firstWinnerEnds` (1st finisher), `teamMode` (both partners finished or `quickWon`), or `<= 1` unfinished player.

### Match situations and messages

- `SITUATIONS` is a table of 55 named tests (`SITUATION_IDS`, `SITUATION_GROUP`). `noteEvent` runs after every roll and move, stores the matches in `director.situations` and updates `director.story` (biggest lead, biggest gap, last place, captures suffered, dry turns). Both are hidden from guests with the rest of `director`.
- The table describes the match only. Dice odds never read it, so adding a situation cannot change fairness.
- `event.moment` is at most one id from `MOMENT_TEXT`, chosen by `pickMoment` in priority order with a cooldown. The text is also added to `event.message`, so screen readers hear it. Revenge and capture streaks keep their own callouts.
- `event.captureLevel` (`gradeCapture`): 0 none, 1 normal, 2 big (revenge, second in a row, leader caught, `event.longCatch` or `event.overstayed`), 3 huge (third in a row, or caught within 6 of the home lane). The board, sound and callout all read it.
- `describeMoment(event)` gives the text for a moment. For `hunter_behind` it names the hunter and `event.hunted`.
- `event.ending` is set on `match_finished` to an `ENDING_TEXT` id or null and shown under the result heading.

## 5. Bot AI

- 1-ply expectiminimax (`scoreMoveExpectiminimax`, `depthRemaining = 1`) over bonus rolls (6, capture, finish) using `cloneForSim`/`applyMoveFast` (skips Mystery tile RNG).
- `evaluateColorEquity`: monotonic pip scale (`yard=0`, `track=21+pos`, `homeCol=77..79 + 1.5..1.6*offset`, `finished=92..94`), exact next-roll capture risk (`getExactCaptureProbability`), Pair Shield & safe-star ambush EV, leader targeting (`leaderFocus`).
- `shouldBotUseCharge`: spends Focus Charge on triple-6 risk, match/home point, capture/prey stakes, yard lockout, or piece `>= 36`.

## 6. Line-Range Index (`js/ludo-engine.js`)

| Symbol / Section | Lines |
|---|---|
| Geometry, `COLOR_META`, `DEFAULT_RULES` | `6-213` |
| Progress, bags, director, telemetry | `214-373` |
| Mystery tiles, `computeBountyTarget` | `374-514` |
| Coordinates and hop paths | `515-569` |
| `createLobbyState`, `startGame`, `resetToLobby` | `588-790` |
| `getLegalMoves`, `getRollStakes` | `791-1023` |
| Turn advance and dice | `1024-1289` |
| `applyChoiceRoll`, `selectChoiceDie`, `applyRoll` | `1290-1526` |
| `applyMove` | `1527-1993` |
| `skipTurn`, `removePlayer`, `finishRushMatch` | `1994-2094` |
| Bot AI | `2095-2612` |
| `getTotalRollHistogram`, `computeMatchAwards` | `2613-2717` |
