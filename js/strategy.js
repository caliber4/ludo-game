// Pure, deterministic strategy rules. The host keeps strategyPrivate out of shared snapshots.
import { COLOR_META, FINISH_POS, MAIN_TRACK, SAFE_TRACK_INDICES, STAR_TRACK_INDICES, activeSeatColors, cloneState, startGame } from './ludo-engine.js?v=20261230r';

export const MODES = {
  mind: {
    name: 'Mind Games', min: 2, pieces: 1,
    note: 'Pick 1–6 in secret together. Matches cancel. Pick one below a rival to steal two steps.',
    rules: 'Everyone picks once per round. Matching numbers cancel and are blocked for those players next round. Repeating your own last number earns just one step and cannot steal or be robbed. Among fresh unique picks, each number takes two steps from the number immediately above it. A middle number can gain and lose two in the same round. After two rounds with no progress, every submitted pick moves two steps. Reach or pass home to win. If several cross together, the furthest wins, then the higher pick. No captures. A missed pick sits out the round. After 60 rounds the furthest runners share first.',
  },
  life: {
    name: 'One Life', min: 2, pieces: 4, arena: true,
    note: 'Move together in secret. First round safe. Captured pieces stay out.',
    rules: 'Four pieces each. Move clockwise around the outside, including past your home lane. Land on rivals to remove their pieces. Stars and starts offer no protection. Last player with pieces wins. If eliminated, predict who gets hit each round for a personal score. Your predictions cannot change the match.',
  },
  assassin: {
    name: 'Secret Assassin', min: 3, pieces: 3, arena: true,
    note: 'Hunt your private target. One hit eliminates them.',
    rules: 'With three players, secretly choose either rival. Two hunters can share a target. With four, secret numbers select a target cycle. Choose 1–6 and loop the outer track. Only your target can be caught, even on stars or starts. Catch any of their pieces to eliminate them and inherit their target. If that would be you, hunt the other survivor. Last player standing wins. Keep your target private.',
  },
  betrayal: {
    name: 'Betrayal Mode', min: 3, pieces: 2,
    note: 'Race two pieces home. A 5 or 6 slows your next move. Pacts help you recover.',
    rules: 'Pick 1–6, then a piece. Land exactly on home with both. Captures send a piece to its last checkpoint. Stars and starts are safe. After moving 5 or 6, your next move is limited to 1–2, or 1–4 while allied. Offer one pact on your turn. The other player can accept before your next turn. Allies cannot capture each other for two rounds. Keep the pact to clear the slowdown and earn one shield each against the next capture. Breaking it costs your shield and limits your next move to 1–2. The shortest move leads the next round. The last player cannot go again immediately. Equal moves go in clockwise order from the previous opener. Tied races go to the player who kept more pacts.',
  },
  chess: {
    name: 'Chess Ludo', min: 2, pieces: 2, cards: true,
    note: 'Use each card from 1 to 6 once per hand. Bring both pieces home first.',
    rules: 'Everyone sees the remaining cards. The highest card played opens the next round. The last player cannot go again immediately. Equal cards go clockwise from the previous opener. Use all six to refresh your hand. In a tied race, most distinct stars visited wins. Each star counts once across both pieces. If stars tie, the earlier round bringing the first piece home wins. Land exactly on home with both pieces. Captures send rivals back to their last checkpoint. Stars and starts are safe. If no card fits, discard one. No bonus turns.',
  },
  knockout: {
    name: 'Ludo Knockout', min: 4, pieces: 3, arena: true, cards: true,
    note: 'Four players. Three lives each. Six cards. Choose the round timer in Settings.',
    rules: 'Play each card once before your hand refreshes. Loop the outer track. No safe squares or bonus turns. Captured pieces stay out. Last player standing wins. All moves resolve together.',
  },
};

