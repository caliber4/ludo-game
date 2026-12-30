# ENGINE.md — `js/ludo-engine.js` Reference

Pure deterministic state engine (zero DOM dependencies). All exported state transitions clone input state via `cloneState(state)` and return `{ state, error, event }` (except `resetToLobby(state)` which returns `next` directly).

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
  `tripleSixForfeit: true`, `autoMoveSingle: true`, `captureBonus: true`, `finishBonus: true`, `turnTimerSec: 12` (`0|10|12|15|20|30`), `diceMode: 'lively'`, `matchFormat: 'open'`, `captureToHome: false`, `chargeEnabled: true` (Focus Roll), `blockadeEnabled: false`, `firstWinnerEnds: false`, `teamMode: false`, `seatsLocked: false`, `allowBots: false`, `bountyEnabled: false`, `mysteryTilesEnabled: false`, `greedPenaltyEnabled: false`.

## 3. State Schema (`createLobbyState`, `L620-653`)

```
phase: 'lobby' | 'playing' | 'finished'
seq: number
rules: { ...DEFAULT_RULES }
seats: { [color]: { color, type: 'human'|'bot'|'empty', ownerId, label, botStyle, ready?, replacedOwnerId?, away? } }
tokens: { [color]: [p0, p1, p2, p3] }          // Sprint marks unused pieces 56. Fast start and Rush set p0=0.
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
    - Thrill (escape danger, second 6), multiplied by `push = target - heat`. The target rises with match progress; heat rises with captures, homes and lead changes and fades every roll, so quiet play is pushed up and several shocks bring plain dice back.
    - Opening: a 6 is likelier for a player with one or two pieces out, fading over `OPENING_TURNS`. Players with one piece out or none keep a smaller lean all match (`backIn`).
    - Captures: captures get no lean at all (`catchLeader: 0`, `revenge: 0`), however long nobody has been caught. Earlier versions leaned towards captures, long catches, threats and exposed pieces; removing capture bias and the `+1` Focus Charge for capturing brings 4-player Full games down into the ~26 average range with far fewer 40+ outliers.
    - Parked pieces: `noteRisks` counts how often an owner left an endangered piece although the roll could have saved it (`story.risks`). It only affects the capture message and `captureLevel`, never the dice.
    - Finish: whoever is ahead gets no `reachHome` bonus once the match is late, so endings stay open.
    - Progress (leave a full yard, reach home; for players behind also star, home lane, 5 or 6): not scaled.
    - Rescue (a 6 for a yard piece, the first piece home) once a rival has at most `RESCUE_SHARE` of the race left: never turned down.
    - Spare: late captures of a player already far behind are rarer, never impossible.
    - Limits: weights stay between `LIVELY.min` and `LIVELY.max`; a third 6 is never boosted; the leader gets no chase, revenge or rescue bonus, but is never made worse off; partners are never hunted. Near misses are never made more likely, on purpose. Players are told how the dice lean in the Rules dialog; keep that text true if this changes.
  - `bag`: 12-tile per-color shuffled bag (`[1..6, 1..6]`), refills `[1..6]` + reshuffles when `length <= 3`.
  - `fair`: uniform `1..6`.
  - `director`: Story-Arc Party Director atop Smooth Bag. On `startGame`, picks `openingProfile`: `fast_break` (42%), `wild_clash` (33%), or `sleeper` (25%). Enforces hard escape valve `drought >= 8` -> `6`, `escape_spark` at `drought >= 4`, tension build (`>=68` or `turnsSinceEvent >= 8`), fake-out `quiet` (35%), `comeback_spark` (trailing >=24, max 2/player), `hunter_window`, `high_voltage`, then cooldown.
- **Triple-6 & Greed Penalty**: If `tripleSixForfeit && sixCount >= 3`, forfeits turn; if `greedPenaltyEnabled`, furthest track token (`0..50`) slips back `min(pos, 6)` steps (`greedSlip`).
- **Capture-to-Home (`isHomeUnlocked`, `getLegalMoves`)**: If `captureToHome`, `capturesCount[color] === 0` blocks entering `51` (`HOME_COL_START`) and wraps `target > 51` via `target -= 52`.
- **Pair Shield (`blockadeEnabled`)**: 2+ matching non-teammate tokens on a non-safe track square block opponents from landing/capturing there.
- **Focus Roll (`chargeEnabled`, on by default)**: everyone starts at `START_CHARGE` (2 of 3). `no_moves` or `nearMiss` (by 1 on match point or capture) grants `+1`; getting captured grants `CAPTURED_CHARGE` (2). Making a capture gives no charge so captures do not feed more Focus Rolls. The two numbers always differ, the one not taken goes back into the player's bag (so the mix of numbers never changes, only the order), and the meter is kept when neither number can move. Events after a pick carry `fromChoice`. Keep the Focus Roll text in the Rules dialog true if this changes. Spend 3 via `applyChoiceRoll` -> `choose_die` -> `selectChoiceDie(state, 0|1)`.
- **Mystery Tiles**: 2 rotating non-safe track squares (`ttl` 14..22 rolls; `fast_break`/`wild_clash` seed 1 tile `2..7` steps ahead of a start). Effects: `turbo` (+3 steps + captures), `slip` (-2 steps), `jailbreak` (free yard exit), `bonus_roll`, `shield` (1 round immunity in `tempShields`), `swap` (trade places with furthest exposed opponent).
- **Leader Bounty (`computeBountyTarget`)**: Active when leader leads by `>=28` progress or has `>=2` finished while another has `0`; targets leader's furthest unshielded exposed track token. Capturer earns `+30*mult` Rush pts + free jailbreak (or `+2` charge if no yard piece).
- **5m Rush (`finishRushMatch`)**: `open` start (`[0,-1,-1,-1]`, starts with `1` pt). Scoring (`scoreMult = rushDoublePoints ? 2 : 1`): `+steps`, `+15` capture, `+30` bounty, `+25` token home, `+50` all finished. Ties break on team score (if 2v2) -> score -> progress -> captures.
- **Win conditions**: `firstWinnerEnds` (1st finisher), `teamMode` (both partners finished or `quickWon`), or `<= 1` unfinished player.

### Fair play rules

- **Sprint** uses `getSprintPieceCount` for the lobby preview and kickoff. Two players get three pieces each. Larger matches get two each. During play `getFormatTokenCount` reads the fixed count so departures cannot change the goal.
- **`state.roundStart`** is true until the first roll of a round. The app ends a 5-minute game only then, so everyone has had the same number of turns.
- **`finishAfterWinner(state)`** ends a match that has a winner; open places go by progress. Not for 2v2 or Rush.

### Match situations and messages

- `SITUATIONS` is a table of 55 named tests (`SITUATION_IDS`, `SITUATION_GROUP`). `noteEvent` runs after every roll and move, stores the matches in `director.situations` and updates `director.story` (biggest lead, biggest gap, last place, captures suffered, dry turns). Both are hidden from guests with the rest of `director`.
- The table describes the match only. Dice odds never read it, so adding a situation cannot change fairness.
- `event.moment` is at most one id from `MOMENT_TEXT`, chosen by `pickMoment` in priority order with a cooldown. The text is also added to `event.message`, so screen readers hear it. Revenge and capture streaks keep their own callouts.
- `event.captureLevel` (`gradeCapture`): 0 none, 1 normal, 2 big (revenge, second in a row, leader caught, `event.longCatch` or `event.overstayed`), 3 huge (third in a row, or caught within 6 of the home lane). The board, sound and callout all read it.
- Messages describe what just happened. Never add one that hints at what the next roll could do (such as a player being one roll from winning).
- `describeMoment(event)` gives the text for a moment. For `hunter_behind` it names the hunter and `event.hunted`.
- `event.ending` is set on `match_finished` to an `ENDING_TEXT` id or null and shown under the result heading.

## 5. Bot AI

- 1-ply expectiminimax (`scoreMoveExpectiminimax`, `depthRemaining = 1`) over bonus rolls (6, capture, finish) using `cloneForSim`/`applyMoveFast` (skips Mystery tile RNG).
- `evaluateColorEquity`: monotonic pip scale (`yard=0`, `track=21+pos`, `homeCol=77..79 + 1.5..1.6*offset`, `finished=92..94`), exact next-roll capture risk (`getExactCaptureProbability`), Pair Shield & safe-star ambush EV, leader targeting (`leaderFocus`).
- `shouldBotUseCharge`: spends Focus Charge on triple-6 risk, match/home point, capture/prey stakes, yard lockout, or piece `>= 36`.

## 6. Line-Range Index (`js/ludo-engine.js`)

| Symbol / Section | Lines |
|---|---|
| Geometry, defaults and Sprint count | `6-249` |
| Progress, bags, director and telemetry | `250-400` |
| Mystery tiles and bounty | `401-546` |
| Coordinates and hop paths | `547-619` |
| Lobby, start and reset | `620-880` |
| Legal moves and roll stakes | `881-1080` |
| Turn advance, dice and situation tracking | `1081-1810` |
| Focus Roll, die selection and regular rolls | `1811-2070` |
| Capture helpers, move effects and applyMove | `2071-2541` |
| Skip, remove and finish | `2542-2723` |
| Bot AI | `2724-3243` |
| Histograms and awards | `3244-3348` |

## No-dice games

The host selects **No dice** in the lobby. `js/strategy.js` defines the lobby copy and full rules in `MODES`. All six modes start with pieces on the track, use a single deadline per round or move, and grant no bonus turns. `strategyMoves` supplies both legal previews and host validation. Positions in survival games wrap around the 52 outer squares. Position 51 stays on the outer track. A removed or unused piece has position -1.

| Mode | Players | Pieces each | Winning play |
|---|---|---|---|
| Mind Games | 2–4 | 1 | Pick simultaneously. Matching numbers cancel. Reach or pass home first. |
| One Life | 2–4 | 4 | Remove rival pieces permanently until only your color remains. |
| Secret Assassin | 3–4 | 3 | Catch your assigned target once to eliminate that player and inherit their target. |
| Betrayal Mode | 3–4 | 2 | Bring both pieces home. Allies are protected for two rounds. Keep a pact to earn a shield each. Breaking it forfeits your shield and limits your next move to 1–2. |
| Chess Ludo | 2–4 | 2 | Spend each public card once per hand. Get both pieces home exactly. |
| Ludo Knockout | 4 | 3 | Lock moves together using public cards. The host can set rounds from 8 to 30 seconds. The default is 12. |

Mind Games blocks each collided number for that player on the next pick. A repeated unique pick moves just one step. Among new unique numbers, a number one below a rival takes two of their steps. For example, 5 against 6 moves seven steps against four. Transfers resolve simultaneously. Two consecutive rounds without progress award two steps to everyone who submitted a pick in the second round. A missed pick scores zero. After 60 rounds, the leaders share first.

In One Life, Assassin and Knockout, all surviving players secretly lock a move. Everyone moves before hits resolve. The opening round is protected. A stationary piece can be caught on the landing square. If two moving pieces meet, the longer move wins and equal moves are safe. Assassin uses the target relationship instead. With three players each secretly chooses either opponent. Multiple hunters may choose the same target. With four players the sum of secret codes selects a target cycle. Catching a target transfers the contract to every surviving hunter of that target. A hunter can never inherit themselves. Mutual elimination can tie.

After four rounds without a capture, the outer ring shrinks from 52 squares to 28, then 16, 8 and 4. Movement skips shaded squares. Pieces on newly closed squares slide forward without taking damage. Four quiet rounds at size 4 end play by remaining pieces, then captures, then who reached that capture total first. No hit happens at a distance. Eliminated One Life players can predict the next player hit for a separate score on their own device.

In Chess Ludo and Betrayal, captures return pieces to the last 13-step checkpoint. Stars and starts are safe. Players can discard a card only if none fit. The opening seat rotates on rematches. Every seat finishes the round, including when the first player reaches home. To prevent double turns, the closing player cannot open the next round. The highest card played leads the next round in Chess Ludo. The shortest move leads in Betrayal. Equal moves favor the player who moved earlier in the round. A skip or discard cannot win the lead.

In Betrayal a sprint of 5 or 6 limits the next move to 2, or 4 if allied. Completing a pact grants one shield, clears the slowdown and counts toward the tiebreak. Breaking a pact removes the shield and caps the next move at 2. Bots can propose and accept pacts.

Tied Chess finishes go to the most distinct stars collected across both pieces, then the earliest first home round. Tied Betrayal races go to the most completed pacts. If still equal, players share first. After 60 rounds total progress decides. The authoritative list of joint winners lives in `strategy.winners`. A timeout uses a deterministic legal move.

Run `node --test tests/strategy.test.mjs` for the rules, match simulations and message privacy checks. Run `node tests/strategy-balance.mjs` for the deterministic seat rotation and submission order audit. Run `node tests/strategy-policies.mjs` to measure simple strategies against bots.
