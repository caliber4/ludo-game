/** Minimal DOM + Free4Talk parent used to drive the real js/app.js in Node. */
const ORIGIN = 'http://localhost:8080';

export async function until(check, ms = 5000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    const value = check();
    if (value) return value;
    await new Promise((r) => setTimeout(r, 15));
  }
  return null;
}

function createNode(tag, byId) {
  const attrs = new Map();
  const listeners = new Map();
  const classes = new Set();
  const children = [];
  let currentId = '';
  const detach = (child) => {
    const siblings = child.parentElement?.children;
    const idx = siblings ? siblings.indexOf(child) : -1;
    if (idx !== -1) siblings.splice(idx, 1);
  };
  const node = {
    tagName: tag.toUpperCase(),
    style: { setProperty(k, v) { this[k] = v; } },
    dataset: {},
    children,
    options: [],
    parentElement: null,
    className: '',
    value: '',
    open: false,
    hidden: false,
    disabled: false,
    checked: false,
    classList: {
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      toggle: (c, on = !classes.has(c)) => (on ? classes.add(c) : classes.delete(c)),
      contains: (c) => classes.has(c),
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => attrs.get(k) ?? null,
    removeAttribute: (k) => attrs.delete(k),
    appendChild(child) { detach(child); child.parentElement = node; children.push(child); return child; },
    insertBefore(child, ref) {
      detach(child);
      const idx = ref ? children.indexOf(ref) : -1;
      children.splice(idx === -1 ? children.length : idx, 0, child);
      child.parentElement = node;
      return child;
    },
    replaceChild(next, prev) {
      children[children.indexOf(prev)] = next;
      next.parentElement = node;
      prev.parentElement = null;
      return prev;
    },
    remove() { detach(node); node.parentElement = null; },
    add(opt) { node.options.push(opt); children.push(opt); },
    addEventListener(type, fn) { listeners.set(type, [...(listeners.get(type) || []), fn]); },
    click() { for (const fn of listeners.get('click') || []) fn({ target: node }); },
    closest: () => null,
    querySelector: () => null,
    querySelectorAll: () => [],
    focus() {},
    scrollTo() {},
    showModal() { node.open = true; },
    close() { node.open = false; },
  };
  // As in a browser, setting text removes the children.
  let text = '';
  Object.defineProperty(node, 'textContent', { get: () => text, set(v) { text = String(v); children.length = 0; } });
  Object.defineProperty(node, 'innerHTML', { get: () => '', set(v) { if (v === '') children.length = 0; } });
  Object.defineProperty(node, 'id', {
    get: () => currentId,
    set(v) { currentId = String(v); byId.set(currentId, node); },
  });
  return node;
}

let instance = 0;

export async function loadApp({ embedded = true, storage = {}, raf, reducedMotion = false } = {}) {
  const byId = new Map();
  const created = [];
  const posted = [];
  const store = new Map(Object.entries(storage).map(([k, v]) => [k, JSON.stringify(v)]));
  const winListeners = new Map();
  const docListeners = new Map();
  const on = (map) => (type, fn) => map.set(type, [...(map.get(type) || []), fn]);
  const emit = (map, type, ev) => { for (const fn of map.get(type) || []) fn(ev); };
  const parent = { postMessage: (payload) => posted.push(payload) };
  const win = {
    location: { hostname: 'localhost', origin: ORIGIN, search: '?f4t-dev=1' },
    localStorage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    matchMedia: () => ({ matches: reducedMotion }),
    setTimeout: (...a) => setTimeout(...a),
    clearTimeout: (id) => clearTimeout(id),
    setInterval: (...a) => setInterval(...a),
    clearInterval: (id) => clearInterval(id),
    requestAnimationFrame: raf || ((cb) => setTimeout(() => cb(performance.now()), 4)),
    cancelAnimationFrame() {},
    addEventListener: on(winListeners),
    removeEventListener: (type, fn) =>
      winListeners.set(type, (winListeners.get(type) || []).filter((f) => f !== fn)),
    scrollTo() {},
  };
  win.parent = embedded ? parent : win;
  const doc = {
    hidden: false,
    readyState: 'complete',
    createElement: (tag) => { const node = createNode(tag, byId); created.push(node); return node; },
    createElementNS: (_ns, tag) => createNode(tag, byId),
    documentElement: createNode('html', byId),
    body: createNode('body', byId),
    addEventListener: on(docListeners),
    getElementById(id) {
      if (!byId.has(id)) createNode('div', byId).id = id;
      return byId.get(id);
    },
  };
  globalThis.window = win;
  globalThis.document = doc;
  globalThis.Option = class { constructor(text, value) { this.text = text; this.value = value; } };

  instance += 1;
  await import(`../../js/app.js?harness=${instance}`);

  const send = (data) => emit(winListeners, 'message', { source: parent, origin: ORIGIN, data });
  const sent = (type) => posted.filter((p) => p.cmd === 'MESSAGE' && p.data?.type === type).map((p) => p.data);
  return {
    el: (id) => doc.getElementById(id),
    key: (key, options = {}) => emit(winListeners, 'keydown', { key, target: doc.body, preventDefault() {}, ...options }),
    refocus: () => emit(docListeners, 'visibilitychange'),
    send,
    sent,
    message: (from, data) => send({ cmd: 'MESSAGE', from, data }),
    participants: (...ids) =>
      send({ cmd: 'PARTICIPANT_LIST', data: ids.map((id) => ({ id, role: id === 'host' ? 'OWNER' : 'GUEST' })) }),
    /** Every message shown over the board so far. */
    callouts: () => created.filter((n) => n.className.startsWith('board-callout')).map((n) => n.textContent),
    lastState: () => sent('STATE_SYNC').at(-1)?.state ?? null,
    stop: () => doc.getElementById('btn-confirm-lobby-yes').click(),
  };
}

/** Loads the app as room host, resuming `state` through the real saved-match path. */
export async function loadHost(state, options = {}) {
  const app = await loadApp({
    ...options,
    storage: { royal_ludo_host_snapshot: { hostId: 'host', savedAt: Date.now(), state, moveHistory: [], rushEndsAt: 0 } },
  });
  app.send({ cmd: 'ME', data: { id: 'host', role: 'OWNER' } });
  app.participants('host', 'guest');
  app.send({ cmd: 'READY' });
  return app;
}
