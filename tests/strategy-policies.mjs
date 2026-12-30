// Compare simple public-information strategies against rotating bot tactics.
// These repeatable scenarios measure exploitable patterns, not human win rates.
import assert from 'node:assert/strict';
import { createLobbyState } from '../js/ludo-engine.js';
import { MODES, NUMBERS, automaticAction, contenders, playStrategy, startStrategy, strategyMoves } from '../js/strategy.js';

const descending = [...NUMBERS].reverse();

function simpleAction(s, color, avoidRepeat) {
  const g = s.strategy;
  if (s.rules.matchFormat === 'mind') {
    const n = descending.find(x => x !== g.blocked[color] && (!avoidRepeat || x !== g.reveal[color]));
    return { kind: 'pick', n };
  }
  if (g.dealing) return { kind: 'pick', n: contenders(s).length === 3 ? 2 : 6 };
  for (const n of descending) {
    const [move] = strategyMoves(s, color, n);
    if (move) return { kind: 'move', n, tokenIndex: move.tokenIndex };
  }
  return automaticAction(s, color);
}

function audit(mode, avoidRepeat = false) {
  let wins = 0;
  let shared = 0;
  let matches = 0;
  for (let size = MODES[mode].min; size <= 4; size++) {
    let previous = createLobbyState();
    previous.rules.matchFormat = mode;
    Object.values(previous.seats).forEach((seat,i) => seat.type = i < size ? 'bot' : 'empty');
    for (let i = 0; i < size * size; i++) {
      const start = startStrategy(previous, i).state;
      for (const challenger of start.turnOrder) {
        let s = start;
        for (let step = 0; step < 500 && s.phase === 'playing'; step++) {
          const c = s.strategy.simultaneous
            ? contenders(s).find(x => !s.strategy.locked.includes(x)) : s.currentColor;
          const action = c === challenger ? simpleAction(s, c, avoidRepeat) : automaticAction(s, c);
          s = playStrategy(s, c, action, true).state;
        }
        assert.equal(s.phase, 'finished');
        matches++;
        if (s.strategy.winners.includes(challenger)) {
          if (s.strategy.winners.length === 1) wins++;
          else shared++;
        }
      }
      previous = start;
    }
  }
  console.log(mode, avoidRepeat ? 'avoid repeats' : 'highest legal', { wins, shared, matches });
}

for (const id of Object.keys(MODES)) audit(id);
audit('mind', true);
