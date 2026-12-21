import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FINISH_POS as F, applyMove, applyRoll, createLobbyState, startGame } from '../js/ludo-engine.js';
import { loadApp, loadHost, until } from './helpers/app-harness.mjs';

/** 1v1 with each side's next die fixed through its dice bag. */
function match({ rules = {}, guest = 'human', next = { ruby: 3, saffron: 2 }, tokens = {} } = {}) {
  const lobby = createLobbyState('host');
  Object.assign(lobby.seats.saffron, guest === 'human'
    ? { type: 'human', ownerId: 'guest' }
    : { type: 'bot', ownerId: null, replacedOwnerId: 'guest' });
  // 'bag' deals the last number in the set, so these tests know every roll.
  Object.assign(lobby.rules, { matchFormat: 'open', diceMode: 'bag' }, rules);
  const { state } = startGame(lobby);
  for (const c of ['ruby', 'saffron']) state.diceBags[c] = [1, 1, 1, 1, next[c]];
  Object.assign(state.tokens, tokens);
  return state;
}

test('The match keeps moving when the host tab stops drawing frames', async () => {
  const app = await loadHost(match(), { raf: () => 0 });
  app.el('btn-roll').click();
  assert.ok(await until(() => app.lastState()?.currentColor === 'saffron'));
  app.message('guest', { type: 'ROLL_DICE' });
  assert.ok(await until(() => app.lastState().rollCount === 2), 'guest roll was never processed');
  app.stop();
});

test('Refocusing the host tab mid-roll keeps the roll', async () => {
  const app = await loadHost(match());
  app.el('btn-roll').click();
  app.refocus();
  assert.ok(await until(() => app.lastState()?.rollCount === 1, 2500), 'roll was discarded');
  app.stop();
});

test('A seat reclaimed while the host is rolling stays reclaimed', async () => {
  const app = await loadHost(match({ guest: 'bot', rules: { allowBots: true } }));
  // The returning guest is reclaimed on arrival, so hand the seat back first.
  app.message('guest', { type: 'HAND_TO_BOT', color: 'saffron' });
  assert.equal(app.lastState().seats.saffron.type, 'bot');
  app.el('btn-roll').click();
  app.message('guest', { type: 'RECLAIM_SEAT', color: 'saffron' });
  const reclaimSeq = app.lastState().seq;
  const after = await until(() => app.lastState().rollCount === 1 && app.lastState());
  assert.equal(after.seats.saffron.type, 'human');
  assert.ok(after.seq > reclaimSeq, 'guests ignore a sync that reuses a sequence number');
  app.stop();
});

test('A guest sees the countdown that arrives while a move is animating', async () => {
  const app = await loadApp();
  app.send({ cmd: 'ME', data: { id: 'guest', role: 'GUEST' } });
  app.participants('host', 'guest');
  app.send({ cmd: 'READY' });
  const before = match();
  app.message('host', { type: 'STATE_SYNC', sessionId: 's', forceSync: true, state: before });
  await until(() => !app.el('turn-panel').hidden);
  const rolled = applyRoll(before, 3).state;
  const moved = applyMove(rolled, 0).state;
  app.message('host', { type: 'STATE_SYNC', sessionId: 's', state: rolled });
  app.message('host', { type: 'STATE_SYNC', sessionId: 's', state: moved });
  app.message('host', { type: 'TURN_TIMER', seq: moved.seq, turnLeftMs: 10000 });
  assert.ok(await until(() => !app.el('btn-roll').disabled), 'guest never got the turn');
  assert.ok(await until(() => !app.el('turn-timer').hidden, 500), 'countdown was dropped');
  app.send({ cmd: 'ME', data: { id: 'guest', role: 'OWNER' } });
  app.stop();
});

test('A guest who leaves while the host is rolling is still marked away', async () => {
  const app = await loadHost(match());
  app.el('btn-roll').click();
  app.participants('host');
  app.participants('host', 'watcher');
  assert.ok(await until(() => app.lastState().rollCount === 1));
  assert.equal(app.lastState().seats.saffron.away, true);
  app.stop();
});

