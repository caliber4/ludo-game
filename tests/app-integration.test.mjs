import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { createFree4TalkBridge, ROLE, DISPLAY_MODE } from '../js/free4talk.js';
import { createSoundEngine } from '../js/sound.js';
import { createBoardRenderer } from '../js/ui-board.js';
import { createLobbyState, startGame } from '../js/ludo-engine.js';

function createMockNode(tag, ns = null) {
  const attrs = new Map();
  const children = [];
  const listeners = new Map();
  const classes = new Set();
  const node = {
    tagName: tag.toUpperCase(),
    namespaceURI: ns,
    style: {
      setProperty(k, v) { this[k] = v; },
    },
    dataset: {},
    children,
    parentElement: null,
    textContent: '',
    innerHTML: '',
    className: '',
    classList: {
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      toggle: (c, f) => (f === undefined ? (classes.has(c) ? classes.delete(c) : classes.add(c)) : (f ? classes.add(c) : classes.delete(c))),
      contains: (c) => classes.has(c),
    },
    setAttribute(k, v) {
      attrs.set(k, String(v));
      if (k === 'class') {
        classes.clear();
        String(v).split(/\s+/).filter(Boolean).forEach((c) => classes.add(c));
      }
    },
    getAttribute(k) { return attrs.get(k) ?? null; },
    removeAttribute(k) { attrs.delete(k); },
    appendChild(child) {
      if (child.parentElement) {
        const idx = child.parentElement.children.indexOf(child);
        if (idx !== -1) child.parentElement.children.splice(idx, 1);
      }
      child.parentElement = node;
      children.push(child);
      return child;
    },
    remove() {
      if (node.parentElement) {
        const idx = node.parentElement.children.indexOf(node);
        if (idx !== -1) node.parentElement.children.splice(idx, 1);
        node.parentElement = null;
      }
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(type, ev = {}) {
      for (const fn of listeners.get(type) || []) fn(ev);
    },
    closest() { return null; },
  };
  Object.defineProperty(node, 'innerHTML', {
    get() { return ''; },
    set(val) {
      if (val === '') children.length = 0;
    },
  });
  return node;
}

function installDomGlobals({ hostname = 'localhost', origin = 'http://localhost:8080', search = '?f4t-dev=1', embedded = true } = {}) {
  const winListeners = new Map();
  const posted = [];
  const parentWin = {
    postMessage(payload, targetOrigin) {
      posted.push({ payload, targetOrigin });
    },
  };
  const win = {
    location: { hostname, origin, search },
    matchMedia: () => ({ matches: false }),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    requestAnimationFrame: (cb) => globalThis.setTimeout(() => cb(Date.now()), 0),
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      winListeners.get(type)?.delete(fn);
    },
    emitMessage(event) {
      for (const fn of [...(winListeners.get('message') || [])]) fn(event);
    },
  };
  win.parent = embedded ? parentWin : win;

  globalThis.window = win;
  globalThis.document = {
    createElement: (tag) => createMockNode(tag),
    createElementNS: (ns, tag) => createMockNode(tag, ns),
  };

  return { win, parentWin, posted, winListeners };
}

test('HTML IDs match all app.js getElementById references', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const appSrc = fs.readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  const ids = [...appSrc.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map((m) => m[1]);
  assert.ok(ids.length >= 80);
  for (const id of ids) {
    assert.ok(html.includes(`id="${id}"`), `Missing id="${id}" in index.html`);
  }
});

