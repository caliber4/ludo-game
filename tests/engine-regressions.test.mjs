import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertFairDice } from './helpers/dice.mjs';
import {
  COLORS, FINISH_POS as F, HOME_COL_START, applyMove, applyRoll, chooseBotMove, createLobbyState,
  finishRushMatch, getLegalMoves, getMoveLegs, getMovePathCoords, isTokenShielded, removePlayer, startGame,
} from '../js/ludo-engine.js';

const Y = -1;
const ROLL_TURBO = () => 0.1;
const ROLL_SLIP = () => 0.3;
const ROLL_SHIELD = () => 0.85;
const ROLL_SWAP = () => 0.96;

function match(rules = {}, { seats = 2, tokens = {}, mysteryAt = null } = {}) {
  const lobby = createLobbyState('p1');
  if (seats === 4) for (const c of COLORS) lobby.seats[c].type = 'human';
  Object.assign(lobby.rules, rules);
  const { state, error } = startGame(lobby, () => 0.4);
  assert.equal(error, null);
  Object.assign(state.tokens, tokens);
  if (mysteryAt !== null) state.mysteryTiles = [{ globalIdx: mysteryAt, ttl: 20 }, { globalIdx: 45, ttl: 20 }];
  return state;
}
const play = (state, die, token = 0, rng = null) => applyMove(applyRoll(state, die).state, token, rng);

test('2v2 names the team that finished, even when an opponent finished first', () => {
  const s = match({ matchFormat: 'classic', teamMode: true }, {
    seats: 4, tokens: { emerald: [F, F, F, F], ruby: [F, F, F, F], saffron: [F, F, F, 55] },
  });
  s.rankings = ['emerald', 'ruby'];
  s.currentColor = 'saffron';
  const { state, event } = play(s, 1, 3);
  assert.equal(event.message, 'Red & Yellow win the 2v2 match.');
  assert.deepEqual(state.rankings, ['ruby', 'saffron', 'emerald', 'sapphire']);
});

test('Rush ranks by points when a player brings every token home early', () => {
  const s = match({ matchFormat: 'rush' }, { tokens: { ruby: [F, F, F, 55] } });
  s.telemetry.score.ruby = 200;
  s.telemetry.score.saffron = 900;
  const { state, event } = play(s, 1, 3);
  assert.deepEqual(state.rankings, ['saffron', 'ruby']);
  assert.match(event.message, /^Yellow wins with 900 points/);
});

test('Rush with Quick win still goes to the first finisher', () => {
  const s = match({ matchFormat: 'rush', firstWinnerEnds: true }, { tokens: { ruby: [F, F, F, 55] } });
  s.telemetry.score.saffron = 900;
  assert.equal(play(s, 1, 3).state.rankings[0], 'ruby');
});

test('Removing a player from Rush still ranks the rest by points', () => {
  const s = match({ matchFormat: 'rush' }, { seats: 4, tokens: { ruby: [F, F, F, F], sapphire: [F, F, F, F] } });
  s.rankings = ['ruby', 'sapphire'];
  Object.assign(s.telemetry.score, { ruby: 300, sapphire: 100, saffron: 900 });
  assert.deepEqual(removePlayer(s, 'emerald').state.rankings, ['saffron', 'ruby', 'sapphire']);
});

test('2v2 Rush expiry ranks by team points, not by who finished first', () => {
  const s = match({ matchFormat: 'rush', teamMode: true }, { seats: 4, tokens: { emerald: [F, F, F, F] } });
  s.rankings = ['emerald'];
  Object.assign(s.telemetry.score, { ruby: 500, saffron: 500, emerald: 300, sapphire: 10 });
  const { state, event } = finishRushMatch(s);
  assert.deepEqual(state.rankings, ['ruby', 'saffron', 'emerald', 'sapphire']);
  assert.match(event.message, /Red & Yellow win with 1000 points/);
});