export const NUMBERS = [1, 2, 3, 4, 5, 6];
const name = c => COLOR_META[c].name;
const square = (c, p) => (COLOR_META[c].startIndex + p) % MAIN_TRACK.length;
const mapSeats = (order, fn) => Object.fromEntries(order.map(c => [c, fn(c)]));
export const contenders = s => s.turnOrder.filter(c => !s.strategy.out.includes(c));

export function strategyBoard(state, matchNumber = 0) {
  const mode = MODES[state.rules.matchFormat];
  const order = activeSeatColors(state);
  const gap = 52 / (order.length || 1);
  const rotation = matchNumber % (order.length || 1);
  const tokens = mapSeats(Object.keys(state.seats), c => {
    // Leave comparable gaps even when one corner is empty.
    const offset = mode.arena && order.includes(c)
      ? (Math.round((order.indexOf(c) + rotation) * gap) - Math.round(rotation * gap) - COLOR_META[c].startIndex + 52) % 52 : 0;
    return Array.from({ length: 4 }, (_, i) => i < mode.pieces ? (offset + i * 3) % 52 : -1);
  });
  return { ...state, tokens, strategy: { arena: !!mode.arena, pieces: mode.pieces } };
}

// Enumerate directed cycles in a stable order. The host advances the private
// rotation between matches, independently of the public starting seat.
function contracts(order, rotation) {
  const [first, ...rest] = order;
  const permutations = items => !items.length ? [[]] : items.flatMap(c =>
    permutations(items.filter(x => x !== c)).map(tail => [c, ...tail]));
  const cycles = permutations(rest);
  const ring = [first, ...cycles[rotation % cycles.length]];
  return mapSeats(ring, c => ring[(ring.indexOf(c) + 1) % ring.length]);
}

export function startStrategy(lobby, rotation = 0) {
  const id = lobby.rules.matchFormat;
  const mode = MODES[id];
  const active = activeSeatColors(lobby);
  if (!mode || active.length < mode.min) return { error: 'More players are needed.', state: lobby };
  const base = cloneState(lobby);
  base.rules.teamMode = false;
  // Only initialize the shared seat, telemetry and match fields. No die is drawn.
  const { state } = startGame(base, () => 0);
  const matchNumber = (lobby.strategy?.matchNumber ?? -1) + 1;
  const s = strategyBoard(state, matchNumber);
  const next = lobby.strategy ? active.indexOf(lobby.strategy.first) + 1 : 0;
  s.currentColor = active[next % active.length];
  s.turnPhase = 'strategy';
  s.turnOrder = active;
  Object.assign(s.strategy, {
    first: s.currentColor, matchNumber, quiet: 0, round: 0, ring: 52, played: [],
    tired: [], shields: [], blocked: {}, stars: mapSeats(active, () => []),
    firstHome: {}, lastHit: {}, hitColors: [], roundMoves: {}, kept: mapSeats(active, () => 0),
    simultaneous: !!mode.arena || id === 'mind', dealing: id === 'assassin', out: [], locked: [], reveal: {}, offers: {}, allies: {}, penalties: [],
    hands: mode.cards ? mapSeats(active, () => [...NUMBERS]) : {},
  });
  s.strategyPrivate = { picks: {}, targets: {}, rotation };
  s.lastEvent.message = s.strategy.simultaneous ? 'Everyone chooses in secret.' : name(s.currentColor) + ' starts.';
  return { state: s };
}

export function seatFor(s, id) {
  return s.turnOrder.find(c => s.seats[c].type === 'human' && s.seats[c].ownerId === id);
}

export function privateView(s, id) {
  const c = seatFor(s, id);
  if (!c) return {};
  return { myTarget: s.strategyPrivate?.targets[c], myPick: s.strategyPrivate?.picks[c]?.n ?? s.strategyPrivate?.picks[c] };
}

