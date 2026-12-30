/** Online match rules: one fixed clock per turn, disconnects, removal and rematch. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

import { applyMove, applyRoll, createLobbyState, startGame } from '../js/ludo-engine.js';

const ORIGIN = 'http://localhost:8080';
const SNAPSHOT_KEY = 'royal_ludo_host_snapshot';
let instance = 0;

function makeNode(tag, byId) {
  const listeners = new Map();
  const classes = new Set();
  const attrs = new Map();
  let id = '';
  const node = {
    tagName: tag.toUpperCase(),
    style: { setProperty() {} },
    dataset: {},
    children: [],
    options: [],
    parentElement: null,
    textContent: '',
    className: '',
    value: '',
    hidden: false,
    disabled: false,
    checked: false,
    open: false,
    classList: {
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      toggle: (c, on = !classes.has(c)) => (on ? classes.add(c) : classes.delete(c)),
      contains: (c) => classes.has(c),
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => attrs.get(k) ?? null,
    removeAttribute: (k) => attrs.delete(k),
    remove() {
      const list = node.parentElement?.children;
      if (list?.includes(node)) list.splice(list.indexOf(node), 1);
      node.parentElement = null;
    },
    insertBefore(child, ref) {
      child.remove();
      const at = ref ? node.children.indexOf(ref) : -1;
      node.children.splice(at === -1 ? node.children.length : at, 0, child);
      child.parentElement = node;
      return child;
    },
    appendChild: (child) => node.insertBefore(child, null),
    prepend: (child) => node.insertBefore(child, node.children[0]),
    replaceChild(next, prev) {
      node.insertBefore(next, prev);
      prev.remove();
    },
    add(opt) {
      node.options.push(opt);
    },
    addEventListener(type, fn) {
      listeners.set(type, [...(listeners.get(type) || []), fn]);
    },
    fire(type, ev = {}) {
      for (const fn of listeners.get(type) || []) fn(ev);
    },
    close: () => { node.open = false; },
    showModal: () => { node.open = true; },
    focus() {},
    scrollTo() {},
    closest: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  Object.defineProperty(node, 'innerHTML', { get: () => '', set: (v) => { if (v === '') node.children.length = 0; } });
  Object.defineProperty(node, 'id', { get: () => id, set: (v) => { id = v; byId.set(v, node); } });
  return node;
}

/** Boots a fresh copy of the app inside a fake Free4Talk parent. */
async function boot({ me, role, store = new Map() }) {
  const byId = new Map();
  const sent = [];
  const winListeners = new Map();
  const docListeners = new Map();
  const on = (map) => (type, fn) => map.set(type, [...(map.get(type) || []), fn]);
  const parent = { postMessage: (payload) => sent.push(payload) };
  const el = (tag) => makeNode(tag, byId);
  globalThis.Option = class { constructor(text, value) { this.text = text; this.value = value; } };
  globalThis.window = {
    parent,
    location: { hostname: 'localhost', origin: ORIGIN, search: '?f4t-dev=1' },
    localStorage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    matchMedia: () => ({ matches: true }),
    setTimeout: (...a) => setTimeout(...a),
    clearTimeout: (...a) => clearTimeout(...a),
    setInterval: (...a) => setInterval(...a),
    clearInterval: (...a) => clearInterval(...a),
    requestAnimationFrame: (cb) => setTimeout(() => cb(Date.now()), 16),
    addEventListener: on(winListeners),
    removeEventListener() {},
    scrollTo() {},
  };
  globalThis.document = {
    hidden: false,
    createElement: el,
    createElementNS: (_ns, tag) => el(tag),
    documentElement: el('html'),
    body: el('body'),
    addEventListener: on(docListeners),
    getElementById(id) {
      if (!byId.has(id)) el('div').id = id;
      return byId.get(id);
    },
  };
  instance += 1;
  await import(`../js/app.js?online=${instance}`);

  const emit = (data) => {
    for (const fn of winListeners.get('message')) fn({ source: parent, origin: ORIGIN, data });
  };
  emit({ cmd: 'ME', data: { id: me, role } });
  emit({ cmd: 'READY' });
  return {
    store,
    sent,
    $: (id) => byId.get(id),
    click: (id) => byId.get(id).fire('click', { target: byId.get(id) }),
    people: (...ids) => emit({ cmd: 'PARTICIPANT_LIST', data: ids.map((id) => ({ id, role: id === 'host' ? 'OWNER' : 'GUEST' })) }),
    message: (from, data) => emit({ cmd: 'MESSAGE', from, data }),
    returnToTab: () => { for (const fn of docListeners.get('visibilitychange')) fn(); },
    outbox: (type) => sent.filter((m) => m.data?.type === type).map((m) => m.data),
    sync: () => sent.filter((m) => m.data?.type === 'STATE_SYNC').at(-1).data,
  };
}

