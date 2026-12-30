/**
 * Pure deterministic Ludo game engine.
 * No DOM or browser globals so it runs identically in browser and Node.js tests.
 */

export const COLORS = ['ruby', 'emerald', 'saffron', 'sapphire'];

export const COLOR_META = {
  ruby: {
    id: 'ruby',
    name: 'Red',
    shape: 'diamond',
    startIndex: 0,
    yardCells: [
      [1.5, 1.5],
      [3.5, 1.5],
      [1.5, 3.5],
      [3.5, 3.5],
    ],
    homeEntryFrom: [0, 7],
    homeColumn: [
      [1, 7],
      [2, 7],
      [3, 7],
      [4, 7],
      [5, 7],
    ],
    finishCluster: [
      [6.42, 7.0],
      [6.42, 6.62],
      [6.42, 7.38],
      [6.78, 7.0],
    ],
    arrowFrom: [0, 7],
    arrowDir: 'right',
    trianglePoints: '6,6 7.5,7.5 6,9',
  },
  emerald: {
    id: 'emerald',
    name: 'Green',
    shape: 'triangle',
    startIndex: 13,
    yardCells: [
      [10.5, 1.5],
      [12.5, 1.5],
      [10.5, 3.5],
      [12.5, 3.5],
    ],
    homeEntryFrom: [7, 0],
    homeColumn: [
      [7, 1],
      [7, 2],
      [7, 3],
      [7, 4],
      [7, 5],
    ],
    finishCluster: [
      [7.5, 6.42],
      [7.12, 6.42],
      [7.88, 6.42],
      [7.5, 6.78],
    ],
    arrowFrom: [7, 0],
    arrowDir: 'down',
    trianglePoints: '6,6 9,6 7.5,7.5',
  },
  saffron: {
    id: 'saffron',
    name: 'Yellow',
    shape: 'circle',
    startIndex: 26,
    yardCells: [
      [10.5, 10.5],
      [12.5, 10.5],
      [10.5, 12.5],
      [12.5, 12.5],
    ],
    homeEntryFrom: [14, 7],
    homeColumn: [
      [13, 7],
      [12, 7],
      [11, 7],
      [10, 7],
      [9, 7],
    ],
    finishCluster: [
      [8.58, 7.0],
      [8.58, 6.62],
      [8.58, 7.38],
      [8.22, 7.0],
    ],
    arrowFrom: [14, 7],
    arrowDir: 'left',
    trianglePoints: '9,6 9,9 7.5,7.5',
  },
  sapphire: {
    id: 'sapphire',
    name: 'Blue',
    shape: 'square',
    startIndex: 39,
    yardCells: [
      [1.5, 10.5],
      [3.5, 10.5],
      [1.5, 12.5],
      [3.5, 12.5],
    ],
    homeEntryFrom: [7, 14],
    homeColumn: [
      [7, 13],
      [7, 12],
      [7, 11],
      [7, 10],
      [7, 9],
    ],
    finishCluster: [
      [7.5, 8.58],
      [7.12, 8.58],
      [7.88, 8.58],
      [7.5, 8.22],
    ],
    arrowFrom: [7, 14],
    arrowDir: 'up',
    trianglePoints: '6,9 9,9 7.5,7.5',
  },
};