// A new authority never inherits private choices. Reopen the interrupted
// simultaneous decision on its existing clock. A new contract uses fresh codes.
export function restoreStrategyAuthority(s, rotation) {
  if (!s.strategy || s.strategyPrivate || s.phase !== 'playing') return;
  s.strategyPrivate = { targets: {}, picks: {}, rotation };
  if (s.rules.matchFormat === 'assassin') s.strategy.dealing = true;
  s.strategy.locked = [];
  delete s.myTarget;
  delete s.myPick;
}

export function ringCells(size) {
  // Nested sets keep every closed square closed, in all four quadrants.
  const offsets = { 28: [0,2,4,6,8,10,12], 16: [0,4,6,10], 8: [0,6], 4: [0] }[size];
  if (!offsets) return MAIN_TRACK.map((_, i) => i);
  return [0,13,26,39].flatMap(base => offsets.map(n => base + n));
}

function arenaPath(s, color, pos, steps) {
  const cells = ringCells(s.strategy.ring);
  const start = cells.indexOf(square(color, pos));
  return Array.from({ length: steps }, (_, i) =>
    (cells[(start + i + 1) % cells.length] - COLOR_META[color].startIndex + 52) % 52);
}

export function moveLimit(g, color) {
  if (g.penalties.includes(color)) return 2;
  if (g.tired.includes(color)) return g.allies[color] ? 4 : 2;
  return 6;
}

export function strategyMoves(s, color, n) {
  const g = s.strategy;
  if (!NUMBERS.includes(n) || !contenders(s).includes(color) || s.rules.matchFormat === 'mind') return [];
  if (g.hands[color] && !g.hands[color].includes(n)) return [];
  if (g.dealing || g.locked.includes(color) || g.played.includes(color)) return [];
  if (n > moveLimit(g, color)) return [];
  const moves = [];
  for (const [tokenIndex, fromPos] of s.tokens[color].entries()) {
    if (fromPos < 0 || fromPos === FINISH_POS) continue;
    const path = g.arena ? arenaPath(s, color, fromPos, n) : null;
    const toPos = path ? path.at(-1) : fromPos + n;
    if (toPos > FINISH_POS) continue;
    const dest = square(color, toPos);
    const captures = [];
    if (g.arena ? g.round > 0 : toPos < 51 && !SAFE_TRACK_INDICES.has(dest)) {
      for (const other of contenders(s)) {
        if (other === color || g.allies[color]?.color === other) continue;
        if (s.rules.matchFormat === 'assassin' && other !== (s.strategyPrivate?.targets[color] ?? s.myTarget)) continue;
        s.tokens[other].forEach((pos, i) => {
          if (pos < 0 || (!g.arena && pos >= 51)) return;
          if (square(other, pos) === dest) captures.push({ color: other, tokenIndex: i });
        });
      }
    }
    moves.push({ tokenIndex, fromPos, toPos, captures, finishes: !g.arena && toPos === FINISH_POS, steps: n, arena: g.arena, path });
  }
  return moves;
}

function eliminate(s, color) {
  const targets = s.strategyPrivate.targets;
  for (const hunter of Object.keys(targets)) {
    if (targets[hunter] !== color) continue;
    targets[hunter] = targets[color] !== hunter ? targets[color]
      : contenders(s).find(c => c !== hunter && c !== color);
  }
  delete targets[color];
  s.strategy.out.push(color);
  s.tokens[color].fill(-1);
}

function finish(s, order, winners = [order[0]]) {
  s.strategy.winners = winners;
  s.rankings = [...order, ...s.strategy.out.slice().reverse()];
  s.phase = 'finished';
  s.currentColor = order[0];
  s.turnPhase = 'roll';
  s.strategyPrivate = { picks: {}, targets: {} };
}

function finishByScore(s, colors, score) {
  const order = [...colors].sort((a, b) => score(b) - score(a));
  finish(s, order, order.filter(c => score(c) === score(order[0])));
}