async function advance(ms) {
  for (let left = ms; left > 0; left -= 50) {
    mock.timers.tick(Math.min(50, left));
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
  }
}

async function hostMatch(...guests) {
  const store = new Map([['royal_ludo_rules_v3', JSON.stringify({ turnTimerSec: 20 })]]);
  const app = await boot({ me: 'host', role: 'OWNER', store });
  app.people('host', ...guests);
  app.click('btn-start');
  return app;
}

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000 });
  mock.method(Math, 'random', () => 0.5);
});
afterEach(() => {
  mock.timers.reset();
  mock.restoreAll();
});

test('switching tabs or opening Rules never gives the host more time', async () => {
  const app = await hostMatch('bo');
  await advance(6000);
  assert.equal(app.$('turn-timer-val').textContent, '14s');
  app.returnToTab();
  assert.equal(app.$('turn-timer-val').textContent, '14s');
  app.click('btn-rules');
  await advance(4100);
  assert.equal(app.$('turn-timer-val').textContent, '10s');
  assert.equal(app.$('rules-turn').hidden, false);
  assert.equal(app.$('rules-turn-text').textContent, 'Your turn: 10s left');
});

test('a host refresh keeps the clock and a roll that was already showing', async () => {
  const first = await hostMatch('bo');
  await advance(12_000);
  const reloaded = await boot({ me: 'host', role: 'OWNER', store: new Map(first.store) });
  assert.equal(reloaded.$('turn-timer-val').textContent, '8s');

  const before = JSON.parse(reloaded.store.get(SNAPSHOT_KEY)).state.rollCount;
  reloaded.click('btn-roll');
  const saved = JSON.parse(reloaded.store.get(SNAPSHOT_KEY)).state;
  assert.equal(saved.rollCount, before + 1, 'the result is saved before the die lands');
});

test('a player who leaves is waited for once, then skipped until they return', async () => {
  const app = await hostMatch('bo', 'cy');
  app.people('host', 'cy');
  const gone = app.sync().state;
  const color = Object.keys(gone.seats).find((c) => gone.seats[c].ownerId === 'bo');
  assert.equal(gone.seats[color].away, true);
  assert.equal(gone.phase, 'playing');

  // Let host and Cy time out around the table; Bo must be skipped, never auto-played.
  await advance(120_000);
  const later = app.sync().state;
  assert.ok(later.skipCount >= 1, 'turn was skipped');
  assert.equal(later.telemetry.rollHistogram[color].reduce((a, b) => a + b, 0), 0);

  app.people('host', 'bo', 'cy');
  assert.equal(app.sync().state.seats[color].away, undefined);
  assert.equal(app.sync().state.seats[color].ownerId, 'bo');
});

test('leaving and rejoining repeatedly cannot stretch one turn past the cap', async () => {
  const app = await hostMatch('bo');
  app.click('btn-roll');
  await advance(1500);
  const turnOf = () => app.sync().state.seats[app.sync().state.currentColor].ownerId;
  for (let i = 0; i < 40 && turnOf() !== 'bo'; i += 1) await advance(1000);
  assert.equal(turnOf(), 'bo');
  const { rollCount } = app.sync().state;
  for (let t = 0; t < 45; t += 1) {
    app.people(...(t % 2 ? ['host', 'bo'] : ['host']));
    await advance(1000);
  }
  const now = app.sync().state;
  assert.ok(now.rollCount > rollCount || (now.skipCount || 0) > 0, 'the turn ended within 20s + 20s');
});

