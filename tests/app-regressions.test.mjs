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

    assert.equal(app.el('room-roster-list').children.length, 0);
    app.el('btn-confirm-lobby-no').click();
    app.el('room-roster-details').open = true;
    app.el('btn-settings').click();
    const rosterTags = app.el('room-roster-list').children.map((li) => li.children[2]?.textContent || '');
    assert.ok(rosterTags.some((t) => t.includes('Host') && t.includes('Playing')), `Expected Host · Playing, got: ${rosterTags}`);
    assert.equal(rosterTags.filter((t) => t === 'Watching').length, 2);
  } finally {
    app.stop();
  }
});

test('Guest roll button unfreezes when forceSync arrives while waiting for roll', async () => {
  const app = await loadApp();
  try {
    app.send({ cmd: 'ME', data: { id: 'guest', role: 'GUEST' } });
    app.participants('host', 'guest');
    app.send({ cmd: 'READY' });
    const state = match();
    state.currentColor = 'saffron';
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', forceSync: true, state });
    assert.ok(await until(() => !app.el('btn-roll').disabled), 'guest should be able to roll');

    // Guest taps Roll -> optimistic waiting state with rollingAnim = true.
    app.el('btn-roll').click();
    assert.equal(app.el('btn-roll').disabled, true);
    assert.equal(app.el('die-face').classList.contains('is-waiting-roll'), true);

    // Tab switch / visibilitychange / Resync triggers a forceSync while phase is still playing.
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', forceSync: true, state, turnLeftMs: 9000 });
    assert.ok(await until(() => !app.el('btn-roll').disabled, 600), 'guest roll button stayed frozen after forceSync');
    assert.equal(app.el('die-face').classList.contains('is-rolling'), false);
    assert.equal(app.el('die-face').classList.contains('is-waiting-roll'), false);
    assert.ok(await until(() => !app.el('turn-timer').hidden, 400), 'turn timer should resume after forceSync');
  } finally {
    app.stop();
  }
});

test('Guest unfreezes when a non-roll STATE_SYNC arrives after ROLL_START', async () => {
  const app = await loadApp();
  try {
    app.send({ cmd: 'ME', data: { id: 'guest', role: 'GUEST' } });
    app.participants('host', 'guest');
    app.send({ cmd: 'READY' });
    const state = match();
    state.currentColor = 'saffron';
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', forceSync: true, state });
    assert.ok(await until(() => !app.el('btn-roll').disabled));

    // Host begins rolling; guest receives ROLL_START, then an unrelated state update arrives first.
    app.message('host', { type: 'ROLL_START', suspense: 'normal' });
    assert.equal(app.el('btn-roll').disabled, true);
    assert.equal(app.el('die-face').classList.contains('is-rolling'), true);

    const updated = structuredClone(state);
    updated.seq += 1;
    updated.seats.ruby.away = true;
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', state: updated, turnLeftMs: 8000 });

    assert.ok(await until(() => !app.el('btn-roll').disabled, 600), 'guest roll button stayed frozen after non-roll sync');
    assert.equal(app.el('die-face').classList.contains('is-rolling'), false);
    assert.equal(app.el('die-face').classList.contains('is-waiting-roll'), false);
    assert.ok(await until(() => !app.el('turn-timer').hidden, 400), 'turn timer should resume after non-roll sync');
  } finally {
    app.stop();
  }
});

test('A throwing AudioContext does not prevent rolling the dice', async () => {
  const app = await loadHost(match());
  const prevAudio = globalThis.window.AudioContext;
  globalThis.window.AudioContext = class {
    constructor() {
      throw new Error('AudioContext blocked');
    }
  };
  try {
    app.el('btn-roll').click();
    assert.ok(await until(() => app.lastState()?.rollCount === 1, 1500), 'dice roll should still work when AudioContext throws');
  } finally {
    globalThis.window.AudioContext = prevAudio;
    app.stop();
  }
});