function completeRaceRound(s) {
  const g = s.strategy;
  const progress = c => s.tokens[c].reduce((sum, pos) => sum + Math.max(pos, 0), 0);
  // played is already in clockwise order, so a tied bid keeps priority.
  // Excluding the closer prevents a double turn, even in a two-seat game.
  const chess = s.rules.matchFormat === 'chess';
  const eligible = g.played.slice(0, -1).filter(c => g.roundMoves[c] > 0);
  if (eligible.length) {
    const better = (a,b) => chess ? g.roundMoves[a] > g.roundMoves[b] : g.roundMoves[a] < g.roundMoves[b];
    s.currentColor = eligible.reduce((a,b) => better(b,a) ? b : a);
  }
  g.roundMoves = {};
  g.played = [];
  g.round++;
  if (s.turnOrder.some(c => progress(c) === g.pieces * FINISH_POS) || g.round >= 60) {
    if (!chess) return finishByScore(s, s.turnOrder, c => 100 * progress(c) + g.kept[c]);
    // Lexicographic scoring. Each extra step beats four stars and a 60-round lead.
    finishByScore(s, s.turnOrder, c => 500 * progress(c) + 100 * g.stars[c].length + (61 - (g.firstHome[c] || 61)));
  }
}

function advance(s, color, steps = 0) {
  const g = s.strategy;
  s.rollCount++;
  g.played.push(color);
  g.roundMoves[color] = steps;
  const start = s.turnOrder.indexOf(color);
  s.currentColor = s.turnOrder[(start + 1) % s.turnOrder.length];
  g.offered = false;
  g.penalties = g.penalties.filter(c => c !== color);
  for (const [c, pact] of Object.entries(g.allies)) {
    if (pact.until > s.rollCount) continue;
    g.kept[c]++;
    if (!g.shields.includes(c)) g.shields.push(c);
    g.tired = g.tired.filter(x => x !== c);
    delete g.allies[c];
  }
  if (g.played.length === s.turnOrder.length) completeRaceRound(s);
  delete g.offers[s.currentColor];
}

function spendCard(g, c, n) {
  const hand = g.hands[c];
  if (!hand) return;
  hand.splice(hand.indexOf(n), 1);
  if (!hand.length) g.hands[c] = [...NUMBERS];
}

// Moves are based on one board snapshot. Build the complete hit list before
// removing anything, so even a player caught this round gets their attack.
function resolveArena(s) {
  const g = s.strategy;
  const alive = contenders(s);
  const picks = s.strategyPrivate.picks;
  const targets = s.strategyPrivate.targets;
  const assassin = s.rules.matchFormat === 'assassin';
  const moves = {};
  for (const c of alive) {
    const { n, tokenIndex } = picks[c];
    moves[c] = strategyMoves(s, c, n).find(m => m.tokenIndex === tokenIndex);
  }
  for (const c of alive) {
    const m = moves[c];
    s.tokens[c][m.tokenIndex] = m.toPos;
    spendCard(g, c, m.steps);
  }
  const hits = new Map();
  if (g.round > 0) for (const c of alive) {
    const dest = square(c, moves[c].toPos);
    for (const rival of alive) {
      if (rival === c || (assassin && targets[c] !== rival)) continue;
      s.tokens[rival].forEach((pos, i) => {
        if (pos < 0 || square(rival, pos) !== dest) return;
        if (!assassin && i === moves[rival].tokenIndex && moves[c].steps <= moves[rival].steps) return;
        const key = rival + '/' + i;
        if (!hits.has(key)) hits.set(key, { rival, i, hunters: [] });
        hits.get(key).hunters.push(c);
      });
    }
  }
  for (const { rival, i, hunters } of hits.values()) {
    if (assassin) s.tokens[rival].fill(-1);
    else s.tokens[rival][i] = -1;
    for (const c of hunters) {
      s.capturesCount[c]++;
      g.lastHit[c] = g.round + 1;
    }
  }
  g.hitColors = [...new Set([...hits.values()].map(hit => hit.rival))];
  const out = alive.filter(c => s.tokens[c].every(pos => pos < 0));
  const left = alive.filter(c => !out.includes(c));
  g.round++;
  s.rollCount++;
  g.quiet = hits.size ? 0 : g.quiet + 1;
  let message = alive.map(c => name(c) + ' ' + moves[c].steps).join(' · ');
  if (!left.length) {
    finish(s, alive, alive);
    return 'Mutual elimination.';
  }
  for (const c of out) eliminate(s, c);
  s.currentColor = left[0];
  if (out.length) message = out.map(name).join(' & ') + ' out.';
  else if (hits.size) message = [...hits.values()].map(h => name(h.rival)).join(', ') + ' hit.';
  if (left.length === 1) finish(s, left);
  else if (g.quiet >= 4) {
    const smaller = { 52: 28, 28: 16, 16: 8, 8: 4 }[g.ring];
    if (!smaller) {
      // A hit removes at least one of 16 pieces. Even with quiet rounds
      // between hits the match lasts fewer than 100 rounds.
      finishByScore(s, left, c => 10000 * s.tokens[c].filter(p => p >= 0).length +
        100 * s.capturesCount[c] - (g.lastHit[c] || 0));
      return 'Final ring. Lives, captures, then earliest last hit.';
    }
    g.ring = smaller;
    g.quiet = 0;
    const cells = ringCells(smaller);
    for (const c of left) {
      s.tokens[c] = s.tokens[c].map(pos => {
        if (pos < 0) return pos;
        const dest = cells.find(x => x >= square(c, pos)) ?? 0;
        return (dest - COLOR_META[c].startIndex + 52) % 52;
      });
    }
    message = 'Ring shrank to ' + smaller + ' squares.';
  }
  return message;
}

