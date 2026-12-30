/** Focus Roll: a full meter lets a player roll two different numbers and keep one. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_RULES, MAX_CHARGE, applyChoiceRoll, applyMove, applyRoll, chooseBotDieOption, chooseBotMove,
  createLobbyState, getLegalMoves, selectChoiceDie, shouldBotUseCharge, startGame,
} from '../js/ludo-engine.js';
import { loadHost, until } from './helpers/app-harness.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Red (host) against Yellow (guest), Red to roll with a full meter. */
function match({ tokens = { ruby: [5, 20, 56, 56], saffron: [3, 30, 56, 56] }, turn = 'ruby', bag = null, rules = {} } = {}) {
  const lobby = createLobbyState('host');
  Object.assign(lobby.seats.saffron, { type: 'human', ownerId: 'guest' });
  Object.assign(lobby.rules, rules);
  const { state } = startGame(lobby);
  Object.assign(state.tokens, tokens);
  state.currentColor = turn;
  state.charge[turn] = MAX_CHARGE;
  if (bag) state.diceBags[turn] = bag;
  return state;
}
const sorted = (list) => [...list].sort();

test('Focus Roll is on by default and every player starts level', () => {
  assert.equal(DEFAULT_RULES.chargeEnabled, true);
  const { charge } = startGame(createLobbyState('host')).state;
  assert.equal(charge.ruby, 2);
  assert.equal(charge.saffron, 2);
  assert.equal(charge.emerald, 0);
});

test('Losing a piece fills two bars, capturing fills none, and the meter never overflows', () => {
  const s = match({ tokens: { ruby: [2, -1, 56, 56], saffron: [30, -1, 56, 56] } }); // Yellow 30 is square 4
  for (const [before, after] of [[0, 2], [2, 3]]) {
    s.charge.saffron = before;
    s.charge.ruby = 1;
    const hit = applyMove(applyRoll(s, 2).state, 0);
    assert.equal(hit.event.type, 'capture');
    assert.equal(hit.state.charge.saffron, after);
    assert.equal(hit.state.charge.ruby, 1, 'capturing must not award Focus Charge');
  }
});

test('The two numbers always differ, and the one left behind goes back into the bag', () => {
  for (const diceMode of ['lively', 'bag', 'fair']) {
    for (let i = 0; i < 400; i += 1) {
      const s = match({ rules: { diceMode }, bag: [6, 6, 5, 5] });
      const { state } = applyChoiceRoll(s);
      const [a, b] = state.pendingChoice.dice;
      assert.notEqual(a, b, diceMode);
      const kept = i % 2;
      const { state: after } = selectChoiceDie(state, kept);
      assert.equal(after.dice, [a, b][kept]);
      if (diceMode === 'fair') continue;
      // Everything drawn from a bag that was not topped up is accounted for.
      const seen = [...after.diceBags.ruby, after.dice];
      if (seen.length === 4) assert.deepEqual(sorted(seen), [5, 5, 6, 6]);
      else assert.deepEqual(sorted(seen).length % 6, 4);
    }
  }
});

test('Two numbers that cannot move keep the Focus Roll', () => {
  const s = match({ tokens: { ruby: [-1, -1, 56, 56], saffron: [3, 30, 56, 56] }, rules: { diceMode: 'bag' }, bag: [1, 1, 1, 6, 2, 3] });
  const { state, event } = applyChoiceRoll(s);
  assert.deepEqual(state.pendingChoice.legalCounts, [0, 0]);
  assert.equal(event.refunded, true);
  const after = selectChoiceDie(state, 0);
  assert.equal(after.event.type, 'no_moves');
  assert.equal(after.state.charge.ruby, MAX_CHARGE);
  assert.equal(after.state.currentColor, 'saffron');
});

test('A third 6 can be avoided, and a kept number is never called a near miss', () => {
  const s = match({ rules: { diceMode: 'bag' }, bag: [1, 2, 3, 6, 4, 6] });
  s.consecutiveSixes = 2;
  const { state } = applyChoiceRoll(s);
  assert.deepEqual(state.pendingChoice.dice, [6, 4]);
  assert.equal(state.pendingChoice.legalCounts[0], 0);
  assert.equal(chooseBotDieOption(state), 1);
  const { event } = selectChoiceDie(state, 1);
  assert.equal(event.type, 'rolled');
  assert.equal(event.nearMiss, null);
  assert.equal(event.fromChoice, true);
});

test('Everyone still gets the same mix of numbers with Focus Rolls in play', () => {
  for (let g = 0; g < 60; g += 1) {
    let s = match({ rules: { matchFormat: 'classic' }, tokens: {} });
    let n = 0;
    while (s.phase === 'playing' && n < 4000) {
      n += 1;
      const r = s.turnPhase === 'roll'
        ? (shouldBotUseCharge(s) ? applyChoiceRoll(s) : applyRoll(s))
        : s.turnPhase === 'choose_die' ? selectChoiceDie(s, chooseBotDieOption(s)) : applyMove(s, chooseBotMove(s));
      assert.equal(r.error, null);
      s = r.state;
    }
    assert.equal(s.phase, 'finished');
    for (const c of ['ruby', 'saffron']) {
      const counts = s.telemetry.rollHistogram[c];
      const total = counts.reduce((a, b) => a + b, 0);
      assert.ok(counts[5] <= total / 4 + 4, `${c} had ${counts[5]} sixes in ${total} rolls`);
      assert.ok(s.diceBags[c].length <= 10);
    }
  }
});

