import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertFairDice } from './helpers/dice.mjs';
import {
  COLORS, ENDING_TEXT, describeMoment, FINISH_POS as F, MOMENT_TEXT, SITUATION_IDS, applyMove, applyRoll, chooseBotMove, createLobbyState, startGame,
} from '../js/ludo-engine.js';

const Y = -1;

/** A match with Red to roll. Board squares: a Yellow piece at 30 sits 3 ahead of a Red piece at 1. */
function setup({ seats = 2, rules = {}, tokens = {}, rollCount, story = {}, director = {}, telemetry = {}, ...state } = {}) {
  const lobby = createLobbyState('p1');
  lobby.rules.matchFormat = 'classic';
  if (seats === 4) for (const c of COLORS) lobby.seats[c].type = 'human';
  Object.assign(lobby.rules, rules);
  const started = startGame(lobby, () => 0.4);
  assert.equal(started.error, null);
  const s = started.state;
  for (const c of COLORS) if (tokens[c]) s.tokens[c] = [...tokens[c], Y, Y, Y, Y].slice(0, 4);
  Object.assign(s, state);
  if (rollCount !== undefined) s.rollCount = rollCount;
  for (const [key, value] of Object.entries(telemetry)) {
    s.telemetry[key] = typeof value === 'object' ? { ...s.telemetry[key], ...value } : value;
  }
  Object.assign(s.director, director);
  for (const [key, value] of Object.entries(story)) {
    s.director.story[key] = value && typeof value === 'object' && !Array.isArray(value)
      ? { ...s.director.story[key], ...value } : value;
  }
  return s;
}

/** Situations named by a roll of `die`, or by moving `token` after it. */
function situationsOf({ die, token, ...options }) {
  const rolled = applyRoll(setup(options), die);
  assert.equal(rolled.error, null);
  if (token === undefined) return rolled.state.director.situations;
  const moved = applyMove(rolled.state, token);
  assert.equal(moved.error, null);
  return moved.state.director.situations;
}

const capture = { tokens: { ruby: [1], saffron: [30] }, die: 3, token: 0 };
const takesLead = { tokens: { ruby: [5], saffron: [7] }, telemetry: { leaderColor: 'saffron' }, rollCount: 41, die: 4, token: 0 };