function resolveRound(s) {
  const g = s.strategy;
  g.locked = [];
  if (!g.arena) return resolvePicks(s);
  if (g.dealing) {
    const sum = Object.values(s.strategyPrivate.picks).reduce((a,b) => a + b, 0);
    const alive = contenders(s);
    if (alive.length === 3) {
      s.strategyPrivate.targets = mapSeats(alive, c => {
        const rivals = alive.filter(x => x !== c);
        const choice = s.strategyPrivate.picks[c];
        return choice ? rivals[choice - 1] : alive[(alive.indexOf(c) + 1) % alive.length];
      });
    } else {
      s.strategyPrivate.targets = contracts(alive, s.strategyPrivate.rotation + sum);
    }
    s.strategyPrivate.picks = {};
    g.dealing = false;
    s.rollCount++;
    return 'Targets assigned. Check yours.';
  }
  const message = resolveArena(s);
  s.strategyPrivate.picks = {};
  return message;
}

function resolvePicks(s) {
  const g = s.strategy;
  const picks = s.strategyPrivate.picks;
  const total = {};
  for (const n of Object.values(picks)) total[n] = (total[n] || 0) + 1;
  const unique = Object.values(picks).some(n => n && total[n] === 1);
  const boost = !unique && g.quiet >= 1;
  g.quiet = unique || boost ? 0 : g.quiet + 1;
  g.blocked = {};
  const score = {};
  const fresh = new Set(s.turnOrder.filter(c => picks[c] && total[picks[c]] === 1 && picks[c] !== g.reveal[c]).map(c => picks[c]));
  g.gains = {};
  for (const c of s.turnOrder) {
    const n = picks[c];
    if (n && total[n] > 1) g.blocked[c] = n;
    const steal = fresh.has(n + 1) ? 2 : 0;
    const loss = fresh.has(n - 1) ? 2 : 0;
    if (!n) g.gains[c] = 0;
    else if (boost) g.gains[c] = 2;
    else if (total[n] > 1) g.gains[c] = 0;
    else if (g.reveal[c] === n) g.gains[c] = 1;
    else g.gains[c] = n + steal - loss;
    score[c] = s.tokens[c][0] + g.gains[c];
    s.tokens[c][0] = Math.min(FINISH_POS, score[c]);
  }
  g.round++;
  g.reveal = picks;
  s.strategyPrivate.picks = {};
  g.locked = [];
  s.rollCount++;
  const order = [...s.turnOrder].sort((a, b) => score[b] - score[a] || picks[b] - picks[a]);
  if (score[order[0]] >= FINISH_POS) finish(s, order,
    order.filter(c => score[c] === score[order[0]] && (boost || picks[c] === picks[order[0]])));
  else if (s.rollCount >= 60) finishByScore(s, s.turnOrder, c => score[c]);
  if (boost) return 'Stalemate. All submitted picks move 2.';
  return s.turnOrder.map(c => name(c) + (picks[c] ? ' +' + g.gains[c] : ' missed')).join(' · ');
}