test('Opened outside Free4Talk, the game explains where to play and cannot be started', async () => {
  const app = await loadApp({ embedded: false });
  assert.equal(app.el('loading-panel').hidden, false);
  assert.match(app.el('connect-title').textContent, /Free4Talk/);
  assert.equal(app.el('btn-open-f4t').hidden, false);
  assert.equal(app.el('btn-retry-connect').hidden, true);
  assert.equal(app.el('lobby-panel').hidden, true);
  app.el('btn-start').click();
  assert.equal(app.el('turn-panel').hidden, true, 'no offline match may start');
});

test('A room that answers late still connects', async () => {
  const app = await loadApp();
  assert.equal(app.el('btn-retry-connect').hidden, true, 'no error while the first attempt is running');
  assert.ok(await until(() => app.el('btn-retry-connect').hidden === false), 'a slow room must offer a retry');
  assert.equal(app.el('lobby-panel').hidden, true);
  app.send({ cmd: 'ME', data: { id: 'host', role: 'OWNER' } });
  app.participants('host', 'guest');
  app.send({ cmd: 'READY' });
  assert.equal(app.el('loading-panel').hidden, true);
  assert.equal(app.el('lobby-panel').hidden, false);
  assert.equal(app.el('conn-status').textContent, 'You are the host');
});

test('Play Again gives a bot-covered seat back to its player', async () => {
  const app = await loadHost(match({
    rules: { allowBots: true }, next: { ruby: 1, saffron: 1 }, tokens: { ruby: [F, F, F, 55] },
  }));
  app.message('guest', { type: 'HAND_TO_BOT', color: 'saffron' });
  app.el('btn-roll').click();
  assert.ok(await until(() => app.lastState().phase === 'finished'));
  assert.ok(await until(() => app.el('victory-dialog').open));
  app.el('btn-play-again').click();
  const { seats, phase } = app.lastState();
  assert.equal(phase, 'playing');
  assert.equal(seats.saffron.type, 'human');
  assert.equal(seats.saffron.ownerId, 'guest');
  app.stop();
});

test('The turn card says what to do next, in view of every player', async () => {
  const app = await loadHost(match({ next: { ruby: 6, saffron: 2 }, tokens: { ruby: [5, 10, 0, 0] } }));
  const status = () => app.el('turn-status').textContent;
  assert.equal(status(), 'Tap the die to roll');
  app.el('btn-roll').click();
  assert.equal(status(), 'Rolling…', 'the roller must not be told to wait for someone else');
  assert.ok(await until(() => status() === 'Tap a ringed piece to move'), status());
  app.stop();
});

test('The turn card says who everyone is waiting for', async () => {
  const app = await loadHost(match());
  app.el('btn-roll').click();
  assert.ok(await until(() => app.lastState()?.currentColor === 'saffron'));
  assert.ok(await until(() => app.el('turn-status').textContent === 'Waiting for their roll'));
  app.participants('host');
  assert.ok(await until(() => app.el('turn-status').textContent === 'Away. Their turn will be skipped'));
  app.stop();
});

test('A capture plays through and the capturing player rolls again', async () => {
  const app = await loadHost(match({ next: { ruby: 3, saffron: 2 }, tokens: { ruby: [1, -1, -1, -1], saffron: [30, -1, -1, -1] } }));
  app.el('btn-roll').click();
  assert.ok(await until(() => app.lastState()?.lastEvent?.type === 'capture'), 'the capture never finished');
  assert.ok(await until(() => !app.el('btn-roll').disabled), 'the match stopped after the capture');
  app.stop();
});

test('A capture names both players, and a close finish is named in the result', async () => {
  const app = await loadHost(match({ next: { ruby: 3, saffron: 2 }, tokens: { ruby: [1, -1, -1, -1], saffron: [30, -1, -1, -1] } }));
  app.el('btn-roll').click();
  assert.ok(await until(() => app.callouts().includes('Red caught Yellow!')), app.callouts().join(' | '));
  app.stop();

  const last = await loadHost(match({ next: { ruby: 2, saffron: 2 }, tokens: { ruby: [F, F, F, 54], saffron: [F, F, F, 50] } }));
  last.el('btn-roll').click();
  assert.ok(await until(() => last.el('victory-sub').textContent === 'Photo finish'), last.el('victory-sub').textContent);
  assert.equal(last.el('victory-sub').hidden, false);
  last.stop();
});

