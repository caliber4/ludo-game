// Run with node tests/strategy-balance.mjs. These are repeatable bot scenarios,
// not independent estimates of human win probabilities.
import assert from 'node:assert/strict';
import { createLobbyState } from '../js/ludo-engine.js';
import { MODES, startStrategy, automaticAction, playStrategy, contenders } from '../js/strategy.js';

function simultaneousRound(state) {
  const order = contenders(state);
  const actions = Object.fromEntries(order.map(c => [c, automaticAction(state, c)]));
  const run = seats => seats.reduce((s, c) => playStrategy(s, c, actions[c], true).state, state);
  const forward = run(order);
  const reverse = run([...order].reverse());
  assert.deepEqual(forward.tokens, reverse.tokens);
  assert.deepEqual(forward.strategy, reverse.strategy);
  assert.deepEqual(forward.strategyPrivate.targets, reverse.strategyPrivate.targets);
  assert.deepEqual(forward.rankings, reverse.rankings);
  return forward;
}

function audit(mode, count) {
  let previous = createLobbyState();
  previous.rules.matchFormat = mode;
  Object.values(previous.seats).forEach((seat, i) => seat.type = i < count ? 'bot' : 'empty');
  const wins = Array(count).fill(0);
  let ties = 0;
  const matches = count * count;
  for (let i = 0; i < matches; i++) {
    let s = startStrategy(previous, i).state;
    const simultaneous = s.strategy.simultaneous;
    const starter = s.turnOrder.indexOf(s.currentColor);
    while (s.phase === 'playing' && s.rollCount < 300) {
      const c = s.currentColor;
      s = simultaneous ? simultaneousRound(s) : playStrategy(s, c, automaticAction(s, c), true).state;
    }
    assert.equal(s.phase, 'finished');
    const winners = s.strategy.winners;
    assert.ok(winners.length);
    if (winners.length > 1) ties++;
    for (const c of winners) {
      const seat = s.turnOrder.indexOf(c);
      const index = simultaneous ? seat : (seat - starter + count) % count;
      wins[index] += 1 / winners.length;
    }
    previous = s;
  }
  const metric = previous.strategy.simultaneous ? 'wins by seat' : 'wins by turn position';
  console.log(mode, count, { matches, ties, [metric]: wins.map(x => Number(x.toFixed(2))) });
}

for (const [mode, rules] of Object.entries(MODES)) {
  for (let count = rules.min; count <= 4; count++) audit(mode, count);
}