test('the host can remove an absent player; a two-player match then ends', async () => {
  const app = await hostMatch('bo');
  app.people('host');
  const remove = app.$('player-list').children.flatMap((li) => li.children).find((n) => n.textContent === 'Remove');
  assert.ok(remove);
  remove.fire('click');
  assert.equal(app.$('remove-dialog').open, true);
  app.click('btn-remove-yes');
  assert.equal(app.$('victory-dialog').open, true);
  assert.equal(app.$('victory-title').textContent, 'Red wins');
});

test('guests time turns from time remaining, not from the host wall clock', async () => {
  const host = await hostMatch('bo');
  const sync = host.sync();
  assert.equal(sync.turnEndsAt, undefined);
  assert.equal(sync.state.diceBags, undefined, 'hidden dice stay hidden');
  const timer = host.outbox('TURN_TIMER').at(-1);
  assert.equal(timer.turnLeftMs, 20_000);

  mock.timers.setTime(9_000_000_000); // guest device with a very different clock
  const guest = await boot({ me: 'bo', role: 'GUEST' });
  guest.people('host', 'bo');
  guest.message('host', { ...sync, turnLeftMs: 13_000 });
  await advance(50);
  assert.equal(guest.$('turn-timer-val').textContent, '13s');
});

test('guests see a waiting screen while the host is gone, and the match when they return', async () => {
  const { state } = (await hostMatch('bo')).sync();
  const guest = await boot({ me: 'bo', role: 'GUEST' });
  guest.people('host', 'bo');
  guest.message('host', { type: 'STATE_SYNC', sessionId: 's', state, history: [], turnLeftMs: 0, rushLeftMs: 0 });
  await advance(50);
  guest.people('bo');
  assert.equal(guest.$('host-away-panel').hidden, false);
  assert.equal(guest.$('turn-panel').hidden, true);
  guest.people('host', 'bo');
  assert.equal(guest.$('host-away-panel').hidden, true);
  assert.equal(guest.$('turn-panel').hidden, false);
});

test('a guest can ask for a rematch, and the host sees who is ready', async () => {
  const rules = new Map([['royal_ludo_rules_v3', JSON.stringify({ matchFormat: 'rush' })]]);
  const app = await boot({ me: 'host', role: 'OWNER', store: rules });
  app.people('host', 'bo');
  app.click('btn-start');
  await advance(1_500_000); // Two idle players: the match clock waits for each of them
  assert.equal(app.sync().state.phase, 'finished');
  const winner = app.sync().state.rankings[0];
  assert.match(app.$('turn-emblem').className, new RegExp(`seat-emblem--${winner}$`), 'the result card wears the winner color');
  assert.equal(app.$('rematch-status').textContent, '0 of 1 ready for another match.');
  app.message('stranger', { type: 'REMATCH', ready: true });
  assert.equal(app.$('rematch-status').textContent, '0 of 1 ready for another match.');
  app.message('bo', { type: 'REMATCH', ready: true });
  assert.equal(app.$('rematch-status').textContent, '1 of 1 ready for another match.');
  assert.deepEqual(app.outbox('REMATCH_STATUS').at(-1).ready, ['saffron']);
  app.click('btn-play-again');
  assert.equal(app.sync().state.phase, 'playing');
});

test('a guest can leave mid-match, and nobody can make another player leave', async () => {
  const app = await boot({ me: 'host', role: 'OWNER' });
  app.people('host', 'bo');
  app.click('btn-start');
  assert.equal(app.sync().state.phase, 'playing');
  app.message('stranger', { type: 'LEAVE_MATCH', color: 'saffron' });
  assert.equal(app.sync().state.phase, 'playing');
  app.message('bo', { type: 'LEAVE_MATCH', color: 'saffron' });
  const end = app.sync().state;
  assert.equal(end.phase, 'finished');
  assert.deepEqual(end.rankings, ['ruby']);
  assert.equal(end.lastEvent.message, 'Yellow left. Red wins the match.');
});

test('new matches default to a 12s turn timer and host can change it in Settings', async () => {
  const app = await boot({ me: 'host', role: 'OWNER' });
  app.people('host', 'bo');
  app.click('btn-start');
  assert.equal(app.outbox('TURN_TIMER').at(-1).turnLeftMs, 12_000);
  app.$('opt-turn-timer').value = '30';
  app.$('opt-turn-timer').fire('change');
  assert.equal(app.sync().state.rules.turnTimerSec, 30);
});