/** id: [what triggers it, what to change so that it does not] */
const CASES = {
  nobody_out: [{ die: 3 }, { tokens: { saffron: [5] } }],
  first_out: [{ die: 6, token: 0 }, { tokens: { saffron: [5] } }],
  all_out_fast: [{ tokens: { saffron: [5] }, die: 6, token: 0 }, { rollCount: 200 }],
  one_stuck: [{ tokens: { saffron: [5] }, story: { dryTurns: { ruby: 2 } }, die: 3 }, { story: {} }],
  first_capture: [capture, { capturesCount: { ruby: 1, emerald: 0, saffron: 0, sapphire: 0 } }],
  neck_and_neck: [{ tokens: { ruby: [F, F, 10], saffron: [F, F, 20] }, die: 4, token: 2 }, { die: 1 }],
  close_pack: [
    { seats: 4, tokens: { ruby: [F, 8], emerald: [F, 30], saffron: [F, 30] }, die: 4, token: 1 },
    { tokens: { ruby: [F, 8], emerald: [F, F], saffron: [F, 30] } },
  ],
  star_race: [{ tokens: { ruby: [1], saffron: [31] }, die: 2, token: 0 }, { tokens: { ruby: [1] } }],
  lane_race: [{ tokens: { ruby: [43], saffron: [47] }, die: 3, token: 0 }, { tokens: { ruby: [43], saffron: [20] } }],
  last_piece_duel: [
    { tokens: { ruby: [F, F, 54, 10], saffron: [F, F, F, 5] }, die: 2, token: 2 },
    { tokens: { ruby: [F, F, 54, 10], saffron: [F, F, 5, 5] } },
  ],
  lead_swings: [{ ...takesLead, story: { leadChangesAt: [36, 38] } }, { story: {} }],
  hunter_behind: [{ tokens: { ruby: [1], saffron: [35] }, die: 3, token: 0 }, { tokens: { ruby: [1], saffron: [34] } }],
  closing_in: [{ tokens: { ruby: [1], saffron: [41] }, die: 3, token: 0 }, { tokens: { ruby: [1], saffron: [34] } }],
  two_hunters: [
    { seats: 4, tokens: { saffron: [31], emerald: [41] }, die: 6, token: 0 },
    { tokens: { saffron: [31] } },
  ],
  hunter_hunted: [{ ...capture, tokens: { ruby: [1], saffron: [30, 28] } }, { tokens: { ruby: [1], saffron: [30] } }],
  leader_in_reach: [{ tokens: capture.tokens, die: 3 }, { die: 2 }],
  revenge_chance: [{ tokens: capture.tokens, telemetry: { lastCapturer: { ruby: 'saffron' } }, die: 3 }, { telemetry: {} }],
  capture_streak: [{ ...capture, telemetry: { captureStreak: { ruby: 1 } } }, { telemetry: {} }],
  capture_or_home: [{ tokens: { ruby: [2, 54], saffron: [30] }, die: 2 }, { tokens: { ruby: [2, 50], saffron: [30] } }],
  one_from_safety: [
    { tokens: { ruby: [1], saffron: [31] }, die: 2, token: 0 },
    { tokens: { ruby: [9], saffron: [40] }, die: 3 },
  ],
  narrow_escape: [{ tokens: { ruby: [5], saffron: [29] }, die: 3, token: 0 }, { tokens: { ruby: [5], saffron: [20] } }],
  two_in_danger: [{ tokens: { ruby: [1], saffron: [31, 32] }, die: 2, token: 0 }, { tokens: { ruby: [1], saffron: [31] } }],
  star_siege: [{ tokens: { ruby: [1], saffron: [34] }, die: 2, token: 0 }, { tokens: { ruby: [1], saffron: [35] } }],
  forced_out: [{ tokens: { ruby: [8], saffron: [33] }, die: 2, token: 0 }, { tokens: { ruby: [8, 20], saffron: [33] } }],
  caught_short: [{ tokens: { ruby: [4], saffron: [33] }, die: 3, token: 0 }, { tokens: capture.tokens }],
  dominating: [{ tokens: { ruby: [F, 2], saffron: [5] }, die: 4, token: 1 }, { tokens: { ruby: [F, 2], saffron: [20] } }],
  leader_caught: [{ ...capture, rollCount: 40 }, { rollCount: 0 }],
  collapse: [
    { ...capture, tokens: { ruby: [1, 20], saffron: [30] }, story: { peakLead: { saffron: 40 }, lastHitAt: { saffron: 1 } } },
    { story: {} },
  ],
  rises_again: [{ ...takesLead, story: { lostLead: { ruby: true }, gapSinceLead: { ruby: 30 } } }, { story: { gapSinceLead: { ruby: 30 } } }],
  last_to_middle: [
    { seats: 4, tokens: { ruby: [45], emerald: [47], saffron: [F], sapphire: [F, F] }, die: 4, token: 0 },
    { tokens: { ruby: [45], emerald: [20], saffron: [F], sapphire: [F, F] } },
  ],
  last_to_first: [{ ...takesLead, story: { wasLast: { ruby: true }, gapSinceLead: { ruby: 50 } } }, { story: { wasLast: { ruby: true } } }],
  sneak_ahead: [takesLead, { capturesCount: { ruby: 1, emerald: 0, saffron: 0, sapphire: 0 } }],
  third_benefits: [
    { seats: 4, tokens: { ruby: [1], saffron: [30], emerald: [10] }, telemetry: { leaderColor: 'saffron' }, die: 3, token: 0 },
    { tokens: { ruby: [1], saffron: [30] } },
  ],
  double_six: [{ consecutiveSixes: 1, die: 6 }, { consecutiveSixes: 0 }],
  triple_six: [{ consecutiveSixes: 2, die: 6 }, { consecutiveSixes: 1 }],
  missed_capture: [{ tokens: capture.tokens, die: 2 }, { die: 3 }],
  missed_win: [{ tokens: { ruby: [F, F, F, 53] }, die: 2 }, { tokens: { ruby: [F, F, 5, 53] } }],
  perfect_number: [{ tokens: capture.tokens, die: 3 }, { tokens: { ruby: [1, 54], saffron: [30] } }],
  luck_turns: [{ story: { dryTurns: { ruby: 3 } }, die: 6 }, { story: {} }],
  bonus_spree: [{ story: { turn: { color: 'ruby', rolls: 3 } }, die: 6 }, { story: {} }],
  caught_near_home: [{ tokens: { ruby: [17], saffron: [46] }, die: 3, token: 0 }, { tokens: capture.tokens }],
  caught_twice: [{ ...capture, rollCount: 5, story: { lastHitAt: { saffron: 2 } } }, { story: {} }],
  all_back: [capture, { tokens: { ruby: [1], saffron: [30, 5] } }],
  none_home_late: [{ tokens: { ruby: [F, F, 32], saffron: [5] }, die: 2, token: 2 }, { tokens: { ruby: [F, F, 32], saffron: [F, 5] } }],
  yard_late: [{ tokens: { ruby: [F, F, 32], saffron: [F, 5] }, die: 2, token: 2 }, { tokens: { ruby: [F, F, 32], saffron: [F, 5, 5, 5] } }],
  dry_spell: [{ story: { dryTurns: { ruby: 3 } }, die: 3 }, { story: {} }],
  one_to_go: [{ tokens: { ruby: [F, F, 54] }, die: 2, token: 2 }, { tokens: { ruby: [F, 5, 54] } }],
  match_point: [
    { tokens: { ruby: [5], saffron: [F, F, F, 52] }, die: 2, token: 0 },
    { tokens: { ruby: [5], saffron: [F, F, 5, 52] } },
  ],
  exact_wait: [{ tokens: { ruby: [F, F, F, 54] }, die: 5 }, { tokens: { ruby: [F, F, F] } }],
  leader_waits: [
    { tokens: { ruby: [F, F, F, 54], saffron: [F, F, F, 20] }, die: 5 },
    { tokens: { ruby: [F, F, F, 54], saffron: [5] } },
  ],
  win_stopped: [
    { tokens: { ruby: [17], saffron: [F, F, F, 46] }, die: 3, token: 0 },
    { tokens: { ruby: [17], saffron: [46, F, F] } },
  ],
  photo_finish: [
    { tokens: { ruby: [F, F, F, 54], saffron: [F, F, F, 50] }, die: 2, token: 3 },
    { tokens: { ruby: [F, F, F, 54], saffron: [5] } },
  ],
  comeback_win: [{ tokens: { ruby: [F, F, F, 54] }, story: { maxGap: { ruby: 60 } }, die: 2, token: 3 }, { story: {} }],
  second_place_fight: [
    { seats: 4, tokens: { ruby: [F, F, F, 54], saffron: [F, 5], emerald: [F, 8] }, die: 2, token: 3 },
    { tokens: { ruby: [F, F, F, 54], saffron: [F, 5] } },
  ],
  final_swing: [
    { rules: { matchFormat: 'rush' }, rushDoublePoints: true, telemetry: { score: { ruby: 10, saffron: 12 } }, die: 4, token: 0 },
    { rushDoublePoints: false, telemetry: { score: { ruby: 10, saffron: 30 } } },
  ],
};