test('Free4Talk bridge handshake, message routing, and local aliases', () => {
  const { win, parentWin, posted } = installDomGlobals({ hostname: '[::1]', origin: 'http://[::1]:8080', search: '?f4t-dev=1' });
  const events = [];
  const bridge = createFree4TalkBridge({
    onMe: (m) => events.push(['me', m]),
    onParticipantList: (l) => events.push(['list', l]),
    onDisplayMode: (d) => events.push(['mode', d]),
    onReady: () => events.push(['ready']),
    onMessage: (f, d) => events.push(['msg', f, d]),
    onStandalone: (r) => events.push(['standalone', r]),
  });

  assert.equal(bridge.getParentOrigin(), 'http://[::1]:8080');
  assert.equal(bridge.isLocalHarness, true);

  bridge.start();
  assert.equal(posted.length, 1);
  assert.deepEqual(posted[0].payload, { cmd: 'READY' });

  win.emitMessage({ source: parentWin, origin: 'http://[::1]:8080', data: { cmd: 'ME', data: { id: 'u1', role: ROLE.OWNER } } });
  win.emitMessage({ source: parentWin, origin: 'http://[::1]:8080', data: { cmd: 'DISPLAY_MODE', data: DISPLAY_MODE.MINIMIZED } });
  win.emitMessage({ source: parentWin, origin: 'http://[::1]:8080', data: { cmd: 'PARTICIPANT_LIST', data: [{ id: 'u1', role: ROLE.OWNER }, { id: 'u2', role: ROLE.GUEST }] } });
  win.emitMessage({ source: parentWin, origin: 'http://[::1]:8080', data: { cmd: 'READY' } });
  win.emitMessage({ source: parentWin, origin: 'http://[::1]:8080', data: { cmd: 'MESSAGE', from: 'u2', data: { ok: 1 } } });

  assert.equal(bridge.isConnected(), true);
  assert.equal(events.length, 5);

  // Filters self ID and deduplicates recipients.
  bridge.sendTcp(['u1', 'u2', 'u2', ''], { hello: true });
  assert.deepEqual(posted[1].payload, { cmd: 'MESSAGE', protocol: 'TCP', to: 'u2', data: { hello: true } });

  // Sanitizes color in local harness srcdoc.
  const iframe = bridge.createClientIframe('name', 'guest-1', { color: '#FFFFFF"><script>' });
  assert.ok(!iframe.srcdoc.includes('<script>'));

  bridge.destroy();

  // Supports apex https://free4talk.com parent origin via referrer when hosted on GitHub Pages.
  installDomGlobals({ hostname: 'caliber4.github.io', origin: 'https://caliber4.github.io', search: '' });
  globalThis.document.referrer = 'https://free4talk.com/room/akaee';
  const apexBridge = createFree4TalkBridge({});
  assert.equal(apexBridge.getParentOrigin(), 'https://free4talk.com');
  apexBridge.destroy();

  // Retries READY until ME/READY completes and accepts either Free4Talk origin when unconfirmed.
  const retryEnv = installDomGlobals({ hostname: 'caliber4.github.io', origin: 'https://caliber4.github.io', search: '' });
  globalThis.document.referrer = '';
  const retryEvents = [];
  const retryBridge = createFree4TalkBridge({
    onMe: (m) => retryEvents.push(['me', m]),
    onDisplayMode: (d) => retryEvents.push(['mode', d]),
  });
  retryBridge.start();
  assert.equal(retryEnv.posted.length, 2, 'Should post READY to both Free4Talk origins when referrer/ancestorOrigins absent');
  retryEnv.win.emitMessage({ source: retryEnv.parentWin, origin: 'https://free4talk.com', data: { cmd: 'DISPLAY_MODE', data: DISPLAY_MODE.NORMAL } });
  retryEnv.win.emitMessage({ source: retryEnv.parentWin, origin: 'https://free4talk.com', data: { cmd: 'ME', data: { id: 42, role: ROLE.OWNER } } });
  assert.equal(retryBridge.getParentOrigin(), 'https://free4talk.com');
  assert.deepEqual(retryEvents[1], ['me', { id: '42', role: ROLE.OWNER }]);
  retryBridge.destroy();
});

test('Sound engine master volume, mute suspension, and fetch retry', async () => {
  installDomGlobals();
  let suspendCount = 0;
  let resumeCount = 0;
  const masterGain = { gain: { value: 1 }, connect() {} };
  globalThis.window.AudioContext = class {
    constructor() {
      this.state = 'running';
      this.currentTime = 0;
      this.destination = {};
    }
    createGain() { return masterGain; }
    suspend() { suspendCount += 1; this.state = 'suspended'; return Promise.resolve(); }
    resume() { resumeCount += 1; this.state = 'running'; return Promise.resolve(); }
    decodeAudioData() { return Promise.resolve({}); }
  };

  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    if (fetchCalls <= 9) return { ok: false };
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
  };

  const sound = createSoundEngine();
  sound.setVolume(0.4);
  assert.equal(sound.getVolume(), 0.4);

  sound.unlock();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(fetchCalls, 9);

  sound.setUserMuted(true);
  assert.equal(suspendCount, 1);
  assert.equal(masterGain.gain.value, 0);

  sound.setUserMuted(false);
  assert.equal(resumeCount, 1);
  assert.equal(masterGain.gain.value, 0.4);
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(fetchCalls > 9, 'preloadAll should retry uncached clips after transient fetch failure');
});

test('Board renderer rotation, hover preview, and animation cancellation', () => {
  installDomGlobals();
  const container = createMockNode('div');
  const selected = [];
  const board = createBoardRenderer(container, (idx) => selected.push(idx));

  let state = createLobbyState('p1');
  state = startGame(state).state;
  state.tokens.ruby = [0, -1, -1, -1];
  state.dice = 3;
  state.turnPhase = 'move';

  board.setRotation(1);
  assert.equal(board.getRotation(), 1);
  board.render(state, [{ tokenIndex: 0, fromPos: 0, toPos: 3, entersPlay: false, finishes: false, captures: [] }], true);

  const stage = container.children[0];
  const svg = stage.children[0];
  const overlay = stage.children[1];
  const staticRot = svg.children[1].children[0];
  assert.equal(staticRot.getAttribute('transform'), 'rotate(90, 7.5, 7.5)');
  assert.equal(overlay.children.length, 1);

  const hitBtn = overlay.children[0];
  const previewLayer = svg.children[5];
  assert.equal(previewLayer.getAttribute('id'), 'board-preview');
  hitBtn.dispatchEvent('mouseenter');
  assert.equal(previewLayer.children.length, 2, 'Hovering legal token renders path and destination ring');
  hitBtn.dispatchEvent('mouseleave');
  assert.equal(previewLayer.children.length, 0, 'Leaving legal token clears preview');

  board.cancelAnimation();
  assert.equal(board.isAnimating(), false);
});

