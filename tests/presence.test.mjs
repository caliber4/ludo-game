import assert from 'node:assert/strict';
import { test } from 'node:test';
import { COLORS, createLobbyState, startGame, skipTurn, removePlayer, applyRoll } from '../js/ludo-engine.js';

function match(colors, rules = {}) {
  const lobby = createLobbyState('p-ruby');
  for (const c of COLORS) {
    lobby.seats[c].type = colors.includes(c) ? 'human' : 'empty';
    lobby.seats[c].ownerId = colors.includes(c) ? `p-${c}` : null;
  }
  Object.assign(lobby.rules, rules);
  const started = startGame(lobby);
  assert.equal(started.error, null);
  return started.state;
}

test('skipTurn passes play on from either turn phase without rolling', () => {
  const s = match(['ruby', 'saffron']);
  const a = skipTurn(s).state;
  assert.equal(a.currentColor, 'saffron');
  assert.equal(a.rollCount, 0);
  const rolled = applyRoll(a, 6).state;
  assert.equal(rolled.turnPhase, 'move');
  const b = skipTurn(rolled).state;
  assert.equal(b.currentColor, 'ruby');
  assert.equal(b.turnPhase, 'roll');
  assert.equal(b.dice, null);
  assert.equal(b.skipCount, 2);
});

test('removePlayer keeps a 3-player match going and moves the turn on', () => {
  const s = match(['ruby', 'emerald', 'saffron']);
  const r = removePlayer(s, 'ruby').state;
  assert.equal(r.phase, 'playing');
  assert.deepEqual(r.turnOrder, ['emerald', 'saffron']);
  assert.equal(r.currentColor, 'emerald');
  assert.equal(r.seats.ruby.type, 'empty');
  assert.ok(removePlayer(r, 'ruby').error);
});

test('removePlayer ends a 2-player match and a 2v2 match with the right winners', () => {
  const duel = removePlayer(match(['ruby', 'saffron']), 'saffron').state;
  assert.equal(duel.phase, 'finished');
  assert.deepEqual(duel.rankings, ['ruby']);
  const team = removePlayer(match([...COLORS], { teamMode: true }), 'ruby').state;
  assert.equal(team.phase, 'finished');
  assert.deepEqual([...team.rankings.slice(0, 2)].sort(), ['emerald', 'sapphire']);
  assert.equal(team.rankings[2], 'saffron');
});

test('removePlayer uses custom seat labels in messages and clears the emptied label', () => {
  const s = match(['ruby', 'saffron']);
  s.seats.ruby.label = 'Alice';
  s.seats.saffron.label = 'Bob';
  const r = removePlayer(s, 'saffron');
  assert.equal(r.state.phase, 'finished');
  assert.equal(r.state.seats.saffron.label, '');
  assert.equal(r.event.message, 'Bob left. Alice wins the match.');
});
