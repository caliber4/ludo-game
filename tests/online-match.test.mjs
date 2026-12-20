/** Online match rules: one fixed clock per turn, disconnects, removal and rematch. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';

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
  await advance(303_000);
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