function pact(s, c, action) {
  const g = s.strategy;
  const other = action.other;
  if (other === c || !s.turnOrder.includes(other)) return;
  if (action.kind === 'break' && g.allies[c]?.color === other) {
    delete g.allies[c];
    delete g.allies[other];
    g.shields = g.shields.filter(x => x !== c);
    g.penalties.push(c);
    return name(c) + ' broke the pact. Next move limited to 2.';
  }
  if (g.allies[c] || g.allies[other] || g.penalties.includes(c) || g.penalties.includes(other)) return;
  if (action.kind === 'offer' && s.currentColor === c && !g.offered && !s.seats[other].away) {
    g.offered = true;
    g.offers[c] = other;
    return name(c) + ' offered ' + name(other) + ' a pact.';
  }
  if (action.kind !== 'accept' || g.offers[other] !== c) return;
  const until = s.rollCount + 2 * s.turnOrder.length;
  g.allies[c] = { color: other, until };
  g.allies[other] = { color: c, until };
  for (const [a,b] of Object.entries(g.offers)) if ([c,other].includes(a) || [c,other].includes(b)) delete g.offers[a];
  return name(c) + ' and ' + name(other) + ' are allies.';
}

function result(s, message, type = 'strategy') {
  s.seq++;
  if (s.phase === 'finished') {
    type = 'match_finished';
    message += ' ' + s.strategy.winners.map(name).join(' & ') + (s.strategy.winners.length > 1 ? ' tie.' : ' wins.');
  }
  s.lastEvent = { type, message, color: s.currentColor };
  return { state: s, event: s.lastEvent };
}

// Invalid, stale or duplicate requests have no effects.
export function playStrategy(state, color, action, automatic = false) {
  if (state.phase !== 'playing' || !state.strategy || !contenders(state).includes(color) || !action) return;
  const s = cloneState(state);
  const g = s.strategy;
  const id = s.rules.matchFormat;
  const { kind, n, tokenIndex } = action;
  if (g.simultaneous) {
    if (g.locked.includes(color)) return;
    if (id === 'mind' || g.dealing) {
      if (kind !== 'pick' || g.blocked[color] === n || !(NUMBERS.includes(n) || (automatic && n === 0))) return;
      if (g.dealing && contenders(s).length === 3 && n > 2) return;
      s.strategyPrivate.picks[color] = n;
    } else {
      if (kind !== 'move' || !strategyMoves(s, color, n).some(m => m.tokenIndex === tokenIndex)) return;
      s.strategyPrivate.picks[color] = { n, tokenIndex };
    }
    g.locked.push(color);
    if (g.locked.length === contenders(s).length) return result(s, resolveRound(s), 'reveal');
    return result(s, name(color) + ' locked in.', 'locked');
  }
  if (id === 'betrayal' && ['offer','accept','break'].includes(kind)) {
    const message = pact(s, color, action);
    return message && result(s, message, 'pact');
  }
  if (s.currentColor !== color) return;
  if (kind === 'skip' && automatic) {
    advance(s, color);
    return result(s, name(color) + ' missed a turn.');
  }
  let message;
  const hand = g.hands[color];
  if (kind === 'discard' && hand?.includes(n) && !hand.some(k => strategyMoves(s, color, k).length)) {
    message = name(color) + ' discarded ' + n + '.';
  } else {
    if (kind !== 'move') return;
    const move = strategyMoves(s, color, n).find(m => m.tokenIndex === tokenIndex);
    if (!move) return;
    if (id === 'betrayal') {
      g.tired = g.tired.filter(c => c !== color);
      if (n >= 5) g.tired.push(color);
    }
    if (id === 'chess' && move.finishes && !g.firstHome[color]) g.firstHome[color] = g.round + 1;
    if (id === 'chess' && move.toPos < 51) {
      const dest = square(color, move.toPos);
      if (STAR_TRACK_INDICES.has(dest) && !g.stars[color].includes(dest)) g.stars[color].push(dest);
    }
    s.tokens[color][tokenIndex] = move.toPos;
    s.lastMove = { ...move, color, seq: s.seq + 1 };
    message = name(color) + ' moved ' + n + '.';
    const protectedColors = new Set(g.shields);
    for (const hit of move.captures) {
      if (protectedColors.has(hit.color)) {
        g.shields = g.shields.filter(c => c !== hit.color);
        message = name(hit.color) + ' blocked a hit.';
        continue;
      }
      s.capturesCount[color]++;
      s.tokens[hit.color][hit.tokenIndex] = Math.floor(s.tokens[hit.color][hit.tokenIndex] / 13) * 13;
      message = name(color) + ' caught ' + name(hit.color) + '.';
    }
  }
  spendCard(g, color, n);
  advance(s, color, kind === 'move' ? n : 0);
  if (!g.played.length && s.phase === 'playing') message += ' ' + name(s.currentColor) + ' opens.';
  return result(s, message);
}