test('Free4Talk 2-3 player lobby removes default bots while preserving manual and solo bots', async () => {
  const { win, parentWin, posted, winListeners } = installDomGlobals({
    hostname: 'localhost',
    origin: 'http://localhost:8080',
    search: '?f4t-dev=1',
  });

  const byId = new Map();
  const makeAppNode = (tag, ns = null) => {
    const node = createMockNode(tag, ns);
    node.options = [];
    node.open = false;
    node.disabled = false;
    node.hidden = false;
    node.checked = false;
    node.value = '';
    node.focus = () => {};
    node.scrollTo = () => {};
    node.close = () => { node.open = false; };
    node.showModal = () => { node.open = true; };
    node.prepend = (child) => {
      node.children.unshift(child);
      child.parentElement = node;
      return child;
    };
    node.insertBefore = (child, ref) => {
      if (child.parentElement) {
        const oldIdx = child.parentElement.children.indexOf(child);
        if (oldIdx !== -1) child.parentElement.children.splice(oldIdx, 1);
      }
      const refIdx = ref ? node.children.indexOf(ref) : -1;
      if (refIdx === -1) node.children.push(child);
      else node.children.splice(refIdx, 0, child);
      child.parentElement = node;
      return child;
    };
    node.replaceChild = (next, prev) => {
      const idx = node.children.indexOf(prev);
      if (idx !== -1) {
        node.children[idx] = next;
        next.parentElement = node;
        prev.parentElement = null;
      }
      return prev;
    };
    node.add = (opt) => {
      node.options.push(opt);
      node.children.push(opt);
    };
    node.querySelectorAll = () => [];
    let currentId = '';
    Object.defineProperty(node, 'id', {
      get() { return currentId; },
      set(val) {
        currentId = String(val);
        if (currentId) byId.set(currentId, node);
      },
    });
    return node;
  };

  globalThis.Option = class {
    constructor(text, value) {
      this.text = text;
      this.value = value;
    }
  };
  globalThis.document.createElement = (tag) => makeAppNode(tag);
  globalThis.document.createElementNS = (ns, tag) => makeAppNode(tag, ns);
  globalThis.document.documentElement = makeAppNode('html');
  globalThis.document.body = makeAppNode('body');
  globalThis.document.getElementById = (id) => {
    if (!byId.has(id)) {
      const el = makeAppNode('div');
      el.id = id;
    }
    return byId.get(id);
  };
  win.scrollTo = () => {};
  win.setInterval = globalThis.setInterval.bind(globalThis);
  win.clearInterval = globalThis.clearInterval.bind(globalThis);

  const countRow = globalThis.document.getElementById('player-count-row');
  const countBtns = [2, 3, 4].map((n) => {
    const b = makeAppNode('button');
    b.dataset.players = String(n);
    return b;
  });
  countRow.querySelectorAll = () => countBtns;

  const localRow = globalThis.document.getElementById('local-presets');
  const localBtns = ['bots', 'pass'].map((m) => {
    const b = makeAppNode('button');
    b.dataset.localMode = m;
    return b;
  });
  localRow.querySelectorAll = () => localBtns;

  await import('../js/app.js');

  const latestSyncState = () => {
    for (let i = posted.length - 1; i >= 0; i -= 1) {
      const data = posted[i]?.payload?.data;
      if (data?.type === 'STATE_SYNC') return data.state;
    }
    return null;
  };

  // 1. Solo host starts with 1 human (ruby) + 3 empty corners (zero default bots, zero Bot dropdown options).
  win.emitMessage({ source: parentWin, origin: 'http://localhost:8080', data: { cmd: 'ME', data: { id: 'host-1', role: ROLE.OWNER } } });
  win.emitMessage({ source: parentWin, origin: 'http://localhost:8080', data: { cmd: 'PARTICIPANT_LIST', data: [{ id: 'host-1', role: ROLE.OWNER }] } });
  win.emitMessage({ source: parentWin, origin: 'http://localhost:8080', data: { cmd: 'READY' } });
  assert.equal(globalThis.document.getElementById('seat-select-ruby').value, 'p:host-1');
  const saffronSelectDefault = globalThis.document.getElementById('seat-select-saffron');
  assert.equal(saffronSelectDefault.value, 'empty', 'Solo host must NOT auto-assign a bot by default');
  assert.ok(!globalThis.document.getElementById('lobby-note').textContent.toLowerCase().includes('bot'));
  assert.ok(!saffronSelectDefault.options.some((o) => o.value === 'bot'), 'Bot option must be hidden unless enabled');
  assert.equal(globalThis.document.getElementById('btn-start').disabled, true);

  // Clicking 3P solo without enabling bots still keeps unfilled seats empty (no bots injected).
  countRow.dispatchEvent('click', { target: { closest: () => countBtns[1] } });
  assert.equal(globalThis.document.getElementById('seat-select-emerald').value, 'empty');
  assert.equal(globalThis.document.getElementById('seat-select-saffron').value, 'empty');

  // 2. When 2nd and 3rd players join -> automatically seated in open corners without bots.
  let synced = null;
  win.emitMessage({
    source: parentWin,
    origin: 'http://localhost:8080',
    data: { cmd: 'PARTICIPANT_LIST', data: [{ id: 'host-1', role: ROLE.OWNER }, { id: 'guest-2', role: ROLE.GUEST }, { id: 'guest-3', role: ROLE.GUEST }] },
  });
  synced = latestSyncState();
  assert.equal(synced.seats.ruby.type, 'human');
  assert.equal(synced.seats.saffron.ownerId, 'guest-2');
  assert.equal(synced.seats.emerald.ownerId, 'guest-3');
  assert.equal(synced.seats.sapphire.type, 'empty');

  // Guest-3 switches to sapphire; guest-2 then switches to emerald.
  win.emitMessage({ source: parentWin, origin: 'http://localhost:8080', data: { cmd: 'MESSAGE', from: 'guest-3', data: { type: 'JOIN_SEAT', color: 'sapphire' } } });
  win.emitMessage({ source: parentWin, origin: 'http://localhost:8080', data: { cmd: 'MESSAGE', from: 'guest-2', data: { type: 'JOIN_SEAT', color: 'emerald' } } });
  synced = latestSyncState();
  assert.equal(synced.seats.ruby.type, 'human');
  assert.equal(synced.seats.emerald.ownerId, 'guest-2');
  assert.equal(synced.seats.sapphire.ownerId, 'guest-3');
  assert.equal(synced.seats.saffron.type, 'empty');

  // 3. Clicking 3 Players or leave seat keeps 3rd seat empty (no bots).
  countRow.dispatchEvent('click', { target: { closest: () => countBtns[1] } }); // 3 Players
  synced = latestSyncState();
  assert.equal(synced.seats.saffron.type, 'human');
  assert.equal(synced.seats.sapphire.type, 'empty');

  win.emitMessage({ source: parentWin, origin: 'http://localhost:8080', data: { cmd: 'MESSAGE', from: 'guest-3', data: { type: 'LEAVE_SEAT', color: 'saffron' } } });
  countRow.dispatchEvent('click', { target: { closest: () => countBtns[1] } });
  synced = latestSyncState();
  assert.equal(synced.seats.saffron.type, 'empty', '3 Players preset must keep 3rd seat open instead of adding a bot');

  // 4. Enabling bots reveals the Bot option in dropdowns and lets host assign a bot; unchecking removes it.
  const optEnableBots = globalThis.document.getElementById('opt-enable-bots');
  optEnableBots.checked = true;
  optEnableBots.dispatchEvent('change');
  const saffronSelectBotsOn = globalThis.document.getElementById('seat-select-saffron');
  assert.ok(saffronSelectBotsOn.options.some((o) => o.value === 'bot'), 'Bot option appears once enabled');
  saffronSelectBotsOn.value = 'bot';
  saffronSelectBotsOn.dispatchEvent('change');
  synced = latestSyncState();
  assert.equal(synced.seats.saffron.type, 'bot', 'Manually added bot must be preserved when bots enabled');

  optEnableBots.checked = false;
  optEnableBots.dispatchEvent('change');
  synced = latestSyncState();
  assert.equal(synced.seats.saffron.type, 'empty', 'Disabling bots must clear bot seats back to empty');
});