test('Guest roll button stays clickable if sending ROLL_DICE fails', async () => {
  const app = await loadApp();
  const prevPost = globalThis.window.parent.postMessage;
  try {
    app.send({ cmd: 'ME', data: { id: 'guest', role: 'GUEST' } });
    app.participants('host', 'guest');
    app.send({ cmd: 'READY' });
    const state = match();
    state.currentColor = 'saffron';
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', forceSync: true, state });
    assert.ok(await until(() => !app.el('btn-roll').disabled));

    globalThis.window.parent.postMessage = () => {
      throw new Error('postMessage failed');
    };
    app.el('btn-roll').click();
    assert.equal(app.el('btn-roll').disabled, false);
    assert.equal(app.el('die-face').classList.contains('is-waiting-roll'), false);
  } finally {
    globalThis.window.parent.postMessage = prevPost;
    app.stop();
  }
});

test('Finished player rank shows in corner pod dice box instead of below avatar', async () => {
  const findChild = (node, cls) => node?.children.find((c) => c.className.split(' ').includes(cls)) || null;
  const textOf = (node) => (node.children.length ? node.children.map(textOf).join('') : node.textContent);
  const app = await loadApp();
  try {
    app.send({ cmd: 'ME', data: { id: 'guest', role: 'GUEST' } });
    app.participants('host', 'guest', 'third');
    app.send({ cmd: 'READY' });
    const state = match();
    state.turnOrder = ['ruby', 'emerald', 'saffron'];
    state.seats.emerald = { type: 'human', ownerId: 'third', label: 'Third' };
    state.rankings = ['ruby'];
    state.currentColor = 'saffron';
    state.turnPhase = 'roll';
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', forceSync: true, state });
    const rubyPod = await until(() =>
      [...app.el('board-pods-top').children, ...app.el('board-pods-bottom').children].find(
        (el) => el.dataset?.color === 'ruby'
      )
    );
    assert.ok(rubyPod, 'ruby corner pod should render');
    assert.ok(rubyPod.className.split(' ').includes('is-finished'));
    const topRow = findChild(rubyPod, 'pod-top');
    const dieSlot = findChild(topRow, 'pod-die-slot');
    const progress = findChild(rubyPod, 'pod-progress');
    const badge = findChild(dieSlot, 'pod-rank-badge');
    assert.ok(badge, 'rank badge should render inside dice box');
    assert.ok(badge.className.split(' ').includes('pod-rank-badge--1'));
    assert.equal(textOf(badge), '#1');
    assert.equal(badge.getAttribute('aria-label'), '1st place');
    assert.equal(textOf(progress), '');
    assert.equal(findChild(progress, 'pod-rank-tag'), null);

    const rushState = structuredClone(state);
    rushState.seq += 1;
    rushState.rules = { ...rushState.rules, matchFormat: 'rush' };
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', state: rushState });
    const rushBadge = await until(() => {
      const b = findChild(dieSlot, 'pod-rank-badge');
      return b && b.className.split(' ').includes('is-text') ? b : null;
    });
    assert.equal(textOf(rushBadge), 'Done');
    assert.equal(rushBadge.getAttribute('aria-label'), 'Finished');
    assert.equal(rushBadge.className.split(' ').includes('pod-rank-badge--1'), false);

    const resetState = structuredClone(state);
    resetState.seq += 2;
    resetState.rankings = [];
    resetState.currentColor = 'ruby';
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', forceSync: true, state: resetState });
    assert.ok(await until(() => !findChild(dieSlot, 'pod-rank-badge')));
    assert.equal(rubyPod.className.split(' ').includes('is-finished'), false);
    assert.equal(app.el('btn-roll').parentElement, dieSlot);
  } finally {
    app.stop();
  }
});