test('2v2 Rush keeps partners together when team points tie', () => {
  const s = match({ matchFormat: 'rush', teamMode: true }, { seats: 4 });
  Object.assign(s.telemetry.score, { ruby: 400, saffron: 100, emerald: 300, sapphire: 200 });
  const top = finishRushMatch(s).state.rankings.slice(0, 2).sort().join();
  assert.ok(['ruby,saffron', 'emerald,sapphire'].includes(top), top);
});

test('Mystery Shield survives the bonus roll of the same turn and ends on the next turn', () => {
  const s = match({ mysteryTilesEnabled: true }, {
    mysteryAt: 4, tokens: { ruby: [1, -1, -1, -1], saffron: [30, 5, -1, -1] },
  });
  let r = play(s, 3, 0, ROLL_SHIELD).state;
  r = applyRoll(r, 2).state;
  assert.equal(isTokenShielded(r, 'ruby', 0), true);
  r = applyMove(r, 0, ROLL_SHIELD).state;
  assert.equal(r.currentColor, 'saffron');
  assert.equal(isTokenShielded(r, 'ruby', 0), true);
  r = play(r, 1, 1).state;
  assert.equal(r.currentColor, 'ruby');
  assert.equal(isTokenShielded(r, 'ruby', 0), false);
});

test('Mystery Swap never puts a token in a home lane', () => {
  const s = match({ mysteryTilesEnabled: true, captureToHome: true }, {
    mysteryAt: 4, tokens: { ruby: [1, -1, -1, -1], saffron: [25, -1, -1, -1] },
  });
  const { state } = play(s, 3, 0, ROLL_SWAP);
  assert.ok(state.tokens.ruby[0] < HOME_COL_START);
  assert.ok(state.tokens.saffron[0] < HOME_COL_START);
});

test('Mystery Swap never sends the player who opened it backwards', () => {
  const s = match({ mysteryTilesEnabled: true }, {
    mysteryAt: 44, tokens: { ruby: [41, -1, -1, -1], saffron: [29, -1, -1, -1] },
  });
  assert.ok(play(s, 3, 0, ROLL_SWAP).state.tokens.ruby[0] >= 44);
});

test('Mystery Slip animates to the tile, then one direct step back', () => {
  const s = match({ mysteryTilesEnabled: true }, { mysteryAt: 11, tokens: { ruby: [10, -1, -1, -1] } });
  const move = play(s, 1, 0, ROLL_SLIP).state.lastMove;
  const legs = getMoveLegs(move);
  assert.deepEqual(legs.map((l) => [l.fromPos, l.toPos, l.direct]), [[10, 11, false], [11, 9, true]]);
  assert.equal(getMovePathCoords('ruby', 0, legs[0].fromPos, legs[0].toPos).length, 1);
});

test('Move legs give each capture to the leg that made it', () => {
  const s = match({ mysteryTilesEnabled: true }, {
    mysteryAt: 4, tokens: { ruby: [1, -1, -1, -1], saffron: [30, 33, -1, -1] },
  });
  const legs = getMoveLegs(play(s, 3, 0, ROLL_TURBO).state.lastMove);
  assert.deepEqual(legs.map((l) => l.captured.map((h) => h.tokenIndex)), [[0], [1]]);
});

test('A greed penalty is a direct step back, not a lap', () => {
  const s = match({ greedPenaltyEnabled: true }, { tokens: { ruby: [10, -1, -1, -1] } });
  s.consecutiveSixes = 2;
  const legs = getMoveLegs(applyRoll(s, 6).state.lastMove);
  assert.deepEqual(legs.map((l) => [l.fromPos, l.toPos, l.direct]), [[10, 4, true]]);
});