test('Board renderer corner labels and stacked token badges', () => {
  installDomGlobals();
  const container = createMockNode('div');
  const board = createBoardRenderer(
    container,
    () => {},
    {
      getSeatLabel: (c) => (c === 'ruby' ? 'You' : 'Bot'),
    }
  );

  let state = createLobbyState('p1');
  state.rules.matchFormat = 'rush';
  state = startGame(state).state;

  // Corner labels only. The single Roll button lives in the turn card, never on the board.
  board.render(state, [], true);
  const stage = container.children[0];
  const cornerLayer = stage.children[5];
  assert.equal(cornerLayer.getAttribute('class') ?? cornerLayer.className, 'board-corner-layer');
  assert.equal(cornerLayer.children.filter((n) => n.tagName === 'BUTTON').length, 0);
  assert.ok(cornerLayer.children.length >= 2);

  const nextPill = cornerLayer.children.find(pill => pill.dataset.color !== state.currentColor);
  board.render({ ...state, currentColor: nextPill.dataset.color }, [], false);
  assert.ok(cornerLayer.children.includes(nextPill), 'turn changes preserve profile frames');
  assert.ok(nextPill.classList.contains('is-active'));

  // Two legal tokens on the same square fan out with distinct numbered badges and an x2 stack tag.
  state.tokens.ruby = [8, 8, -1, -1];
  state.dice = 2;
  state.turnPhase = 'move';
  const legal = [
    { tokenIndex: 0, fromPos: 8, toPos: 10, entersPlay: false, finishes: false, captures: [] },
    { tokenIndex: 1, fromPos: 8, toPos: 10, entersPlay: false, finishes: false, captures: [] },
  ];
  board.render(state, legal, true);
  const overlay = stage.children[1];
  assert.equal(overlay.children.length, 2);
  assert.notEqual(overlay.children[0].style.left, overlay.children[1].style.left);
  assert.equal(overlay.children[0].children[0].textContent, '1');
  assert.equal(overlay.children[1].children[0].textContent, '2');

  // Reaction bubbles anchor to each color's rotated corner yard.
  const reactionLayer = stage.children[4];
  assert.equal(reactionLayer.getAttribute('class') ?? reactionLayer.className, 'board-reaction-layer');
  board.showReaction('Nice roll', 'ruby');
  assert.ok(reactionLayer.children[0].className.includes('reaction-toast--ruby'));
  assert.ok(reactionLayer.children[0].className.includes('is-tl'));
  board.setRotation(3);
  board.showReaction('Clutch!', 'ruby');
  assert.ok(reactionLayer.children[0].className.includes('is-bl'));
});