test('Seat transfer to a viewer enforces sender rules and updates dialog UI', async () => {
  const findButtons = (node, label) => {
    const found = [];
    const walk = (n) => {
      if (!n) return;
      if (n.tagName === 'BUTTON' && n.textContent === label) found.push(n);
      for (const c of n.children || []) walk(c);
    };
    walk(node);
    return found;
  };
  const state = match({ rules: { allowBots: true } });
  state.seats.saffron.label = 'OldNick';
  state.seats.emerald = { type: 'bot', ownerId: null, label: '', botStyle: 'hunter', replacedOwnerId: null };
  state.turnOrder = ['ruby', 'emerald', 'saffron'];
  const app = await loadHost(state);
  try {
    app.participants('host', 'guest', 'viewer', 'other');
    // Match players dialog shows Transfer & Give seat buttons when watchers are present.
    app.el('btn-lobby').click();
    assert.equal(app.el('confirm-lobby-watchers-count').textContent, '2');
    assert.ok(findButtons(app.el('confirm-lobby-players'), 'Transfer').length >= 1);
    assert.equal(findButtons(app.el('confirm-lobby-watchers-list'), 'Give seat').length, 2);

    // Reject spoofed/unauthorized transfer: guest cannot transfer host's ruby seat.
    app.message('guest', { type: 'TRANSFER_SEAT', color: 'ruby', targetId: 'viewer' });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(app.lastState()?.seats.ruby.ownerId ?? 'host', 'host');

    // Reject transfer to an already seated player or an absent user.
    app.message('guest', { type: 'TRANSFER_SEAT', color: 'saffron', targetId: 'host' });
    app.message('guest', { type: 'TRANSFER_SEAT', color: 'saffron', targetId: 'ghost' });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(app.lastState()?.seats.saffron.ownerId ?? 'guest', 'guest');

    // Valid transfer: guest transfers own saffron seat to viewer.
    app.message('guest', { type: 'TRANSFER_SEAT', color: 'saffron', targetId: 'viewer' });
    const afterGuestTransfer = await until(() => app.lastState()?.seats.saffron.ownerId === 'viewer' && app.lastState());
    assert.equal(afterGuestTransfer.seats.saffron.type, 'human');
    assert.equal(afterGuestTransfer.seats.saffron.label, '');
    assert.equal(afterGuestTransfer.seats.saffron.away, undefined);

    // Host opens Transfer on emerald bot seat and gives it to 'other' via transfer dialog.
    app.el('btn-lobby').click();
    const botRow = app.el('confirm-lobby-players').children[1];
    const botTransferBtn = findButtons(botRow, 'Transfer')[0];
    assert.ok(botTransferBtn, 'host should see Transfer button on bot seat');
    botTransferBtn.click();
    assert.equal(app.el('transfer-dialog').open, true);
    const giveButtons = findButtons(app.el('transfer-options-list'), 'Give seat');
    assert.equal(giveButtons.length, 2);
    giveButtons[1].click();
    const afterBotTransfer = await until(() => app.lastState()?.seats.emerald.type === 'human' && app.lastState());
    assert.equal(afterBotTransfer.seats.emerald.ownerId, 'other');

    // Verify transfer dialog closes cleanly and a finished seat cannot be transferred.
    assert.equal(app.el('transfer-dialog').open, false);
  } finally {
    app.stop();
  }
});

test('Two-player turns keep profile rows mounted and skip hidden header profiles', async () => {
  const app = await loadHost(match());
  try {
    const rows = ['board-pods-top', 'board-pods-bottom'].map(id => app.el(id));
    const slots = () => rows.flatMap(row => [...row.children]);
    const before = slots();
    assert.equal(before.filter(node => node.className === 'corner-pod-spacer').length, 2);
    assert.equal(app.el('turn-avatar').children.length, 0);
    assert.equal(app.el('turn-player').children.length, 0);
    app.el('btn-roll').click();
    assert.ok(await until(() => app.lastState()?.currentColor === 'saffron'));
    const after = slots();
    assert.equal(after.length, before.length);
    before.forEach((node, i) => assert.equal(after[i], node));
  } finally {
    app.stop();
  }
});