const F = 56;
const fourSeats = { ruby: 'host', emerald: 'bo', saffron: 'cy', sapphire: 'di' };

/** A match in progress as the host would send it. */
function midMatch({ rules = {}, seats = { ruby: 'host', saffron: 'bo' }, ...rest } = {}) {
  const lobby = createLobbyState('host');
  lobby.seats.saffron.type = 'empty';
  for (const [color, ownerId] of Object.entries(seats)) Object.assign(lobby.seats[color], { type: 'human', ownerId });
  Object.assign(lobby.rules, { matchFormat: 'classic', turnTimerSec: 20 }, rules);
  const { state, error } = startGame(lobby);
  assert.equal(error, null);
  const { tokens, ...other } = rest;
  Object.assign(state.tokens, tokens);
  return Object.assign(state, { matchId: 'm1', hostEpoch: 0 }, other);
}
const saved = (state, extra = {}) => new Map([['royal_ludo_host_snapshot', JSON.stringify({
  hostId: 'host', savedAt: Date.now(), sessionId: 's', state, moveHistory: [], rushEndsAt: 0, ...extra,
})]]);
const resume = async (state, people, extra) => {
  const app = await boot({ me: 'host', role: 'OWNER', store: saved(state, extra) });
  app.people(...people);
  await advance(50);
  return app;
};
const watch = async (me, state, people) => {
  const app = await boot({ me, role: 'GUEST' });
  app.people(...people);
  app.message('host', { type: 'STATE_SYNC', sessionId: 's', state, history: [], turnLeftMs: 0, rushLeftMs: 200_000 });
  await advance(50);
  return app;
};

test('5-minute game: stalling does not use up the match clock', async () => {
  const app = await resume(midMatch({ rules: { matchFormat: 'rush', turnTimerSec: 30 } }), ['host', 'bo'], { rushEndsAt: Date.now() + 100_000 });
  await advance(24_000);
  app.returnToTab();
  const left = app.sync().rushLeftMs;
  assert.ok(left > 94_000 && left <= 96_500, `only the first 4 seconds count, ${left} left`);
});

test('5-minute game: when time runs out, everyone still gets the same number of turns', async () => {
  const start = midMatch({ rules: { matchFormat: 'rush' } });
  const app = await resume({ ...start, roundStart: false }, ['host', 'bo'], { rushEndsAt: Date.now() + 1_000 });
  await advance(1_500);
  assert.equal(app.sync().state.phase, 'playing');
  assert.equal(app.sync().state.rushLastRound, true);
  assert.equal(app.$('rush-clock-val').textContent, 'Last round');
  await advance(120_000);
  assert.equal(app.sync().state.phase, 'finished');
  const rolls = app.sync().state.telemetry.rollHistogram.saffron.reduce((a, b) => a + b, 0);
  assert.ok(rolls >= 1, 'the last player had their turn');
});

test('5-minute game: time running out between rounds ends the match at once', async () => {
  const app = await resume(midMatch({ rules: { matchFormat: 'rush' } }), ['host', 'bo'], { rushEndsAt: Date.now() + 1_000 });
  await advance(1_500);
  assert.equal(app.sync().state.phase, 'finished');
});

test('Relaxed turns still end, and one missed turn lets the host remove an idle player', async () => {
  const app = await resume(midMatch({ rules: { turnTimerSec: 0 }, currentColor: 'saffron', tokens: { saffron: [5, 9, -1, -1] } }), ['host', 'bo']);
  const removeButton = () => app.$('player-list').children.flatMap((li) => li.children).find((n) => n.textContent === 'Remove');
  await advance(110_000);
  assert.equal(app.sync().state.rollCount, 0, 'nobody is rushed');
  assert.equal(removeButton(), undefined);
  await advance(12_000);
  assert.equal(app.sync().state.rollCount, 1);
  assert.ok(removeButton());
});