test('Quick Start, Seat Guests, and format preset pills reduce start friction', async () => {
  const { win, parentWin, posted, winListeners } = installDomGlobals({
    hostname: 'localhost',
    origin: 'http://localhost:8080',
    search: '?f4t-dev=1',
  });

  const byId = new Map();
  const makeAppNode = (tag, ns = null) => {
    const node = createMockNode(tag, ns);
    node.options = [];
    node.open = false;
    node.disabled = false;
    node.hidden = false;
    node.checked = false;
    node.value = '';
    node.focus = () => {};
    node.scrollTo = () => {};
    node.close = () => { node.open = false; };
    node.showModal = () => { node.open = true; };
    node.prepend = (child) => {
      node.children.unshift(child);
      child.parentElement = node;
      return child;
    };
    node.insertBefore = (child, ref) => {
      if (child.parentElement) {
        const oldIdx = child.parentElement.children.indexOf(child);
        if (oldIdx !== -1) child.parentElement.children.splice(oldIdx, 1);
      }
      const refIdx = ref ? node.children.indexOf(ref) : -1;
      if (refIdx === -1) node.children.push(child);
      else node.children.splice(refIdx, 0, child);
      child.parentElement = node;
      return child;
    };
    node.replaceChild = (next, prev) => {
      const idx = node.children.indexOf(prev);
      if (idx !== -1) {
        node.children[idx] = next;
        next.parentElement = node;
        prev.parentElement = null;
      }
      return prev;
    };
    node.add = (opt) => {
      node.options.push(opt);
      node.children.push(opt);
    };
    node.querySelectorAll = () => [];
    node.querySelector = () => null;
    let currentId = '';
    Object.defineProperty(node, 'id', {
      get() { return currentId; },
      set(val) {
        currentId = String(val);
        if (currentId) byId.set(currentId, node);
      },
    });
    return node;
  };

  globalThis.Option = class {
    constructor(text, value) {
      this.text = text;
      this.value = value;
    }
  };
  globalThis.document.createElement = (tag) => makeAppNode(tag);
  globalThis.document.createElementNS = (ns, tag) => makeAppNode(tag, ns);
  globalThis.document.documentElement = makeAppNode('html');
  globalThis.document.body = makeAppNode('body');
  globalThis.document.getElementById = (id) => {
    if (!byId.has(id)) {
      const el = makeAppNode('div');
      el.id = id;
    }
    return byId.get(id);
  };
  win.scrollTo = () => {};
  win.setInterval = globalThis.setInterval.bind(globalThis);
  win.clearInterval = globalThis.clearInterval.bind(globalThis);

  const formatRow = globalThis.document.getElementById('format-preset-row');
  const formatBtns = ['classic', 'open', 'sprint', 'rush'].map((fmt) => {
    const b = makeAppNode('button');
    b.dataset.format = fmt;
    return b;
  });
  formatRow.querySelectorAll = () => formatBtns;

  await import('../js/app.js?t=quick-start');

  const latestSyncState = () => {
    for (let i = posted.length - 1; i >= 0; i -= 1) {
      const data = posted[i]?.payload?.data;
      if (data?.type === 'STATE_SYNC') return data.state;
    }
    return null;
  };

  win.emitMessage({ source: parentWin, origin: 'http://localhost:8080', data: { cmd: 'ME', data: { id: 'host-a', role: ROLE.OWNER } } });
  win.emitMessage({
    source: parentWin,
    origin: 'http://localhost:8080',
    data: { cmd: 'PARTICIPANT_LIST', data: [{ id: 'host-a', role: ROLE.OWNER }, { id: 'guest-b', role: ROLE.GUEST }] },
  });
  win.emitMessage({ source: parentWin, origin: 'http://localhost:8080', data: { cmd: 'READY' } });

  // Format preset pill switches format in one click; guest-b is auto-seated on PARTICIPANT_LIST.
  formatRow.dispatchEvent('click', { target: { closest: () => formatBtns[2] } }); // sprint
  let synced = latestSyncState();
  assert.equal(synced.rules.matchFormat, 'sprint');
  assert.equal(synced.seats.ruby.ownerId, 'host-a');
  assert.equal(synced.seats.saffron.ownerId, 'guest-b');

  // Leaving guest seat reveals Seat Guests button; clicking Seat Guests re-seats guest-b.
  win.emitMessage({ source: parentWin, origin: 'http://localhost:8080', data: { cmd: 'MESSAGE', from: 'guest-b', data: { type: 'LEAVE_SEAT', color: 'saffron' } } });
  const seatRoomBtn = globalThis.document.getElementById('btn-seat-room');
  assert.equal(seatRoomBtn.hidden, false);
  seatRoomBtn.dispatchEvent('click');
  synced = latestSyncState();
  assert.equal(synced.seats.saffron.ownerId, 'guest-b');

  // Leaving again leaves only 1 seat active: Start Match is disabled while bots are hidden; enabling bots allows Start vs Bot.
  win.emitMessage({ source: parentWin, origin: 'http://localhost:8080', data: { cmd: 'MESSAGE', from: 'guest-b', data: { type: 'LEAVE_SEAT', color: 'saffron' } } });
  const btnStart = globalThis.document.getElementById('btn-start');
  assert.equal(btnStart.disabled, true);
  assert.ok(!btnStart.textContent.toLowerCase().includes('bot'));

  const optEnableBots = globalThis.document.getElementById('opt-enable-bots');
  optEnableBots.checked = true;
  optEnableBots.dispatchEvent('change');
  assert.equal(btnStart.disabled, false);
  btnStart.dispatchEvent('click');
  synced = latestSyncState();
  assert.equal(synced.phase, 'playing');
  assert.equal(synced.seats.saffron.type, 'bot');

  // Clean up turn timer / automation intervals before test exits.
  globalThis.document.getElementById('btn-confirm-lobby-yes').dispatchEvent('click');
});