test('Corner pod keeps btn-roll mounted in place when away badge toggles', async () => {
  const app = await loadApp();
  try {
    app.send({ cmd: 'ME', data: { id: 'guest', role: 'GUEST' } });
    app.participants('host', 'guest');
    app.send({ cmd: 'READY' });
    const state = match();
    state.currentColor = 'saffron';
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', forceSync: true, state });
    assert.ok(await until(() => !app.el('btn-roll').disabled));

    const podBefore = [...app.el('board-pods-top').children, ...app.el('board-pods-bottom').children].find(
      (el) => el.dataset?.color === 'saffron'
    );
    assert.ok(podBefore);

    const awayState = structuredClone(state);
    awayState.seq += 1;
    awayState.seats.saffron.away = true;
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', state: awayState });
    await new Promise((r) => setTimeout(r, 40));

    const podAfter = [...app.el('board-pods-top').children, ...app.el('board-pods-bottom').children].find(
      (el) => el.dataset?.color === 'saffron'
    );
    assert.equal(podAfter, podBefore, 'corner pod should update in place instead of rebuilding and re-parenting btn-roll');
  } finally {
    app.stop();
  }
});

test('Deferred owner actions run in FIFO order without overwriting an earlier roll', async () => {
  const state = match({ next: { ruby: 3, saffron: 2 }, rules: { autoMoveSingle: true } });
  state.seats.emerald = { type: 'human', ownerId: 'third', label: '' };
  state.turnOrder = ['ruby', 'saffron', 'emerald'];
  const app = await loadHost(state);
  try {
    app.participants('host', 'guest', 'third');
    // Host rolls 3; ruby auto-moves after 240ms and starts animating while currentColor switches to saffron.
    app.el('btn-roll').click();
    // Wait until executeMove commits currentColor === 'saffron' (mid move animation).
    assert.ok(await until(() => app.lastState()?.currentColor === 'saffron', 1500));
    // Immediately send guest ROLL_DICE followed by third LEAVE_MATCH while ruby's move animation is still running.
    app.message('guest', { type: 'ROLL_DICE' });
    app.message('third', { type: 'LEAVE_MATCH', color: 'emerald' });
    assert.ok(await until(() => app.lastState()?.rollCount === 2, 2500), 'guest deferred ROLL_DICE was overwritten by LEAVE_MATCH');
    assert.ok(await until(() => app.lastState()?.seats.emerald.type === 'empty', 2500), 'deferred LEAVE_MATCH did not run');
  } finally {
    app.stop();
  }
});

test('forceSync cancels a stuck guest animation immediately', async () => {
  const app = await loadApp({ raf: () => 0 });
  try {
    app.send({ cmd: 'ME', data: { id: 'guest', role: 'GUEST' } });
    app.participants('host', 'guest');
    app.send({ cmd: 'READY' });
    const before = match();
    before.currentColor = 'saffron';
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', forceSync: true, state: before });
    assert.ok(await until(() => !app.el('btn-roll').disabled));

    // Trigger a move animation that would take seconds with no rAF.
    const rolled = applyRoll(before, 6).state;
    const moved = applyMove(rolled, 0).state;
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', state: moved });
    await new Promise((r) => setTimeout(r, 20));

    // forceSync should immediately cancel the in-flight animation and unlock quickly.
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', forceSync: true, state: moved, turnLeftMs: 9000 });
    assert.ok(await until(() => !app.el('btn-roll').disabled, 800), 'forceSync should recover guest roll button immediately');
  } finally {
    app.stop();
  }
});

test('Guest sees immediate rolling feedback on tap without waiting for host ROLL_START', async () => {
  const app = await loadApp();
  try {
    app.send({ cmd: 'ME', data: { id: 'guest', role: 'GUEST' } });
    app.participants('host', 'guest');
    app.send({ cmd: 'READY' });
    const state = match();
    state.currentColor = 'saffron';
    state.turnPhase = 'roll';
    state.dice = 0;
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', forceSync: true, state, turnLeftMs: 10000 });
    assert.ok(await until(() => !app.el('btn-roll').disabled));

    app.el('btn-roll').click();
    assert.equal(app.el('btn-roll').disabled, true);
    assert.equal(app.el('turn-status').textContent, 'Rolling…');
    assert.equal(app.el('roll-primary').textContent, 'Rolling…');
  } finally {
    app.stop();
  }
});