export function removeStrategySeat(state, color) {
  const s = cloneState(state);
  const g = s.strategy;
  const alive = contenders(s);
  if (!s.turnOrder.includes(color) || alive.length <= 1) return { error: 'Inactive seat' };
  if (!g.out.includes(color)) eliminate(s, color);
  if (g.dealing && alive.length === 4) {
    g.locked = [];
    s.strategyPrivate.picks = {};
  }
  if (s.currentColor === color) {
    const index = s.turnOrder.indexOf(color);
    s.currentColor = [...s.turnOrder.slice(index + 1), ...s.turnOrder.slice(0,index)].find(c => !g.out.includes(c));
    delete g.offers[s.currentColor];
    g.offered = false;
    if (!g.simultaneous) s.rollCount++;
  }
  g.played = g.played.filter(c => c !== color);
  s.turnOrder = s.turnOrder.filter(c => c !== color);
  g.out = g.out.filter(c => c !== color);
  Object.assign(s.seats[color], { type: 'empty', ownerId: null, label: '', replacedOwnerId: null });
  delete s.strategyPrivate.picks[color];
  g.locked = g.locked.filter(c => c !== color);
  delete g.allies[g.allies[color]?.color];
  delete g.allies[color];
  delete g.offers[color];
  for (const c of s.turnOrder) if (g.offers[c] === color) delete g.offers[c];
  if (contenders(s).length === 1) finish(s, contenders(s));
  else if (g.simultaneous && g.locked.length === contenders(s).length) resolveRound(s);
  else if (!g.simultaneous && g.played.length === s.turnOrder.length) {
    completeRaceRound(s);
    delete g.offers[s.currentColor];
  }
  return result(s, name(color) + ' left.', 'player_removed');
}