test('2v2: a bot plays on when someone leaves, so their teammate is not beaten by it', async () => {
  const app = await resume(midMatch({ seats: fourSeats, rules: { teamMode: true } }), ['host', 'bo', 'cy', 'di']);
  app.message('bo', { type: 'LEAVE_MATCH', color: 'emerald' });
  let { state } = app.sync();
  assert.equal(state.phase, 'playing');
  assert.equal(state.seats.emerald.type, 'bot');
  app.message('bo', { type: 'HELLO_REQUEST' });
  assert.equal(app.sync().state.seats.emerald.type, 'bot', 'the seat is not handed back by a resync');
  app.message('di', { type: 'LEAVE_MATCH', color: 'sapphire' });
  ({ state } = app.sync());
  assert.equal(state.phase, 'finished', 'with the whole team gone, the others win');
  assert.deepEqual([...state.rankings.slice(0, 2)].sort(), ['ruby', 'saffron']);
});

test('2v2: a removed player cannot take the seat straight back', async () => {
  const app = await resume(midMatch({ seats: fourSeats, rules: { teamMode: true } }), ['host', 'bo', 'cy', 'di']);
  app.people('host', 'cy', 'di');
  app.$('player-list').children.flatMap((li) => li.children).find((n) => n.textContent === 'Remove').fire('click');
  app.click('btn-remove-yes');
  assert.equal(app.sync().state.seats.emerald.type, 'bot');
  app.people('host', 'bo', 'cy', 'di');
  app.message('bo', { type: 'TAKE_OVER_BOT', color: 'emerald' });
  assert.equal(app.sync().state.seats.emerald.type, 'bot');
});

test('After first place, no Finish now banner appears and an offline player auto-ends the match after grace', async () => {
  const seats = { ruby: 'host', emerald: 'bo', saffron: 'cy' };
  const state = midMatch({ seats, tokens: { ruby: [F, F, F, 55], emerald: [5, -1, -1, -1], saffron: [40, -1, -1, -1] } });
  const app = await resume(applyRoll(state, 1).state, ['host', 'bo', 'cy']);
  await advance(6_000);
  assert.deepEqual(app.sync().state.rankings, ['ruby']);
  assert.equal(app.sync().state.phase, 'playing', 'the others can still play for places');
  assert.doesNotMatch(app.$('notice-text').textContent || '', /Play on for the other places|finish now/i);

  app.people('host', 'cy');
  await advance(25_000);
  assert.equal(app.sync().state.phase, 'finished');
  assert.deepEqual(app.sync().state.rankings, ['ruby', 'saffron', 'emerald']);
});

test('If all remaining unfinished players go offline, the match auto-ends after grace', async () => {
  const seats = { ruby: 'host', emerald: 'bo', saffron: 'cy' };
  const state = midMatch({ seats, tokens: { ruby: [F, F, F, 55], emerald: [5, -1, -1, -1], saffron: [40, -1, -1, -1] } });
  const app = await resume(applyRoll(state, 1).state, ['host', 'bo', 'cy']);
  await advance(6_000);
  assert.deepEqual(app.sync().state.rankings, ['ruby']);
  app.people('host');
  await advance(19_000);
  assert.equal(app.$('victory-dialog').open, false, 'grace period still lets players return');
  await advance(5_000);
  assert.equal(app.$('victory-dialog').open, true, 'match auto-ended once everyone unfinished stayed offline');
  assert.equal(app.$('victory-title').textContent, 'Red wins');
});

test('When the host leaves, the next player runs the match after 20 seconds', async () => {
  const bo = await watch('bo', midMatch(), ['host', 'bo']);
  bo.people('bo', 'zed');
  await advance(19_000);
  assert.equal(bo.outbox('STATE_SYNC').length, 0);
  assert.equal(bo.$('host-away-panel').hidden, false);
  await advance(2_000);
  const { state } = bo.sync();
  assert.equal(state.hostEpoch, 1);
  assert.equal(state.matchId, 'm1');
  assert.equal(state.seats.ruby.away, true, 'the host is treated like anyone who leaves');
  assert.equal(bo.$('host-away-panel').hidden, true);
  assert.equal(bo.$('conn-status').textContent, 'Hosting for now');
  await advance(90_000);
  assert.ok(bo.sync().state.rollCount >= 1, 'the match goes on');
});