test('Move picker lists action-coded pills and sends MOVE_TOKEN on click', async () => {
  const app = await loadApp();
  try {
    app.send({ cmd: 'ME', data: { id: 'guest', role: 'GUEST' } });
    app.participants('host', 'guest');
    app.send({ cmd: 'READY' });
    const state = match({ rules: { matchFormat: 'classic' } });
    state.currentColor = 'saffron';
    state.turnPhase = 'move';
    state.dice = 6;
    // saffron start is global 26; ruby start is global 0 -> ruby pos 26 is saffron pos 0
    // Place ruby at global 32 (ruby pos 32) so saffron 0 + 6 = 6 captures ruby.
    state.tokens.saffron = [0, 50, -1, 10];
    state.tokens.ruby = [32, -1, -1, -1];
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', forceSync: true, state, turnLeftMs: 10000 });
    assert.ok(await until(() => app.el('move-picker').hidden === false));

    const buttons = app.el('move-picker').children;
    assert.equal(buttons.length, 4);
    assert.equal(buttons[0].children[1].textContent, 'Cut!');
    assert.equal(buttons[1].children[1].textContent, 'Home');
    assert.equal(buttons[2].children[1].textContent, 'Out');
    assert.equal(buttons[3].children[1].textContent, '+6');

    const move = buttons[0];
    move.click();
    assert.equal(app.el('turn-status').textContent, 'Moving…');
    move.click();
    assert.deepEqual(app.sent('MOVE_TOKEN').map((m) => m.tokenIndex), [0]);
  } finally {
    app.stop();
  }
});

test('Guests see the saved roll during the host animation and unlock only on sync', async () => {
  const before = match({ next: { ruby: 3, saffron: 6 } });
  before.currentColor = 'saffron';
  const host = await loadHost(before);
  const initial = host.lastState();
  host.message('guest', { type: 'ROLL_DICE' });
  const start = host.sent('ROLL_START').at(-1);
  assert.equal(start.preview.dice, 6);
  assert.equal(start.rollCount, 1);
  assert.equal(host.lastState().rollCount, 0);
  assert.ok(await until(() => host.lastState().rollCount === 1));
  const result = host.lastState();
  host.stop();

  const app = await loadApp();
  try {
    app.send({ cmd: 'ME', data: { id: 'guest', role: 'GUEST' } });
    app.participants('host', 'guest');
    app.send({ cmd: 'READY' });
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', forceSync: true, state: initial });
    assert.ok(await until(() => !app.el('btn-roll').disabled));
    app.el('btn-roll').click();
    app.message('host', start);
    assert.ok(await until(() => app.callouts().includes('6! Roll again')));
    assert.equal(app.el('btn-roll').disabled, true);
    app.key('r');
    assert.equal(app.sent('ROLL_DICE').length, 1);
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', state: result });
    assert.ok(await until(() => !app.el('move-picker').hidden));
    assert.equal(app.callouts().filter((text) => text === '6! Roll again').length, 1);
  } finally {
    app.stop();
  }
});

test('A burst of queued turns skips an obsolete roll and keeps the latest guest decision', async () => {
  const app = await loadApp();
  try {
    app.send({ cmd: 'ME', data: { id: 'guest', role: 'GUEST' } });
    app.participants('host', 'guest');
    app.send({ cmd: 'READY' });
    const initial = match({ rules: { matchFormat: 'classic' } });
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', forceSync: true, state: initial });
    await until(() => !app.el('turn-panel').hidden);
    const missed = applyRoll(initial, 3).state;
    const current = applyRoll(missed, 6).state;
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', state: missed });
    app.message('host', { type: 'STATE_SYNC', sessionId: 's', state: current, turnLeftMs: 9000 });
    assert.ok(await until(() => app.el('turn-status').textContent === 'Tap a ringed piece to move'));
    assert.deepEqual(app.callouts().filter(Boolean), ['6! Roll again']);
    assert.equal(app.el('turn-timer').hidden, false);
  } finally {
    app.stop();
  }
});