// 52-cell clockwise outer track on a 15x15 grid (col, row).
export const MAIN_TRACK = [
  // Ruby arm (0..4)
  [1, 6], [2, 6], [3, 6], [4, 6], [5, 6],
  // Emerald left side going up (5..10)
  [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0],
  // Top middle (11)
  [7, 0],
  // Emerald right side going down (12..17)
  [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
  // Saffron top side going right (18..23)
  [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6],
  // Right middle (24)
  [14, 7],
  // Saffron bottom side going left (25..30)
  [14, 8], [13, 8], [12, 8], [11, 8], [10, 8], [9, 8],
  // Sapphire right side going down (31..36)
  [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14],
  // Bottom middle (37)
  [7, 14],
  // Sapphire left side going up (38..43)
  [6, 14], [6, 13], [6, 12], [6, 11], [6, 10], [6, 9],
  // Ruby bottom side going left (44..49)
  [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  // Left middle (50) & wrap (51)
  [0, 7], [0, 6],
];

// 4 start squares + 4 star squares (8 steps ahead of each start).
export const SAFE_TRACK_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const STAR_TRACK_INDICES = new Set([8, 21, 34, 47]);

export const FINISH_POS = 56;
export const HOME_COL_START = 51;
export const TOKENS_PER_PLAYER = 4;

export const DICE_MODES = ['lively', 'bag', 'fair', 'director'];
export const MATCH_FORMATS = ['classic', 'open', 'sprint', 'rush'];
export const BOT_STYLES = ['hunter', 'sprinter', 'guardian'];
export const RUSH_DURATION_SEC = 300;

export const DICE_MODE_LABELS = {
  bag: 'Smooth Bag',
  fair: 'Classic Fair',
  director: 'Party Director',
};

export const MATCH_FORMAT_LABELS = {
  classic: 'Full game',
  open: 'Fast start',
  sprint: 'Sprint',
  rush: '5-minute',
};

export const BOT_STYLE_LABELS = {
  hunter: 'Hunter',
  sprinter: 'Sprinter',
  guardian: 'Guardian',
};

export const DEFAULT_RULES = {
  tripleSixForfeit: true,
  autoMoveSingle: true,
  captureBonus: true,
  finishBonus: true,
  turnTimerSec: 12, // 0 = off, or 10 / 12 / 15 / 20 / 30
  diceMode: 'lively',
  matchFormat: 'open',
  captureToHome: false,
  chargeEnabled: true, // Focus Roll
  blockadeEnabled: false,
  firstWinnerEnds: false,
  teamMode: false,
  seatsLocked: false,
  allowBots: false,
  bountyEnabled: false,
  mysteryTilesEnabled: false,
  greedPenaltyEnabled: false,
};

export const TEAM_PARTNER = {
  ruby: 'saffron',
  saffron: 'ruby',
  emerald: 'sapphire',
  sapphire: 'emerald',
};

export function areTeammates(state, colorA, colorB) {
  if (!state?.rules?.teamMode || !colorA || !colorB || colorA === colorB) return false;
  return TEAM_PARTNER[colorA] === colorB;
}

const DEFAULT_BOT_STYLE_BY_COLOR = {
  ruby: 'hunter',
  emerald: 'hunter',
  saffron: 'sprinter',
  sapphire: 'guardian',
};

export const MAX_CHARGE = 3;
/** Everyone starts with this much of the Focus Roll meter filled. */
const START_CHARGE = 2;
/** Meter gained by a player whose piece is captured. A dead roll or a miss by one gives 1. */
const CAPTURED_CHARGE = 2;

// Lock this in at kickoff so a later departure cannot change the finish condition.
export function getSprintPieceCount(playerCount) {
  return playerCount === 2 ? 3 : 2;
}

export function getFormatTokenCount(state) {
  if (state?.strategy) return state.strategy.pieces;
  return state?.rules?.matchFormat === 'sprint' ? state.sprintPieces || 2 : TOKENS_PER_PLAYER;
}

export function getFinishedTokenCount(state, color) {
  const limit = getFormatTokenCount(state);
  let count = 0;
  for (let i = 0; i < limit; i += 1) {
    if (state.tokens[color][i] === FINISH_POS) count += 1;
  }
  return count;
}

export function getPlayerProgress(state, color) {
  const limit = getFormatTokenCount(state);
  let sum = 0;
  for (let i = 0; i < limit; i += 1) {
    const pos = state.tokens[color][i];
    sum += pos < 0 ? 0 : pos + 1;
  }
  return sum;
}

function createEmptyHistogram() {
  return {
    ruby: [0, 0, 0, 0, 0, 0],
    emerald: [0, 0, 0, 0, 0, 0],
    saffron: [0, 0, 0, 0, 0, 0],
    sapphire: [0, 0, 0, 0, 0, 0],
  };
}

function createEmptyZeroMap() {
  return { ruby: 0, emerald: 0, saffron: 0, sapphire: 0 };
}

function createEmptyArrayMap() {
  return { ruby: [], emerald: [], saffron: [], sapphire: [] };
}

function createEmptyNemesis() {
  return {
    ruby: createEmptyZeroMap(),
    emerald: createEmptyZeroMap(),
    saffron: createEmptyZeroMap(),
    sapphire: createEmptyZeroMap(),
  };
}

function shuffleInPlace(arr, rng) {
  const rand = rng || Math.random;
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function createFreshDiceBags(rng = null) {
  const bags = {};
  for (const c of COLORS) {
    bags[c] = shuffleInPlace([1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6], rng);
  }
  return bags;
}

/** Memory for rise-and-fall moments. Lives in `director`, so guests never receive it. */
function createFreshStory() {
  return {
    peakLead: createEmptyZeroMap(), // Biggest lead each player has held, in steps
    maxGap: createEmptyZeroMap(), // Furthest each player has been behind
    gapSinceLead: createEmptyZeroMap(), // The same, counted again each time they take the lead
    wasLast: {}, // Last place since they last led
    lostLead: {},
    lastHitAt: {}, // Roll count when each player was last captured
    risks: {}, // Per piece: how many times its owner left it in danger with a way out
    dryTurns: createEmptyZeroMap(), // Turns in a row without a move
    leadChangesAt: [],
    turn: { color: null, rolls: 0 },
    lastMomentAt: -99,
    momentAt: {},
  };
}

function createFreshDirector() {
  return {
    mode: 'build', // 'build' | 'peak' | 'cooldown'
    cooldownTurns: 0,
    turnsSinceEvent: 0,
    tension: 0,
    heat: 0, // Recent drama: rises with captures, homes and lead changes, fades every roll
    situations: [], // What the last event brought about
    story: createFreshStory(),
    sparksUsed: createEmptyZeroMap(),
    lastArc: null,
    openingProfile: null, // 'fast_break' | 'wild_clash' | 'sleeper'
    openingRollsLeft: 0,
  };
}

function createFreshTelemetry() {
  return {
    rollHistogram: createEmptyHistogram(),
    yardDrought: createEmptyZeroMap(),
    longestDrought: createEmptyZeroMap(),
    nemesis: createEmptyNemesis(),
    lastCapturer: { ruby: null, emerald: null, saffron: null, sapphire: null },
    leaderColor: null,
    leadChanges: 0,
    minRankWhilePlaying: { ruby: 1, emerald: 1, saffron: 1, sapphire: 1 },
    captureStreak: createEmptyZeroMap(),
    bountiesClaimed: createEmptyZeroMap(),
    mysteryHits: createEmptyZeroMap(),
    biggestHeartbreak: null,
    score: createEmptyZeroMap(),
    stakes: {
      hunterTargets: [],
      preyTokens: [],
      matchPointDice: [],
      homePointDice: [],
      escapeNeeded: false,
      clutchSix: false,
      level: 'normal',
    },
  };
}

function ensureSeatBotStyles(state) {
  for (const c of COLORS) {
    const seat = state.seats[c];
    if (seat && !BOT_STYLES.includes(seat.botStyle)) {
      seat.botStyle = DEFAULT_BOT_STYLE_BY_COLOR[c];
    }
  }
}

function ensureExtendedState(state) {
  if (!state.rules) state.rules = { ...DEFAULT_RULES };
  for (const [k, v] of Object.entries(DEFAULT_RULES)) {
    if (state.rules[k] === undefined) state.rules[k] = v;
  }
  if (!state.diceBags) state.diceBags = createFreshDiceBags();
  if (!state.charge) state.charge = createEmptyZeroMap();
  if (!state.director) state.director = createFreshDirector();
  if (typeof state.director.tension !== 'number') state.director.tension = 0;
  if (typeof state.director.heat !== 'number') state.director.heat = 0;
  if (!state.director.story) state.director.story = createFreshStory();
  if (!state.director.sparksUsed) state.director.sparksUsed = createEmptyZeroMap();
  if (state.director.lastArc === undefined) state.director.lastArc = null;
  if (state.director.openingProfile === undefined) state.director.openingProfile = null;
  if (typeof state.director.openingRollsLeft !== 'number') state.director.openingRollsLeft = 0;
  if (!state.telemetry) state.telemetry = createFreshTelemetry();
  if (!state.telemetry.bountiesClaimed) state.telemetry.bountiesClaimed = createEmptyZeroMap();
  if (!state.telemetry.mysteryHits) state.telemetry.mysteryHits = createEmptyZeroMap();
  if (!Array.isArray(state.mysteryTiles)) state.mysteryTiles = [];
  if (!state.tempShields) state.tempShields = createEmptyArrayMap();
  if (state.bountyTarget === undefined) state.bountyTarget = null;
  if (state.rushDoublePoints === undefined) state.rushDoublePoints = false;
  if (state.pendingChoice === undefined) state.pendingChoice = null;
  ensureSeatBotStyles(state);
}

export function isTokenShielded(state, color, tokenIndex) {
  const list = state?.tempShields?.[color];
  return Array.isArray(list) && list.includes(tokenIndex);
}

function pickMysterySquare(excluded, rng) {
  const rand = rng || Math.random;
  const candidates = [];
  for (let i = 0; i < 52; i += 1) {
    if (SAFE_TRACK_INDICES.has(i)) continue;
    if (excluded.has(i)) continue;
    candidates.push(i);
  }
  if (candidates.length === 0) return null;
  return candidates[Math.floor(rand() * candidates.length)];
}

function getOccupiedTrackGlobals(state) {
  const occ = new Set();
  const limit = getFormatTokenCount(state);
  for (const c of activeSeatColors(state)) {
    for (let i = 0; i < limit; i += 1) {
      const g = getGlobalTrackIndex(c, state.tokens[c][i]);
      if (g !== null) occ.add(g);
    }
  }
  return occ;
}

function spawnMysteryTiles(state, rng = null) {
  if (!state.rules?.mysteryTilesEnabled) return [];
  const rand = rng || Math.random;
  const excluded = getOccupiedTrackGlobals(state);
  const tiles = [];
  const active = activeSeatColors(state);
  const useOpeningSpot =
    state.rollCount === 0 &&
    state.rules?.diceMode === 'director' &&
    state.director?.openingProfile &&
    state.director.openingProfile !== 'sleeper' &&
    active.length > 0;
  if (useOpeningSpot) {
    const pickColor = active[Math.floor(rand() * active.length)];
    const startIdx = COLOR_META[pickColor].startIndex;
    const nearCandidates = [];
    for (let off = 2; off <= 7; off += 1) {
      const g = (startIdx + off) % 52;
      if (!SAFE_TRACK_INDICES.has(g) && !excluded.has(g)) nearCandidates.push(g);
    }
    if (nearCandidates.length > 0) {
      const firstG = nearCandidates[Math.floor(rand() * nearCandidates.length)];
      excluded.add(firstG);
      tiles.push({ globalIdx: firstG, ttl: 14 + Math.floor(rand() * 9) });
    }
  }
  while (tiles.length < 2) {
    let g = pickMysterySquare(excluded, rand);
    if (g === null) g = pickMysterySquare(new Set(tiles.map((t) => t.globalIdx)), rand);
    if (g === null) break;
    excluded.add(g);
    tiles.push({ globalIdx: g, ttl: 14 + Math.floor(rand() * 9) });
  }
  return tiles;
}

function tickMysteryTiles(state, rng = null) {
  if (!state.rules?.mysteryTilesEnabled) {
    state.mysteryTiles = [];
    return;
  }
  const rand = rng || Math.random;
  if (!Array.isArray(state.mysteryTiles) || state.mysteryTiles.length < 2) {
    state.mysteryTiles = spawnMysteryTiles(state, rand);
    return;
  }
  const occupied = getOccupiedTrackGlobals(state);
  for (let i = 0; i < state.mysteryTiles.length; i += 1) {
    state.mysteryTiles[i].ttl -= 1;
    if (state.mysteryTiles[i].ttl <= 0) {
      const excluded = new Set(occupied);
      state.mysteryTiles.forEach((t, idx) => {
        if (idx !== i) excluded.add(t.globalIdx);
      });
      let nextIdx = pickMysterySquare(excluded, rand);
      if (nextIdx === null) {
        const onlyTiles = new Set(state.mysteryTiles.filter((_, idx) => idx !== i).map((t) => t.globalIdx));
        nextIdx = pickMysterySquare(onlyTiles, rand);
      }
      if (nextIdx !== null) {
        state.mysteryTiles[i] = { globalIdx: nextIdx, ttl: 14 + Math.floor(rand() * 9) };
      } else {
        state.mysteryTiles[i].ttl = 14;
      }
    }
  }
}

export function computeBountyTarget(state) {
  if (!state || state.phase !== 'playing' || !state.rules?.bountyEnabled) return null;
  const active = activeSeatColors(state);
  const unfinished = active.filter((c) => !state.rankings?.includes(c));
  if (unfinished.length < 2) return null;
  const scored = unfinished
    .map((c) => ({
      color: c,
      prog: getPlayerProgress(state, c),
      fin: getFinishedTokenCount(state, c),
    }))
    .sort((a, b) => b.prog - a.prog);
  const leader = scored[0];
  const second = scored[1];
  const minOtherFin = Math.min(...scored.slice(1).map((e) => e.fin));
  const qualifies = leader.prog - second.prog >= 28 || (leader.fin >= 2 && minOtherFin === 0);
  if (!qualifies) return null;

  const limit = getFormatTokenCount(state);
  let bestIdx = -1;
  let bestPos = -1;
  let bestGlobal = -1;
  for (let i = 0; i < limit; i += 1) {
    const pos = state.tokens[leader.color][i];
    if (pos < 0 || pos >= HOME_COL_START) continue;
    const gIdx = getGlobalTrackIndex(leader.color, pos);
    if (gIdx === null || SAFE_TRACK_INDICES.has(gIdx)) continue;
    if (isTokenShielded(state, leader.color, i)) continue;
    if (state.rules?.blockadeEnabled) {
      let countAt = 0;
      for (let j = 0; j < limit; j += 1) {
        if (getGlobalTrackIndex(leader.color, state.tokens[leader.color][j]) === gIdx) countAt += 1;
      }
      if (countAt >= 2) continue;
    }
    if (pos > bestPos) {
      bestPos = pos;
      bestIdx = i;
      bestGlobal = gIdx;
    }
  }
  if (bestIdx === -1) return null;
  return { color: leader.color, tokenIndex: bestIdx, globalIdx: bestGlobal };
}

/**
 * Returns global track index (0..51) for a player's relative token position,
 * or null if the token is in the yard, home column, or finished.
 */
export function getGlobalTrackIndex(color, pos) {
  if (pos < 0 || pos >= HOME_COL_START) return null;
  return (COLOR_META[color].startIndex + pos) % 52;
}

/**
 * Returns [col, row] center coordinates (in 0..15 board grid space) for a token.
 * Note: yardCells and finishCluster already represent cell centers.
 * Track and homeColumn cells are integers whose centers are (col + 0.5, row + 0.5).
 */
export function getTokenGridCoords(color, tokenIndex, pos) {
  const meta = COLOR_META[color];
  if (pos < 0) {
    const [cx, cy] = meta.yardCells[tokenIndex];
    return [cx + 0.5, cy + 0.5];
  }
  if (pos >= FINISH_POS) {
    return meta.finishCluster[tokenIndex];
  }
  if (pos >= HOME_COL_START) {
    const [c, r] = meta.homeColumn[pos - HOME_COL_START];
    return [c + 0.5, r + 0.5];
  }
  const idx = getGlobalTrackIndex(color, pos);
  const [c, r] = MAIN_TRACK[idx];
  return [c + 0.5, r + 0.5];
}

/**
 * Builds the exact ordered path of grid coordinates between fromPos and toPos
 * so the UI can animate step-by-step hops.
 */
export function getMovePathCoords(color, tokenIndex, fromPos, toPos) {
  const steps = [];
  if (fromPos < 0 && toPos === 0) {
    steps.push(getTokenGridCoords(color, tokenIndex, 0));
    return steps;
  }
  if (fromPos >= 0 && toPos >= 0 && toPos < fromPos) {
    const startIdx = COLOR_META[color].startIndex;
    for (let p = fromPos + 1; p <= 51; p += 1) {
      const [c, r] = MAIN_TRACK[(startIdx + p) % 52];
      steps.push([c + 0.5, r + 0.5]);
    }
    for (let p = 0; p <= toPos; p += 1) {
      steps.push(getTokenGridCoords(color, tokenIndex, p));
    }
    return steps;
  }
  for (let p = fromPos + 1; p <= toPos; p += 1) {
    steps.push(getTokenGridCoords(color, tokenIndex, p));
  }
  return steps;
}

/**
 * Splits a completed move into the animations that show it: the dice move itself,
 * then any Mystery displacement. `direct` legs jump straight to the target square.
 */
export function getMoveLegs(move) {
  const captured = move.captured || [];
  const landPos = move.landPos ?? move.toPos;
  if (landPos === move.toPos) {
    return [{ fromPos: move.fromPos, toPos: move.toPos, direct: Boolean(move.greedSlip), captured }];
  }
  const extraCount = move.mystery?.extraCaptures?.length || 0;
  const split = captured.length - extraCount;
  return [
    { fromPos: move.fromPos, toPos: landPos, direct: false, captured: captured.slice(0, split) },
    { fromPos: landPos, toPos: move.toPos, direct: move.mystery?.kind !== 'turbo', captured: captured.slice(split) },
  ];
}

export function createLobbyState(ownerId = 'local-owner') {
  return {
    phase: 'lobby', // 'lobby' | 'playing' | 'finished'
    seq: 1,
    rules: { ...DEFAULT_RULES },
    seats: {
      ruby: { color: 'ruby', type: 'human', ownerId, label: '', botStyle: 'hunter' },
      emerald: { color: 'emerald', type: 'empty', ownerId: null, label: '', botStyle: 'hunter' },
      saffron: { color: 'saffron', type: 'bot', ownerId: null, label: 'Bot', botStyle: 'sprinter' },
      sapphire: { color: 'sapphire', type: 'empty', ownerId: null, label: '', botStyle: 'guardian' },
    },
    tokens: createFreshTokens(),
    turnOrder: [],
    currentColor: 'ruby',
    turnPhase: 'roll', // 'roll' | 'choose_die' | 'move'
    dice: null,
    pendingChoice: null,
    consecutiveSixes: 0,
    rankings: [],
    lastEvent: null,
    lastMove: null,
    rollCount: 0,
    capturesCount: createEmptyZeroMap(),
    charge: createEmptyZeroMap(),
    diceBags: createFreshDiceBags(),
    director: createFreshDirector(),
    telemetry: createFreshTelemetry(),
    mysteryTiles: [],
    tempShields: createEmptyArrayMap(),
    bountyTarget: null,
    rushDoublePoints: false,
  };
}

export function createFreshTokens(format = DEFAULT_RULES.matchFormat, sprintPieces = 2) {
  const mk = () => {
    if (format === 'open' || format === 'rush') return [0, -1, -1, -1];
    if (format === 'sprint') return [0, 1, 2, 3].map((i) => (i < sprintPieces ? -1 : FINISH_POS));
    return [-1, -1, -1, -1];
  };
  return {
    ruby: mk(),
    emerald: mk(),
    saffron: mk(),
    sapphire: mk(),
  };
}

export function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

export function activeSeatColors(state) {
  return COLORS.filter((c) => state.seats[c].type !== 'empty');
}

function getRankOrderByProgress(state) {
  const order = state.turnOrder.length ? state.turnOrder : activeSeatColors(state);
  const scored = order.map((c) => ({
    color: c,
    rankIdx: state.rankings.indexOf(c),
    prog: getPlayerProgress(state, c),
  }));
  scored.sort((a, b) => {
    if (a.rankIdx !== -1 || b.rankIdx !== -1) {
      if (a.rankIdx === -1) return 1;
      if (b.rankIdx === -1) return -1;
      return a.rankIdx - b.rankIdx;
    }
    return b.prog - a.prog;
  });
  return scored;
}

function updateLeaderAndRanks(state) {
  const ranked = getRankOrderByProgress(state);
  if (ranked.length === 0) return false;
  const prevLeader = state.telemetry.leaderColor;
  const prevEntry = ranked.find((e) => e.color === prevLeader);
  // Drawing level is not a lead change: the previous leader keeps the lead until passed.
  const top = prevEntry && prevEntry.prog >= ranked[0].prog ? prevEntry : ranked[0];
  let leadChanged = false;
  if (top.prog > 0) {
    if (prevLeader !== null && prevLeader !== top.color) {
      state.telemetry.leadChanges += 1;
      leadChanged = true;
    }
    state.telemetry.leaderColor = top.color;
  }
  if (state.rollCount >= state.turnOrder.length * 2 && top.prog > 0) {
    let currentRank = 1;
    ranked.forEach((entry, idx) => {
      if (idx > 0) {
        const prev = ranked[idx - 1];
        const tied = entry.rankIdx === -1 && prev.rankIdx === -1 && entry.prog === prev.prog;
        if (!tied) currentRank = idx + 1;
      }
      if (currentRank > (state.telemetry.minRankWhilePlaying[entry.color] || 1)) {
        state.telemetry.minRankWhilePlaying[entry.color] = currentRank;
      }
    });
  }
  return leadChanged;
}

export function startGame(state, rng = null) {
  const next = cloneState(state);
  ensureExtendedState(next);
  const active = activeSeatColors(next);
  if (active.length < 2) {
    return { state, error: 'At least 2 active seats are needed to start.' };
  }
  if (next.rules.teamMode) {
    const teamA = active.filter((c) => c === 'ruby' || c === 'saffron');
    const teamB = active.filter((c) => c === 'emerald' || c === 'sapphire');
    if (active.length !== 4 || teamA.length !== 2 || teamB.length !== 2) {
      return { state, error: 'Team 2v2 mode requires all 4 seats active (Red & Yellow vs Green & Blue).' };
    }
  }
  next.phase = 'playing';
  // Two players with two pieces each rarely meet, so a two-player Sprint gets a third.
  next.sprintPieces = getSprintPieceCount(active.length);
  next.roundStart = true;
  next.rushLastRound = false;
  next.tokens = createFreshTokens(next.rules.matchFormat, next.sprintPieces);
  next.turnOrder = active;
  next.currentColor = active[0];
  next.turnPhase = 'roll';
  next.dice = null;
  next.pendingChoice = null;
  next.consecutiveSixes = 0;
  next.rankings = [];
  next.lastMove = null;
  next.rollCount = 0;
  next.capturesCount = createEmptyZeroMap();
  next.charge = createEmptyZeroMap();
  if (next.rules.chargeEnabled) for (const c of active) next.charge[c] = START_CHARGE;
  next.diceBags = createFreshDiceBags(rng);
  next.director = createFreshDirector();
  if (next.rules?.diceMode === 'director') {
    const rand = rng || Math.random;
    const r = rand();
    if (r < 0.42) {
      next.director.openingProfile = 'fast_break';
      next.director.tension = 48;
      next.director.openingRollsLeft = active.length * 2;
    } else if (r < 0.75) {
      next.director.openingProfile = 'wild_clash';
      next.director.tension = 52;
      next.director.openingRollsLeft = active.length * 2;
    } else {
      next.director.openingProfile = 'sleeper';
      next.director.tension = 20;
      next.director.openingRollsLeft = active.length;
    }
  }
  next.telemetry = createFreshTelemetry();
  next.tempShields = createEmptyArrayMap();
  next.mysteryTiles = spawnMysteryTiles(next, rng);
  next.bountyTarget = null;
  next.rushDoublePoints = false;
  if (next.rules.matchFormat === 'open' || next.rules.matchFormat === 'rush') {
    for (const c of active) {
      next.telemetry.score[c] = 1;
    }
  }
  next.telemetry.stakes = getRollStakes(next, next.currentColor);
  next.lastEvent = {
    type: 'game_start',
    color: next.currentColor,
    message: `${COLOR_META[next.currentColor].name} goes first.`,
  };
  next.seq += 1;
  return { state: next, error: null };
}

export function resetToLobby(state) {
  const next = cloneState(state);
  ensureExtendedState(next);
  next.phase = 'lobby';
  delete next.strategy;
  delete next.strategyPrivate;
  delete next.myPick;
  delete next.myTarget;
  delete next.sprintPieces;
  next.rushLastRound = false;
  next.tokens = createFreshTokens(next.rules.matchFormat);
  next.turnOrder = [];
  next.currentColor = activeSeatColors(next)[0] || COLORS[0];
  next.turnPhase = 'roll';
  next.dice = null;
  next.pendingChoice = null;
  next.consecutiveSixes = 0;
  next.rankings = [];
  next.lastMove = null;
  next.rollCount = 0;
  next.capturesCount = createEmptyZeroMap();
  next.charge = createEmptyZeroMap();
  next.diceBags = createFreshDiceBags();
  next.director = createFreshDirector();
  next.telemetry = createFreshTelemetry();
  next.mysteryTiles = [];
  next.tempShields = createEmptyArrayMap();
  next.bountyTarget = null;
  next.rushDoublePoints = false;
  next.lastEvent = {
    type: 'lobby',
    color: null,
    message: 'Back in the lobby. Configure seats and start when ready.',
  };
  next.seq += 1;
  return next;
}

function getOpponentCountsAtGlobal(state, color, gIdx) {
  const hits = [];
  const countsByColor = {};
  const limit = getFormatTokenCount(state);
  for (const other of activeSeatColors(state)) {
    if (other === color || areTeammates(state, color, other)) continue;
    let c = 0;
    for (let i = 0; i < limit; i += 1) {
      const oPos = state.tokens[other][i];
      if (getGlobalTrackIndex(other, oPos) === gIdx) {
        hits.push({ color: other, tokenIndex: i });
        c += 1;
      }
    }
    if (c > 0) countsByColor[other] = c;
  }
  const hasBlockade = Boolean(state.rules?.blockadeEnabled) &&
    Object.values(countsByColor).some((cnt) => cnt >= 2);
  return { hits, hasBlockade };
}

export function getBlockadedSquares(state) {
  if (!state?.rules?.blockadeEnabled) return [];
  const map = new Map();
  const limit = getFormatTokenCount(state);
  for (const color of activeSeatColors(state)) {
    for (let i = 0; i < limit; i += 1) {
      const pos = state.tokens[color][i];
      const gIdx = getGlobalTrackIndex(color, pos);
      if (gIdx === null || SAFE_TRACK_INDICES.has(gIdx)) continue;
      const key = `${gIdx}:${color}`;
      const entry = map.get(key) || { globalIdx: gIdx, color, count: 0 };
      entry.count += 1;
      map.set(key, entry);
    }
  }
  return [...map.values()].filter((e) => e.count >= 2);
}

function isTargetBlockaded(state, color, targetPos) {
  if (!state.rules?.blockadeEnabled) return false;
  const gIdx = getGlobalTrackIndex(color, targetPos);
  if (gIdx === null || SAFE_TRACK_INDICES.has(gIdx)) return false;
  return getOpponentCountsAtGlobal(state, color, gIdx).hasBlockade;
}

export function isHomeUnlocked(state, color) {
  if (!state?.rules?.captureToHome) return true;
  return (state.capturesCount?.[color] || 0) > 0;
}

export function getLegalMoves(state, color, dice) {
  if (!dice || dice < 1 || dice > 6) return [];
  const list = [];
  const arr = state.tokens[color];
  const limit = getFormatTokenCount(state);
  const homeUnlocked = isHomeUnlocked(state, color);
  for (let i = 0; i < limit; i += 1) {
    const pos = arr[i];
    if (pos === FINISH_POS) continue;
    if (pos === -1) {
      if (dice === 6) {
        if (isTargetBlockaded(state, color, 0)) continue;
        list.push({ tokenIndex: i, fromPos: -1, toPos: 0, entersPlay: true, captures: getCaptureTargets(state, color, 0), finishes: false });
      }
      continue;
    }
    let target = pos + dice;
    if (target >= HOME_COL_START && !homeUnlocked) {
      if (target === HOME_COL_START) continue;
      target -= 52;
    }
    if (target > FINISH_POS) continue;
    if (isTargetBlockaded(state, color, target)) continue;
    list.push({
      tokenIndex: i,
      fromPos: pos,
      toPos: target,
      entersPlay: false,
      captures: getCaptureTargets(state, color, target),
      finishes: target === FINISH_POS,
    });
  }
  return list;
}

function getCaptureTargets(state, color, targetPos) {
  const gIdx = getGlobalTrackIndex(color, targetPos);
  if (gIdx === null || SAFE_TRACK_INDICES.has(gIdx)) return [];
  const { hits, hasBlockade } = getOpponentCountsAtGlobal(state, color, gIdx);
  if (hasBlockade) return [];
  return hits.filter((h) => !isTokenShielded(state, h.color, h.tokenIndex));
}

function allActiveTokensInYard(state, color) {
  const limit = getFormatTokenCount(state);
  let hasActiveUnfinished = false;
  for (let i = 0; i < limit; i += 1) {
    const pos = state.tokens[color][i];
    if (pos === FINISH_POS) continue;
    hasActiveUnfinished = true;
    if (pos >= 0) return false;
  }
  return hasActiveUnfinished;
}

function canOpponentReachStep(state, other, oPos, dist) {
  if (oPos < 0 || oPos >= HOME_COL_START) return false;
  const target = oPos + dist;
  if (target < HOME_COL_START) return true;
  return Boolean(state.rules?.captureToHome) && !isHomeUnlocked(state, other) && target !== HOME_COL_START;
}

/**
 * Pure pre-roll stakes scanner so every player (and voice room) sees live
 * capture opportunities, revenge setups, threats, and match-point rolls.
 */
export function getRollStakes(state, color = state.currentColor) {
  const empty = {
    hunterTargets: [],
    preyTokens: [],
    matchPointDice: [],
    homePointDice: [],
    escapeNeeded: false,
    clutchSix: false,
    level: 'normal',
  };
  if (!state || state.phase !== 'playing' || !color || !state.seats?.[color]) return empty;
  if (state.seats[color].type === 'empty') return empty;

  const limit = getFormatTokenCount(state);
  const finishedBefore = getFinishedTokenCount(state, color);
  const lastCap = state.telemetry?.lastCapturer?.[color] || null;
  const hunterTargets = [];
  const matchPointDice = new Set();
  const homePointDice = new Set();
  const seenTargets = new Set();

  const sixForfeits = Boolean(state.rules?.tripleSixForfeit) && (state.consecutiveSixes || 0) >= 2;
  for (let d = 1; d <= 6; d += 1) {
    if (d === 6 && sixForfeits) continue;
    const legal = getLegalMoves(state, color, d);
    for (const move of legal) {
      if (move.finishes) {
        homePointDice.add(d);
        if (finishedBefore + 1 >= limit) {
          matchPointDice.add(d);
        }
      }
      if (move.captures.length > 0) {
        for (const hit of move.captures) {
          const targetPos = state.tokens[hit.color][hit.tokenIndex];
          const targetGlobalIdx = getGlobalTrackIndex(hit.color, targetPos);
          const key = `${d}:${hit.color}:${hit.tokenIndex}`;
          if (!seenTargets.has(key)) {
            seenTargets.add(key);
            hunterTargets.push({
              die: d,
              tokenIndex: move.tokenIndex,
              targetColor: hit.color,
              targetTokenIndex: hit.tokenIndex,
              targetGlobalIdx,
              targetPos,
              isRevenge: lastCap === hit.color,
            });
          }
        }
      }
    }
  }

  const preyTokens = [];
  const myStackCounts = new Map();
  if (state.rules?.blockadeEnabled) {
    for (let i = 0; i < limit; i += 1) {
      const p = state.tokens[color][i];
      if (p >= 0 && p < HOME_COL_START) {
        const g = getGlobalTrackIndex(color, p);
        myStackCounts.set(g, (myStackCounts.get(g) || 0) + 1);
      }
    }
  }
  for (let i = 0; i < limit; i += 1) {
    const pos = state.tokens[color][i];
    if (pos < 0 || pos >= HOME_COL_START) continue;
    if (isTokenShielded(state, color, i)) continue;
    const gIdx = getGlobalTrackIndex(color, pos);
    if (gIdx === null || SAFE_TRACK_INDICES.has(gIdx)) continue;
    if (state.rules?.blockadeEnabled && (myStackCounts.get(gIdx) || 0) >= 2) continue;
    let threatCount = 0;
    let nearestDie = 7;
    for (const other of activeSeatColors(state)) {
      if (other === color || areTeammates(state, color, other) || state.rankings?.includes(other)) continue;
      for (let j = 0; j < limit; j += 1) {
        const oPos = state.tokens[other][j];
        if (oPos < 0 || oPos >= HOME_COL_START) continue;
        const oIdx = getGlobalTrackIndex(other, oPos);
        const dist = (gIdx - oIdx + 52) % 52;
        if (dist >= 1 && dist <= 6 && canOpponentReachStep(state, other, oPos, dist)) {
          threatCount += 1;
          if (dist < nearestDie) nearestDie = dist;
        }
      }
    }
    if (threatCount > 0) {
      preyTokens.push({ tokenIndex: i, globalIdx: gIdx, threatCount, nearestDie });
    }
  }

  const escapeNeeded = allActiveTokensInYard(state, color);
  const clutchSix = Boolean(state.rules?.tripleSixForfeit) && state.consecutiveSixes >= 2;
  const drought = state.telemetry?.yardDrought?.[color] || 0;
  const mpArr = [...matchPointDice].sort((a, b) => a - b);
  const hpArr = [...homePointDice].sort((a, b) => a - b);

  let level = 'normal';
  if (mpArr.length > 0 || clutchSix || hunterTargets.some((t) => t.isRevenge)) {
    level = 'clutch';
  } else if (hunterTargets.length > 0 || hpArr.length > 0 || (escapeNeeded && drought >= 3)) {
    level = 'high';
  }

  return {
    hunterTargets,
    preyTokens,
    matchPointDice: mpArr,
    homePointDice: hpArr,
    escapeNeeded,
    clutchSix,
    level,
  };
}

export function isPlayerFinished(state, color) {
  const limit = getFormatTokenCount(state);
  for (let i = 0; i < limit; i += 1) {
    if (state.tokens[color][i] !== FINISH_POS) return false;
  }
  return true;
}

function nextActiveColor(state, afterColor) {
  const order = state.turnOrder.length ? state.turnOrder : activeSeatColors(state);
  const start = order.indexOf(afterColor);
  for (let offset = 1; offset <= order.length; offset += 1) {
    const candidate = order[(start + offset) % order.length];
    if (!state.rankings.includes(candidate)) return candidate;
  }
  return afterColor;
}

function advanceTurn(next, color) {
  next.dice = null;
  next.pendingChoice = null;
  next.consecutiveSixes = 0;
  next.telemetry.captureStreak[color] = 0;
  next.turnPhase = 'roll';
  next.currentColor = nextActiveColor(next, color);
  // True until the first roll of a round, when every player has had the same number of turns.
  next.roundStart = next.turnOrder.indexOf(next.currentColor) <= next.turnOrder.indexOf(color);
  // A Mystery Shield lasts until its owner's next turn starts, including their own bonus rolls.
  next.tempShields[next.currentColor] = [];
}

function pickWeightedFace(weights, rng) {
  const rand = rng || Math.random;
  let total = 0;
  for (let i = 0; i < 6; i += 1) total += Math.max(0, weights[i]);
  let r = rand() * total;
  for (let i = 0; i < 6; i += 1) {
    r -= Math.max(0, weights[i]);
    if (r <= 0) return i + 1;
  }
  return 6;
}

/**
 * The next six numbers for a player. After the first two sets, every BIG_SET_EVERY-th one swaps
 * a 1 or a 2 for an extra 5 or 6. Everyone gets the same sets in the same order.
 */
function nextSet(state, color) {
  const isLively = state.rules?.diceMode === 'lively';
  const rolled = state.telemetry.rollHistogram[color].reduce((sum, n) => sum + n, 0);
  const index = Math.floor((rolled + state.diceBags[color].length) / 6) - 2;
  if (!isLively || index < 0 || index % BIG_SET_EVERY !== 0) return [1, 2, 3, 4, 5, 6];
  return (index / BIG_SET_EVERY) % 2 === 0 ? [1, 3, 4, 5, 6, 6] : [2, 3, 4, 5, 5, 6];
}

function refillBag(next, color, rand) {
  if (!next.diceBags) next.diceBags = createFreshDiceBags(rand);
  if (!Array.isArray(next.diceBags[color]) || next.diceBags[color].length === 0) {
    next.diceBags[color] = shuffleInPlace([1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6], rand);
  } else if (next.diceBags[color].length <= 3) {
    next.diceBags[color].push(...nextSet(next, color));
    shuffleInPlace(next.diceBags[color], rand);
  }
  return next.diceBags[color];
}

function drawFromSmoothBag(next, color, rand) {
  return refillBag(next, color, rand).pop();
}

/**
 * How strongly lively dice lean toward each kind of roll (1 = plain chance).
 * Tuned with tests/tools/balance-sim.mjs. Captures get no lean of their own: that made
 * matches longer and felt like the dice were hunting someone.
 */
const LIVELY = {
  wasted: 0.4,
  // Thrill: scaled by how much excitement the match needs right now
  catchLeader: 0,
  revenge: 0,
  escape: 0.4,
  doubleSix: 2.2,
  // Progress
  leaveYard: 0.5,
  reachHome: 1,
  safeJump: 0.65,
  homeEntry: 0.8,
  bigJump: 0.55,
  // Getting going: the second and third piece early on, and a smaller lean for players with one piece out or none
  opening: 4,
  backIn: 0.8,
  // Rescue and mercy, only while a rival is close to winning
  rescueSix: 5,
  firstHome: 3,
  spareBehind: 0.25,
  min: 0.2,
  max: 6,
};

/** Share of the race the closest player still needs when the match counts as late. */
const LATE_SHARE = 0.35;
/** The same, for when the dice start helping players who are being left behind. */
const RESCUE_SHARE = 0.5;
const HEAT_FADE = 0.85;
/** Turns each over which the opening lean fades to nothing. */
const OPENING_TURNS = 12;
/** How often a player's set of six holds an extra big number, after the opening. */
const BIG_SET_EVERY = 2;
/** How many mistakes against one piece make catching it worth a mention. */
const OVERSTAYED = 2;
/** A catch from at least this many squares away counts as a long one. */
const LONG_STRIKE = 5;

function getLeaderColor(state) {
  const ranked = getRankOrderByProgress(state).filter((e) => e.rankIdx === -1);
  if (state.rules?.matchFormat !== 'rush') return ranked[0]?.color;
  const score = (e) => state.telemetry?.score?.[e.color] || 0;
  return ranked.reduce((best, e) => (!best || score(e) > score(best) ? e : best), null)?.color;
}

/**
 * Reads the match for the player about to roll: only public facts plus how eventful the
 * last few rolls were. It works the same way for every seat, bots included.
 */
function readMatch(state, color) {
  const limit = getFormatTokenCount(state);
  const full = limit * (FINISH_POS + 1);
  const left = (c) => full - getPlayerProgress(state, c);
  const running = state.turnOrder.filter((c) => !state.rankings.includes(c));
  const rivals = state.turnOrder.filter((c) => c !== color && !areTeammates(state, color, c));
  const leader = getLeaderColor(state);
  const closestRival = rivals.length > 0 ? Math.min(...rivals.map(left)) : full;
  const stage = running.length > 0 ? 1 - Math.min(...running.map(left)) / full : 1;
  const target = 0.6 + 1.3 * (state.rushDoublePoints ? 1 : stage);
  return {
    leader,
    leading: color === leader,
    gap: leader ? Math.max(0, left(color) - left(leader)) : 0,
    late: closestRival <= full * RESCUE_SHARE,
    opening: Math.max(0, 1 - state.rollCount / (state.turnOrder.length * OPENING_TURNS)),
    // Above 1 when play is quieter than this stage deserves, 0 (plain dice) after several shocks.
    push: Math.max(0, Math.min(1.8, target - (state.director.heat || 0))),
    isFarBehind: (c) => getFinishedTokenCount(state, c) === 0 && left(c) - Math.min(...running.map(left)) >= full * 0.15,
  };
}

const getRisk = (state, { color, tokenIndex }) => state.director.story.risks?.[color]?.[tokenIndex] || 0;

/**
 * Counts a mistake against each piece its owner left in danger when this roll could have taken it
 * out of reach. Capturing, going home or moving another endangered piece is never a mistake.
 * Only the capture message uses this; the dice do not.
 */
function noteRisks(before, next, event) {
  const { color, tokenIndex, capturedFrom, finishedToken } = next.lastMove;
  const risks = { ...next.director.story.risks };
  const set = (c, i, value) => { risks[c] = [0, 1, 2, 3].map((n) => (n === i ? value : risks[c]?.[n] || 0)); };
  event.overstayed = capturedFrom.some((hit) => getRisk(next, hit) >= OVERSTAYED);
  for (const hit of capturedFrom) set(hit.color, hit.tokenIndex, 0);
  set(color, tokenIndex, 0);

  const inDanger = getRollStakes(before, color).preyTokens.map((t) => t.tokenIndex);
  if (capturedFrom.length === 0 && !finishedToken && !inDanger.includes(tokenIndex)) {
    for (const move of getLegalMoves(before, color, before.dice)) {
      if (!inDanger.includes(move.tokenIndex)) continue;
      const tokens = { ...before.tokens, [color]: before.tokens[color].map((p, i) => (i === move.tokenIndex ? move.toPos : p)) };
      const isOut = !getRollStakes({ ...before, tokens }, color).preyTokens.some((t) => t.tokenIndex === move.tokenIndex);
      if (isOut) set(color, move.tokenIndex, getRisk(next, { color, tokenIndex: move.tokenIndex }) + 1);
    }
  }
  next.director.story.risks = risks;
}

function piecesOnTrack(state, color) {
  return state.tokens[color].slice(0, getFormatTokenCount(state)).filter((p) => p >= 0 && p < FINISH_POS).length;
}

/**
 * Draws from the player's own set, so every player is still dealt the same mix of numbers.
 * Only the order leans, and it adapts to the match. No number is ever forced or ruled out.
 */
function drawLively(next, color, rand) {
  const bag = refillBag(next, color, rand);
  const match = readMatch(next, color);
  const { leader, leading } = match;
  const inYard = allActiveTokensInYard(next, color);
  const needsRescue = match.late && !leading;
  const noneHome = getFinishedTokenCount(next, color) === 0;
  const onTrack = piecesOnTrack(next, color);
  const lastCapturer = next.telemetry.lastCapturer[color];
  const isChasing = !leading && leader && !areTeammates(next, color, leader);
  const inDanger = new Set(leading ? [] : getRollStakes(next, color).preyTokens.map((t) => t.tokenIndex));
  // Independent per-roll gates keep exciting moments unpredictable.
  const doubleSixSpark = next.consecutiveSixes === 1 && rand() < 0.65;
  const jumpSpark = !leading && rand() < 0.5;

  const weights = [1, 2, 3, 4, 5, 6].map((face) => {
    if (face === 6 && next.consecutiveSixes >= 2) return next.rules?.tripleSixForfeit ? LIVELY.wasted : 1;
    const moves = getLegalMoves(next, color, face);
    if (moves.length === 0) return LIVELY.wasted;
    const victims = moves.flatMap((m) => m.captures).map((hit) => hit.color);
    const squares = moves.map((m) => getGlobalTrackIndex(color, m.toPos));

    let thrill = 0;
    if (isChasing && victims.includes(leader)) thrill += LIVELY.catchLeader;
    if (!leading && victims.includes(lastCapturer)) thrill += LIVELY.revenge;
    if (moves.some((m) => inDanger.has(m.tokenIndex) && isSafePos(color, m.toPos))) thrill += LIVELY.escape;
    if (face === 6 && doubleSixSpark) thrill += LIVELY.doubleSix;

    let weight = 1 + thrill * match.push;
    if (inYard) weight += LIVELY.leaveYard;
    if (moves.some((m) => m.entersPlay)) {
      // Trapped players get only the smaller lean: their other numbers are already rarer, so more would feel scripted.
      const isOpening = onTrack === 1 || onTrack === 2;
      weight += Math.max(isOpening ? LIVELY.opening * match.opening : 0, onTrack <= 1 ? LIVELY.backIn : 0);
    }
    // Whoever is ahead brings the last pieces home on plain dice, which keeps the finish open.
    if (moves.some((m) => m.finishes) && !(leading && match.late)) weight += LIVELY.reachHome;
    if (jumpSpark) {
      if (squares.some((g) => STAR_TRACK_INDICES.has(g))) weight += LIVELY.safeJump;
      if (moves.some((m) => m.fromPos < HOME_COL_START && m.toPos >= HOME_COL_START)) weight += LIVELY.homeEntry;
      if (match.gap >= 20 && face >= 5) weight += LIVELY.bigJump;
    }
    // Never turned down by a calm spell: nobody should be stranded while others finish.
    if (needsRescue && moves.some((m) => m.entersPlay)) weight += LIVELY.rescueSix;
    if (needsRescue && noneHome && moves.some((m) => m.toPos >= HOME_COL_START)) weight += LIVELY.firstHome;
    if (match.late && victims.length > 0 && victims.every((c) => c !== leader && match.isFarBehind(c))) {
      weight *= LIVELY.spareBehind;
    }
    return Math.max(LIVELY.min, Math.min(LIVELY.max, weight));
  });
  let roll = rand() * bag.reduce((sum, face) => sum + weights[face - 1], 0);
  let idx = 0;
  while (idx < bag.length - 1) {
    roll -= weights[bag[idx] - 1];
    if (roll < 0) break;
    idx += 1;
  }
  return bag.splice(idx, 1)[0];
}


function consumeFaceFromBag(next, color, face, rand) {
  refillBag(next, color, rand);
  const idx = next.diceBags[color].indexOf(face);
  if (idx !== -1) {
    next.diceBags[color].splice(idx, 1);
  }
  return face;
}

function drawDieValue(next, color, rng = null) {
  const rand = rng || Math.random;
  const mode = next.rules?.diceMode || DEFAULT_RULES.diceMode;

  if (mode === 'fair') {
    return Math.floor(rand() * 6) + 1;
  }

  if (mode === 'lively') return drawLively(next, color, rand);

  if (mode === 'bag') {
    return drawFromSmoothBag(next, color, rand);
  }

  // 'director' (Rebuilt Story-Arc Party Director on top of Smooth Bag)
  const dir = next.director;
  const preStakes = getRollStakes(next, color);
  const drought = next.telemetry.yardDrought[color] || 0;

  // Hard escape safety valve: never leave a trapped player stuck past 8 rolls.
  if (preStakes.escapeNeeded && drought >= 8) {
    dir.lastArc = 'escape_valve';
    dir.tension = Math.max(0, (dir.tension || 0) - 30);
    return consumeFaceFromBag(next, color, 6, rand);
  }

  // Secret per-match opening momentum so early turns feel unexpectedly alive (only in Party Director).
  if ((dir.openingRollsLeft || 0) > 0 && dir.cooldownTurns <= 0) {
    dir.openingRollsLeft -= 1;
    if (dir.openingProfile === 'fast_break') {
      if (preStakes.escapeNeeded && next.consecutiveSixes < 2) {
        if (rand() < 0.38) {
          dir.lastArc = 'opening_break';
          return consumeFaceFromBag(next, color, 6, rand);
        }
        return drawFromSmoothBag(next, color, rand);
      }
      if (!preStakes.escapeNeeded) {
        dir.lastArc = 'opening_break';
        const weights = [0.85, 0.9, 1.0, 1.25, 1.35, next.consecutiveSixes < 2 ? 1.4 : 0.85];
        return consumeFaceFromBag(next, color, pickWeightedFace(weights, rand), rand);
      }
      return drawFromSmoothBag(next, color, rand);
    }
    if (dir.openingProfile === 'wild_clash') {
      if (preStakes.hunterTargets.length > 0) {
        dir.lastArc = 'opening_clash';
        const weights = [1, 1, 1, 1, 1, 1];
        for (const t of preStakes.hunterTargets) weights[t.die - 1] += 0.85;
        return consumeFaceFromBag(next, color, pickWeightedFace(weights, rand), rand);
      }
      if (preStakes.escapeNeeded && next.consecutiveSixes < 2 && rand() < 0.30) {
        dir.lastArc = 'opening_clash';
        return consumeFaceFromBag(next, color, 6, rand);
      }
      return drawFromSmoothBag(next, color, rand);
    }
    // 'sleeper' fake-out: plays completely calm early so players never predict the start.
    return drawFromSmoothBag(next, color, rand);
  }

  if (dir.cooldownTurns > 0) {
    dir.mode = 'cooldown';
    dir.cooldownTurns -= 1;
    dir.lastArc = null;
    return drawFromSmoothBag(next, color, rand);
  }

  if (preStakes.escapeNeeded && drought >= 4) {
    const chance = Math.min(0.55, 0.22 + (drought - 4) * 0.11);
    if (rand() < chance) {
      dir.lastArc = 'escape_spark';
      return consumeFaceFromBag(next, color, 6, rand);
    }
  }

  const ranked = getRankOrderByProgress(next).filter((e) => e.rankIdx === -1);
  const leaderProg = ranked.length > 0 ? ranked[0].prog : 0;
  const myProg = getPlayerProgress(next, color);
  const trailingGap = leaderProg - myProg;

  const tension = dir.tension || 0;
  if (tension < 68 && dir.turnsSinceEvent < 8) {
    dir.mode = 'build';
    dir.lastArc = null;
    return drawFromSmoothBag(next, color, rand);
  }

  // Probabilistic story arc so surprises happen sometimes — never predictable rubber-banding.
  const rollArc = rand();
  if (rollArc < 0.35) {
    // Fake-out: pure bag draw keeps outcomes honest & surprising.
    dir.mode = 'build';
    dir.lastArc = 'quiet';
    dir.tension = Math.max(0, tension - 28);
    return drawFromSmoothBag(next, color, rand);
  }

  dir.mode = 'peak';
  const weights = [1, 1, 1, 1, 1, 1];
  const activeLen = Math.max(2, next.turnOrder.length || 2);
  if (rollArc < 0.65 && trailingGap >= 24 && (dir.sparksUsed?.[color] || 0) < 2) {
    dir.lastArc = 'comeback_spark';
    dir.sparksUsed[color] = (dir.sparksUsed[color] || 0) + 1;
    dir.tension = Math.max(0, tension - 55);
    dir.cooldownTurns = activeLen;
    weights[3] += 0.25;
    weights[4] += 0.35;
    if (next.consecutiveSixes < 2) weights[5] += 0.7;
    for (const t of preStakes.hunterTargets) weights[t.die - 1] += 0.55;
    for (const d of preStakes.homePointDice) weights[d - 1] += 0.45;
  } else if (rollArc < 0.88 && preStakes.hunterTargets.length > 0) {
    dir.lastArc = 'hunter_window';
    dir.tension = Math.max(0, tension - 45);
    dir.cooldownTurns = activeLen;
    for (const t of preStakes.hunterTargets) {
      weights[t.die - 1] += t.isRevenge ? 0.85 : 0.68;
    }
  } else {
    dir.lastArc = 'high_voltage';
    dir.tension = Math.max(0, tension - 40);
    dir.cooldownTurns = Math.max(2, activeLen - 1);
    weights[0] *= 0.85;
    weights[1] *= 0.85;
    weights[2] *= 0.9;
    weights[3] += 0.25;
    weights[4] += 0.35;
    if (next.consecutiveSixes < 2) weights[5] += 0.4;
  }

  return consumeFaceFromBag(next, color, pickWeightedFace(weights, rand), rand);
}

function detectNearMiss(preStakes, rolledValue) {
  if (!preStakes) return null;
  if (preStakes.matchPointDice.length > 0 && !preStakes.matchPointDice.includes(rolledValue)) {
    const close = preStakes.matchPointDice.find((d) => Math.abs(d - rolledValue) === 1);
    if (close !== undefined) {
      return { kind: 'match_point', needed: close, rolled: rolledValue };
    }
  }
  if (preStakes.hunterTargets.length > 0 && !preStakes.hunterTargets.some((t) => t.die === rolledValue)) {
    const close = preStakes.hunterTargets.find((t) => Math.abs(t.die - rolledValue) === 1);
    if (close) {
      return { kind: 'capture', needed: close.die, targetColor: close.targetColor, rolled: rolledValue };
    }
  }
  return null;
}

/** One player's public position, measured the way the situations below need it. */
function readPlayers(state) {
  const limit = getFormatTokenCount(state);
  const full = limit * (FINISH_POS + 1);
  const players = state.turnOrder.map((color) => {
    const tokens = state.tokens[color].slice(0, limit);
    const progress = getPlayerProgress(state, color);
    return {
      color,
      tokens,
      progress,
      left: full - progress,
      home: tokens.filter((p) => p === FINISH_POS).length,
      yard: tokens.filter((p) => p < 0).length,
      onTrack: tokens.some((p) => p >= 0 && p < FINISH_POS),
    };
  });
  const order = [...players].sort((a, b) => b.progress - a.progress);
  let stakes = {};
  return {
    state,
    limit,
    full,
    order,
    leader: order[0],
    of: (color) => players.find((p) => p.color === color),
    rank: (color) => order.findIndex((p) => p.color === color),
    rivalsOf: (color) => order.filter((p) => p.color !== color && !areTeammates(state, color, p.color)),
    prey: (color) => (stakes[color] ||= getRollStakes(state, color)).preyTokens,
    targets: (color) => (stakes[color] ||= getRollStakes(state, color)).hunterTargets,
    winDice: (color) => (stakes[color] ||= getRollStakes(state, color)).matchPointDice,
    homeDice: (color) => (stakes[color] ||= getRollStakes(state, color)).homePointDice,
    late: (color) => order.some((p) => p.color !== color && !areTeammates(state, color, p.color)
      && p.left <= full * LATE_SHARE),
  };
}

const isSafePos = (color, pos) => pos >= HOME_COL_START || SAFE_TRACK_INDICES.has(getGlobalTrackIndex(color, pos));
/** True when `test` holds now and did not before this event. */
const becomes = (x, test) => test(x.now) && !test(x.was);
/** Closest exposed rival piece ahead of `color`'s token, in steps (Infinity when none). */
function stepsToPrey(view, color, pos) {
  return nearestPrey(view, color, pos).dist;
}

function nearestPrey(view, color, pos) {
  if (pos < 0 || pos >= HOME_COL_START) return { dist: Infinity, color: null };
  const from = getGlobalTrackIndex(color, pos);
  let best = { dist: Infinity, color: null };
  for (const rival of view.rivalsOf(color)) {
    for (const p of rival.tokens) {
      if (p < 0 || isSafePos(rival.color, p)) continue;
      const dist = (getGlobalTrackIndex(rival.color, p) - from + 52) % 52;
      if (dist >= 1 && pos + dist < HOME_COL_START && dist < best.dist) best = { dist, color: rival.color };
    }
  }
  return best;
}
const stepsToStar = (color, pos) => (pos < 0 || pos >= HOME_COL_START ? null
  : [1, 2, 3, 4, 5, 6].map((d) => (getGlobalTrackIndex(color, pos) + d) % 52).find((g) => STAR_TRACK_INDICES.has(g)) ?? null);

/**
 * Every match situation the game recognises. Each test reads `x`:
 * `was`/`now` (board before and after), `me`, `ev`, `move` (null on a roll), `victims`, `legal`, `story`.
 * They describe the match only. Dice odds come from readMatch, never from this table.
 */
const SITUATIONS = [
  // Start
  ['nobody_out', 'start', (x) => x.ev.type === 'no_moves' && x.now.order.every((p) => p.progress === 0)],
  ['first_out', 'start', (x) => x.ev.type === 'enter' && x.was.order.every((p) => p.progress === 0)],
  ['all_out_fast', 'start', (x) => x.ev.type === 'enter' && x.rolls <= x.count * 6
    && becomes(x, (v) => v.order.every((p) => p.progress > 0))],
  ['one_stuck', 'start', (x) => x.ev.type === 'no_moves' && x.story.dryTurns[x.me] >= 2
    && x.now.of(x.me).progress === 0 && x.now.rivalsOf(x.me).every((p) => p.progress > 0)],
  ['first_capture', 'start', (x) => x.victims.length > 0 && COLORS.every((c) => !x.was.state.capturesCount[c])],
  // Race
  ['neck_and_neck', 'race', (x) => Boolean(x.move) && becomes(x, (v) => {
    const [a, b] = v.order;
    return b.progress >= v.full * 0.5 && a.progress - b.progress <= 8 && b.left > 0 && !areTeammates(v.state, a.color, b.color);
  })],
  ['close_pack', 'race', (x) => Boolean(x.move) && becomes(x, (v) => v.order.length >= 3
    && v.order[2].progress >= v.full * 0.25 && v.order[0].progress - v.order[2].progress <= 20)],
  ['star_race', 'race', (x) => {
    if (!x.move) return false;
    const star = stepsToStar(x.me, x.move.toPos);
    return star !== null && stepsToStar(x.me, x.move.fromPos) !== star
      && x.now.rivalsOf(x.me).some((r) => r.tokens.some((p) => stepsToStar(r.color, p) === star));
  }],
  ['lane_race', 'race', (x) => {
    const near = (p) => p >= HOME_COL_START - 6 && p < HOME_COL_START;
    return Boolean(x.move) && near(x.move.toPos) && !near(x.move.fromPos)
      && x.now.rivalsOf(x.me).some((r) => r.tokens.some(near));
  }],
  ['last_piece_duel', 'race', (x) => becomes(x, (v) => {
    const ready = v.order.filter((p) => p.home === v.limit - 1);
    return ready.length >= 2 && !areTeammates(v.state, ready[0].color, ready[1].color);
  })],
  ['lead_swings', 'race', (x) => Boolean(x.ev.leadChanged)
    && x.story.leadChangesAt.filter((at) => x.rolls - at <= x.count * 6).length >= 2],
  // Chase and attack
  ['hunter_behind', 'chase', (x) => Boolean(x.move) && stepsToPrey(x.now, x.me, x.move.toPos) <= 6
    && stepsToPrey(x.was, x.me, x.move.fromPos) > 6],
  ['closing_in', 'chase', (x) => {
    if (!x.move) return false;
    const dist = stepsToPrey(x.now, x.me, x.move.toPos);
    return dist > 6 && dist <= 12 && stepsToPrey(x.was, x.me, x.move.fromPos) > 12;
  }],
  ['two_hunters', 'chase', (x) => Boolean(x.move)
    && becomes(x, (v) => v.order.some((p) => v.prey(p.color).some((t) => t.threatCount >= 2)))],
  ['hunter_hunted', 'chase', (x) => x.victims.length > 0
    && x.now.prey(x.me).some((t) => t.tokenIndex === x.move.tokenIndex)],
  ['leader_in_reach', 'chase', (x) => x.legal.some((m) => m.captures.some((h) => h.color === x.now.leader.color))],
  ['revenge_chance', 'chase', (x) => x.legal.some((m) => m.captures
    .some((h) => h.color === x.now.state.telemetry.lastCapturer[x.me]))],
  ['capture_streak', 'chase', (x) => x.victims.length > 0 && x.ev.captureStreak >= 2],
  ['capture_or_home', 'chase', (x) => x.legal.some((m) => m.captures.length > 0) && x.legal.some((m) => m.finishes)],
  // Danger and escape
  ['one_from_safety', 'danger', (x) => x.upNext && x.now.prey(x.upNext).some((t) => {
    const pos = x.now.of(x.upNext).tokens[t.tokenIndex];
    return [1, 2, 3, 4, 5, 6].some((d) => isSafePos(x.upNext, pos + d));
  })],
  ['narrow_escape', 'danger', (x) => Boolean(x.move) && isSafePos(x.me, x.move.toPos)
    && x.was.prey(x.me).some((t) => t.tokenIndex === x.move.tokenIndex)],
  ['two_in_danger', 'danger', (x) => x.upNext && x.now.prey(x.upNext).length >= 2],
  ['star_siege', 'danger', (x) => x.upNext && x.now.of(x.upNext).tokens.some((p) => {
    if (p < 0 || p >= HOME_COL_START || !isSafePos(x.upNext, p)) return false;
    const g = getGlobalTrackIndex(x.upNext, p);
    return x.now.rivalsOf(x.upNext).some((r) => r.tokens.some((q) => {
      const gap = q >= 0 && q < HOME_COL_START ? (g - getGlobalTrackIndex(r.color, q) + 52) % 52 : 0;
      return gap >= 1 && gap <= 6;
    }));
  })],
  ['forced_out', 'danger', (x) => Boolean(x.move) && x.move.fromPos >= 0 && isSafePos(x.me, x.move.fromPos)
    && x.now.prey(x.me).some((t) => t.tokenIndex === x.move.tokenIndex)
    && getLegalMoves(x.was.state, x.me, x.move.dice).length === 1],
  ['caught_short', 'danger', (x) => x.victims.some((v) => isSafePos(v.color, v.fromPos + 1))],
  // Rise and fall
  ['dominating', 'swing', (x) => Boolean(x.move) && becomes(x, (v) => {
    const rival = v.rivalsOf(v.leader.color)[0];
    return Boolean(rival) && v.leader.progress - rival.progress >= v.full * 0.25;
  })],
  ['leader_caught', 'swing', (x) => x.rolls >= x.count * 5 && x.victims.some((v) => v.color === x.was.leader.color)],
  ['collapse', 'swing', (x) => x.victims.some((v) => {
    const gap = (view) => view.leader.progress - view.of(v.color).progress;
    return x.story.peakLead[v.color] >= x.now.full * 0.12 && x.story.lastHitAt[v.color] !== undefined
      && gap(x.now) >= x.now.full * 0.1 && gap(x.was) < x.now.full * 0.1;
  })],
  ['rises_again', 'swing', (x) => Boolean(x.ev.leadChanged) && x.now.leader.color === x.me
    && Boolean(x.story.lostLead[x.me]) && x.story.gapSinceLead[x.me] >= x.now.full * 0.12],
  ['last_to_middle', 'swing', (x) => Boolean(x.move) && x.count >= 3 && x.now.of(x.me).progress >= x.now.full * 0.2
    && x.was.rank(x.me) === x.count - 1 && x.now.rank(x.me) > 0 && x.now.rank(x.me) < x.count - 1],
  ['last_to_first', 'swing', (x) => Boolean(x.ev.leadChanged) && x.now.leader.color === x.me
    && Boolean(x.story.wasLast[x.me]) && x.story.gapSinceLead[x.me] >= x.now.full * 0.2],
  ['sneak_ahead', 'swing', (x) => Boolean(x.ev.leadChanged) && x.now.leader.color === x.me
    && x.rolls >= x.count * 10 && !x.now.state.capturesCount[x.me]],
  ['third_benefits', 'swing', (x) => Boolean(x.ev.leadChanged) && x.victims.length > 0
    && x.now.leader.color !== x.me && x.victims.every((v) => v.color !== x.now.leader.color)],
  // Luck
  ['double_six', 'luck', (x) => Boolean(x.ev.doubleSix)],
  ['triple_six', 'luck', (x) => x.ev.type === 'triple_six'],
  ['missed_capture', 'luck', (x) => x.ev.nearMiss?.kind === 'capture'],
  ['missed_win', 'luck', (x) => x.ev.nearMiss?.kind === 'match_point'],
  ['perfect_number', 'luck', (x) => {
    if (x.ev.type !== 'rolled') return false;
    const wanted = new Set([...x.was.targets(x.me).map((t) => t.die), ...x.was.homeDice(x.me)]);
    return wanted.size === 1 && wanted.has(x.ev.dice);
  }],
  ['luck_turns', 'luck', (x) => x.ev.type === 'rolled' && x.story.dryTurns[x.me] >= 3],
  ['bonus_spree', 'luck', (x) => !x.move && x.story.turn.color === x.me && x.story.turn.rolls === 3],
  // Sad moments the dice soften
  ['caught_near_home', 'sad', (x) => x.victims.some((v) => v.fromPos >= HOME_COL_START - 6)],
  ['caught_twice', 'sad', (x) => x.victims.some((v) => x.rolls - (x.story.lastHitAt[v.color] ?? -Infinity) <= x.count * 4)],
  ['all_back', 'sad', (x) => x.victims.some((v) => !x.now.of(v.color).onTrack)],
  ['none_home_late', 'sad', (x) => becomes(x, (v) => v.order.some((p) => p.home === 0 && v.late(p.color)))],
  ['yard_late', 'sad', (x) => becomes(x, (v) => v.order.some((p) => p.yard > 0 && v.late(p.color)))],
  ['dry_spell', 'sad', (x) => x.ev.type === 'no_moves' && x.story.dryTurns[x.me] === 3],
  // Finish
  ['one_to_go', 'finish', (x) => Boolean(x.move) && x.now.of(x.me).home === x.now.limit - 1
    && x.was.of(x.me).home < x.now.limit - 1],
  ['match_point', 'finish', (x) => {
    if (!x.move || !x.upNext || x.isRush) return false;
    const { rules, rankings } = x.now.state;
    const wins = rules.teamMode
      ? rules.firstWinnerEnds || rankings.includes(TEAM_PARTNER[x.upNext])
      : rankings.length === 0;
    return wins && x.now.winDice(x.upNext).length > 0;
  }],
  ['exact_wait', 'finish', (x) => x.ev.type === 'no_moves' && isWaitingForExact(x.now, x.me)],
  ['leader_waits', 'finish', (x) => x.ev.type === 'no_moves' && x.now.leader.color === x.me
    && isWaitingForExact(x.now, x.me) && x.now.rivalsOf(x.me)[0]?.left <= x.now.full * 0.2],
  ['win_stopped', 'finish', (x) => x.victims.some((v) => x.was.of(v.color).home === x.was.limit - 1 && v.fromPos >= 39)],
  ['photo_finish', 'finish', (x) => {
    if (x.ev.type !== 'match_finished') return false;
    const winner = x.now.state.rankings[0];
    const { score } = x.now.state.telemetry;
    return x.now.rivalsOf(winner).some((r) => (x.isRush ? score[winner] - score[r.color] <= 15 : r.left <= 15));
  }],
  ['comeback_win', 'finish', (x) => x.ev.type === 'match_finished'
    && x.story.maxGap[x.now.state.rankings[0]] >= x.now.full * 0.2],
  ['second_place_fight', 'finish', (x) => {
    if (x.ev.type !== 'match_finished' && x.ev.type !== 'player_finished') return false;
    const [first, second, third] = x.now.order;
    return Boolean(third) && first.progress - second.progress >= x.now.full * 0.25 && second.progress - third.progress <= 20;
  }],
  ['final_swing', 'finish', (x) => x.isRush && x.now.state.rushDoublePoints
    && topScorer(x.was.state) !== topScorer(x.now.state)],
];

export const SITUATION_IDS = SITUATIONS.map(([id]) => id);
export const SITUATION_GROUP = Object.fromEntries(SITUATIONS.map(([id, group]) => [id, group]));

function isWaitingForExact(view, color) {
  const p = view.of(color);
  return p.home === view.limit - 1 && p.tokens.some((pos) => pos >= HOME_COL_START && pos < FINISH_POS);
}

function topScorer(state) {
  return state.turnOrder.reduce((best, c) => (state.telemetry.score[c] > state.telemetry.score[best] ? c : best));
}

/** Names every situation that `event` (the step from `before` to `after`) brought about. */
export function detectSituations(before, after, event, story) {
  const isMove = Boolean(after.lastMove) && after.lastMove.seq === after.seq && !after.lastMove.greedSlip;
  const x = {
    was: readPlayers(before),
    now: readPlayers(after),
    me: isMove ? after.lastMove.color : event.color,
    ev: event,
    move: isMove ? after.lastMove : null,
    victims: isMove ? after.lastMove.capturedFrom : [],
    legal: event.type === 'rolled' ? getLegalMoves(after, event.color, event.dice) : [],
    upNext: after.phase === 'playing' && after.turnPhase === 'roll' ? after.currentColor : null,
    rolls: after.rollCount,
    count: after.turnOrder.length,
    isRush: after.rules.matchFormat === 'rush',
    story,
  };
  return SITUATIONS.filter(([, , test]) => test(x)).map(([id]) => id);
}

/** Short lines shown over the board, most important first. */
/** Messages say what just happened. They never hint at what the next roll could do. */
export const MOMENT_TEXT = {
  last_to_first: 'From last to first!',
  win_stopped: 'Win stopped!',
  leader_caught: 'Leader caught!',
  one_to_go: 'One piece to go!',
  rises_again: 'Back in the race!',
  neck_and_neck: 'Neck and neck!',
  narrow_escape: 'Close call!',
  hunter_behind: 'Hunter behind!',
};
/** The line for `event.moment`, naming both players when someone is being hunted. */
export function describeMoment(event) {
  if (event.moment === 'hunter_behind' && event.hunted) {
    return `${COLOR_META[event.color].name} is right behind ${COLOR_META[event.hunted].name}!`;
  }
  return MOMENT_TEXT[event.moment] || '';
}

/** Shown with the final standings. */
export const ENDING_TEXT = { comeback_win: 'Comeback win', photo_finish: 'Photo finish' };
const MOMENT_GAP_ROLLS = 10; // Between any two ordinary messages
const MOMENT_REPEAT_ROLLS = 30; // Before the same message may show again
const BIG_MOMENTS = new Set(['last_to_first', 'win_stopped', 'leader_caught', 'one_to_go', 'rises_again']);

function pickMoment(found, story, rolls) {
  const id = Object.keys(MOMENT_TEXT).find((m) => found.includes(m)
    && rolls - (story.momentAt[m] ?? -Infinity) >= (BIG_MOMENTS.has(m) ? MOMENT_GAP_ROLLS : MOMENT_REPEAT_ROLLS)
    && (BIG_MOMENTS.has(m) || rolls - story.lastMomentAt >= MOMENT_GAP_ROLLS));
  if (!id) return null;
  story.lastMomentAt = rolls;
  story.momentAt[id] = rolls;
  return id;
}

/** How big a capture feels: 0 none, 1 normal, 2 big (also a long catch or a parked piece), 3 huge. Every screen plays the same one. */
function gradeCapture(event, found) {
  if (!event.captured?.length) return 0;
  if (event.captureStreak >= 3 || found.includes('caught_near_home')) return 3;
  return event.captureStreak >= 2 || event.isRevenge || event.longCatch || event.overstayed || found.includes('leader_caught') ? 2 : 1;
}

/** Records what `event` did to the match: situations, excitement, story and at most one message. */
function noteEvent(before, next, event) {
  const { director } = next;
  const { story } = director;
  const isMove = Boolean(next.lastMove) && next.lastMove.seq === next.seq && !next.lastMove.greedSlip;
  const found = detectSituations(before, next, event, story);
  director.situations = found;

  const color = isMove ? next.lastMove.color : event.color;
  if (isMove) {
    const { capturedFrom, finishedToken } = next.lastMove;
    for (const hit of capturedFrom) story.lastHitAt[hit.color] = next.rollCount;
    director.heat += capturedFrom.length + (finishedToken ? 1 : 0) + (event.leadChanged ? 0.5 : 0);
    if (event.leadChanged) story.leadChangesAt = [...story.leadChangesAt, next.rollCount].slice(-6);
    const hasOwnCallout = ['enter', 'player_finished', 'match_finished'].includes(event.type)
      || (event.type === 'capture' && (event.isRevenge || event.captureStreak >= 2));
    if (!hasOwnCallout) event.moment = pickMoment(found, story, next.rollCount);
    noteRisks(before, next, event);
    event.longCatch = capturedFrom.length > 0 && event.dice >= LONG_STRIKE;
    event.captureLevel = gradeCapture(event, found);
    if (event.type === 'match_finished') event.ending = Object.keys(ENDING_TEXT).find((id) => found.includes(id)) ?? null;
    if (event.moment === 'hunter_behind') event.hunted = nearestPrey(readPlayers(next), color, next.lastMove.toPos).color;
    if (event.moment) event.message += ` ${describeMoment(event)}`;
  } else if (event.dice) {
    story.turn = { color, rolls: story.turn.color === color ? story.turn.rolls + 1 : 1 };
    story.dryTurns[color] = event.type === 'no_moves' ? story.dryTurns[color] + 1 : 0;
  }
  if (next.currentColor !== color) story.turn = { color: null, rolls: 0 };

  const { order } = readPlayers(next);
  order.forEach((p, i) => {
    if (i === 0) {
      const rival = order.find((r) => r !== p && !areTeammates(next, p.color, r.color));
      story.gapSinceLead[p.color] = 0;
      story.wasLast[p.color] = false;
      if (rival) story.peakLead[p.color] = Math.max(story.peakLead[p.color], p.progress - rival.progress);
      return;
    }
    story.maxGap[p.color] = Math.max(story.maxGap[p.color], order[0].progress - p.progress);
    story.gapSinceLead[p.color] = Math.max(story.gapSinceLead[p.color], order[0].progress - p.progress);
    if (story.peakLead[p.color] > 0) story.lostLead[p.color] = true;
    if (i === order.length - 1) story.wasLast[p.color] = true;
  });
}

function awardCharge(next, color, amount = 1) {
  if (!next.rules?.chargeEnabled) return false;
  const prev = next.charge[color] || 0;
  const updated = Math.min(MAX_CHARGE, prev + amount);
  next.charge[color] = updated;
  return prev < MAX_CHARGE && updated >= MAX_CHARGE;
}

/** Swaps a repeated second die for a different number, so a Focus Roll is always a real choice. */
function drawOtherFace(next, color, face, rng) {
  const rand = rng || Math.random;
  const isFromBag = next.rules?.diceMode !== 'fair';
  const pool = (isFromBag ? next.diceBags[color] : [1, 2, 3, 4, 5, 6]).filter((n) => n !== face);
  if (pool.length === 0) return face;
  const other = pool[Math.floor(rand() * pool.length)];
  if (isFromBag) next.diceBags[color].splice(next.diceBags[color].indexOf(other), 1, face);
  return other;
}

export function applyChoiceRoll(state, rng = null) {
  if (state.phase !== 'playing' || state.turnPhase !== 'roll') {
    return { state, error: 'Cannot use Focus Roll right now.', event: null };
  }
  if (!state.rules?.chargeEnabled) {
    return { state, error: 'Focus Charge is disabled for this match.', event: null };
  }
  const color = state.currentColor;
  if ((state.charge?.[color] || 0) < MAX_CHARGE) {
    return { state, error: 'Need 3 Focus Charge to roll two dice.', event: null };
  }
  const next = cloneState(state);
  ensureExtendedState(next);
  next.charge[color] = 0;
  next.roundStart = false;
  const prevCooldown = next.director?.cooldownTurns || 0;
  const preStakes = getRollStakes(next, color);
  const drought = next.telemetry?.yardDrought?.[color] || 0;
  const d1 = drawDieValue(next, color, rng);
  let d2 = drawDieValue(next, color, rng);
  if (d2 === d1 && next.rules?.diceMode !== 'director') d2 = drawOtherFace(next, color, d1, rng);
  if (next.rules?.diceMode === 'director') {
    if (prevCooldown > 0) {
      next.director.cooldownTurns = prevCooldown - 1;
    }
    if (d1 === 6 && d2 === 6 && preStakes.escapeNeeded && drought >= 8) {
      const rand = rng || Math.random;
      d2 = Math.floor(rand() * 6) + 1;
    }
  }
  const sixForfeits = Boolean(next.rules?.tripleSixForfeit) && (next.consecutiveSixes || 0) >= 2;
  const legal1 = d1 === 6 && sixForfeits ? [] : getLegalMoves(next, color, d1);
  const legal2 = d2 === 6 && sixForfeits ? [] : getLegalMoves(next, color, d2);
  next.pendingChoice = {
    dice: [d1, d2],
    legalCounts: [legal1.length, legal2.length],
    hasCapture: [
      legal1.some((m) => m.captures.length > 0),
      legal2.some((m) => m.captures.length > 0),
    ],
    hasFinish: [
      legal1.some((m) => m.finishes),
      legal2.some((m) => m.finishes),
    ],
  };
  // Two numbers that both do nothing would waste the wait, so the meter stays full.
  const isRefunded = legal1.length === 0 && legal2.length === 0;
  if (isRefunded) next.charge[color] = MAX_CHARGE;
  next.turnPhase = 'choose_die';
  const event = {
    type: 'choice_roll',
    color,
    diceOptions: [d1, d2],
    refunded: isRefunded,
    message: isRefunded
      ? `${COLOR_META[color].name} used Focus Roll: ${d1} and ${d2}, no moves. The Focus Roll is kept.`
      : `${COLOR_META[color].name} used Focus Roll: choose ${d1} or ${d2}.`,
  };
  next.lastEvent = event;
  next.seq += 1;
  return { state: next, error: null, event };
}

export function selectChoiceDie(state, optionIndex) {
  if (state.phase !== 'playing' || state.turnPhase !== 'choose_die' || !state.pendingChoice) {
    return { state, error: 'No die choice is active.', event: null };
  }
  if (optionIndex !== 0 && optionIndex !== 1) {
    return { state, error: 'Invalid die choice.', event: null };
  }
  const chosenValue = state.pendingChoice.dice[optionIndex];
  const prepared = cloneState(state);
  ensureExtendedState(prepared);
  // The number not taken goes back, so choosing changes the order of a player's numbers, never the mix.
  if (['lively', 'bag'].includes(prepared.rules.diceMode)) {
    prepared.diceBags[state.currentColor].unshift(state.pendingChoice.dice[1 - optionIndex]);
  }
  prepared.pendingChoice = null;
  prepared.turnPhase = 'roll';
  return applyRollInternal(prepared, chosenValue, null, true);
}

export function applyRoll(state, rollValue, rng = null) {
  return applyRollInternal(state, rollValue, rng, false);
}

function applyRollInternal(state, rollValue, rng = null, fromChoice = false) {
  if (state.phase !== 'playing' || state.turnPhase !== 'roll') {
    return { state, error: 'Cannot roll right now.', event: null };
  }
  const next = cloneState(state);
  ensureExtendedState(next);
  const color = next.currentColor;
  const name = COLOR_META[color].name;
  const preStakes = getRollStakes(next, color);

  const value =
    typeof rollValue === 'number' && rollValue >= 1 && rollValue <= 6
      ? Math.floor(rollValue)
      : drawDieValue(next, color, rng);

  next.dice = value;
  next.roundStart = false;
  next.rollCount += 1;
  next.telemetry.rollHistogram[color][value - 1] += 1;
  next.director.turnsSinceEvent += 1;
  next.director.heat *= HEAT_FADE;
  tickMysteryTiles(next, rng);

  const rankedPre = getRankOrderByProgress(next).filter((e) => e.rankIdx === -1);
  const leaderGap = rankedPre.length > 0 ? rankedPre[0].prog - getPlayerProgress(next, color) : 0;
  next.director.tension = Math.min(
    100,
    (next.director.tension || 0) +
      7 +
      (leaderGap >= 30 ? 10 : 0) +
      (preStakes.escapeNeeded && (next.telemetry.yardDrought[color] || 0) >= 2 ? 9 : 0)
  );

  if (preStakes.escapeNeeded) {
    if (value === 6) {
      next.telemetry.yardDrought[color] = 0;
    } else {
      const nextDrought = (next.telemetry.yardDrought[color] || 0) + 1;
      next.telemetry.yardDrought[color] = nextDrought;
      if (nextDrought > (next.telemetry.longestDrought[color] || 0)) {
        next.telemetry.longestDrought[color] = nextDrought;
      }
    }
  } else {
    next.telemetry.yardDrought[color] = 0;
  }

  // A number the player picked is not a near miss.
  const nearMiss = fromChoice ? null : detectNearMiss(preStakes, value);
  if (nearMiss) {
    next.director.tension = Math.min(100, (next.director.tension || 0) + 14);
  }
  const sixCount = value === 6 ? next.consecutiveSixes + 1 : 0;
  next.consecutiveSixes = sixCount;

  if (next.rules.tripleSixForfeit && sixCount >= 3) {
    next.director.cooldownTurns = Math.max(next.director.cooldownTurns, next.turnOrder.length * 2);
    next.director.turnsSinceEvent = 0;
    next.director.tension = Math.max(0, (next.director.tension || 0) - 35);
    let greedSlip = null;
    if (next.rules.greedPenaltyEnabled) {
      const limit = getFormatTokenCount(next);
      let slipIdx = -1;
      let slipPos = -1;
      for (let i = 0; i < limit; i += 1) {
        const p = next.tokens[color][i];
        if (p >= 0 && p < HOME_COL_START && p > slipPos) {
          slipPos = p;
          slipIdx = i;
        }
      }
      if (slipIdx !== -1 && slipPos > 0) {
        const toPos = Math.max(0, slipPos - 6);
        next.tokens[color][slipIdx] = toPos;
        greedSlip = { color, tokenIndex: slipIdx, fromPos: slipPos, toPos };
        next.lastMove = {
          color,
          tokenIndex: slipIdx,
          fromPos: slipPos,
          toPos,
          dice: value,
          captured: [],
          capturedFrom: [],
          finishedToken: false,
          greedSlip: true,
          seq: next.seq + 1,
        };
      }
    }
    const event = {
      type: 'triple_six',
      color,
      dice: value,
      suspense: preStakes.level,
      nearMiss: null,
      fromChoice,
      greedSlip,
      message: greedSlip
        ? `${name} got greedy with three 6s! Token slipped back ${greedSlip.fromPos - greedSlip.toPos} steps.`
        : `${name} rolled three 6s in a row. Turn passes.`,
    };
    advanceTurn(next, color);
    next.bountyTarget = computeBountyTarget(next);
    next.telemetry.stakes = getRollStakes(next, next.currentColor);
    next.lastEvent = event;
    next.seq += 1;
    noteEvent(state, next, event);
    return { state: next, error: null, event };
  }

  const legal = getLegalMoves(next, color, value);
  if (legal.length === 0) {
    const chargeReady = !fromChoice ? awardCharge(next, color, 1) : false;
    let message = `${name} rolled ${value}, no legal moves. Turn passes.`;
    if (nearMiss) {
      message =
        nearMiss.kind === 'match_point'
          ? `${name} rolled ${value} (missed the winning ${nearMiss.needed} by 1).`
          : `${name} rolled ${value} (missed ${COLOR_META[nearMiss.targetColor].name} by 1).`;
      if (chargeReady) message += ' Focus Roll charged.';
    } else if (chargeReady) {
      message = `${name} rolled ${value}, no moves. Focus Roll charged.`;
    }
    const event = {
      type: 'no_moves',
      color,
      dice: value,
      suspense: preStakes.level,
      nearMiss,
      fromChoice,
      chargeReady,
      message,
    };
    advanceTurn(next, color);
    next.bountyTarget = computeBountyTarget(next);
    next.telemetry.stakes = getRollStakes(next, next.currentColor);
    next.lastEvent = event;
    next.seq += 1;
    noteEvent(state, next, event);
    return { state: next, error: null, event };
  }

  const chargeReadyNearMiss = nearMiss && !fromChoice ? awardCharge(next, color, 1) : false;
  next.turnPhase = 'move';
  let message =
    legal.length === 1
      ? `${name} rolled ${value}. Move token ${legal[0].tokenIndex + 1}.`
      : `${name} rolled ${value}. Choose a highlighted token.`;
  if (nearMiss) {
    message =
      nearMiss.kind === 'match_point'
        ? `${name} rolled ${value} (missed winning ${nearMiss.needed} by 1).`
        : `${name} rolled ${value} (missed capturing ${COLOR_META[nearMiss.targetColor].name} by 1).`;
    if (chargeReadyNearMiss) message += ' Focus Roll charged!';
  }
  const isDoubleSix = sixCount === 2;
  const event = {
    type: 'rolled',
    color,
    dice: value,
    doubleSix: isDoubleSix,
    suspense: preStakes.level,
    nearMiss,
    fromChoice,
    chargeReady: chargeReadyNearMiss,
    legalTokenIndices: legal.map((m) => m.tokenIndex),
    message: isDoubleSix ? `${message} Double 6!` : message,
  };
  next.bountyTarget = computeBountyTarget(next);
  next.lastEvent = event;
  next.seq += 1;
  noteEvent(state, next, event);
  return { state: next, error: null, event };
}

/**
 * Sends a captured token back to its yard and applies every consequence: score,
 * revenge and nemesis tracking, bounty payout, victim charge, and director pacing.
 */
function recordCapture(next, color, hit, scoreMult, bounty, log) {
  const { telemetry, director } = next;
  const addScore = (points) => {
    telemetry.score[color] = (telemetry.score[color] || 0) + points * scoreMult;
  };
  const lostPos = next.tokens[hit.color][hit.tokenIndex];
  log.captured.push(hit);
  log.capturedFrom.push({ color: hit.color, tokenIndex: hit.tokenIndex, fromPos: lostPos });

  if (!telemetry.biggestHeartbreak || lostPos > telemetry.biggestHeartbreak.lostPos) {
    telemetry.biggestHeartbreak = { attacker: color, victim: hit.color, lostPos };
  }
  if (telemetry.lastCapturer[color] === hit.color) {
    log.isRevenge = true;
    telemetry.lastCapturer[color] = null;
  }
  telemetry.lastCapturer[hit.color] = color;
  telemetry.nemesis[color][hit.color] = (telemetry.nemesis[color][hit.color] || 0) + 1;

  next.tokens[hit.color][hit.tokenIndex] = -1;
  next.capturesCount[color] = (next.capturesCount[color] || 0) + 1;
  addScore(15);

  if (bounty && bounty.color === hit.color && bounty.tokenIndex === hit.tokenIndex) {
    log.bountyClaimed = true;
    telemetry.bountiesClaimed[color] = (telemetry.bountiesClaimed[color] || 0) + 1;
    addScore(30);
    const yardIdx = next.tokens[color].slice(0, getFormatTokenCount(next)).indexOf(-1);
    if (yardIdx !== -1 && !isTargetBlockaded(next, color, 0)) {
      next.tokens[color][yardIdx] = 0;
      log.bountyJailbreakToken = yardIdx;
      addScore(1);
    } else {
      awardCharge(next, color, 2);
    }
  }
  if (awardCharge(next, hit.color, CAPTURED_CHARGE)) log.chargeReadyVictim = true;
  if (lostPos >= 35) {
    director.cooldownTurns = Math.max(director.cooldownTurns, next.turnOrder.length * 2);
    director.tension = Math.max(0, (director.tension || 0) - 35);
  }
}

function resolveMysteryLanding(next, color, tokenIndex, gIdx, scoreMult, bounty, captureLog, rng) {
  const tileIdx = Array.isArray(next.mysteryTiles)
    ? next.mysteryTiles.findIndex((t) => t.globalIdx === gIdx)
    : -1;
  if (tileIdx === -1) return null;

  const rand = rng || Math.random;
  // Relocate the triggered tile right away.
  const excluded = getOccupiedTrackGlobals(next);
  next.mysteryTiles.forEach((t, i) => {
    if (i !== tileIdx) excluded.add(t.globalIdx);
  });
  let nextSquare = pickMysterySquare(excluded, rand);
  if (nextSquare === null) {
    const others = new Set(next.mysteryTiles.filter((_, i) => i !== tileIdx).map((t) => t.globalIdx));
    nextSquare = pickMysterySquare(others, rand);
  }
  if (nextSquare !== null) {
    next.mysteryTiles[tileIdx] = { globalIdx: nextSquare, ttl: 14 + Math.floor(rand() * 9) };
  }

  next.telemetry.mysteryHits[color] = (next.telemetry.mysteryHits[color] || 0) + 1;
  next.director.turnsSinceEvent = 0;

  const limit = getFormatTokenCount(next);
  const myName = COLOR_META[color].name;
  const pickR = rand();
  let kind = 'turbo';
  if (pickR < 0.25) kind = 'turbo';
  else if (pickR < 0.45) kind = 'slip';
  else if (pickR < 0.63) kind = 'jailbreak';
  else if (pickR < 0.81) kind = 'bonus_roll';
  else if (pickR < 0.92) kind = 'shield';
  else kind = 'swap';

  const result = {
    kind,
    tokenIndex,
    bonusRoll: false,
    extraFromPos: next.tokens[color][tokenIndex],
    extraToPos: next.tokens[color][tokenIndex],
    jailbreakToken: -1,
    swapTarget: null,
    extraCaptures: [],
    message: '',
  };

  const tryTurbo = () => {
    const fromP = next.tokens[color][tokenIndex];
    let targetP = fromP + 3;
    if (targetP >= HOME_COL_START && !isHomeUnlocked(next, color)) {
      targetP = targetP === HOME_COL_START ? fromP + 2 : targetP - 52;
    }
    if (targetP > FINISH_POS || isTargetBlockaded(next, color, targetP)) {
      result.kind = 'bonus_roll';
      result.bonusRoll = true;
      result.message = `${myName} hit Mystery: Bonus roll!`;
      return;
    }
    next.tokens[color][tokenIndex] = targetP;
    next.telemetry.score[color] = (next.telemetry.score[color] || 0) + 3 * scoreMult;
    result.kind = 'turbo';
    result.extraFromPos = fromP;
    result.extraToPos = targetP;
    const caps = getCaptureTargets(next, color, targetP);
    for (const hit of caps) {
      result.extraCaptures.push(hit);
      recordCapture(next, color, hit, scoreMult, bounty, captureLog);
    }
    result.message = caps.length > 0
      ? `${myName} hit Mystery Turbo +3 and captured!`
      : `${myName} hit Mystery Turbo (+3 steps)!`;
  };

  if (kind === 'swap') {
    const myPos = next.tokens[color][tokenIndex];
    let bestOpp = null;
    for (const other of activeSeatColors(next)) {
      if (other === color || areTeammates(next, color, other) || next.rankings?.includes(other)) continue;
      for (let i = 0; i < limit; i += 1) {
        const oPos = next.tokens[other][i];
        if (oPos < 0 || oPos >= HOME_COL_START) continue;
        const oG = getGlobalTrackIndex(other, oPos);
        if (oG === null || SAFE_TRACK_INDICES.has(oG)) continue;
        if (isTokenShielded(next, other, i)) continue;
        // Both tokens must stay on the outer track, and opening a tile never swaps you backwards.
        const myNewPos = (oG - COLOR_META[color].startIndex + 52) % 52;
        const oppNewPos = (gIdx - COLOR_META[other].startIndex + 52) % 52;
        if (myNewPos <= myPos || myNewPos >= HOME_COL_START || oppNewPos >= HOME_COL_START) continue;
        if (!bestOpp || oPos > bestOpp.pos) {
          bestOpp = { color: other, tokenIndex: i, pos: oPos, myNewPos, oppNewPos };
        }
      }
    }
    if (bestOpp) {
      const { myNewPos, oppNewPos } = bestOpp;
      next.tokens[color][tokenIndex] = myNewPos;
      next.tokens[bestOpp.color][bestOpp.tokenIndex] = oppNewPos;
      result.extraFromPos = myPos;
      result.extraToPos = myNewPos;
      result.swapTarget = { color: bestOpp.color, tokenIndex: bestOpp.tokenIndex, fromPos: bestOpp.pos, toPos: oppNewPos };
      result.message = `${myName} hit Mystery Swap with ${COLOR_META[bestOpp.color].name}!`;
    } else {
      tryTurbo();
    }
  } else if (kind === 'turbo') {
    tryTurbo();
  } else if (kind === 'slip') {
    const fromP = next.tokens[color][tokenIndex];
    const targetP = Math.max(0, fromP - 2);
    if (targetP < fromP && !isTargetBlockaded(next, color, targetP)) {
      next.tokens[color][tokenIndex] = targetP;
      result.extraFromPos = fromP;
      result.extraToPos = targetP;
      result.message = `${myName} hit Mystery Slip (-${fromP - targetP} steps)!`;
    } else {
      result.kind = 'bonus_roll';
      result.bonusRoll = true;
      result.message = `${myName} hit Mystery: Bonus roll!`;
    }
  } else if (kind === 'jailbreak') {
    let yardIdx = -1;
    for (let i = 0; i < limit; i += 1) {
      if (next.tokens[color][i] === -1) {
        yardIdx = i;
        break;
      }
    }
    if (yardIdx !== -1 && !isTargetBlockaded(next, color, 0)) {
      next.tokens[color][yardIdx] = 0;
      next.telemetry.score[color] = (next.telemetry.score[color] || 0) + 1 * scoreMult;
      result.jailbreakToken = yardIdx;
      result.message = `${myName} hit Mystery Jailbreak! A piece leaves the yard.`;
    } else {
      result.kind = 'bonus_roll';
      result.bonusRoll = true;
      result.message = `${myName} hit Mystery: Bonus roll!`;
    }
  } else if (kind === 'shield') {
    if (!isTokenShielded(next, color, tokenIndex)) {
      if (!Array.isArray(next.tempShields[color])) next.tempShields[color] = [];
      next.tempShields[color].push(tokenIndex);
      result.message = `${myName} hit Mystery Shield (safe until next turn)!`;
    } else {
      result.kind = 'bonus_roll';
      result.bonusRoll = true;
      result.message = `${myName} hit Mystery: Bonus roll!`;
    }
  } else {
    result.kind = 'bonus_roll';
    result.bonusRoll = true;
    result.message = `${myName} hit Mystery: Bonus roll!`;
  }

  return result;
}

/** Final Rush order: most points first, with 2v2 partners always ranked together. */
function rankRushByScore(state) {
  const score = (c) => state.telemetry.score[c] || 0;
  const caps = (c) => state.capturesCount[c] || 0;
  const players = state.turnOrder.map((c) => [score(c), getPlayerProgress(state, c), caps(c), c]);
  const compare = (a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2];
  if (!state.rules?.teamMode) return players.sort(compare).map((p) => p[3]);

  const teams = [];
  for (const p of players) {
    const team = teams.find((t) => t.members[0][3] === TEAM_PARTNER[p[3]]);
    if (team) {
      team.members.push(p);
      for (let i = 0; i < 3; i += 1) team[i] += p[i];
    } else {
      teams.push({ 0: p[0], 1: p[1], 2: p[2], members: [p] });
    }
  }
  return teams.sort(compare).flatMap((t) => t.members.sort(compare).map((p) => p[3]));
}

function describeRushResult(state) {
  const [winner] = state.rankings;
  const partner = state.rules?.teamMode ? TEAM_PARTNER[winner] : null;
  const score = (c) => state.telemetry.score[c] || 0;
  return partner
    ? `${COLOR_META[winner].name} & ${COLOR_META[partner].name} win with ${score(winner) + score(partner)} points.`
    : `${COLOR_META[winner].name} wins with ${score(winner)} points.`;
}

export function applyMove(state, tokenIndex, rng = null) {
  if (state.phase !== 'playing' || state.turnPhase !== 'move' || !state.dice) {
    return { state, error: 'Cannot move right now.', event: null };
  }
  const color = state.currentColor;
  const legal = getLegalMoves(state, color, state.dice);
  const chosen = legal.find((m) => m.tokenIndex === tokenIndex);
  if (!chosen) {
    return { state, error: 'That token cannot make a legal move.', event: null };
  }

  const next = cloneState(state);
  ensureExtendedState(next);
  const name = COLOR_META[color].name;
  const rolledValue = next.dice;
  const stepsMoved =
    chosen.fromPos < 0
      ? 1
      : chosen.toPos < chosen.fromPos
        ? chosen.toPos + 52 - chosen.fromPos
        : chosen.toPos - chosen.fromPos;

  const isRush = next.rules?.matchFormat === 'rush';
  const scoreMult = isRush && next.rushDoublePoints ? 2 : 1;
  const prevBounty = next.bountyTarget;

  next.tokens[color][tokenIndex] = chosen.toPos;
  next.telemetry.score[color] = (next.telemetry.score[color] || 0) + stepsMoved * scoreMult;

  const captureLog = {
    captured: [],
    capturedFrom: [],
    isRevenge: false,
    bountyClaimed: false,
    bountyJailbreakToken: -1,
    chargeReadyVictim: false,
  };

  if (chosen.captures.length > 0) {
    for (const hit of chosen.captures) {
      recordCapture(next, color, hit, scoreMult, prevBounty, captureLog);
    }
  }

  let mysteryEvent = null;
  if (next.rules?.mysteryTilesEnabled && !chosen.finishes && !isPlayerFinished(next, color)) {
    const landG = getGlobalTrackIndex(color, next.tokens[color][tokenIndex]);
    if (landG !== null) {
      mysteryEvent = resolveMysteryLanding(next, color, tokenIndex, landG, scoreMult, prevBounty, captureLog, rng);
    }
  }

  const { isRevenge, bountyClaimed, bountyJailbreakToken, chargeReadyVictim } = captureLog;
  const madeCapture = captureLog.captured.length > 0;
  if (madeCapture) {
    next.telemetry.captureStreak[color] = (next.telemetry.captureStreak[color] || 0) + 1;
    next.director.turnsSinceEvent = 0;
  }

  const finishedNow = chosen.finishes || (mysteryEvent && mysteryEvent.extraToPos === FINISH_POS);
  if (finishedNow) {
    next.telemetry.score[color] = (next.telemetry.score[color] || 0) + 25 * scoreMult;
    next.director.turnsSinceEvent = 0;
    const finCount = getFinishedTokenCount(next, color);
    if (finCount >= getFormatTokenCount(next) - 1) {
      next.director.cooldownTurns = Math.max(next.director.cooldownTurns, next.turnOrder.length);
      next.director.tension = Math.max(0, (next.director.tension || 0) - 35);
    }
  }

  const playerDone = isPlayerFinished(next, color);
  if (playerDone && !next.rankings.includes(color)) {
    if (isRush) {
      next.telemetry.score[color] = (next.telemetry.score[color] || 0) + 50 * scoreMult;
    }
    next.rankings.push(color);
  }

  const leadChanged = updateLeaderAndRanks(next);
  if (leadChanged) {
    next.director.turnsSinceEvent = 0;
  }

  const captureStreak = next.telemetry.captureStreak[color] || 0;

  next.lastMove = {
    color,
    tokenIndex,
    fromPos: chosen.fromPos,
    landPos: chosen.toPos,
    toPos: next.tokens[color][tokenIndex],
    dice: rolledValue,
    captured: captureLog.captured,
    capturedFrom: captureLog.capturedFrom,
    finishedToken: finishedNow,
    isRevenge,
    bountyClaimed,
    bountyJailbreakToken,
    mystery: mysteryEvent,
    captureStreak,
    seq: next.seq + 1,
  };

  // Check if match is over (first winner, team completion, or <= 1 unfinished player).
  const unfinished = next.turnOrder.filter((c) => !next.rankings.includes(c));
  const partner = TEAM_PARTNER[color];
  const quickWon = Boolean(next.rules?.firstWinnerEnds) && next.rankings.length >= 1;
  const teamWon =
    Boolean(next.rules?.teamMode) &&
    Boolean(partner) &&
    ((playerDone && next.rankings.includes(partner)) || quickWon);

  if (quickWon || teamWon || unfinished.length <= 1) {
    const rushByScore = isRush && !quickWon;
    if (rushByScore) {
      next.rankings = rankRushByScore(next);
    } else {
      const winners = teamWon ? next.rankings.filter((c) => c === color || c === partner) : [];
      if (teamWon && !winners.includes(partner)) winners.push(partner);
      const others = next.rankings.filter((c) => !winners.includes(c));
      const unranked = next.turnOrder
        .filter((c) => !winners.includes(c) && !others.includes(c))
        .sort((a, b) => getPlayerProgress(next, b) - getPlayerProgress(next, a));
      next.rankings = [...winners, ...others, ...unranked];
    }
    next.phase = 'finished';
    next.turnPhase = 'roll';
    next.dice = null;
    next.pendingChoice = null;
    next.telemetry.stakes = getRollStakes(next, next.rankings[0]);
    const winner = COLOR_META[next.rankings[0]].name;
    const winnerPartner = TEAM_PARTNER[next.rankings[0]];
    const event = {
      type: 'match_finished',
      color: next.rankings[0],
      rankings: next.rankings,
      teamWon,
      leadChanged,
      isRevenge,
      captureStreak,
      message: rushByScore
        ? describeRushResult(next)
        : teamWon
          ? `${winner} & ${COLOR_META[winnerPartner].name} win the 2v2 match.`
          : `${winner} wins the match.`,
    };
    next.lastEvent = event;
    next.seq += 1;
    noteEvent(state, next, event);
    return { state: next, error: null, event };
  }

  const bonusReasons = [];
  if (rolledValue === 6 && !playerDone) bonusReasons.push('rolled 6');
  if (madeCapture && next.rules.captureBonus && !playerDone) bonusReasons.push('capture');
  if (finishedNow && next.rules.finishBonus && !playerDone) bonusReasons.push('home');
  if (mysteryEvent?.bonusRoll && !playerDone) bonusReasons.push('mystery');

  const gIdx = getGlobalTrackIndex(color, next.tokens[color][tokenIndex]);
  const landedSafe = gIdx !== null && STAR_TRACK_INDICES.has(gIdx);

  const capturedNames = captureLog.captured.map((hit) => COLOR_META[hit.color].name);
  const bonusText = bonusReasons.length > 0 ? ' Bonus roll.' : '';
  let eventType = 'moved';
  let summary = `${name} moved ${rolledValue}.`;
  if (playerDone) {
    eventType = 'player_finished';
    summary = `${name} brought all tokens home.`;
  } else if (bountyClaimed) {
    eventType = 'capture';
    summary = bountyJailbreakToken !== -1
      ? `${name} claimed the Bounty on ${capturedNames.join(' and ')}! Free jailbreak.${bonusText}`
      : `${name} claimed the Bounty on ${capturedNames.join(' and ')}!${bonusText}`;
  } else if (madeCapture) {
    eventType = 'capture';
    summary = isRevenge
      ? `${name} got revenge on ${capturedNames.join(' and ')}.${bonusText}`
      : `${name} captured ${capturedNames.join(' and ')}.${bonusText}`;
    if (captureStreak >= 2) {
      summary = `${name} ${captureStreak}x capture streak on ${capturedNames.join(' and ')}.${bonusText}`;
    }
  } else if (finishedNow) {
    eventType = 'home';
    summary = `${name} reached home.${bonusText}`;
  } else if (chosen.entersPlay) {
    eventType = 'enter';
    summary = `${name} entered the track. Roll again.`;
  } else if (landedSafe) {
    eventType = 'safe';
    summary = `${name} landed on a safe star.`;
  }
  if (mysteryEvent && !playerDone) {
    summary = mysteryEvent.message;
  }
  if (leadChanged && eventType === 'moved' && !mysteryEvent) {
    summary = `${name} moved ${rolledValue} and took the lead.`;
  }

  if (bonusReasons.length > 0 && !playerDone) {
    next.dice = null;
    next.turnPhase = 'roll';
    if (rolledValue !== 6) {
      next.consecutiveSixes = 0;
    }
  } else {
    advanceTurn(next, color);
  }

  next.bountyTarget = computeBountyTarget(next);
  next.telemetry.stakes = getRollStakes(next, next.currentColor);

  const event = {
    type: eventType,
    color,
    dice: rolledValue,
    bonus: bonusReasons.length > 0 && !playerDone,
    captured: captureLog.captured,
    capturedFrom: captureLog.capturedFrom,
    landedSafe,
    isRevenge,
    bountyClaimed,
    bountyJailbreakToken,
    mystery: mysteryEvent,
    captureStreak,
    leadChanged,
    chargeReadyVictim,
    message: summary,
  };
  next.lastEvent = event;
  next.seq += 1;
  noteEvent(state, next, event);
  return { state: next, error: null, event };
}

/** Passes the turn without rolling. Used when the current player is disconnected. */
export function skipTurn(state) {
  if (!state || state.phase !== 'playing') {
    return { state, error: 'Match is not active.', event: null };
  }
  const next = cloneState(state);
  ensureExtendedState(next);
  const color = next.currentColor;
  advanceTurn(next, color);
  next.director.story.turn = { color: null, rolls: 0 };
  next.skipCount = (next.skipCount || 0) + 1;
  next.telemetry.stakes = getRollStakes(next, next.currentColor);
  const event = {
    type: 'timeout_skip',
    color,
    message: `${COLOR_META[color].name} is away. Turn skipped.`,
  };
  next.lastEvent = event;
  next.seq += 1;
  return { state: next, error: null, event };
}

/**
 * Takes a player out of a running match. The match ends when one player is left,
 * or straight away in 2v2, where the opposing team wins.
 */
export function removePlayer(state, color) {
  if (!state || state.phase !== 'playing' || !state.turnOrder.includes(color) || state.rankings.includes(color)) {
    return { state, error: 'That player is not in the match.', event: null };
  }
  const next = cloneState(state);
  ensureExtendedState(next);
  if (next.currentColor === color) advanceTurn(next, color);
  const name = (next.seats[color]?.label && next.seats[color].label.trim()) || COLOR_META[color].name;
  next.turnOrder = next.turnOrder.filter((c) => c !== color);
  next.tokens[color] = createFreshTokens('classic')[color];
  Object.assign(next.seats[color], { type: 'empty', ownerId: null, replacedOwnerId: null, ready: false, label: '' });
  delete next.seats[color].away;

  const unfinished = next.turnOrder.filter((c) => !next.rankings.includes(c));
  const partner = next.rules.teamMode ? TEAM_PARTNER[color] : null;
  let event = { type: 'player_removed', color, message: `${name} was removed from the match.` };

  if (partner || unfinished.length <= 1) {
    const byProgress = (a, b) => getPlayerProgress(next, b) - getPlayerProgress(next, a);
    if (partner) {
      const winners = next.turnOrder.filter((c) => c !== partner).sort(byProgress);
      next.rankings = [...winners, partner];
    } else {
      next.rankings = next.rules.matchFormat === 'rush' ? rankRushByScore(next) : [...next.rankings, ...unfinished];
    }
    next.phase = 'finished';
    next.turnPhase = 'roll';
    next.dice = null;
    next.pendingChoice = null;
    const winnerColor = next.rankings[0];
    const winner = (next.seats[winnerColor]?.label && next.seats[winnerColor].label.trim()) || COLOR_META[winnerColor].name;
    const secondColor = next.rankings[1];
    const second = secondColor
      ? ((next.seats[secondColor]?.label && next.seats[secondColor].label.trim()) || COLOR_META[secondColor].name)
      : '';
    event = {
      type: 'match_finished',
      color: winnerColor,
      rankings: next.rankings,
      teamWon: Boolean(partner),
      message: partner
        ? `${name} left. ${winner} & ${second} win the match.`
        : `${name} left. ${winner} wins the match.`,
    };
  }
  next.bountyTarget = computeBountyTarget(next);
  next.telemetry.stakes = getRollStakes(next, next.phase === 'finished' ? next.rankings[0] : next.currentColor);
  next.lastEvent = event;
  next.seq += 1;
  return { state: next, error: null, event };
}

/** Ends a match that already has a winner. The places still open go by progress. */
export function finishAfterWinner(state) {
  const isDecided = state?.phase === 'playing' && state.rankings.length > 0
    && !state.rules.teamMode && state.rules.matchFormat !== 'rush';
  if (!isDecided) return { state, error: 'There is no winner yet.', event: null };
  const next = cloneState(state);
  ensureExtendedState(next);
  const unfinished = next.turnOrder.filter((c) => !next.rankings.includes(c))
    .sort((a, b) => getPlayerProgress(next, b) - getPlayerProgress(next, a));
  next.rankings = [...next.rankings, ...unfinished];
  next.phase = 'finished';
  next.turnPhase = 'roll';
  next.dice = null;
  next.pendingChoice = null;
  const event = {
    type: 'match_finished',
    color: next.rankings[0],
    rankings: next.rankings,
    message: `${COLOR_META[next.rankings[0]].name} wins the match.`,
  };
  next.telemetry.stakes = getRollStakes(next, next.rankings[0]);
  next.lastEvent = event;
  next.seq += 1;
  return { state: next, error: null, event };
}

/**
 * Ends a match when remaining unfinished players are offline (leaving 0 or 1 active).
 * Finished players keep their rank, active unfinished players rank ahead of away ones,
 * and ties within each group break by race progress (or Rush score in Rush format).
 */
export function finishInactiveMatch(state) {
  if (!state || state.phase !== 'playing' || state.rules?.teamMode) {
    return { state, error: 'Cannot finish match for inactivity.', event: null };
  }
  const next = cloneState(state);
  ensureExtendedState(next);
  const eliminated = next.strategy?.out || [];
  const unfinished = next.turnOrder.filter((c) => !next.rankings.includes(c) && !eliminated.includes(c));
  const activeUnfinished = unfinished.filter((c) => !next.seats[c]?.away);
  if (activeUnfinished.length > 1 || (next.rankings.length === 0 && activeUnfinished.length > 0)) {
    return { state, error: 'Active players remain.', event: null };
  }
  if (next.strategy) {
    const score = c => next.strategy.arena
      ? next.tokens[c].filter(p => p >= 0).length
      : next.tokens[c].reduce((sum, p) => sum + Math.max(0, p), 0);
    next.rankings = [...unfinished.sort((a, b) => score(b) - score(a)), ...eliminated.slice().reverse()];
    next.strategyPrivate = { picks: {}, targets: {} };
    next.currentColor = next.rankings[0];
    next.strategy.winners = unfinished.filter(c => score(c) === score(next.currentColor));
  } else if (next.rules.matchFormat === 'rush') {
    next.rankings = rankRushByScore(next);
  } else {
    const byProgress = (a, b) => getPlayerProgress(next, b) - getPlayerProgress(next, a);
    const online = activeUnfinished.sort(byProgress);
    const away = unfinished.filter((c) => next.seats[c]?.away).sort(byProgress);
    next.rankings = [...next.rankings, ...online, ...away];
  }
  next.phase = 'finished';
  next.turnPhase = 'roll';
  next.dice = null;
  next.pendingChoice = null;
  const winnerColor = next.rankings[0];
  const winner = (next.seats[winnerColor]?.label && next.seats[winnerColor].label.trim()) || COLOR_META[winnerColor].name;
  const event = {
    type: 'match_finished',
    color: winnerColor,
    rankings: next.rankings,
    reason: 'inactive',
    message:
      activeUnfinished.length === 0
        ? `${winner} wins. Remaining players went offline.`
        : state.rankings.length > 0
          ? `${winner} wins. Remaining player went offline, so the match ended.`
          : `${winner} wins. Opponent went offline.`,
  };
  if (next.strategy?.winners?.length > 1) event.message = 'Shared first place. Remaining players went offline.';
  next.telemetry.stakes = getRollStakes(next, winnerColor);
  next.lastEvent = event;
  next.seq += 1;
  return { state: next, error: null, event };
}

export function finishRushMatch(state) {
  if (!state || state.phase !== 'playing') {
    return { state, error: 'Match is not active.', event: null };
  }
  const next = cloneState(state);
  ensureExtendedState(next);
  next.rankings = rankRushByScore(next);
  next.phase = 'finished';
  next.turnPhase = 'roll';
  next.dice = null;
  next.pendingChoice = null;
  const winnerColor = next.rankings[0];
  next.telemetry.stakes = getRollStakes(next, winnerColor);
  const event = {
    type: 'match_finished',
    color: winnerColor,
    rankings: next.rankings,
    teamWon: Boolean(next.rules?.teamMode),
    rushExpired: true,
    message: `Time up! ${describeRushResult(next)}`,
  };
  next.lastEvent = event;
  next.seq += 1;
  noteEvent(state, next, event);
  return { state: next, error: null, event };
}

/**
 * Computes the exact probability that at least one active opponent can capture
 * `color`'s token at `gIdx` on their next single roll (without peeking at hidden bags).
 */
function getExactCaptureProbability(state, color, gIdx, myCountAtSquare = 1) {
  if (gIdx === null || SAFE_TRACK_INDICES.has(gIdx)) return 0;
  if (state.rules?.blockadeEnabled && myCountAtSquare >= 2) return 0;

  let probSafe = 1;
  for (const other of activeSeatColors(state)) {
    if (other === color || areTeammates(state, color, other) || state.rankings?.includes(other)) continue;
    const hitFaces = new Set();
    for (const oPos of state.tokens[other]) {
      if (oPos < 0 || oPos >= HOME_COL_START) continue;
      const oIdx = getGlobalTrackIndex(other, oPos);
      const dist = (gIdx - oIdx + 52) % 52;
      if (dist >= 1 && dist <= 6 && canOpponentReachStep(state, other, oPos, dist)) {
        hitFaces.add(dist);
      }
    }
    if (hitFaces.size > 0) {
      probSafe *= 1 - hitFaces.size / 6;
    }
  }
  return 1 - probSafe;
}

function getOpponentBlockadeSet(state, color) {
  const blocked = new Set();
  if (!state.rules?.blockadeEnabled) return blocked;
  const counts = new Map();
  for (const other of activeSeatColors(state)) {
    if (other === color || areTeammates(state, color, other) || state.rankings?.includes(other)) continue;
    for (const oPos of state.tokens[other]) {
      if (oPos < 0 || oPos >= HOME_COL_START) continue;
      const gIdx = getGlobalTrackIndex(other, oPos);
      if (gIdx === null || SAFE_TRACK_INDICES.has(gIdx)) continue;
      const key = `${gIdx}:${other}`;
      const n = (counts.get(key) || 0) + 1;
      counts.set(key, n);
      if (n >= 2) blocked.add(gIdx);
    }
  }
  return blocked;
}

/**
 * Shallow-clones only fields mutated during fast bot lookahead.
 */
function cloneForSim(state) {
  return {
    phase: state.phase,
    rules: state.rules,
    seats: state.seats,
    turnOrder: state.turnOrder,
    rankings: state.rankings ? state.rankings.slice() : [],
    currentColor: state.currentColor,
    turnPhase: state.turnPhase,
    dice: state.dice,
    consecutiveSixes: state.consecutiveSixes || 0,
    capturesCount: state.capturesCount ? { ...state.capturesCount } : createEmptyZeroMap(),
    sprintPieces: state.sprintPieces,
    charge: state.charge ? { ...state.charge } : createEmptyZeroMap(),
    tokens: {
      ruby: state.tokens.ruby.slice(),
      emerald: state.tokens.emerald.slice(),
      saffron: state.tokens.saffron.slice(),
      sapphire: state.tokens.sapphire.slice(),
    },
    telemetry: state.telemetry,
  };
}

function applyMoveFast(state, color, move) {
  const next = cloneForSim(state);
  next.tokens[color][move.tokenIndex] = move.toPos;

  if (move.captures.length > 0) {
    next.capturesCount[color] = (next.capturesCount[color] || 0) + move.captures.length;
    for (const hit of move.captures) {
      next.tokens[hit.color][hit.tokenIndex] = -1;
      if (next.rules?.chargeEnabled) {
        next.charge[hit.color] = Math.min(MAX_CHARGE, (next.charge[hit.color] || 0) + CAPTURED_CHARGE);
      }
    }
  }

  const limit = getFormatTokenCount(next);
  let finishedCount = 0;
  for (let i = 0; i < limit; i += 1) {
    if (next.tokens[color][i] === FINISH_POS) finishedCount += 1;
  }
  const playerDone = finishedCount >= limit;
  if (playerDone && !next.rankings.includes(color)) {
    next.rankings.push(color);
  }

  const unfinished = next.turnOrder.filter((c) => !next.rankings.includes(c));
  const partner = TEAM_PARTNER[color];
  const quickWon = Boolean(next.rules?.firstWinnerEnds) && next.rankings.length >= 1;
  const teamWon =
    Boolean(next.rules?.teamMode) &&
    Boolean(partner) &&
    ((playerDone && next.rankings.includes(partner)) || quickWon);
  if (quickWon || teamWon || unfinished.length <= 1) {
    next.phase = 'finished';
    next.dice = null;
    next.turnPhase = 'roll';
    return {
      state: next,
      grantsBonus: false,
      playerDone,
      matchWon: teamWon ? true : next.rankings[0] === color,
    };
  }

  const rolled = state.dice;
  const grantsBonus =
    !playerDone &&
    (rolled === 6 ||
      (move.captures.length > 0 && Boolean(next.rules?.captureBonus)) ||
      (move.finishes && Boolean(next.rules?.finishBonus)));

  if (grantsBonus) {
    next.dice = null;
    next.turnPhase = 'roll';
    if (rolled !== 6) next.consecutiveSixes = 0;
  } else {
    next.dice = null;
    next.consecutiveSixes = 0;
    next.turnPhase = 'roll';
    next.currentColor = nextActiveColor(next, color);
  }
  return { state: next, grantsBonus, playerDone, matchWon: false };
}

/**
 * Monotonic pip-equivalent bot profiles (1 unit = 1 square of progress):
 *   Yard = 0, Track 0..50 = 21..71, Home col 51..55 = 78..85.5, Finish = 92..94.
 * Strictly increasing values ensure entering home column and finishing always
 * dominate risky track camping, while keeping Hunter/Sprinter/Guardian distinct.
 */
const BOT_WEIGHTS = {
  hunter: {
    yardVal: 21,
    bonusTempo: 6.0,
    riskMult: 0.85,
    finishedValue: 92,
    homeColBase: 77,
    homeColStep: 1.5,
    safeBonus: 4.5,
    shieldBonus: 5.8,
    safeAmbush: 0.45,
    riskAmbush: 0.08,
    spreadBonus: 1.55,
    oppDamageWeight: 1.04,
    leaderFocus: 1.24,
    revengeBonus: 2.2,
    bonusLeafValue: 5.5,
  },
  sprinter: {
    yardVal: 21,
    bonusTempo: 5.5,
    riskMult: 0.8,
    finishedValue: 94,
    homeColBase: 79,
    homeColStep: 1.6,
    safeBonus: 4.2,
    shieldBonus: 5.2,
    safeAmbush: 0.18,
    riskAmbush: 0.0,
    spreadBonus: 1.45,
    oppDamageWeight: 1.0,
    leaderFocus: 1.15,
    revengeBonus: 0.6,
    bonusLeafValue: 5.5,
  },
  guardian: {
    yardVal: 21,
    bonusTempo: 6.5,
    riskMult: 1.08,
    finishedValue: 92,
    homeColBase: 78,
    homeColStep: 1.5,
    safeBonus: 5.6,
    shieldBonus: 7.4,
    safeAmbush: 0.28,
    riskAmbush: 0.0,
    spreadBonus: 1.5,
    oppDamageWeight: 1.0,
    leaderFocus: 1.15,
    revengeBonus: 0.7,
    bonusLeafValue: 5.0,
  },
};

function evaluateColorEquity(state, color, w) {
  const limit = getFormatTokenCount(state);
  const tokens = state.tokens[color];
  const oppBlockades = getOpponentBlockadeSet(state, color);
  const chargeRelief =
    state.rules?.chargeEnabled && (state.charge?.[color] || 0) < MAX_CHARGE ? 1.5 : 0;

  // Count friendly stacks per global track index for Pair Shield safety.
  const myCounts = new Map();
  for (let i = 0; i < limit; i += 1) {
    const pos = tokens[i];
    if (pos >= 0 && pos < HOME_COL_START) {
      const gIdx = getGlobalTrackIndex(color, pos);
      myCounts.set(gIdx, (myCounts.get(gIdx) || 0) + 1);
    }
  }

  // Build lookup of capturable enemy pip value at each global track index.
  const activeOpps = activeSeatColors(state).filter(
    (c) => c !== color && !areTeammates(state, color, c) && !state.rankings?.includes(c)
  );
  const enemyValueAtGlobal = new Map();
  for (const other of activeOpps) {
    for (const oPos of state.tokens[other]) {
      if (oPos < 0 || oPos >= HOME_COL_START) continue;
      const gIdx = getGlobalTrackIndex(other, oPos);
      if (gIdx === null || SAFE_TRACK_INDICES.has(gIdx) || oppBlockades.has(gIdx)) continue;
      const prev = enemyValueAtGlobal.get(gIdx) || 0;
      enemyValueAtGlobal.set(gIdx, prev + (w.yardVal + oPos + 4));
    }
  }

  let value = 0;
  let activeOutCount = 0;
  let homeSinkFaces = 0;
  const shieldedSquares = new Set();

  for (let i = 0; i < limit; i += 1) {
    const pos = tokens[i];
    if (pos < 0) continue;

    if (pos === FINISH_POS) {
      value += w.finishedValue;
      continue;
    }

    activeOutCount += 1;

    if (pos >= HOME_COL_START) {
      value += w.homeColBase + (pos - HOME_COL_START) * w.homeColStep;
      homeSinkFaces += Math.max(0, FINISH_POS - pos);
      continue;
    }

    const gIdx = getGlobalTrackIndex(color, pos);
    const myStack = myCounts.get(gIdx) || 1;
    const isSafe = SAFE_TRACK_INDICES.has(gIdx);
    const isShielded = Boolean(state.rules?.blockadeEnabled) && !isSafe && myStack >= 2;

    // Strictly linear pip progress from 21 (pos 0) to 71 (pos 50).
    value += w.yardVal + pos;

    // Only pay for safety or shields when at least one enemy is within 12 valid track steps.
    let enemyNear = false;
    for (const other of activeOpps) {
      for (const oPos of state.tokens[other]) {
        if (oPos < 0 || oPos >= HOME_COL_START) continue;
        const oIdx = getGlobalTrackIndex(other, oPos);
        const dist = (gIdx - oIdx + 52) % 52;
        if (dist >= 1 && dist <= 12 && (oPos + dist < HOME_COL_START || (Boolean(state.rules?.captureToHome) && !isHomeUnlocked(state, other) && oPos + dist !== HOME_COL_START))) {
          enemyNear = true;
          break;
        }
      }
      if (enemyNear) break;
    }

    if (isSafe) {
      value += enemyNear ? w.safeBonus : w.safeBonus * 0.2;
    } else if (isShielded) {
      if (!shieldedSquares.has(gIdx)) {
        shieldedSquares.add(gIdx);
        value += enemyNear ? w.shieldBonus : 0.4;
      }
    } else {
      const pCap = getExactCaptureProbability(state, color, gIdx, myStack);
      if (pCap > 0) {
        const lossCost = Math.max(4, w.yardVal + pos + w.bonusTempo - chargeRelief);
        value -= pCap * lossCost * w.riskMult;
      }
    }

    // Reward stalking unshielded enemies 1..6 steps ahead (much stronger from safe squares).
    const needCaptureUnlock = Boolean(state.rules?.captureToHome) && !isHomeUnlocked(state, color);
    const ambushWeight = (isSafe || isShielded ? w.safeAmbush : w.riskAmbush) + (needCaptureUnlock ? 0.25 : 0);
    if (ambushWeight > 0) {
      let ambushEV = 0;
      for (let d = 1; d <= 6; d += 1) {
        if (pos + d >= HOME_COL_START) break;
        const tgtVal = enemyValueAtGlobal.get((gIdx + d) % 52);
        if (tgtVal) ambushEV += (1 / 6) * tgtVal;
      }
      value += ambushEV * ambushWeight;
    }
  }

  if (state.rules?.captureToHome && !isHomeUnlocked(state, color)) {
    value -= 12;
  }

  // Gentle spread bonus keeps multiple playable tokens out without feeding thin captures.
  if (activeOutCount >= 2) {
    value += Math.min(activeOutCount, 3) * w.spreadBonus;
  }

  // Slight tie-breaker for keeping roll-sink flexibility inside the home column.
  value += Math.min(homeSinkFaces, 6) * 0.15;

  if (state.rules?.chargeEnabled) {
    value += (state.charge?.[color] || 0) * 1.4;
  }

  return value;
}

function evaluateFullPosition(state, color, w) {
  const myEquity = evaluateColorEquity(state, color, w);
  const activeOpps = activeSeatColors(state).filter((c) => c !== color && !areTeammates(state, color, c));
  const partner = TEAM_PARTNER[color];
  const partnerBonus =
    state.rules?.teamMode && partner && state.seats?.[partner]?.type !== 'empty'
      ? evaluateColorEquity(state, partner, w) * 0.45
      : 0;
  if (activeOpps.length === 0) return myEquity + partnerBonus;

  // Identify the leading opponent so smart bots naturally check runaway leaders.
  let leaderOpp = null;
  let leaderProg = -1;
  for (const opp of activeOpps) {
    if (state.rankings?.includes(opp)) continue;
    const p = getPlayerProgress(state, opp);
    if (p > leaderProg) {
      leaderProg = p;
      leaderOpp = opp;
    }
  }

  let oppSum = 0;
  for (const opp of activeOpps) {
    const oppEq = evaluateColorEquity(state, opp, w);
    const weight = opp === leaderOpp ? w.leaderFocus : 1.0;
    oppSum += oppEq * weight;
  }
  const avgOpp = oppSum / activeOpps.length;
  return myEquity + partnerBonus - avgOpp * w.oppDamageWeight;
}

function scoreMoveExpectiminimax(state, color, move, w, depthRemaining) {
  const sim = applyMoveFast(state, color, move);
  if (sim.matchWon) return 1_000_000;
  if (sim.playerDone) return 500_000;

  const after = sim.state;
  const lastCap = state.telemetry?.lastCapturer?.[color] || null;
  let flavor = 0;
  if (move.captures.length > 0 && move.captures.some((hit) => hit.color === lastCap)) {
    flavor += w.revengeBonus;
  }

  // Bonus roll (6, capture, or finish): compute exact 1-step expectiminimax over next die 1..6.
  if (sim.grantsBonus) {
    if (depthRemaining <= 0) {
      return evaluateFullPosition(after, color, w) + w.bonusLeafValue + flavor;
    }

    let expected = 0;
    const tripleRisk = Boolean(after.rules?.tripleSixForfeit) && after.consecutiveSixes >= 2;
    for (let d = 1; d <= 6; d += 1) {
      if (d === 6 && tripleRisk) {
        const forfeited = cloneForSim(after);
        forfeited.dice = null;
        forfeited.consecutiveSixes = 0;
        forfeited.currentColor = nextActiveColor(forfeited, color);
        expected += evaluateFullPosition(forfeited, color, w);
        continue;
      }

      const rollState = cloneForSim(after);
      rollState.dice = d;
      rollState.turnPhase = 'move';
      rollState.consecutiveSixes = d === 6 ? after.consecutiveSixes + 1 : 0;

      const legalNext = getLegalMoves(rollState, color, d);
      if (legalNext.length === 0) {
        const passed = cloneForSim(after);
        passed.dice = null;
        passed.consecutiveSixes = 0;
        passed.currentColor = nextActiveColor(passed, color);
        if (passed.rules?.chargeEnabled) {
          passed.charge[color] = Math.min(MAX_CHARGE, (passed.charge[color] || 0) + 1);
        }
        expected += evaluateFullPosition(passed, color, w);
        continue;
      }

      let bestNext = -Infinity;
      for (const m2 of legalNext) {
        const s2 = scoreMoveExpectiminimax(rollState, color, m2, w, depthRemaining - 1);
        if (s2 > bestNext) bestNext = s2;
      }
      expected += bestNext;
    }
    return expected / 6 + flavor;
  }

  return evaluateFullPosition(after, color, w) + flavor;
}

/**
 * Decides whether a bot with full 3/3 Focus Charge should spend it on this roll
 * (saving it on calm zero-stakes turns or spending it to evade triple-6, escape, kill, or win).
 */
export function shouldBotUseCharge(state, color = state.currentColor) {
  if (!state?.rules?.chargeEnabled || state.phase !== 'playing' || state.turnPhase !== 'roll') {
    return false;
  }
  if ((state.charge?.[color] || 0) < MAX_CHARGE) return false;
  if (state.rules?.tripleSixForfeit && state.consecutiveSixes >= 2) return true;

  const stakes = getRollStakes(state, color);
  if (
    stakes.matchPointDice.length > 0 ||
    stakes.homePointDice.length > 0 ||
    stakes.hunterTargets.length > 0 ||
    stakes.preyTokens.length > 0 ||
    stakes.escapeNeeded
  ) {
    return true;
  }

  const limit = getFormatTokenCount(state);
  let hasLatePiece = false;
  for (let i = 0; i < limit; i += 1) {
    if (state.tokens[color][i] >= 36 && state.tokens[color][i] < FINISH_POS) {
      hasLatePiece = true;
      break;
    }
  }
  return hasLatePiece;
}

/**
 * Chooses the highest-EV move using 1-ply expectiminimax, exact capture risk,
 * leader-targeting, Pair Shield awareness, and safe-star ambush evaluation.
 */
export function chooseBotMove(state, color = state.currentColor, rng = null) {
  const legal = getLegalMoves(state, color, state.dice);
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0].tokenIndex;

  const style = state.seats?.[color]?.botStyle || DEFAULT_BOT_STYLE_BY_COLOR[color] || 'hunter';
  const w = BOT_WEIGHTS[style] || BOT_WEIGHTS.hunter;
  const scored = legal
    .map((move) => ({
      move,
      score: scoreMoveExpectiminimax(state, color, move, w, 1),
    }))
    .sort((a, b) => b.score - a.score);

  // Only tie-break randomly when two options are virtually indistinguishable.
  if (rng && scored.length >= 2 && Math.abs(scored[0].score - scored[1].score) < 0.12 && rng() < 0.25) {
    return scored[1].move.tokenIndex;
  }
  return scored[0].move.tokenIndex;
}

export function chooseBotDieOption(state, color = state.currentColor) {
  if (!state.pendingChoice || !Array.isArray(state.pendingChoice.dice)) return 0;
  const style = state.seats?.[color]?.botStyle || DEFAULT_BOT_STYLE_BY_COLOR[color] || 'hunter';
  const w = BOT_WEIGHTS[style] || BOT_WEIGHTS.hunter;

  let bestIdx = 0;
  let bestScore = -Infinity;
  const tripleRisk = Boolean(state.rules?.tripleSixForfeit) && state.consecutiveSixes >= 2;

  for (let i = 0; i < 2; i += 1) {
    const die = state.pendingChoice.dice[i];
    if (die === 6 && tripleRisk) {
      const forfeited = cloneForSim(state);
      forfeited.dice = null;
      forfeited.consecutiveSixes = 0;
      forfeited.currentColor = nextActiveColor(forfeited, color);
      const s = evaluateFullPosition(forfeited, color, w) - 10;
      if (s > bestScore) {
        bestScore = s;
        bestIdx = i;
      }
      continue;
    }

    const rollState = cloneForSim(state);
    rollState.dice = die;
    rollState.turnPhase = 'move';
    rollState.consecutiveSixes = die === 6 ? state.consecutiveSixes + 1 : 0;

    const legal = getLegalMoves(rollState, color, die);
    let score;
    if (legal.length === 0) {
      const passed = cloneForSim(state);
      passed.dice = null;
      passed.consecutiveSixes = 0;
      passed.currentColor = nextActiveColor(passed, color);
      score = evaluateFullPosition(passed, color, w) - 6;
    } else {
      score = Math.max(
        ...legal.map((m) => scoreMoveExpectiminimax(rollState, color, m, w, 1))
      );
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function getTotalRollHistogram(state) {
  const totals = [0, 0, 0, 0, 0, 0];
  const hist = state?.telemetry?.rollHistogram;
  if (!hist) return totals;
  for (const c of COLORS) {
    const row = hist[c];
    if (!Array.isArray(row)) continue;
    for (let i = 0; i < 6; i += 1) {
      totals[i] += row[i] || 0;
    }
  }
  return totals;
}

export function computeMatchAwards(state) {
  const awards = [];
  if (!state || !state.telemetry) return awards;
  const active = activeSeatColors(state);

  let topHunter = null;
  let topCaps = 0;
  for (const c of active) {
    const caps = state.capturesCount?.[c] || 0;
    if (caps > topCaps) {
      topCaps = caps;
      topHunter = c;
    }
  }
  if (topHunter && topCaps > 0) {
    awards.push({
      id: 'hunter',
      label: 'Biggest Hunter',
      color: topHunter,
      detail: `${COLOR_META[topHunter].name} (${topCaps} capture${topCaps === 1 ? '' : 's'})`,
    });
  }

  const winner = state.rankings?.[0];
  if (winner) {
    const lowRank = state.telemetry.minRankWhilePlaying?.[winner] || 1;
    if (lowRank >= 2 && (active.length >= 3 ? lowRank >= 3 : lowRank >= 2)) {
      awards.push({
        id: 'comeback',
        label: 'Comeback Winner',
        color: winner,
        detail: `${COLOR_META[winner].name} climbed from #${lowRank}`,
      });
    }
  }

  const hb = state.telemetry.biggestHeartbreak;
  if (hb && hb.lostPos >= 15) {
    awards.push({
      id: 'heartbreak',
      label: 'Biggest Heartbreak',
      color: hb.victim,
      detail: `${COLOR_META[hb.victim].name} lost step ${hb.lostPos}`,
    });
  }

  let droughtColor = null;
  let maxDrought = 0;
  for (const c of active) {
    const d = state.telemetry.longestDrought?.[c] || 0;
    if (d > maxDrought) {
      maxDrought = d;
      droughtColor = c;
    }
  }
  if (droughtColor && maxDrought >= 3) {
    awards.push({
      id: 'drought',
      label: 'Longest Yard Wait',
      color: droughtColor,
      detail: `${COLOR_META[droughtColor].name} (${maxDrought} rolls for 6)`,
    });
  }

  let topBountyColor = null;
  let topBounties = 0;
  for (const c of active) {
    const b = state.telemetry.bountiesClaimed?.[c] || 0;
    if (b > topBounties) {
      topBounties = b;
      topBountyColor = c;
    }
  }
  if (topBountyColor && topBounties > 0) {
    awards.push({
      id: 'bounty',
      label: 'Bounty Hunter',
      color: topBountyColor,
      detail: `${COLOR_META[topBountyColor].name} (${topBounties} claimed)`,
    });
  }

  awards.push({
    id: 'leads',
    label: 'Lead Changes',
    color: winner || active[0] || 'ruby',
    detail: `${state.telemetry.leadChanges || 0} flip${state.telemetry.leadChanges === 1 ? '' : 's'}`,
  });

  return awards;
}