test('The match is handed back when the host returns', async () => {
  const bo = await watch('bo', midMatch(), ['host', 'bo']);
  bo.people('bo', 'zed');
  await advance(60_000);
  const before = bo.sync().state;
  assert.equal(before.hostEpoch, 1);
  bo.people('host', 'bo');
  await advance(50);
  const handed = bo.outbox('HOST_HANDBACK')[0];
  assert.ok(handed.state.seq >= before.seq);
  assert.equal(handed.state.diceBags, undefined);
  bo.message('host', { type: 'STATE_SYNC', sessionId: 'x', forceSync: true, state: midMatch({ rollCount: 77 }), history: [] });
  await advance(100);
  bo.message('host', { type: 'STATE_SYNC', sessionId: 'x', forceSync: true, state: { ...handed.state, currentColor: 'saffron' }, history: [] });
  await advance(100);
  assert.equal(bo.$('conn-status').textContent, 'Playing as guest');
  assert.equal(bo.$('host-away-panel').hidden, true);
  bo.message('bo', { type: 'STATE_SYNC', state: midMatch() });
  const syncs = bo.outbox('STATE_SYNC').length;
  await advance(5_000);
  assert.equal(bo.outbox('STATE_SYNC').length, syncs, 'only the host runs the match now');
});

test('Guests follow only a seated player, and only once the host has been gone a while', async () => {
  const seats = { ruby: 'host', emerald: 'bo', saffron: 'cy' };
  const cy = await watch('cy', midMatch({ seats }), ['host', 'bo', 'cy', 'eve']);
  const fake = { type: 'STATE_SYNC', sessionId: 'e', forceSync: true, state: midMatch({ seats, hostEpoch: 1, currentColor: 'saffron' }), history: [], turnLeftMs: 15_000 };
  const isPaused = () => !cy.$('host-away-panel').hidden;
  cy.message('bo', fake);
  await advance(50);
  assert.equal(cy.$('btn-roll').disabled, true, 'the host is still here');
  cy.people('bo', 'cy', 'eve');
  cy.message('bo', fake);
  await advance(50);
  assert.ok(isPaused(), 'too early');
  await advance(20_500);
  cy.message('eve', fake);
  await advance(50);
  assert.ok(isPaused(), 'watchers cannot run the match');
  cy.message('bo', fake);
  await advance(50);
  assert.equal(isPaused(), false);
  assert.equal(cy.$('btn-roll').disabled, false);
  await advance(15_000);
  assert.equal(cy.outbox('STATE_SYNC').length, 0, 'only one player takes over');
});

test('The next player steps in if the first one does not', async () => {
  const seats = { ruby: 'host', emerald: 'bo', saffron: 'cy' };
  const cy = await watch('cy', midMatch({ seats }), ['host', 'bo', 'cy']);
  cy.people('bo', 'cy');
  await advance(28_000);
  assert.equal(cy.outbox('STATE_SYNC').length, 0);
  await advance(3_000);
  assert.equal(cy.sync().state.hostEpoch, 1);
});