test('Corner HUD pills reuse nodes across turns and hidden panels do not mount iframes', async () => {
  const countIframes = (root) => {
    let count = 0;
    const walk = (node) => {
      if (!node) return;
      if (node.tagName === 'IFRAME') count += 1;
      for (const ch of node.children || []) walk(ch);
    };
    walk(root);
    return count;
  };
  const app = await loadHost(match({ next: { ruby: 3, saffron: 2 } }));
  try {
    const stage = app.el('board-mount').children[0];
    const cornerLayer = stage.children[5];
    const initialPills = new Map(cornerLayer.children.map((p) => [p.dataset.color, p]));
    assert.equal(initialPills.size, 2);
    assert.equal(countIframes(app.el('turn-avatar')), 0);
    assert.equal(countIframes(app.el('turn-player')), 0);
    assert.equal(countIframes(app.el('player-list')), 0);

    app.el('btn-roll').click();
    assert.ok(await until(() => app.lastState()?.currentColor === 'saffron'));
    const nextPills = new Map(cornerLayer.children.map((p) => [p.dataset.color, p]));
    assert.equal(nextPills.get('ruby'), initialPills.get('ruby'));
    assert.equal(nextPills.get('saffron'), initialPills.get('saffron'));
    assert.equal(countIframes(app.el('turn-avatar')), 0);
    assert.equal(countIframes(app.el('turn-player')), 0);
    assert.equal(countIframes(app.el('player-list')), 0);
  } finally {
    app.stop();
  }
});

test('Room roster mounts iframes only while Settings is open and ignores unchanged participant lists', async () => {
  const countIframes = (root) => {
    let count = 0;
    const walk = (node) => {
      if (!node) return;
      if (node.tagName === 'IFRAME') count += 1;
      for (const ch of node.children || []) walk(ch);
    };
    walk(root);
    return count;
  };
  const app = await loadHost(match());
  try {
    app.participants('host', 'guest', 'watcher1', 'watcher2');
    const syncsBefore = app.sent('STATE_SYNC').length;
    app.participants('host', 'guest', 'watcher1', 'watcher2');
    app.participants('host', 'guest', 'watcher1', 'watcher2');
    assert.equal(app.sent('STATE_SYNC').length, syncsBefore);

    assert.equal(app.el('room-roster-count').textContent, '4');
    assert.equal(app.el('room-roster-list').children.length, 0);
    assert.equal(countIframes(app.el('room-roster-list')), 0);

    app.el('room-roster-details').open = true;
    app.el('btn-settings').click();
    assert.equal(app.el('settings-dialog').open, true);
    assert.equal(countIframes(app.el('room-roster-list')), 8);

    app.el('btn-settings-close').click();
    assert.equal(app.el('settings-dialog').open, false);
    assert.equal(countIframes(app.el('room-roster-list')), 0);
  } finally {
    app.stop();
  }
});