test('Host can reclaim own seat from bot and deferred guest roll executes after host move animation', async () => {
  const { win, parentWin, posted, winListeners } = installDomGlobals({
    hostname: 'localhost',
    origin: 'http://localhost:8080',
    search: '?f4t-dev=1',
  });

  const byId = new Map();
  const makeAppNode = (tag, ns = null) => {
    const node = createMockNode(tag, ns);
    node.options = [];
    node.open = false;
    node.disabled = false;
    node.hidden = false;
    node.checked = false;
    node.value = '';
    node.focus = () => {};
    node.scrollTo = () => {};
    node.close = () => { node.open = false; };
    node.showModal = () => { node.open = true; };
    node.prepend = (child) => {
      node.children.unshift(child);
      child.parentElement = node;
      return child;
    };
    node.insertBefore = (child, ref) => {
      if (child.parentElement) {
        const oldIdx = child.parentElement.children.indexOf(child);
        if (oldIdx !== -1) child.parentElement.children.splice(oldIdx, 1);
      }
      const refIdx = ref ? node.children.indexOf(ref) : -1;
      if (refIdx === -1) node.children.push(child);
      else node.children.splice(refIdx, 0, child);
      child.parentElement = node;
      return child;
    };
    node.replaceChild = (next, prev) => {
      const idx = node.children.indexOf(prev);
      if (idx !== -1) {
        node.children[idx] = next;
        next.parentElement = node;
        prev.parentElement = null;
      }
      return prev;
    };
    node.add = (opt) => {
      node.options.push(opt);
      node.children.push(opt);
    };
    node.querySelectorAll = () => [];
    node.querySelector = () => null;
    let currentId = '';
    Object.defineProperty(node, 'id', {
      get() { return currentId; },
      set(val) {
        currentId = String(val);
        if (currentId) byId.set(currentId, node);
      },
    });
    return node;
  };

  globalThis.Option = class {
    constructor(text, value) {
      this.text = text;
      this.value = value;
    }
  };
  globalThis.document.createElement = (tag) => makeAppNode(tag);
  globalThis.document.createElementNS = (ns, tag) => makeAppNode(tag, ns);
  globalThis.document.documentElement = makeAppNode('html');
  globalThis.document.body = makeAppNode('body');
  globalThis.document.getElementById = (id) => {
    if (!byId.has(id)) {
      const el = makeAppNode('div');
      el.id = id;
    }
    return byId.get(id);
  };
  win.scrollTo = () => {};
  win.setInterval = globalThis.setInterval.bind(globalThis);
  win.clearInterval = globalThis.clearInterval.bind(globalThis);
  win.matchMedia = () => ({ matches: true }); // Reduced motion so dice tumble resolves quickly

  await import('../js/app.js?t=host-reclaim-and-race');

  const latestSyncState = () => {
    for (let i = posted.length - 1; i >= 0; i -= 1) {
      const data = posted[i]?.payload?.data;
      if (data?.type === 'STATE_SYNC') return data.state;
    }
    return null;
  };

  win.emitMessage({ source: parentWin, origin: 'http://localhost:8080', data: { cmd: 'ME', data: { id: 'host-r', role: ROLE.OWNER } } });
  // Simulate Free4Talk omitting local user from PARTICIPANT_LIST: host must still count as present and never show Offline.
  win.emitMessage({
    source: parentWin,
    origin: 'http://localhost:8080',
    data: { cmd: 'PARTICIPANT_LIST', data: [{ id: 'guest-r', role: ROLE.GUEST }] },
  });
  win.emitMessage({ source: parentWin, origin: 'http://localhost:8080', data: { cmd: 'READY' } });
  assert.equal(globalThis.document.getElementById('room-roster-count').textContent, '2');

  // Guest auto-seats in saffron; by default (bots disabled), "To Bot" and false "Offline" pills are absent.
  globalThis.document.getElementById('btn-start').dispatchEvent('click');
  let synced = latestSyncState();
  assert.equal(synced.phase, 'playing');
  assert.equal(synced.seats.saffron.ownerId, 'guest-r');

  const playerList = globalThis.document.getElementById('player-list');
  const rubyLiDefault = playerList.children.find((li) => li.dataset.color === 'ruby');
  const collectText = (node) =>
    [node?.textContent || '', ...(node?.children || []).map(collectText)].join(' ');
  assert.ok(
    !collectText(rubyLiDefault).includes('Offline'),
    'Host must never be shown as Offline even if PARTICIPANT_LIST omits me'
  );
  assert.equal(rubyLiDefault.children.some((c) => c.tagName === 'BUTTON' && c.textContent === 'To Bot'), false);

  // Return to lobby, enable bots, restart -> now Host sees "To Bot" and can reclaim.
  globalThis.document.getElementById('btn-confirm-lobby-yes').dispatchEvent('click');
  const optEnableBots = globalThis.document.getElementById('opt-enable-bots');
  optEnableBots.checked = true;
  optEnableBots.dispatchEvent('change');
  globalThis.document.getElementById('btn-start').dispatchEvent('click');
  synced = latestSyncState();
  assert.equal(synced.phase, 'playing');

  // Host clicks "To Bot" on Ruby, then must be offered "Reclaim" and be able to reclaim Ruby.
  const rubyLi = playerList.children.find((li) => li.dataset.color === 'ruby');
  const toBotBtn = rubyLi.children.find((c) => c.tagName === 'BUTTON' && c.textContent === 'To Bot');
  assert.ok(toBotBtn, 'Host should see To Bot button on own seat');
  toBotBtn.dispatchEvent('click');

  synced = latestSyncState();
  assert.equal(synced.seats.ruby.type, 'bot');

  const rubyLiBot = playerList.children.find((li) => li.dataset.color === 'ruby');
  const reclaimBtn = rubyLiBot.children.find((c) => c.tagName === 'BUTTON' && c.textContent === 'Reclaim');
  assert.ok(reclaimBtn, 'Host must see Reclaim button after handing own seat to a bot');
  reclaimBtn.dispatchEvent('click');

  synced = latestSyncState();
  assert.equal(synced.seats.ruby.type, 'human');
  assert.equal(synced.seats.ruby.ownerId, 'host-r');

  // Clean up timers before exit.
  globalThis.document.getElementById('btn-confirm-lobby-yes').dispatchEvent('click');
});