test('A returning host picks up the newer match, but never takes one from a player while present', async () => {
  const old = midMatch();
  const played = applyRoll(old, 3).state;
  const newerSeq = played.seq + 40;
  const newer = { ...played, hostEpoch: 1, seq: newerSeq, seats: { ...played.seats, ruby: { ...played.seats.ruby, away: true } } };
  const handback = { type: 'HOST_HANDBACK', state: newer, history: ['Later'], rushLeftMs: 0 };

  const refreshed = await resume(old, ['host', 'bo']);
  refreshed.message('bo', handback);
  assert.equal(refreshed.sync().state.rollCount, 0, 'a quick refresh is not an absence');

  const returned = await resume(old, ['host', 'bo', 'eve'], { savedAt: Date.now() - 60_000 });
  returned.message('eve', handback);
  assert.equal(returned.sync().state.rollCount, 0, 'watchers cannot hand anything over');
  const eveSeated = { ...newer.seats, saffron: { ...newer.seats.saffron, ownerId: 'eve' } };
  returned.message('eve', { ...handback, state: { ...newer, seats: eveSeated } });
  assert.equal(returned.sync().state.rollCount, 0, 'a watcher cannot write themselves into a seat');
  returned.message('bo', { ...handback, state: { ...newer, tokens: { ...newer.tokens, saffron: [99, 99, 99, 99] } } });
  returned.message('bo', { ...handback, state: { ...newer, seats: { ...newer.seats, emerald: { type: 'human', ownerId: 'nobody' } } } });
  returned.message('bo', { ...handback, state: { ...newer, matchId: 'other' } });
  returned.message('bo', { ...handback, state: { ...newer, hostEpoch: 0 } });
  returned.message('bo', { ...handback, state: { hostEpoch: 5, matchId: 'm1' } });
  assert.equal(returned.sync().state.rollCount, 0);
  returned.message('bo', { ...handback, state: { ...newer, rules: { ...newer.rules, turnTimerSec: 1 } } });
  const { state } = returned.sync();
  assert.equal(state.rules.turnTimerSec, 20, 'the host keeps their own settings');
  assert.equal(state.rollCount, 1);
  assert.equal(state.hostEpoch, 1);
  assert.equal(state.seats.ruby.away, undefined, 'the host is back in their seat');
  assert.ok(state.seq > newerSeq);
});

test('a missed handoff prompts a read-only sync and stops retrying on reply', async () => {
  const state = midMatch();
  const guest = await watch('bo', state, ['host', 'bo']);
  guest.message('host', { type: 'TURN_TIMER', seq: state.seq, turnLeftMs: 1000 });
  await advance(1500);
  assert.equal(guest.outbox('STATE_REQUEST').length, 0);
  await advance(3000);
  assert.equal(guest.outbox('STATE_REQUEST').length, 2);
  guest.message('host', { type: 'STATE_SYNC', forceSync: true, state, turnLeftMs: 12000 });
  await advance(7250);
  assert.equal(guest.outbox('STATE_REQUEST').length, 2);
  assert.equal(guest.$('turn-timer-val').textContent, '5s');
});

test('a passive state request leaves a bot covering a player in place', async () => {
  const app = await resume(midMatch({ rules: { allowBots: true } }), ['host', 'bo']);
  app.message('bo', { type: 'HAND_TO_BOT', color: 'saffron' });
  const seq = app.sync().state.seq;
  app.message('bo', { type: 'STATE_REQUEST' });
  assert.equal(app.sync().forceSync, true);
  assert.equal(app.sync().state.seq, seq);
  assert.equal(app.sync().state.seats.saffron.type, 'bot');
});

test('an on-time update cancels recovery after a guest countdown expires', async () => {
  const state = midMatch();
  const guest = await watch('bo', state, ['host', 'bo']);
  guest.message('host', { type: 'TURN_TIMER', seq: state.seq, turnLeftMs: 1000 });
  await advance(1500);
  guest.message('host', { type: 'STATE_SYNC', state: applyRoll(state, 3).state, turnLeftMs: 12000 });
  await advance(8000);
  assert.equal(guest.outbox('STATE_REQUEST').length, 0);
});

test('missing roll results trigger bounded retries without repeating the roll', async () => {
  const state = midMatch({ currentColor: 'saffron' });
  const guest = await watch('bo', state, ['host', 'bo']);
  guest.click('btn-roll');
  await advance(15000);
  assert.equal(guest.outbox('ROLL_DICE').length, 1);
  assert.equal(guest.outbox('STATE_REQUEST').length, 4);
});

test('a missing move reply restores piece controls without sending a second move', async () => {
  const state = midMatch({ currentColor: 'saffron', turnPhase: 'move', dice: 3,
    tokens: { saffron: [0, 10, -1, -1] } });
  const guest = await watch('bo', state, ['host', 'bo']);
  const picker = guest.$('move-picker');
  picker.children[0].fire('click');
  assert.equal(picker.hidden, true);
  await advance(3600);
  assert.equal(guest.outbox('STATE_REQUEST').length, 1);
  guest.message('host', { type: 'STATE_SYNC', state, forceSync: true, turnLeftMs: 8000 });
  await advance(100);
  assert.equal(picker.hidden, false);
  assert.equal(guest.outbox('MOVE_TOKEN').length, 1);
});