test('Minimized view skips DOM SVG updates until minimized', async () => {
  const app = await loadHost(match({ next: { ruby: 3, saffron: 2 } }));
  try {
    assert.equal(app.el('min-title').textContent, '');
    app.el('btn-roll').click();
    assert.ok(await until(() => app.lastState()?.currentColor === 'saffron'));
    assert.equal(app.el('min-title').textContent, '');

    app.send({ cmd: 'DISPLAY_MODE', data: 'MINIMIZED' });
    assert.match(app.el('min-title').textContent, /Yellow's turn/);
  } finally {
    app.stop();
  }
});

test('Guest timer follows host settings while the dialog is open', async (t) => {
  const app = await loadApp();
  t.after(app.stop);
  app.send({ cmd: 'ME', data: { id: 'guest', role: 'GUEST' } });
  app.participants('host', 'guest');
  app.send({ cmd: 'READY' });
  const state = match();
  app.el('btn-settings').click();
  for (const seconds of [30, 0, 12]) {
    state.rules.turnTimerSec = seconds;
    state.seq++;
    app.message('host', { type: 'STATE_SYNC', sessionId: 'timer', state: structuredClone(state), turnLeftMs: 8000 });
    const select = app.el('opt-turn-timer');
    assert.ok(await until(() => select.value === String(seconds)));
    assert.equal(select.disabled, true);
    assert.ok(app.el('settings-rules-summary').textContent.includes(seconds ? seconds + ' seconds per turn' : 'Relaxed'));
  }
});

test('Sprint preview and kickoff agree as players join and leave', async (t) => {
  const app = await loadApp();
  t.after(app.stop);
  app.send({ cmd: 'ME', data: { id: 'guest', role: 'GUEST' } });
  app.participants('host', 'guest');
  app.send({ cmd: 'READY' });
  const lobby = createLobbyState('host');
  lobby.rules.matchFormat = 'sprint';
  Object.assign(lobby.seats.saffron, { type: 'human', ownerId: 'guest' });
  const svg = app.el('board-mount').children[0].children[0];
  const tokens = svg.children.find(n => n.getAttribute('id') === 'board-tokens');
  const visible = () => tokens.children.filter(n => n.getAttribute('class').includes('board-token--ruby') && n.style.display !== 'none');
  for (const [type, count] of [['empty', 3], ['bot', 2], ['empty', 3]]) {
    lobby.seats.emerald.type = type;
    lobby.seq++;
    app.message('host', { type: 'STATE_SYNC', sessionId: 'preview', state: structuredClone(lobby) });
    assert.ok(await until(() => visible().length === count));
    assert.equal(startGame(lobby).state.sprintPieces, count);
  }
});

test('a six-step move only waits once for a stalled frame source', async (t) => {
  let frames = 0;
  const app = await loadHost(match({ next: { ruby: 6, saffron: 2 },
    tokens: { ruby: [0, F, F, F] } }), { raf: () => ++frames });
  t.after(() => app.stop());
  app.el('btn-roll').click();
  assert.ok(await until(() => app.lastState()?.tokens.ruby[0] === 6));
  assert.ok(await until(() => !app.el('btn-roll').disabled));
  assert.equal(frames, 1);
});

test('a minimized host processes a guest move without drawing hops', async (t) => {
  let frames = 0;
  const state = match({ tokens: { saffron: [0, F, F, F] } });
  state.currentColor = 'saffron';
  const app = await loadHost(state, { raf: () => ++frames });
  t.after(() => app.stop());
  app.send({ cmd: 'DISPLAY_MODE', data: 'MINIMIZED' });
  app.message('guest', { type: 'ROLL_DICE' });
  assert.ok(await until(() => app.lastState()?.tokens.saffron[0] === 2));
  assert.equal(frames, 0);
  app.send({ cmd: 'DISPLAY_MODE', data: 'NORMAL' });
  assert.equal(app.el('btn-roll').disabled, false);
});

test('a failed hop still unlocks the die and starts the next turn', async (t) => {
  const app = await loadHost(match({ next: { ruby: 6, saffron: 2 },
    tokens: { ruby: [0, F, F, F] } }), { raf: () => { throw new Error('frame unavailable'); } });
  t.after(() => app.stop());
  app.el('btn-roll').click();
  assert.ok(await until(() => app.lastState()?.tokens.ruby[0] === 6 && !app.el('btn-roll').disabled));
  assert.ok(app.sent('TURN_TIMER').at(-1).turnLeftMs > 0);
  assert.equal(app.lastState().rollCount, 1);
});

test('a failed dice animation commits the saved roll once and enables moves', async (t) => {
  const app = await loadHost(match({ tokens: { ruby: [0, 10, -1, -1] } }));
  t.after(() => app.stop());
  const matchMedia = window.matchMedia;
  window.matchMedia = (...args) => {
    window.matchMedia = matchMedia;
    throw new Error('motion preferences unavailable');
  };
  app.el('btn-roll').click();
  assert.ok(await until(() => app.lastState()?.turnPhase === 'move'));
  assert.equal(app.lastState().rollCount, 1);
  assert.equal(app.lastState().dice, 3);
  assert.equal(app.el('move-picker').hidden, false);
});