test('Every match situation is covered by a case below', () => {
  assert.deepEqual(Object.keys(CASES).sort(), [...SITUATION_IDS].sort());
  assert.equal(SITUATION_IDS.length, 55);
});

for (const [id, [yes, change]] of Object.entries(CASES)) {
  test(`Situation: ${id}`, () => {
    assert.ok(situationsOf(yes).includes(id), 'not recognised');
    assert.ok(!situationsOf({ ...yes, ...change }).includes(id), 'recognised when it should not be');
  });
}

function seeded(n) {
  return () => {
    n = (n + 0x6d2b79f5) | 0;
    let t = Math.imul(n ^ (n >>> 15), 1 | n);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Share of `face` over many rolls from the same position with a full bag. */
function shareOf(face, options) {
  const rng = seeded(5);
  const base = setup(options);
  let hits = 0;
  for (let i = 0; i < 6000; i += 1) {
    base.diceBags.ruby = [1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6];
    if (applyRoll(base, null, rng).event.dice === face) hits += 1;
  }
  return hits / 6000;
}

/** Past the opening, just after a capture, so neither of those leans applies. */
const settled = { rollCount: 100, story: { lastHitAt: { sapphire: 100 } } };
const chase = { ...settled, tokens: { ruby: [10, 0, 0], saffron: [38, 30] } }; // a 2 catches the leader

test('Quiet matches lean toward action, and several shocks in a row bring plain dice back', () => {
  const quiet = shareOf(2, { ...chase, director: { heat: 0 } });
  const shaken = shareOf(2, { ...chase, director: { heat: 6 } });
  assert.ok(quiet > 0.2, `quiet ${quiet}`);
  assert.ok(Math.abs(shaken - 1 / 6) < 0.025, `shaken ${shaken}`);
});

test('A stranded player gets help to leave the yard even during a calm spell, but never a certain 6', () => {
  const late = { ...settled, tokens: { ruby: [F, 10, 0], saffron: [F, F, F, 20] }, director: { heat: 6 } };
  const early = { ...settled, tokens: { ruby: [F, 10, 0], saffron: [F, 20] }, director: { heat: 6 } };
  const share = shareOf(6, late);
  assert.ok(share > 0.4 && share < 0.65, `late ${share}`);
  assert.ok(shareOf(6, early) < 0.25);
});

test('The leader gets no rescue and no worse dice', () => {
  const leading = { tokens: { ruby: [F, F, F, 10], saffron: [F, F, 20, 20] } };
  for (let face = 1; face <= 5; face += 1) {
    assert.ok(Math.abs(shareOf(face, leading) - 1 / 6) < 0.025, `face ${face}`);
  }
});

test('Late captures of a player already far behind are rarer, never impossible', () => {
  const tokens = { ruby: [F, 10], emerald: [F, F, F, 5], saffron: [38] }; // a 2 hits Yellow, who is far behind
  const share = shareOf(2, { seats: 4, tokens });
  assert.ok(share > 0.01 && share < 0.12, `${share}`);
});

test('In 2v2 the dice never help a player hunt their own partner', () => {
  const tokens = { ruby: [10, 0, 0], saffron: [38, 30], emerald: [5], sapphire: [5] };
  const share = shareOf(2, { ...settled, seats: 4, rules: { teamMode: true }, tokens });
  assert.ok(Math.abs(share - 1 / 6) < 0.025, `${share}`);
});

/** Past the opening, with the last capture `ago` rolls back. Only a 2 captures. */
const hunt = (ago, options = {}) => shareOf(2, {
  seats: 4, tokens: { ruby: [10, 0, 0], emerald: [30, 30, 0], saffron: [38, 0, 0] }, rollCount: 100, director: { heat: 6 },
  ...options, story: { lastHitAt: { sapphire: 100 - ago }, ...options.story },
});

const hunting = { seats: 4, rollCount: 100, director: { heat: 6 }, story: { lastHitAt: { sapphire: 70 } } };

test('Captures get likelier while nobody is caught and ease off right after one', () => {
  const [fresh, quiet, long] = [0, 10, 40].map((ago) => hunt(ago));
  assert.ok(Math.abs(fresh - 1 / 6) < 0.025, `just after a capture ${fresh}`);
  assert.ok(quiet > fresh + 0.02 && long > quiet + 0.02, `${fresh} ${quiet} ${long}`);
  assert.ok(long < 0.5, `a capture is never close to certain: ${long}`);
});

test('Capture pressure ignores how many captures a match has already had', () => {
  const none = hunt(20, { capturesCount: { ruby: 0, emerald: 0, saffron: 0, sapphire: 0 } });
  const many = hunt(20, { capturesCount: { ruby: 30, emerald: 30, saffron: 30, sapphire: 30 } });
  assert.equal(none, many);
});

test('Every player is dealt the same extra 5s and 6s once the opening is over', () => {
  const rng = seeded(9);
  const totals = Object.fromEntries(COLORS.map((c) => [c, [0, 0, 0, 0, 0, 0]]));
  for (let game = 0; game < 8; game += 1) {
    let s = setup({ seats: 4 });
    while (s.phase === 'playing') {
      s = (s.turnPhase === 'roll' ? applyRoll(s, null, rng) : applyMove(s, chooseBotMove(s, s.currentColor, rng), rng)).state;
    }
    for (const c of COLORS) s.telemetry.rollHistogram[c].forEach((n, i) => { totals[c][i] += n; });
  }
  for (const c of COLORS) {
    const share = (totals[c][4] + totals[c][5]) / totals[c].reduce((a, b) => a + b, 0);
    assert.ok(share > 0.38 && share < 0.44, `${c} ${share}`);
  }
});

// Yellow's piece on 14 sits 4 ahead of Red's on 36, and Yellow rolls a 4, enough to get away.
const parked = { currentColor: 'saffron', tokens: { ruby: [36], saffron: [14, 30, 2] }, rollCount: 100 };
const risksAfter = (token, { die = 4, ...options } = {}) => {
  const { state, error } = applyMove(applyRoll(setup({ ...parked, ...options }), die).state, token);
  assert.equal(error, null);
  return state.director.story.risks.saffron?.[0] ?? 0;
};

test('Leaving a piece in danger counts as a mistake only when the player had a better choice', () => {
  assert.equal(risksAfter(1), 1, 'ignored the piece in danger');
  assert.equal(risksAfter(1, { story: { risks: { saffron: [2] } } }), 3, 'mistakes add up');
  assert.equal(risksAfter(0, { story: { risks: { saffron: [2] } } }), 0, 'moving the piece clears it');
  assert.equal(risksAfter(1, { tokens: { ruby: [20], saffron: [14, 30, 2] } }), 0, 'nobody was behind it');
  assert.equal(risksAfter(2, { tokens: { ruby: [36, 32], saffron: [14, 30, 2] } }), 0, 'capturing instead is a good choice');
  assert.equal(risksAfter(1, { die: 1 }), 0, 'a 1 could not have taken it out of danger');
});

test('A piece parked in danger is caught more often, but never surely', () => {
  const base = { ...settled, director: { heat: 6 }, tokens: { ruby: [36, 0, 0], saffron: [14, 30, 2] } };
  const share = (risk) => shareOf(4, { ...base, story: { ...settled.story, risks: { saffron: [risk] } } });
  const [none, once, often, always] = [0, 1, 3, 50].map(share);
  assert.ok(none < once && once < often, `${none} ${once} ${often}`);
  assert.ok(Math.abs(often - always) < 0.03 && always < 0.5, `${often} ${always}`);
});

test('Catching a parked piece says why, and the piece starts clean afterwards', () => {
  const s = setup({ ...capture, story: { risks: { saffron: [2] } } });
  const { state, event } = applyMove(applyRoll(s, 3).state, 0);
  assert.equal(event.overstayed, true);
  assert.equal(event.captureLevel, 2);
  assert.equal(state.director.story.risks.saffron[0], 0);
  assert.equal(captureEvent({}).overstayed, false);
});

test('A match saved before mistakes were counted keeps playing', () => {
  const s = setup(parked);
  delete s.director.story.risks;
  assert.equal(applyMove(applyRoll(s, 4).state, 1).error, null);
});

test('Catching someone from far away is sometimes likelier than from close up', () => {
  const tokens = (gap) => ({ ruby: [10, 0, 0], emerald: [30, 30, 0], saffron: [36 + gap, 0, 0] });
  const far = shareOf(5, { ...hunting, tokens: tokens(5) });
  const near = shareOf(2, { ...hunting, tokens: tokens(2) });
  assert.ok(far > near + 0.02 && far < 0.5, `${far} ${near}`);
});

test('Quiet play brings hunters within reach of any rival, not only the leader', () => {
  // Yellow is 8 ahead of Red and is not the leader: a 4 stops 4 behind.
  const tokens = { ruby: [9, 0, 0], emerald: [30, 30, 0], saffron: [43, 0, 0] };
  const quiet = shareOf(4, { ...settled, seats: 4, tokens, director: { heat: 0 } });
  const shaken = shareOf(4, { ...settled, seats: 4, tokens, director: { heat: 6 } });
  assert.ok(quiet > shaken, `${quiet} ${shaken}`);
});

test('A threat names the hunter and the hunted, and a long catch counts as a big one', () => {
  const threat = applyMove(applyRoll(setup({ tokens: { ruby: [1], saffron: [35] }, rollCount: 12 }), 3).state, 0).event;
  assert.equal(threat.moment, 'hunter_behind');
  assert.equal(threat.hunted, 'saffron');
  assert.equal(describeMoment(threat), 'Red is right behind Yellow!');
  assert.ok(threat.message.endsWith('Red is right behind Yellow!'));
  const strike = applyMove(applyRoll(setup({ tokens: { ruby: [1], saffron: [32] } }), 5).state, 0).event;
  assert.equal(strike.captureLevel, 2);
  assert.equal(strike.longCatch, true);
  assert.equal(captureEvent({}).longCatch, false);
});

test('A player with one piece on the track is hunted less', () => {
  assert.ok(hunt(40, { tokens: { ruby: [10, 0, 0], emerald: [30, 30, 0], saffron: [38] } }) < hunt(40) - 0.03);
});

test('In 2v2 a long quiet spell still never helps a player hunt their partner', () => {
  assert.ok(Math.abs(hunt(40, { rules: { teamMode: true } }) - 1 / 6) < 0.025);
});

test('The opening brings pieces out sooner, then the lean fades', () => {
  const tokens = { ruby: [5], saffron: [12] };
  const [start, middle, later] = [0, 14, 60].map((rollCount) => shareOf(6, { tokens, rollCount, director: { heat: 6 } }));
  assert.ok(start > 0.3 && start < 0.65, `start ${start}`);
  assert.ok(start > middle && middle > later, `${start} ${middle} ${later}`);
  assert.ok(shareOf(6, { tokens: { ruby: [5, 9, 3], saffron: [12] }, director: { heat: 6 } }) < start - 0.1);
});

test('Near the finish, whoever is ahead rolls plain dice for home while chasers are still helped', () => {
  const base = { ...settled, director: { heat: 6 } };
  const ahead = shareOf(2, { ...base, tokens: { ruby: [F, F, 54, 20], saffron: [F, F, 20, 20] } });
  const behind = shareOf(2, { ...base, tokens: { ruby: [F, F, 54, 20], saffron: [F, F, F, 40] } });
  assert.ok(ahead < behind - 0.04, `${ahead} ${behind}`);
});

test('A player one roll from winning is announced, and so is a win that gets stopped', () => {
  const point = applyMove(applyRoll(setup({ tokens: { ruby: [5], saffron: [F, F, F, 52] }, rollCount: 90 }), 2).state, 0);
  assert.equal(point.event.moment, 'match_point');
  const stopped = captureEvent({ tokens: { ruby: [17], saffron: [F, F, F, 46] }, rollCount: 90 });
  assert.equal(stopped.moment, 'win_stopped');
});

test('In 2v2 a first finisher is not announced as a winner', () => {
  const tokens = { ruby: [5], emerald: [F, F, F, 52], saffron: [5], sapphire: [5] };
  const found = (rules) => situationsOf({ seats: 4, rules: { teamMode: true, ...rules }, tokens, die: 2, token: 0 });
  assert.ok(!found({ firstWinnerEnds: false }).includes('match_point'));
  assert.ok(found({ firstWinnerEnds: true }).includes('match_point'));
});

test('The result says what kind of finish it was', () => {
  const ending = (options) => applyMove(applyRoll(setup(options), 2).state, 3).event.ending;
  assert.equal(ending({ tokens: { ruby: [F, F, F, 54], saffron: [F, F, F, 50] } }), 'photo_finish');
  assert.equal(ending({ tokens: { ruby: [F, F, F, 54] }, story: { maxGap: { ruby: 60 } } }), 'comeback_win');
  assert.equal(ending({ tokens: { ruby: [F, F, F, 54], saffron: [5] } }), null);
  assert.deepEqual(Object.keys(ENDING_TEXT), ['comeback_win', 'photo_finish']);
});

/** The event from Red capturing Yellow with `options` changed. */
const captureEvent = (options) => applyMove(applyRoll(setup({ ...capture, ...options }), 3).state, 0).event;

test('Captures are graded by how much they matter', () => {
  const level = (options) => captureEvent(options).captureLevel;
  assert.equal(level({}), 1);
  assert.equal(level({ telemetry: { lastCapturer: { ruby: 'saffron' } } }), 2, 'revenge');
  assert.equal(level({ telemetry: { captureStreak: { ruby: 1 } } }), 2, 'second in a row');
  assert.equal(level({ rollCount: 40 }), 2, 'leader caught');
  assert.equal(level({ telemetry: { captureStreak: { ruby: 2 } } }), 3, 'third in a row');
  assert.equal(level({ tokens: { ruby: [17], saffron: [46] } }), 3, 'close to home');
  assert.equal(applyMove(applyRoll(setup({ tokens: { ruby: [1] } }), 3).state, 0).event.captureLevel, 0);
});

test('A match saved by an older version keeps playing', () => {
  const s = setup();
  for (const key of ['heat', 'story', 'situations']) delete s.director[key];
  const { state, error } = applyRoll(s, 6);
  assert.equal(error, null);
  assert.equal(applyMove(state, 0).error, null);
});

test('A big moment is named once, in words everyone can read or hear', () => {
  const s = setup({ ...capture, rollCount: 40 });
  const { event } = applyMove(applyRoll(s, 3).state, 0);
  assert.equal(event.moment, 'leader_caught');
  assert.ok(event.message.endsWith(MOMENT_TEXT.leader_caught));
});

test('Ordinary messages keep their distance from each other', () => {
  const escape = { tokens: { ruby: [5], saffron: [29] }, rollCount: 50 };
  const momentOf = (options) => applyMove(applyRoll(setup(options), 3).state, 0).event.moment;
  assert.equal(momentOf(escape), 'narrow_escape');
  assert.equal(momentOf({ ...escape, story: { lastMomentAt: 45 } }), null);
});

test('Full matches finish, keep equal dice and show a message now and then', () => {
  const rng = seeded(31);
  for (const rules of [{ matchFormat: 'classic' }, { matchFormat: 'sprint' }, { teamMode: true }]) {
    let moments = 0;
    let rolls = 0;
    for (let game = 0; game < 6; game += 1) {
      let s = setup({ seats: 4, rules });
      for (let step = 0; s.phase === 'playing'; step += 1) {
        assert.ok(step < 6000, 'match never ended');
        const r = s.turnPhase === 'roll'
          ? applyRoll(s, null, rng)
          : applyMove(s, chooseBotMove(s, s.currentColor, rng), rng);
        assert.equal(r.error, null);
        if (r.event.moment) moments += 1;
        s = r.state;
      }
      rolls += s.rollCount;
      for (const c of COLORS) {
        const counts = s.telemetry.rollHistogram[c];
        assertFairDice(counts, c);
      }
    }
    assert.ok(rolls / moments > 10 && rolls / moments < 30, `one message every ${rolls / moments} rolls`);
  }
});