test('POV bottom-left board orientation and You (Host) dropdown label', async () => {
  const { win, parentWin } = installDomGlobals({
    hostname: 'localhost',
    origin: 'http://localhost:8080',
    search: '?f4t-dev=1',
  });

  const byId = new Map();
  const makeAppNode = (tag, ns = null) => {
    const node = createMockNode(tag, ns);
    node.options = [];
    node.open = false;
    node.disabled = false;
    node.hidden = false;
    node.checked = false;
    node.value = '';
    node.focus = () => {};
    node.scrollTo = () => {};
    node.close = () => { node.open = false; };
    node.showModal = () => { node.open = true; };
    node.prepend = (child) => { node.children.unshift(child); child.parentElement = node; return child; };
    node.insertBefore = (child, ref) => {
      const refIdx = ref ? node.children.indexOf(ref) : -1;
      if (refIdx === -1) node.children.push(child);
      else node.children.splice(refIdx, 0, child);
      child.parentElement = node;
      return child;
    };
    node.replaceChild = (next, prev) => {
      const idx = node.children.indexOf(prev);
      if (idx !== -1) node.children[idx] = next;
      return prev;
    };
    node.add = (opt) => { node.options.push(opt); node.children.push(opt); };
    node.querySelectorAll = () => [];
    node.querySelector = () => null;
    let currentId = '';
    Object.defineProperty(node, 'id', {
      get() { return currentId; },
      set(val) { currentId = String(val); if (currentId) byId.set(currentId, node); },
    });
    return node;
  };

  globalThis.Option = class { constructor(t, v) { this.text = t; this.value = v; } };
  globalThis.document.createElement = (tag) => makeAppNode(tag);
  globalThis.document.createElementNS = (ns, tag) => makeAppNode(tag, ns);
  globalThis.document.documentElement = makeAppNode('html');
  globalThis.document.body = makeAppNode('body');
  globalThis.document.getElementById = (id) => {
    if (!byId.has(id)) {
      const el = makeAppNode('div');
      el.id = id;
    }
    return byId.get(id);
  };
  win.scrollTo = () => {};
  win.setInterval = globalThis.setInterval.bind(globalThis);
  win.clearInterval = globalThis.clearInterval.bind(globalThis);

  await import('../js/app.js?t=pov-and-bottom-bar');

  // Host receives ME before PARTICIPANT_LIST: Ruby dropdown must still label them "You (Host)".
  win.emitMessage({ source: parentWin, origin: 'http://localhost:8080', data: { cmd: 'ME', data: { id: 'host-p', role: ROLE.OWNER } } });
  const rubySelect = globalThis.document.getElementById('seat-select-ruby');
  assert.ok(rubySelect.options.some((o) => o.value === 'p:host-p' && o.text === 'You (Host)'));
  assert.ok(!rubySelect.options.some((o) => o.text === 'Seated Guest'));

  // Host sits in Ruby -> POV rotation must be 3 (Ruby placed at bottom-left).
  assert.equal(globalThis.document.getElementById('lobby-seats').dataset.povRot, '3');

  // Moving host to Green (emerald) rotates POV to 2 (Green placed at bottom-left).
  const emeraldSelect = globalThis.document.getElementById('seat-select-emerald');
  emeraldSelect.value = 'p:host-p';
  emeraldSelect.dispatchEvent('change');
  assert.equal(globalThis.document.getElementById('lobby-seats').dataset.povRot, '2');
});