test('Host: use the meter, see both numbers, keep one', async (t) => {
  const app = await loadHost(match());
  t.after(app.stop);
  const picker = app.el('move-picker');
  assert.ok(await until(() => !picker.hidden && picker.children.length === 1), 'Focus Roll button is offered');
  picker.children[0].click();
  assert.ok(await until(() => app.lastState()?.turnPhase === 'choose_die'));
  assert.equal(app.lastState().charge.ruby, 0);
  assert.equal(app.lastState().diceBags, undefined, 'bags stay hidden from guests');
  assert.equal(picker.children.length, 2);
  const { dice } = app.lastState().pendingChoice;
  picker.children[1].click();
  assert.ok(await until(() => app.lastState()?.turnPhase === 'move'));
  assert.equal(app.lastState().dice, dice[1]);
  assert.equal(app.sent('ROLL_START').length, 1, 'keeping a number is not a second roll');
});

test('Keyboard: F uses the meter, 1 and 2 keep a number', async (t) => {
  const app = await loadHost(match());
  t.after(app.stop);
  await until(() => !app.el('move-picker').hidden);
  for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'repeat', 'isComposing', 'defaultPrevented']) {
    app.key('f', { [modifier]: true });
    app.key('r', { [modifier]: true });
  }
  assert.equal(app.sent('ROLL_START').length, 0);
  app.key('f');
  assert.ok(await until(() => app.lastState()?.turnPhase === 'choose_die'));
  const { dice } = app.lastState().pendingChoice;
  app.key('2', { metaKey: true });
  app.key('1');
  assert.ok(await until(() => app.lastState()?.turnPhase === 'move'));
  assert.equal(app.lastState().dice, dice[0]);
});

test('Guest: only the seated player can choose, and only a real option', async (t) => {
  const app = await loadHost(match({ turn: 'saffron' }));
  t.after(app.stop);
  app.participants('host', 'guest', 'watcher');
  app.message('watcher', { type: 'ROLL_DICE', focus: true });
  await wait(400);
  assert.equal(app.sent('ROLL_START').length, 0);
  app.message('guest', { type: 'ROLL_DICE', focus: true });
  app.message('guest', { type: 'ROLL_DICE', focus: true }); // A double tap must not roll twice
  assert.ok(await until(() => app.lastState()?.turnPhase === 'choose_die'));
  app.message('watcher', { type: 'CHOOSE_DIE', index: 0 });
  app.message('guest', { type: 'CHOOSE_DIE', index: 5 });
  app.message('guest', { type: 'CHOOSE_DIE', index: '0' });
  await wait(300);
  assert.equal(app.lastState().turnPhase, 'choose_die');
  const { dice } = app.lastState().pendingChoice;
  app.message('guest', { type: 'CHOOSE_DIE', index: 1 });
  app.message('guest', { type: 'CHOOSE_DIE', index: 0 });
  assert.ok(await until(() => app.lastState()?.turnPhase === 'move'));
  assert.equal(app.lastState().dice, dice[1]);
  assert.equal(app.sent('ROLL_START').length, 1);
});

test('A guest without a full meter cannot use Focus Roll', async (t) => {
  const s = match({ turn: 'saffron' });
  s.charge.saffron = 2;
  const app = await loadHost(s);
  t.after(app.stop);
  app.message('guest', { type: 'ROLL_DICE', focus: true });
  await wait(500);
  assert.equal(app.sent('ROLL_START').length, 0);
  app.message('guest', { type: 'ROLL_DICE' });
  assert.ok(await until(() => app.sent('ROLL_START').length === 1), 'a normal roll still works');
});

test('With one playable number the host keeps it without asking', async (t) => {
  const s = match({ tokens: { ruby: [55, 56, 56, 56], saffron: [3, 30, 56, 56] }, rules: { diceMode: 'bag' }, bag: [2, 2, 3, 4, 1, 5] });
  const app = await loadHost(s);
  t.after(app.stop);
  await until(() => !app.el('move-picker').hidden);
  app.key('f');
  assert.ok(await until(() => app.lastState()?.phase === 'finished' || app.lastState()?.dice === 1));
});

test('Running out of time while choosing keeps a number instead of stalling', async (t) => {
  const s = match({ rules: { turnTimerSec: 1 } });
  const app = await loadHost(s);
  t.after(app.stop);
  await until(() => !app.el('move-picker').hidden);
  app.key('f');
  assert.ok(await until(() => app.lastState()?.turnPhase === 'choose_die'));
  assert.ok(await until(() => app.lastState()?.turnPhase !== 'choose_die', 4000));
  assert.ok(app.callouts().includes('Time up. Chose for them'));
});

test('A refresh while choosing brings back the same two numbers', async (t) => {
  const choosing = applyChoiceRoll(match()).state;
  const app = await loadHost(choosing);
  t.after(app.stop);
  assert.ok(await until(() => app.el('move-picker').children.length === 2));
  assert.deepEqual(app.lastState().pendingChoice.dice, choosing.pendingChoice.dice);
  assert.ok(getLegalMoves(choosing, 'ruby', choosing.pendingChoice.dice[0]).length > 0);
});

test('Making a capture does not earn a bar', () => {
  const s = match({ tokens: { ruby: [2, -1, 56, 56], saffron: [30, -1, 56, 56] } });
  s.charge.ruby = 0;
  assert.equal(applyMove(applyRoll(s, 2).state, 0).state.charge.ruby, 0);
});

test('A two-player Sprint has three pieces each, larger ones two', () => {
  const lobby = createLobbyState('host');
  lobby.rules.matchFormat = 'sprint';
  assert.deepEqual(startGame(lobby).state.tokens.ruby, [-1, -1, -1, 56]);
  lobby.seats.emerald.type = 'human';
  lobby.seats.saffron.type = 'human';
  assert.deepEqual(startGame(lobby).state.tokens.ruby, [-1, -1, 56, 56]);
});