export function automaticAction(s, c) {
  // Cycle bot tactics on rematches. A timeout uses the same policy for every human.
  const bot = s.seats[c].type === 'bot';
  const count = s.turnOrder.length;
  // In turn-based races every tactic gets each starting position before
  // rotating. Otherwise the same style would always open the race.
  const offset = s.strategy.simultaneous ? s.strategy.matchNumber : Math.floor(s.strategy.matchNumber / count);
  const role = bot ? (s.turnOrder.indexOf(c) + offset) % count : 0;
  if (s.rules.matchFormat === 'mind' || s.strategy.dealing) {
    if (!bot) return { kind: 'pick', n: 0 };
    if (s.strategy.dealing) {
      const alive = contenders(s);
      if (alive.length === 3) {
        const target = alive[(alive.indexOf(c) + (role === 1 ? 2 : 1)) % 3];
        return { kind: 'pick', n: alive.filter(x => x !== c).indexOf(target) + 1 };
      }
      return { kind: 'pick', n: 1 + role };
    }
    // Forecast only from public picks. Never inspect other locked choices.
    const rivals = s.turnOrder.filter(x => x !== c);
    const forecast = rivals.map(x => {
      const last = s.strategy.reveal[x];
      return s.strategy.blocked[x] === 6 ? 5 : last || 6;
    });
    const options = NUMBERS.filter(n => n !== s.strategy.blocked[c] && n !== s.strategy.reveal[c]);
    const score = n => {
      const counter = forecast.includes(n + 1) ? 3 : 0;
      const risk = forecast.includes(n) ? 3 : forecast.includes(n - 1) ? 2 : 0;
      const preference = n === 6 - ((role + (role + 1) * s.rollCount) % 4) ? 5 : 0;
      return n + counter - risk + preference;
    };
    return { kind: 'pick', n: options.sort((a,b) => score(b) - score(a))[0] };
  }
  if (bot && s.rules.matchFormat === 'betrayal') {
    const g = s.strategy;
    const incoming = Object.keys(g.offers).find(x => g.offers[x] === c);
    if (incoming) return { kind: 'accept', other: incoming };
    // Invite a trailing rival periodically. One offer per turn, even if declined.
    if (!g.allies[c] && !g.offered && !g.penalties.includes(c) && (g.round + role) % 4 === 2) {
      const progress = x => s.tokens[x][0] + s.tokens[x][1];
      const i = s.turnOrder.indexOf(c);
      const rivals = [...s.turnOrder.slice(i + 1), ...s.turnOrder.slice(0, i)];
      const other = rivals.filter(x => !g.allies[x] &&
        !g.penalties.includes(x) && !s.seats[x].away).sort((a,b) => progress(a) - progress(b))[0];
      if (other) return { kind: 'offer', other };
    }
  }
  const hand = s.strategy.hands[c] || NUMBERS;
  const moves = hand.flatMap(n => strategyMoves(s, c, n));
  const score = m => {
    const safe = m.toPos >= 51 || SAFE_TRACK_INDICES.has(square(c, m.toPos));
    if (s.strategy.arena) {
      // Vary pursuit and escape paths without consulting hidden moves.
      const turn = s.strategy.round;
      const preferred = (role + (role % 2 ? turn : 0)) % s.strategy.pieces;
      const stride = 6 - ((turn + role) * (role + 1)) % 5;
      return 1000 * m.captures.length - 10 * Math.abs(m.steps - stride) +
        (m.tokenIndex === preferred ? 8 : 0) - m.tokenIndex;
    }
    const dest = square(c, m.toPos);
    const star = s.rules.matchFormat === 'chess' && m.toPos < 51 &&
      STAR_TRACK_INDICES.has(dest) && !s.strategy.stars[c].includes(dest);
    const sprintCost = s.rules.matchFormat === 'betrayal' && m.steps >= 5 && !s.strategy.allies[c] ? 21 : 0;
    const safety = [20, 12, 28, 35][role] || 20;
    const progress = role === 2 ? -m.fromPos : m.fromPos * 2;
    return (role === 1 ? 40 : 25) * m.captures.length + 500 * Number(m.finishes) +
      10 * m.steps + progress + (safe ? safety : 0) + (star ? (role % 2 ? 16 : 48) : 0) - sprintCost;
  };
  const best = moves.sort((a, b) => score(b) - score(a))[0];
  return best ? { kind: 'move', n: best.steps, tokenIndex: best.tokenIndex } : { kind: 'discard', n: hand[0] };
}