test('Reconnect & rejoin: host snapshot restore, forceSync on HELLO_REQUEST, auto-reclaim, and offline/online banner', async () => {
  const { win, parentWin, posted, winListeners } = installDomGlobals({
    hostname: 'localhost',
    origin: 'http://localhost:8080',
    search: '?f4t-dev=1',
  });

  const store = new Map();
  win.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: (k) => { store.delete(k); },
  };

  const byId = new Map();
  const makeAppNode = (tag, ns = null) => {
    const node = createMockNode(tag, ns);
    node.options = [];
    node.open = false;
    node.disabled = false;
    node.hidden = false;
    node.checked = false;
    node.value = '';
    node.focus = () => {};
    node.scrollTo = () => {};
    node.close = () => { node.open = false; };
    node.showModal = () => { node.open = true; };
    node.prepend = (child) => { node.children.unshift(child); child.parentElement = node; return child; };
    node.insertBefore = (child, ref) => {
      const refIdx = ref ? node.children.indexOf(ref) : -1;
      if (refIdx === -1) node.children.push(child);
      else node.children.splice(refIdx, 0, child);
      child.parentElement = node;
      return child;
    };
    node.replaceChild = (next, prev) => {
      const idx = node.children.indexOf(prev);
      if (idx !== -1) node.children[idx] = next;
      return prev;
    };
    node.add = (opt) => { node.options.push(opt); node.children.push(opt); };
    node.querySelectorAll = () => [];
    node.querySelector = () => null;
    let currentId = '';
    Object.defineProperty(node, 'id', {
      get() { return currentId; },
      set(val) { currentId = String(val); if (currentId) byId.set(currentId, node); },
    });
    return node;
  };

  globalThis.Option = class { constructor(t, v) { this.text = t; this.value = v; } };
  globalThis.document.createElement = (tag) => makeAppNode(tag);
  globalThis.document.createElementNS = (ns, tag) => makeAppNode(tag, ns);
  globalThis.document.documentElement = makeAppNode('html');
  globalThis.document.body = makeAppNode('body');
  globalThis.document.getElementById = (id) => {
    if (!byId.has(id)) {
      const el = makeAppNode('div');
      el.id = id;
    }
    return byId.get(id);
  };
  win.scrollTo = () => {};
  win.setInterval = globalThis.setInterval.bind(globalThis);
  win.clearInterval = globalThis.clearInterval.bind(globalThis);

  // Seed an active saved match snapshot for host-rc before loading app.
  let savedMatch = createLobbyState('host-rc');
  savedMatch.seats.ruby = { color: 'ruby', type: 'human', ownerId: 'host-rc', label: '', botStyle: 'hunter' };
  savedMatch.seats.saffron = { color: 'saffron', type: 'bot', ownerId: null, replacedOwnerId: 'guest-rc', label: 'Bot', botStyle: 'sprinter' };
  savedMatch = startGame(savedMatch).state;
  store.set('royal_ludo_host_snapshot', JSON.stringify({
    hostId: 'host-rc',
    savedAt: Date.now(),
    sessionId: 'prev-sess',
    state: savedMatch,
    moveHistory: ['Resumed move'],
    rushEndsAt: 0,
  }));

  await import('../js/app.js?t=rejoin-network-recovery');

  // 1. Host connects -> resumes active match from snapshot instead of empty lobby.
  win.emitMessage({ source: parentWin, origin: 'http://localhost:8080', data: { cmd: 'ME', data: { id: 'host-rc', role: ROLE.OWNER } } });
  const noticeBanner = globalThis.document.getElementById('notice-banner');
  assert.equal(noticeBanner.hidden, false);
  assert.ok(globalThis.document.getElementById('notice-text').textContent.includes('Resumed'));

  // 2. Guest-rc sends HELLO_REQUEST -> host auto-reclaims saffron back to guest-rc and replies with STATE_SYNC.
  win.emitMessage({ source: parentWin, origin: 'http://localhost:8080', data: { cmd: 'PARTICIPANT_LIST', data: [{ id: 'guest-rc', role: ROLE.GUEST }] } });
  win.emitMessage({ source: parentWin, origin: 'http://localhost:8080', data: { cmd: 'MESSAGE', from: 'guest-rc', data: { type: 'HELLO_REQUEST' } } });
  const latestSync = () => {
    for (let i = posted.length - 1; i >= 0; i -= 1) {
      const data = posted[i]?.payload?.data;
      if (data?.type === 'STATE_SYNC') return data;
    }
    return null;
  };
  const syncAfterHello = latestSync();
  assert.ok(syncAfterHello);
  assert.equal(syncAfterHello.state.seats.saffron.type, 'human');
  assert.equal(syncAfterHello.state.seats.saffron.ownerId, 'guest-rc');

  // 3. Browser offline / online events show reconnect error notice and force-sync on return.
  for (const fn of [...(winListeners.get('offline') || [])]) fn();
  assert.equal(noticeBanner.hidden, false);
  assert.ok(globalThis.document.getElementById('notice-text').textContent.includes('Connection lost'));

  const postedBeforeOnline = posted.length;
  for (const fn of [...(winListeners.get('online') || [])]) fn();
  assert.equal(noticeBanner.hidden, true);
  assert.ok(posted.length > postedBeforeOnline, 'Online event must push fresh forceSync STATE_SYNC');
  assert.equal(latestSync().forceSync, true);

  // Clean up snapshot & timers before test exits.
  globalThis.document.getElementById('btn-confirm-lobby-yes').dispatchEvent('click');
  assert.equal(store.has('royal_ludo_host_snapshot'), false, 'Returning to lobby must clear saved host snapshot');
});