test('A Turbo capture claims the bounty and sets up revenge', () => {
  const s = match({ mysteryTilesEnabled: true, bountyEnabled: true }, {
    mysteryAt: 4, tokens: { ruby: [1, -1, -1, -1], saffron: [33, -1, -1, -1] },
  });
  const { state, event } = play(s, 3, 0, ROLL_TURBO);
  assert.equal(event.type, 'capture');
  assert.equal(event.bountyClaimed, true);
  assert.equal(state.capturesCount.ruby, 1);
  assert.equal(state.telemetry.lastCapturer.saffron, 'ruby');
  assert.equal(state.telemetry.nemesis.ruby.saffron, 1);
});

test('Messages only promise a bonus roll when one is granted', () => {
  const tokens = { ruby: [1, 55, -1, -1], saffron: [30, -1, -1, -1] };
  const off = match({ captureBonus: false, finishBonus: false }, { tokens });
  assert.doesNotMatch(play(off, 3, 0).event.message, /bonus/i);
  assert.doesNotMatch(play(off, 1, 1).event.message, /bonus/i);
  const on = match({}, { tokens });
  assert.match(play(on, 3, 0).event.message, /Bonus roll/);
  assert.match(play(on, 1, 1).event.message, /Bonus roll/);
});

test('Drawing level does not take the lead, passing does', () => {
  const s = match({}, { tokens: { ruby: [5, -1, -1, -1], saffron: [9, -1, -1, -1] } });
  s.telemetry.leaderColor = 'saffron';
  assert.equal(play(s, 4).event.leadChanged, false);
  assert.equal(play(s, 5).event.leadChanged, true);
});

/** Rolls `count` times from the same position with a fresh set each time, and returns the share of `face`. */
function shareOf(face, state, count = 6000) {
  const rng = seeded(7);
  let hits = 0;
  for (let i = 0; i < count; i += 1) {
    const s = structuredClone(state);
    s.diceBags[s.currentColor] = [1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6];
    if (applyRoll(s, null, rng).event.dice === face) hits += 1;
  }
  return hits / count;
}

function seeded(seed) {
  let n = seed;
  return () => {
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('New matches use the lively dice', () => {
  assert.equal(match().rules.diceMode, 'lively');
});

test('Lively dice give every player the same share of each number', () => {
  const rng = seeded(11);
  for (let game = 0; game < 12; game += 1) {
    let s = match({}, { seats: 4 });
    while (s.phase === 'playing') {
      s = s.turnPhase === 'roll'
        ? applyRoll(s, null, rng).state
        : applyMove(s, chooseBotMove(s, s.currentColor, rng), rng).state;
      for (const c of COLORS) {
        const counts = s.telemetry.rollHistogram[c];
        assertFairDice(counts, c);
      }
    }
  }
});

test('Lively dice free a trapped player sooner, without making a 6 certain', () => {
  const share = shareOf(6, match());
  assert.ok(share > 0.35 && share < 0.55, `6 came up ${share}`);
});

test('Just after a capture, lively dice give plain capture odds to both chaser and leader', () => {
  const settle = (s) => { s.rollCount = 60; s.director.story.lastHitAt = { emerald: 60 }; return s; };
  const chase = settle(match({}, { tokens: { ruby: [10, 0, 0, Y], saffron: [38, 30, Y, Y] } }));
  assert.equal(getLegalMoves(chase, 'ruby', 2)[0].captures.length, 1);
  assert.ok(Math.abs(shareOf(2, chase) - 1 / 6) < 0.02);
  const ahead = settle(match({}, { tokens: { ruby: [10, 40, 0, Y], saffron: [38, Y, Y, Y] } }));
  assert.equal(getLegalMoves(ahead, 'ruby', 2)[0].captures.length, 1);
  assert.ok(Math.abs(shareOf(2, ahead) - 1 / 6) < 0.02);
});

test('A third 6 in a row is never made more likely', () => {
  const s = match({}, { tokens: { ruby: [50, 10, Y, Y] } });
  s.consecutiveSixes = 2;
  assert.ok(shareOf(6, s) <= 0.18);
});
