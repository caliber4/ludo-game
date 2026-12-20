/**
 * Free4Talk External App integration bridge.
 * Follows https://github.com/daoquangphuong/app-store Integration-Protocol.md
 * and gracefully detects standalone browser use outside Free4Talk.
 */

export const ROLE = {
  OWNER: 'OWNER',
  GUEST: 'GUEST',
};

export const DISPLAY_MODE = {
  NORMAL: 'NORMAL',
  MINIMIZED: 'MINIMIZED',
};

const COMMAND = {
  ME: 'ME',
  PARTICIPANT_LIST: 'PARTICIPANT_LIST',
  DISPLAY_MODE: 'DISPLAY_MODE',
  READY: 'READY',
  MESSAGE: 'MESSAGE',
};

const ALLOWED_STYLE_KEYS = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'lineHeight',
  'letterSpacing',
  'color',
  'textAlign',
  'textDecoration',
  'textDecorationColor',
  'textDecorationStyle',
  'textDecorationThickness',
  'textUnderlineOffset',
  'textTransform',
  'textShadow',
  'whiteSpace',
  'wordBreak',
  'overflowWrap',
  'textOverflow',
  'width',
  'height',
  'minWidth',
  'minHeight',
  'maxWidth',
  'maxHeight',
  'overflow',
];

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]']);
const ALLOWED_F4T_ORIGINS = new Set(['https://www.free4talk.com', 'https://free4talk.com']);

function resolveParentOrigin() {
  const { hostname, origin, search, ancestorOrigins } = window.location;
  const isLocalHost = LOCAL_HOSTNAMES.has(hostname);
  if (isLocalHost) {
    if (origin === 'http://localhost:3456') {
      return 'http://localhost:6969';
    }
    const params = new URLSearchParams(search);
    if (params.get('f4t-dev') === '1') {
      return origin;
    }
  }
  const ancestorOrigin = ancestorOrigins && ancestorOrigins.length > 0 ? ancestorOrigins[0] : '';
  if (ALLOWED_F4T_ORIGINS.has(ancestorOrigin)) {
    return ancestorOrigin;
  }
  if (typeof document !== 'undefined' && document.referrer) {
    try {
      const refOrigin = new URL(document.referrer).origin;
      if (ALLOWED_F4T_ORIGINS.has(refOrigin)) return refOrigin;
    } catch {
      // Ignore malformed referrer.
    }
  }
  return 'https://www.free4talk.com';
}