test('An unseated late joiner can take over a bot seat, but cannot steal an active player seat', async () => {
  const app = await loadHost(match({ rules: { allowBots: true } }));
  try {
    // 'guest' voluntarily hands their seat to a bot while still in the room.
    app.participants('host', 'guest', 'latecomer');
    app.message('guest', { type: 'HAND_TO_BOT', color: 'saffron' });
    assert.ok(await until(() => app.lastState()?.seats.saffron.type === 'bot'));

    // While 'guest' is still present, 'latecomer' cannot steal their bot-covered seat.
    app.message('latecomer', { type: 'TAKE_OVER_BOT', color: 'saffron' });
    assert.equal(app.lastState().seats.saffron.type, 'bot');

    // Once 'guest' leaves the room, 'latecomer' can drop in and take over the bot.
    app.participants('host', 'latecomer');
    app.message('latecomer', { type: 'TAKE_OVER_BOT', color: 'saffron' });
    assert.ok(await until(() => app.lastState()?.seats.saffron.ownerId === 'latecomer'), 'latecomer did not take over saffron');
    assert.equal(app.lastState().seats.saffron.type, 'human');

    // An already-seated player cannot take over a second seat.
    app.message('host', { type: 'TAKE_OVER_BOT', color: 'emerald' });
    assert.equal(app.lastState().seats.ruby.ownerId, 'host');
    assert.equal(app.lastState().seats.emerald.type, 'empty');
  } finally {
    app.stop();
  }
});

test('Solo host can tap Play with bot to start a match immediately', async () => {
  const lobby = createLobbyState('host');
  lobby.seats.saffron.type = 'empty';
  lobby.seats.saffron.ownerId = null;
  const app = await loadHost(lobby);
  try {
    app.participants('host');
    assert.equal(app.el('btn-quick-bot').hidden, false);
    assert.equal(app.el('btn-start').disabled, true);
    app.el('btn-quick-bot').click();
    assert.equal(app.el('lobby-panel').hidden, true);
    assert.equal(app.el('players-panel').hidden, true);
    assert.equal(app.el('board-pods-top').hidden, false);
    assert.equal(app.el('board-pods-bottom').hidden, false);
    assert.equal(app.el('turn-panel').hidden, false);
    // Add a watcher so broadcastState emits a STATE_SYNC we can inspect.
    app.participants('host', 'watcher');
    assert.ok(await until(() => app.lastState()?.phase === 'playing'));
    assert.equal(app.lastState().seats.ruby.ownerId, 'host');
    assert.equal(app.lastState().seats.saffron.type, 'bot');
  } finally {
    app.stop();
  }
});

test('Match players dialog lists spectators and room roster marks Playing vs Watching', async () => {
  const app = await loadHost(match({ rules: { allowBots: true } }));
  try {
    // Initially only host + guest are present and seated -> 0 watching.
    app.participants('host', 'guest');
    app.el('btn-lobby').click();
    assert.equal(app.el('confirm-lobby-watchers').hidden, false);
    assert.equal(app.el('confirm-lobby-watchers-count').textContent, '0');
    assert.equal(app.el('confirm-lobby-watchers-empty').hidden, false);
    assert.equal(app.el('confirm-lobby-watchers-list').children.length, 0);

    // An unseated watcher joins and the guest hands their seat to a bot -> 2 watching.
    app.participants('host', 'guest', 'watcher');
    app.message('guest', { type: 'HAND_TO_BOT', color: 'saffron' });
    assert.ok(await until(() => app.el('confirm-lobby-watchers-count').textContent === '2'));
    assert.equal(app.el('confirm-lobby-watchers-empty').hidden, true);
    assert.equal(app.el('confirm-lobby-watchers-list').children.length, 2);

    const watcherRows = app.el('confirm-lobby-watchers-list').children;
    const guestMeta = watcherRows.map((row) => row.children.map((c) => c.textContent).join(' ')).join(' | ');
    assert.ok(guestMeta.includes('Bot playing'), `Expected Bot playing status in watchers list, got: ${guestMeta}`);

    const rosterTags = app.el('room-roster-list').children.map((li) => li.children[2]?.textContent || '');
    assert.ok(rosterTags.some((t) => t.includes('Host') && t.includes('Playing')), `Expected Host · Playing, got: ${rosterTags}`);
    assert.equal(rosterTags.filter((t) => t === 'Watching').length, 2);
  } finally {
    app.stop();
  }
});