export function createFree4TalkBridge(handlers) {
  let parentOrigin = resolveParentOrigin();
  const isEmbedded = window.parent && window.parent !== window;
  const isLocalHarness =
    parentOrigin === window.location.origin &&
    LOCAL_HOSTNAMES.has(window.location.hostname);

  let connected = false;
  let handshakeCompleted = false;
  let me = { id: '', role: '' };
  let readySent = false;
  let readyReceived = false;
  let fallbackTimer = null;
  let retryTimers = [];
  let loadListenerAttached = false;

  const post = (payload, targetOrigin = parentOrigin) => {
    if (!isEmbedded) return false;
    try {
      window.parent.postMessage(payload, targetOrigin);
      return true;
    } catch {
      return false;
    }
  };

  const sendReadyOnce = () => {
    if (!isEmbedded || handshakeCompleted) return;
    if (isLocalHarness) {
      post({ cmd: COMMAND.READY }, parentOrigin);
      return;
    }
    const { ancestorOrigins } = window.location;
    const hasExactOrigin =
      (ancestorOrigins && ancestorOrigins.length > 0 && ALLOWED_F4T_ORIGINS.has(ancestorOrigins[0])) ||
      (typeof document !== 'undefined' && document.referrer && (() => {
        try {
          return ALLOWED_F4T_ORIGINS.has(new URL(document.referrer).origin);
        } catch {
          return false;
        }
      })());
    if (hasExactOrigin || connected) {
      post({ cmd: COMMAND.READY }, parentOrigin);
    } else {
      for (const originCandidate of ALLOWED_F4T_ORIGINS) {
        post({ cmd: COMMAND.READY }, originCandidate);
      }
    }
  };

  const clearRetryTimers = () => {
    for (const id of retryTimers) {
      window.clearTimeout(id);
    }
    retryTimers = [];
    if (loadListenerAttached) {
      window.removeEventListener('load', onWindowLoad);
      loadListenerAttached = false;
    }
  };

  const onWindowLoad = () => {
    if (!handshakeCompleted) {
      sendReadyOnce();
    }
  };

  const isValidSenderOrigin = (origin) => {
    if (origin === parentOrigin) return true;
    if (!isLocalHarness && ALLOWED_F4T_ORIGINS.has(origin)) {
      parentOrigin = origin;
      return true;
    }
    return false;
  };

  const handleMessage = (event) => {
    if (event.source !== window.parent) return;
    if (!isValidSenderOrigin(event.origin)) return;

    const msg = event.data;
    if (!msg || typeof msg !== 'object') return;

    switch (msg.cmd) {
      case COMMAND.ME: {
        if (msg.data && msg.data.id !== undefined && msg.data.id !== null) {
          me = { id: String(msg.data.id), role: msg.data.role || ROLE.GUEST };
          connected = true;
          handshakeCompleted = true;
          clearFallbackTimer();
          clearRetryTimers();
          handlers.onMe?.(me);
        }
        break;
      }
      case COMMAND.PARTICIPANT_LIST: {
        if (Array.isArray(msg.data)) {
          connected = true;
          const normalized = msg.data
            .filter((p) => p && p.id !== undefined && p.id !== null)
            .map((p) => ({ ...p, id: String(p.id), role: p.role || ROLE.GUEST }));
          handlers.onParticipantList?.(normalized);
        }
        break;
      }
      case COMMAND.DISPLAY_MODE: {
        if (msg.data === DISPLAY_MODE.NORMAL || msg.data === DISPLAY_MODE.MINIMIZED) {
          connected = true;
          handlers.onDisplayMode?.(msg.data);
        }
        break;
      }
      case COMMAND.READY: {
        if (!readyReceived) {
          readyReceived = true;
          connected = true;
          handshakeCompleted = true;
          clearFallbackTimer();
          clearRetryTimers();
          handlers.onReady?.();
        }
        break;
      }
      case COMMAND.MESSAGE: {
        if (typeof msg.from === 'string' && msg.data !== undefined) {
          handlers.onMessage?.(msg.from, msg.data);
        }
        break;
      }
      default:
        break;
    }
  };

  const clearFallbackTimer = () => {
    if (fallbackTimer !== null) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
  };

  const start = () => {
    window.addEventListener('message', handleMessage);

    if (!isEmbedded) {
      // Opened directly in a browser tab. The game is only playable inside a room.
      handlers.onUnavailable?.('outside');
      return;
    }

    if (!readySent) {
      readySent = true;
      sendReadyOnce();
    }

    if (typeof document !== 'undefined' && document.readyState !== 'complete') {
      loadListenerAttached = true;
      window.addEventListener('load', onWindowLoad, { once: true });
    }

    // Retry READY briefly in case parent attached its iframe listener after module execution.
    retryTimers.push(
      window.setTimeout(() => {
        if (!handshakeCompleted) sendReadyOnce();
      }, 650),
      window.setTimeout(() => {
        if (!handshakeCompleted) sendReadyOnce();
      }, 1500)
    );

    // A slow room can still answer, so report it but keep listening and asking.
    const keepAsking = () => {
      if (handshakeCompleted) return;
      sendReadyOnce();
      retryTimers.push(window.setTimeout(keepAsking, 3000));
    };
    fallbackTimer = window.setTimeout(() => {
      if (handshakeCompleted) return;
      handlers.onUnavailable?.('noanswer');
      keepAsking();
    }, 2400);
  };

  const sendMessage = (to, data, protocol = 'TCP') => {
    if (!connected) return false;
    const rawTargets = Array.isArray(to) ? to : [to];
    const filtered = rawTargets
      .filter((id) => typeof id === 'string' && id.length > 0 && id !== me.id);
    const unique = [...new Set(filtered)];
    if (unique.length === 0) return false;

    return post({
      cmd: COMMAND.MESSAGE,
      protocol: protocol === 'UDP' ? 'UDP' : 'TCP',
      to: unique.join('|'),
      data,
    });
  };

  const createClientIframe = (type, id, styleOptions = {}) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin');
    iframe.setAttribute('title', type === 'avatar' ? 'Player avatar' : 'Player name');
    iframe.setAttribute('scrolling', 'no');
    iframe.style.border = 'none';
    iframe.style.background = 'transparent';
    iframe.style.display = 'block';
    iframe.style.overflow = 'hidden';
    iframe.style.colorScheme = 'light';

    if (isLocalHarness) {
      // Local dev-harness preview only (no Free4Talk server on localhost).
      const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
      const rawColor = typeof styleOptions.color === 'string' ? styleOptions.color : '#221912';
      const safeColor = rawColor.replace(/[^#a-zA-Z0-9(),.\s%-]/g, '') || '#221912';
      const isLightText = /^#(f|e|d|c|b)/i.test(safeColor.trim());
      const scheme = isLightText ? 'dark' : 'light';
      iframe.style.colorScheme = scheme;
      if (type === 'avatar') {
        iframe.srcdoc = `<!DOCTYPE html><html style="color-scheme:${scheme};background:transparent;"><body style="margin:0;display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:#0A6BB5;color:#FFFFFF;font:700 11px sans-serif;">${safeId.slice(0, 1).toUpperCase()}</body></html>`;
      } else {
        const display = safeId.includes('host') ? 'Room Host' : safeId.includes('guest') ? 'Room Guest' : safeId;
        iframe.srcdoc = `<!DOCTYPE html><html style="color-scheme:${scheme};background:transparent;"><body style="margin:0;background:transparent;line-height:20px;font:600 13px 'Avenir Next',system-ui,sans-serif;color:${safeColor};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${display}</body></html>`;
      }
      return iframe;
    }

    const params = new URLSearchParams({ type, id });
    for (const key of ALLOWED_STYLE_KEYS) {
      if (styleOptions[key]) params.set(key, String(styleOptions[key]));
    }
    iframe.src = `${parentOrigin}/external-app-client.html?${params.toString()}`;
    iframe.setAttribute('allowtransparency', 'true');
    return iframe;
  };

  const destroy = () => {
    clearFallbackTimer();
    clearRetryTimers();
    window.removeEventListener('message', handleMessage);
  };

  return {
    start,
    destroy,
    sendTcp: (to, data) => sendMessage(to, data, 'TCP'),
    sendUdp: (to, data) => sendMessage(to, data, 'UDP'),
    createClientIframe,
    isConnected: () => connected,
    isEmbedded,
    isLocalHarness,
    getParentOrigin: () => parentOrigin,
  };
}
