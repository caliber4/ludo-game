/**
 * Classic vibrant SVG 15x15 Ludo Board renderer with glossy teardrop pin tokens,
 * parabolic hop physics, capture return-to-yard arcs, impact/confetti bursts,
 * board callout ribbon, and keyboard-accessible HTML overlay buttons.
 */

import {
  COLORS,
  COLOR_META,
  MAIN_TRACK,
  STAR_TRACK_INDICES,
  FINISH_POS,
  HOME_COL_START,
  TOKENS_PER_PLAYER,
  getGlobalTrackIndex,
  getTokenGridCoords,
  getMovePathCoords,
  getFormatTokenCount,
  getBlockadedSquares,
  getRollStakes,
  isHomeUnlocked,
  isTokenShielded,
} from './ludo-engine.js?v=20261230s';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Classic bright Ludo palette (Red, Green, Yellow, Sky Blue).
export const PIECE_PALETTE = {
  ruby: {
    fill: '#EE1D17',
    pinLight: '#FF5B55',
    deep: '#9B110D',
    ring: '#7A1916',
    mark: '#FFFFFF',
  },
  emerald: {
    fill: '#009B3F',
    pinLight: '#28C967',
    deep: '#06662B',
    ring: '#15542D',
    mark: '#FFFFFF',
  },
  saffron: {
    fill: '#F8DA16',
    pinLight: '#FFF06B',
    deep: '#876E00',
    ring: '#705506',
    mark: '#382C00',
  },
  sapphire: {
    fill: '#1EA7F2',
    pinLight: '#69CEFF',
    deep: '#0B669C',
    ring: '#194769',
    mark: '#062336',
  },
};

const START_INDEX_TO_COLOR = {
  0: 'ruby',
  13: 'emerald',
  26: 'saffron',
  39: 'sapphire',
};

function el(tag, attrs = {}, parent = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  if (parent) parent.appendChild(node);
  return node;
}

function fivePointStarPath(cx, cy, outerR, innerR) {
  const pts = [];
  for (let i = 0; i < 10; i += 1) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push(`${(cx + Math.cos(angle) * r).toFixed(3)},${(cy + Math.sin(angle) * r).toFixed(3)}`);
  }
  return `M${pts.join('L')}Z`;
}

function drawSafeStar(parent, cx, cy) {
  el('path', {
    class: 'safe-star',
    d: fivePointStarPath(cx, cy, 0.37, 0.165),
    fill: '#FFFFFF',
    stroke: '#3E4650',
    'stroke-width': 0.042,
    'stroke-linejoin': 'round',
  }, parent);
}

function drawThinArrow(parent, col, row, dir, strokeColor) {
  const cx = col + 0.5;
  const cy = row + 0.5;
  let d = '';
  if (dir === 'right') {
    d = `M${cx - 0.2},${cy} L${cx + 0.18},${cy} M${cx + 0.04},${cy - 0.14} L${cx + 0.19},${cy} L${cx + 0.04},${cy + 0.14}`;
  } else if (dir === 'left') {
    d = `M${cx + 0.2},${cy} L${cx - 0.18},${cy} M${cx - 0.04},${cy - 0.14} L${cx - 0.19},${cy} L${cx - 0.04},${cy + 0.14}`;
  } else if (dir === 'down') {
    d = `M${cx},${cy - 0.2} L${cx},${cy + 0.18} M${cx - 0.14},${cy + 0.04} L${cx},${cy + 0.19} L${cx + 0.14},${cy + 0.04}`;
  } else {
    d = `M${cx},${cy + 0.2} L${cx},${cy - 0.18} M${cx - 0.14},${cy - 0.04} L${cx},${cy - 0.19} L${cx + 0.14},${cy - 0.04}`;
  }
  el('path', {
    d,
    fill: 'none',
    stroke: strokeColor,
    'stroke-width': 0.055,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  }, parent);
}

function drawShapePip(parent, shape, cx, cy, r, fill) {
  if (shape === 'diamond') {
    const pts = `${cx},${cy - r} ${cx + r * 0.9},${cy} ${cx},${cy + r} ${cx - r * 0.9},${cy}`;
    el('polygon', { points: pts, fill, opacity: 0.72 }, parent);
  } else if (shape === 'triangle') {
    const pts = `${cx},${cy - r * 0.95} ${cx + r * 0.95},${cy + r * 0.72} ${cx - r * 0.95},${cy + r * 0.72}`;
    el('polygon', { points: pts, fill, opacity: 0.72 }, parent);
  } else if (shape === 'square') {
    const s = r * 1.38;
    el('rect', { x: cx - s / 2, y: cy - s / 2, width: s, height: s, rx: 0.015, fill, opacity: 0.68 }, parent);
  } else {
    el('circle', { cx, cy, r: r * 0.72, fill, opacity: 0.68 }, parent);
  }
}

function isReducedMotion() {
  if (document.documentElement?.dataset?.performance === 'on') return true;
  return Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

const FRAME_STALL_MS = 250;

const isPageHidden = () => Boolean(document.hidden);

/**
 * Runs `cb(now, stalled)` on the next frame. Browsers stop drawing frames in hidden tabs and
 * iframes, so a timer steps in with `stalled` set and the caller jumps to its final state.
 */
function nextFrame(cb) {
  let done = false;
  let timer = null;
  let rafId = 0;
  const run = (stalled) => {
    if (done) return;
    done = true;
    window.clearTimeout(timer);
    if (stalled && rafId && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(rafId);
    }
    cb(performance.now(), stalled);
  };
  timer = window.setTimeout(() => run(true), FRAME_STALL_MS);
  rafId = window.requestAnimationFrame(() => run(false));
}

export function createBoardRenderer(container, onTokenSelect, callbacks = {}) {
  container.innerHTML = '';

  const stage = document.createElement('div');
  stage.className = 'board-stage';

  const svg = el('svg', {
    viewBox: '0 0 15 15',
    class: 'ludo-svg',
    role: 'img',
    'aria-label': 'Ludo 15 by 15 game board',
  });

  const defs = el('defs', {}, svg);
  const gridClip = el('clipPath', { id: 'board-grid-clip' }, defs);
  el('rect', { x: 0, y: 0, width: 15, height: 15, rx: 0.28, ry: 0.28 }, gridClip);

  const pinMetal = el('linearGradient', { id: 'pin-metal', x1: '0%', y1: '0%', x2: '100%', y2: '100%' }, defs);
  el('stop', { offset: '0%', 'stop-color': '#FFFFFF' }, pinMetal);
  el('stop', { offset: '55%', 'stop-color': '#F1F4F8' }, pinMetal);
  el('stop', { offset: '100%', 'stop-color': '#B9C3CF' }, pinMetal);

  for (const color of COLORS) {
    const pal = PIECE_PALETTE[color];
    const grad = el('radialGradient', { id: `gem-${color}`, cx: '35%', cy: '28%', r: '72%' }, defs);
    el('stop', { offset: '0%', 'stop-color': pal.pinLight }, grad);
    el('stop', { offset: '70%', 'stop-color': pal.fill }, grad);
    el('stop', { offset: '100%', 'stop-color': pal.deep }, grad);
  }

  const staticLayer = el('g', { id: 'board-static', 'clip-path': 'url(#board-grid-clip)' }, svg);
  const staticRotLayer = el('g', { id: 'board-static-rot' }, staticLayer);
  const lastMoveLayer = el('g', { id: 'board-last-move' }, svg);
  const stakesLayer = el('g', { id: 'board-stakes' }, svg);
  const fxBackLayer = el('g', { id: 'board-fx-back' }, svg);
  const previewLayer = el('g', { id: 'board-preview' }, svg);
  const highlightLayer = el('g', { id: 'board-highlights' }, svg);
  const tokensLayer = el('g', { id: 'board-tokens' }, svg);
  const fxFrontLayer = el('g', { id: 'board-fx-front' }, svg);

  const finishes = { ruby: 'red', emerald: 'green', saffron: 'yellow', sapphire: 'blue' };
  const tableFill = color => `var(--table-${finishes[color]}, ${PIECE_PALETTE[color].fill})`;
  el('rect', { x: 0, y: 0, width: 15, height: 15, fill: 'var(--track-paper, #FFFFFF)' }, staticRotLayer);

  MAIN_TRACK.forEach(([c, r], idx) => {
    const startColor = START_INDEX_TO_COLOR[idx];
    const isStar = STAR_TRACK_INDICES.has(idx);
    el('rect', {
      x: c,
      y: r,
      width: 1,
      height: 1,
      fill: startColor ? tableFill(startColor) : 'var(--track-paper, #FFFFFF)',
      stroke: startColor ? PIECE_PALETTE[startColor].deep : 'var(--track-ink, #6D7680)',
      'stroke-width': 0.036,
    }, staticRotLayer);

    if (isStar) {
      drawSafeStar(staticRotLayer, c + 0.5, r + 0.5);
    }
  });

  for (const color of COLORS) {
    const pal = PIECE_PALETTE[color];
    const meta = COLOR_META[color];

    for (const [c, r] of meta.homeColumn) {
      el('rect', {
        x: c,
        y: r,
        width: 1,
        height: 1,
        fill: tableFill(color),
        stroke: pal.deep,
        'stroke-width': 0.025,
        'stroke-opacity': 0.5,
      }, staticRotLayer);
    }

    drawThinArrow(
      staticRotLayer,
      meta.arrowFrom[0],
      meta.arrowFrom[1],
      meta.arrowDir,
      color === 'saffron' ? '#A38300' : pal.fill
    );
  }

  const yardCoords = {
    ruby: [0, 0],
    emerald: [9, 0],
    saffron: [9, 9],
    sapphire: [0, 9],
  };

  for (const color of COLORS) {
    const [x, y] = yardCoords[color];
    const pal = PIECE_PALETTE[color];
    const meta = COLOR_META[color];

    el('rect', { x, y, width: 6, height: 6, fill: tableFill(color) }, staticRotLayer);
    el('rect', {
      x: x + 0.95,
      y: y + 0.95,
      width: 4.1,
      height: 4.1,
      fill: 'var(--track-paper, #FFFFFF)',
      stroke: '#555E68',
      'stroke-width': 0.036,
    }, staticRotLayer);

    for (const [cx, cy] of meta.yardCells) {
      el('circle', {
        cx: cx + 0.5,
        cy: cy + 0.5,
        r: 0.58,
        fill: tableFill(color),
        stroke: '#3D444C',
        'stroke-width': 0.036,
      }, staticRotLayer);
    }
  }

  for (const color of COLORS) {
    const pal = PIECE_PALETTE[color];
    el('polygon', {
      points: COLOR_META[color].trianglePoints,
      fill: tableFill(color),
      stroke: '#46505A',
      'stroke-width': 0.028,
      'stroke-linejoin': 'round',
    }, staticRotLayer);
  }

  const overlay = document.createElement('div');
  overlay.className = 'board-overlay';

  const calloutLayer = document.createElement('div');
  calloutLayer.className = 'board-callout-layer';
  calloutLayer.setAttribute('aria-hidden', 'true');

  const confettiLayer = document.createElement('div');
  confettiLayer.className = 'board-confetti-layer';
  confettiLayer.setAttribute('aria-hidden', 'true');

  const reactionLayer = document.createElement('div');
  reactionLayer.className = 'board-reaction-layer';
  reactionLayer.setAttribute('aria-hidden', 'true');

  const cornerLayer = document.createElement('div');
  cornerLayer.className = 'board-corner-layer';

  stage.appendChild(svg);
  stage.appendChild(overlay);
  stage.appendChild(confettiLayer);
  stage.appendChild(calloutLayer);
  stage.appendChild(reactionLayer);
  stage.appendChild(cornerLayer);
  container.appendChild(stage);

  const tokenNodes = new Map();

  for (const color of COLORS) {
    const pal = PIECE_PALETTE[color];
    const shape = COLOR_META[color].shape;
    for (let i = 0; i < TOKENS_PER_PLAYER; i += 1) {
      const g = el('g', { class: `board-token board-token--${color}` }, tokensLayer);

      el('circle', {
        cx: 0,
        cy: 0.06,
        r: 0.34,
        fill: '#FFFFFF',
        stroke: pal.ring,
        'stroke-width': 0.085,
      }, g);

      const pin = el('g', { class: 'board-token-pin' }, g);
      el('ellipse', {
        cx: 0,
        cy: 0.16,
        rx: 0.24,
        ry: 0.08,
        fill: 'rgba(16,24,36,0.24)',
      }, pin);
      el('path', {
        d: 'M0,0.16 C-0.29,-0.14 -0.35,-0.34 -0.35,-0.49 A0.35,0.35 0 1,1 0.35,-0.49 C0.35,-0.34 0.29,-0.14 0,0.16 Z',
        fill: 'url(#pin-metal)',
        stroke: '#252C36',
        'stroke-width': 0.048,
        'stroke-linejoin': 'round',
      }, pin);

      el('circle', {
        cx: 0,
        cy: -0.49,
        r: 0.235,
        fill: `url(#gem-${color})`,
        stroke: '#252C36',
        'stroke-width': 0.032,
      }, pin);

      el('path', {
        d: 'M-0.12,-0.61 A0.15,0.15 0 0,1 0.06,-0.65',
        fill: 'none',
        stroke: 'rgba(255,255,255,0.72)',
        'stroke-width': 0.038,
        'stroke-linecap': 'round',
      }, pin);

      drawShapePip(pin, shape, 0, -0.48, 0.075, pal.mark);

      tokenNodes.set(`${color}-${i}`, g);
    }
  }

  let currentScaleOffsets = new Map();
  let lastRenderedColor = null;
  let lastRenderedMoves = new Map();
  let previewedTokenKey = null;
  let lastTokenTransforms = new Map();
  let lastTokenStates = new Map();
  let lastLastMoveKey = '';
  let lastStakesKey = '';
  let animating = false;
  let animToken = 0;
  let rotation = 0;
  let calloutTimer = null;
  let calloutExitTimer = null;
  let reactionTimer = null;
  let reactionExitTimer = null;
  let shakeTimer = null;
  let confettiTimer = null;

  const rot = (x, y) => {
    const q = ((rotation % 4) + 4) % 4;
    if (q === 1) return [15 - y, x];
    if (q === 2) return [15 - x, 15 - y];
    if (q === 3) return [y, 15 - x];
    return [x, y];
  };

  const setRotation = (quarterTurns) => {
    rotation = (((Number(quarterTurns) || 0) % 4) + 4) % 4;
    if (rotation === 0) {
      staticRotLayer.removeAttribute('transform');
    } else {
      staticRotLayer.setAttribute('transform', `rotate(${rotation * 90}, 7.5, 7.5)`);
    }
  };

  const setTransform = (node, x, y, sx = 0.96, sy = sx, key = '') => {
    const val = `translate(${x.toFixed(3)}, ${y.toFixed(3)}) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
    if (key && lastTokenTransforms.get(key) === val) return;
    if (key) lastTokenTransforms.set(key, val);
    node.setAttribute('transform', val);
  };

  const spawnRipple = (x, y, colorHex, maxR = 0.72) => {
    if (isReducedMotion() || isPageHidden()) return;
    const token = animToken;
    const circle = el('circle', {
      cx: x,
      cy: y + 0.05,
      r: 0.22,
      fill: 'none',
      stroke: colorHex,
      'stroke-width': 0.075,
      opacity: 0.85,
    }, fxBackLayer);

    const start = performance.now();
    const dur = 320;
    const tick = (now) => {
      if (token !== animToken || isPageHidden()) {
        circle.remove();
        return;
      }
      const t = Math.min(1, (now - start) / dur);
      const ease = 1 - Math.pow(1 - t, 3);
      circle.setAttribute('r', (0.22 + ease * (maxR - 0.22)).toFixed(3));
      circle.setAttribute('opacity', (0.85 * (1 - t)).toFixed(3));
      circle.setAttribute('stroke-width', (0.075 * (1 - t * 0.7)).toFixed(3));
      if (t < 1) {
        window.requestAnimationFrame(tick);
      } else {
        circle.remove();
      }
    };
    window.requestAnimationFrame(tick);
  };

  const spawnBurst = (x, y, kind = 'capture', accentColor = '#EE1D17', level = 1) => {
    if (isReducedMotion() || isPageHidden()) return;
    const token = animToken;
    const count = kind === 'home' ? 14 : kind === 'safe' ? 8 : 6 + level * 4;
    const palette =
      kind === 'home'
        ? ['#EE1D17', '#009B3F', '#F8DA16', '#1EA7F2']
        : kind === 'safe'
          ? ['#F8DA16', '#FFFFFF', '#0B669C']
          : [accentColor, '#FFFFFF', '#F8DA16'];

    const pieces = [];
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
      const dist = (kind === 'home' ? 1.55 : 0.67 + level * 0.25) + Math.random() * 0.45;
      const fill = palette[i % palette.length];
      const node =
        kind === 'safe'
          ? el('path', {
              d: fivePointStarPath(0, 0, 0.14, 0.065),
              fill,
              stroke: '#252C36',
              'stroke-width': 0.02,
            }, fxFrontLayer)
          : el('rect', {
              x: -0.09,
              y: -0.09,
              width: 0.18,
              height: kind === 'home' ? 0.11 : 0.18,
              rx: 0.03,
              fill,
              stroke: '#252C36',
              'stroke-width': 0.015,
            }, fxFrontLayer);
      pieces.push({ node, angle, dist, rot: (Math.random() - 0.5) * 360 });
    }

    const start = performance.now();
    const dur = kind === 'home' ? 680 : 460;
    const step = (now) => {
      if (token !== animToken || isPageHidden()) {
        for (const p of pieces) p.node.remove();
        return;
      }
      const t = Math.min(1, (now - start) / dur);
      const ease = 1 - Math.pow(1 - t, 3);
      for (const p of pieces) {
        const px = x + Math.cos(p.angle) * p.dist * ease;
        const py = y + Math.sin(p.angle) * p.dist * ease + (kind === 'home' ? t * t * 0.5 : 0);
        const s = 1 - t * 0.55;
        p.node.setAttribute(
          'transform',
          `translate(${px.toFixed(3)}, ${py.toFixed(3)}) rotate(${(p.rot * ease).toFixed(1)}) scale(${s.toFixed(2)})`
        );
        p.node.setAttribute('opacity', (1 - t).toFixed(3));
      }
      if (t < 1) {
        window.requestAnimationFrame(step);
      } else {
        for (const p of pieces) p.node.remove();
      }
    };
    window.requestAnimationFrame(step);
  };

  const triggerShake = (level = 1) => {
    if (isReducedMotion()) return;
    for (const n of tokenNodes.values()) {
      n.classList.remove('is-legal', 'is-crowded-idle', 'is-previewed');
    }
    previewedTokenKey = null;
    lastTokenTransforms.clear();
    lastTokenStates.clear();
    lastLastMoveKey = '';
    lastStakesKey = '';
    lastRenderedMoves = new Map();
    lastRenderedColor = null;
    const frame = container.closest('.board-frame');
    if (!frame) return;
    if (shakeTimer !== null) {
      window.clearTimeout(shakeTimer);
      shakeTimer = null;
    }
    frame.classList.remove('is-shaking');
    frame.style.setProperty('--shake', String(0.75 + level * 0.25));
    void frame.offsetWidth;
    frame.classList.add('is-shaking');
    shakeTimer = window.setTimeout(() => {
      shakeTimer = null;
      frame.classList.remove('is-shaking');
    }, 300);
  };

  const clearCallout = () => {
    if (calloutTimer !== null) {
      window.clearTimeout(calloutTimer);
      calloutTimer = null;
    }
    if (calloutExitTimer !== null) {
      window.clearTimeout(calloutExitTimer);
      calloutExitTimer = null;
    }
    calloutLayer.innerHTML = '';
  };

  let calloutsEnabled = true;

  const setCalloutsEnabled = (enabled) => {
    calloutsEnabled = Boolean(enabled);
    if (!calloutsEnabled) clearCallout();
  };

  const showCallout = (text, tone = 'neutral') => {
    if (!text || !calloutsEnabled) return;
    clearCallout();
    const pill = document.createElement('div');
    pill.className = `board-callout board-callout--${tone}`;
    pill.textContent = text;
    calloutLayer.appendChild(pill);
    const showMs = Math.min(3000, Math.max(1800, 1100 + text.length * 45));
    calloutTimer = window.setTimeout(() => {
      calloutTimer = null;
      pill.classList.add('is-leaving');
      calloutExitTimer = window.setTimeout(() => {
        calloutExitTimer = null;
        if (pill.parentElement === calloutLayer) pill.remove();
      }, 280);
    }, showMs);
  };

  const fireVictoryConfetti = () => {
    if (isReducedMotion()) return;
    if (confettiTimer !== null) {
      window.clearTimeout(confettiTimer);
      confettiTimer = null;
    }
    confettiLayer.innerHTML = '';
    const colors = ['#EE1D17', '#009B3F', '#F8DA16', '#1EA7F2', '#FFFFFF'];
    for (let i = 0; i < 40; i += 1) {
      const piece = document.createElement('span');
      piece.className = 'confetti-bit';
      piece.style.left = `${(Math.random() * 100).toFixed(1)}%`;
      piece.style.background = colors[i % colors.length];
      piece.style.animationDelay = `${(Math.random() * 0.45).toFixed(2)}s`;
      piece.style.animationDuration = `${(1.5 + Math.random() * 0.9).toFixed(2)}s`;
      piece.style.setProperty('--drift-x', `${((Math.random() - 0.5) * 90).toFixed(0)}px`);
      piece.style.setProperty('--spin', `${(220 + Math.random() * 520).toFixed(0)}deg`);
      confettiLayer.appendChild(piece);
    }
    confettiTimer = window.setTimeout(() => {
      confettiTimer = null;
      confettiLayer.innerHTML = '';
    }, 2900);
  };

  const showReaction = (text, color = 'sapphire', stickerSvg = '') => {
    if (!text) return;
    if (reactionTimer !== null) {
      window.clearTimeout(reactionTimer);
      reactionTimer = null;
    }
    if (reactionExitTimer !== null) {
      window.clearTimeout(reactionExitTimer);
      reactionExitTimer = null;
    }
    reactionLayer.innerHTML = '';
    const pill = document.createElement('div');
    const yardAnchors = {
      ruby: [3, 3],
      emerald: [12, 3],
      saffron: [12, 12],
      sapphire: [3, 12],
    };
    let posClass = 'is-tr';
    if (yardAnchors[color]) {
      const [rx, ry] = rot(...yardAnchors[color]);
      const isLeft = rx < 7.5;
      const isTop = ry < 7.5;
      posClass = isTop ? (isLeft ? 'is-tl' : 'is-tr') : (isLeft ? 'is-bl' : 'is-br');
    }
    pill.className = `reaction-toast reaction-toast--${color} ${posClass}${stickerSvg ? ' has-sticker' : ''}`;
    if (stickerSvg) {
      const icon = document.createElement('span');
      icon.className = 'reaction-toast-sticker';
      icon.setAttribute('aria-hidden', 'true');
      icon.innerHTML = stickerSvg;
      const copy = document.createElement('span');
      copy.className = 'reaction-toast-text';
      copy.textContent = text;
      pill.appendChild(icon);
      pill.appendChild(copy);
    } else {
      pill.textContent = text;
    }
    reactionLayer.appendChild(pill);
    reactionTimer = window.setTimeout(() => {
      reactionTimer = null;
      pill.classList.add('is-leaving');
      reactionExitTimer = window.setTimeout(() => {
        reactionExitTimer = null;
        if (pill.parentElement === reactionLayer) pill.remove();
      }, 280);
    }, 2400);
  };

  // Elimination modes use the entire outer ring, including the cell that
  // normally turns into the home lane at position 51.
  let arena = false;
  const trackIndex = (c, pos) => arena && pos === 51
    ? (COLOR_META[c].startIndex + pos) % 52 : getGlobalTrackIndex(c, pos);
  const coords = (c, i, pos) => arena && pos === 51
    ? MAIN_TRACK[trackIndex(c, pos)].map(v => v + 0.5) : getTokenGridCoords(c, i, pos);

  const computeCellStacks = (state, legalKeys = null) => {
    const groups = new Map();
    const sameColorStacks = new Map();
    const limit = getFormatTokenCount(state);
    for (const color of COLORS) {
      if (state.seats[color].type === 'empty') continue;
      for (let i = 0; i < limit; i += 1) {
        const pos = state.tokens[color][i];
        if (pos < 0 || pos >= FINISH_POS) continue;
        const gIdx = trackIndex(color, pos);
        const key = gIdx !== null ? `T:${gIdx}` : `H:${color}:${pos}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ color, tokenIndex: i, pos, gIdx });

        const colorKey = `${key}:${color}`;
        const prev = sameColorStacks.get(colorKey);
        if (prev) {
          prev.count += 1;
        } else {
          sameColorStacks.set(colorKey, { color, pos, gIdx, count: 1 });
        }
      }
    }

    const layout = new Map();
    for (const items of groups.values()) {
      const n = items.length;
      if (n >= 2 && legalKeys && legalKeys.size > 0) {
        items.sort((a, b) => {
          const al = legalKeys.has(`${a.color}-${a.tokenIndex}`) ? 1 : 0;
          const bl = legalKeys.has(`${b.color}-${b.tokenIndex}`) ? 1 : 0;
          return al - bl;
        });
      }
      const legalInCell = legalKeys
        ? items.reduce((acc, it) => acc + (legalKeys.has(`${it.color}-${it.tokenIndex}`) ? 1 : 0), 0)
        : 0;
      items.forEach((item, idx) => {
        let dx = 0;
        let dy = 0;
        let scale = 0.96;
        if (n === 2) {
          dx = legalInCell >= 2 ? (idx === 0 ? -0.28 : 0.28) : (idx === 0 ? -0.22 : 0.22);
          dy = legalInCell >= 2 ? (idx === 0 ? -0.10 : 0.14) : (idx === 0 ? -0.14 : 0.16);
          scale = 0.64;
        } else if (n === 3) {
          const offsets = legalInCell >= 2
            ? [[0, -0.26], [-0.30, 0.18], [0.30, 0.18]]
            : [[-0.26, -0.16], [0.26, -0.16], [0, 0.22]];
          [dx, dy] = offsets[idx];
          scale = 0.56;
        } else if (n === 4) {
          const offsets = legalInCell >= 2
            ? [[-0.28, -0.24], [0.28, -0.24], [-0.28, 0.26], [0.28, 0.26]]
            : [[-0.24, -0.20], [0.24, -0.20], [-0.24, 0.24], [0.24, 0.24]];
          [dx, dy] = offsets[idx];
          scale = 0.5;
        } else if (n >= 5) {
          const angle = (Math.PI * 2 * idx) / n - Math.PI / 2;
          const radius = Math.min(0.32, 0.24 + (n - 4) * 0.02);
          dx = Math.cos(angle) * radius;
          dy = Math.sin(angle) * radius;
          scale = Math.max(0.38, 0.48 - (n - 5) * 0.03);
        }
        layout.set(`${item.color}-${item.tokenIndex}`, { dx, dy, scale, cellCount: n });
      });
    }
    return {
      layout,
      colorStacks: [...sameColorStacks.values()].filter((s) => s.count >= 2),
    };
  };

  const renderLastMove = (state) => {
    const lm = state.lastMove;
    const key = `${state.phase}:${state.currentColor}:${rotation}:${lm?.seq ?? -1}:${lm?.color || ''}:${lm?.fromPos ?? -1}:${lm?.toPos ?? -1}:${lm?.tokenIndex ?? -1}`;
    if (key === lastLastMoveKey) return;
    lastLastMoveKey = key;
    lastMoveLayer.innerHTML = '';
    if (state.phase === 'playing' && state.currentColor && !state.strategy?.simultaneous) {
      const yardCenters = {
        ruby: [3, 3],
        emerald: [12, 3],
        saffron: [12, 12],
        sapphire: [3, 12],
      };
      const yc = yardCenters[state.currentColor];
      if (yc) {
        const [rcx, rcy] = rot(yc[0], yc[1]);
        const yx = rcx < 7.5 ? 0 : 9;
        const yy = rcy < 7.5 ? 0 : 9;
        el('rect', {
          x: yx,
          y: yy,
          width: 6,
          height: 6,
          class: 'yard-turn-signal',
          fill: '#FFFFFF',
          'pointer-events': 'none',
        }, lastMoveLayer);
        el('rect', {
          x: yx + 0.08,
          y: yy + 0.08,
          width: 5.84,
          height: 5.84,
          fill: 'none',
          stroke: '#FFFFFF',
          'stroke-width': 0.16,
          class: 'yard-turn-border',
          'pointer-events': 'none',
        }, lastMoveLayer);
      }
    }
    if (!state.lastMove) return;
    const { color, fromPos, toPos, tokenIndex } = state.lastMove;
    const pal = PIECE_PALETTE[color];
    if (fromPos >= 0 && fromPos < FINISH_POS) {
      const [fx, fy] = rot(...coords(color, tokenIndex, fromPos));
      el('rect', {
        x: fx - 0.43,
        y: fy - 0.43,
        width: 0.86,
        height: 0.86,
        rx: 0.1,
        fill: 'none',
        stroke: pal.deep,
        'stroke-width': 0.05,
        'stroke-dasharray': '0.15 0.1',
        opacity: 0.7,
      }, lastMoveLayer);
    }
    if (toPos >= 0 && toPos < FINISH_POS) {
      const [tx, ty] = rot(...coords(color, tokenIndex, toPos));
      el('rect', {
        x: tx - 0.45,
        y: ty - 0.45,
        width: 0.9,
        height: 0.9,
        rx: 0.1,
        fill: 'none',
        stroke: pal.deep,
        'stroke-width': 0.07,
        opacity: 0.9,
      }, lastMoveLayer);
    }
  };

  const setPreviewedPin = (key) => {
    if (previewedTokenKey && previewedTokenKey !== key) {
      const prev = tokenNodes.get(previewedTokenKey);
      if (prev) prev.classList.remove('is-previewed');
    }
    previewedTokenKey = key || null;
    if (previewedTokenKey) {
      const next = tokenNodes.get(previewedTokenKey);
      if (next) {
        next.classList.add('is-previewed');
        tokensLayer.appendChild(next);
      }
    }
  };

  const showMovePreview = (color, move) => {
    previewLayer.innerHTML = '';
    setPreviewedPin(`${color}-${move.tokenIndex}`);
    const pal = PIECE_PALETTE[color];
    const pts = [
      rot(...coords(color, move.tokenIndex, move.fromPos)),
      ...(move.arena ? move.path.map(pos => coords(color, move.tokenIndex, pos))
        : getMovePathCoords(color, move.tokenIndex, move.fromPos, move.toPos)).map(([px, py]) => rot(px, py)),
    ];
    if (pts.length >= 2) {
      const d = pts.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${px.toFixed(2)},${py.toFixed(2)}`).join(' ');
      el('path', {
        d,
        fill: 'none',
        stroke: move.captures.length > 0 ? '#DC2620' : move.finishes ? '#059669' : pal.deep,
        'stroke-width': 0.09,
        'stroke-dasharray': '0.18 0.1',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        opacity: 0.86,
      }, previewLayer);
    }
    const [tx, ty] = pts[pts.length - 1];
    const accent = move.captures.length > 0 ? '#DC2620' : move.finishes ? '#059669' : pal.deep;
    el('circle', {
      cx: tx,
      cy: ty,
      r: 0.44,
      fill: accent,
      'fill-opacity': 0.22,
      stroke: accent,
      'stroke-width': 0.085,
    }, previewLayer);
  };

  const clearMovePreview = () => {
    previewLayer.innerHTML = '';
    setPreviewedPin(null);
  };

  const previewMoveByIndex = (tokenIndex) => {
    if (animating || !lastRenderedColor) return;
    const move = lastRenderedMoves.get(tokenIndex);
    if (move) showMovePreview(lastRenderedColor, move);
  };

  const renderLegalTargets = (state, legalMoves, canInteract, showFirstMoveCoach = false, visualOffsets = currentScaleOffsets) => {
    highlightLayer.innerHTML = '';
    previewLayer.innerHTML = '';
    overlay.innerHTML = '';
    setPreviewedPin(null);
    lastRenderedMoves = new Map();
    lastRenderedColor = null;
    if (!canInteract || legalMoves.length === 0 || animating) return;

    const color = state.currentColor;
    lastRenderedColor = color;
    const pal = PIECE_PALETTE[color];
    const showIndexBadges = legalMoves.length > 1;
    const coachSpots = [];

    // Group legal moves sharing the exact same cell so stacked hit buttons fan out cleanly.
    const legalByCell = new Map();
    for (const move of legalMoves) {
      lastRenderedMoves.set(move.tokenIndex, move);
      const pos = state.tokens[color][move.tokenIndex];
      const cellKey = pos < 0 ? `Y:${move.tokenIndex}` : `P:${pos}`;
      if (!legalByCell.has(cellKey)) legalByCell.set(cellKey, []);
      legalByCell.get(cellKey).push(move);
    }

    for (const move of legalMoves) {
      const key = `${color}-${move.tokenIndex}`;
      const pos = state.tokens[color][move.tokenIndex];
      const [bx, by] = rot(...coords(color, move.tokenIndex, pos));
      const defaultOff = pos < 0
        ? { dx: 0, dy: 0.16, scale: 0.84, cellCount: 1 }
        : { dx: 0, dy: 0, scale: 0.96, cellCount: 1 };
      const off = visualOffsets.get(key) || currentScaleOffsets.get(key) || defaultOff;
      const x = bx + off.dx;
      const y = by + off.dy;

      const cellKey = pos < 0 ? `Y:${move.tokenIndex}` : `P:${pos}`;
      const sharedLegal = legalByCell.get(cellKey) || [move];
      const isCrowded = (off.cellCount || 1) >= 2;
      const isCapture = move.captures.length > 0;
      const isHome = Boolean(move.finishes);
      const isEnter = Boolean(move.entersPlay);
      const actionClass = isCapture ? ' is-capture' : isHome ? ' is-home' : isEnter ? ' is-enter' : '';
      const haloFill = isCapture ? '#DC2620' : isHome ? '#059669' : isEnter ? '#F59E0B' : pal.fill;
      const ringStroke = isCapture ? '#DC2620' : isHome ? '#047857' : isEnter ? '#92400E' : '#16202E';

      const hitX = x;
      const hitY = y - (isCrowded ? 0.10 * off.scale : 0.06 * off.scale);
      const ringY = y + 0.04 * off.scale;
      const ringR = isCrowded ? 0.52 * off.scale + 0.08 : 0.5 * off.scale + 0.08;
      if (showFirstMoveCoach) {
        coachSpots.push({ x, y: ringY - 0.12, r: isCrowded ? 0.56 : 0.72 });
      }

      el('circle', {
        cx: x,
        cy: ringY,
        r: ringR,
        fill: haloFill,
        'fill-opacity': isCapture ? 0.3 : isHome ? 0.28 : isCrowded ? 0.3 : 0.2,
        stroke: '#FFFFFF',
        'stroke-width': isCrowded ? 0.13 : 0.12,
        'stroke-opacity': 0.98,
        class: `legal-halo${actionClass}`,
      }, highlightLayer);

      el('circle', {
        cx: x,
        cy: ringY,
        r: ringR,
        fill: 'none',
        stroke: ringStroke,
        'stroke-width': isCapture || isHome ? 0.082 : isCrowded ? 0.072 : 0.068,
        'stroke-dasharray': isCapture ? '0.2 0.08' : isCrowded ? '0.14 0.08' : '0.18 0.09',
        class: `legal-ring${actionClass}`,
      }, highlightLayer);

      const tNode = tokenNodes.get(key);
      if (tNode) tokensLayer.appendChild(tNode);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `token-hit-btn token-hit-btn--${color}${isCrowded || sharedLegal.length >= 2 ? ' is-stacked' : ''}${actionClass}`;
      btn.style.left = `${(hitX / 15) * 100}%`;
      btn.style.top = `${(hitY / 15) * 100}%`;
      const actionDesc = move.entersPlay
        ? 'enter the track'
        : move.finishes
          ? 'reach home'
          : move.captures.length > 0
            ? `move and capture ${move.captures.map((c) => COLOR_META[c.color].name).join(' and ')}`
            : `advance ${state.dice} squares`;
      btn.setAttribute('aria-label', `${COLOR_META[color].name} token ${move.tokenIndex + 1}: ${actionDesc}`);
      btn.dataset.tokenIndex = String(move.tokenIndex);
      btn.style.setProperty('--hit-accent', isCapture ? '#DC2620' : isHome ? '#059669' : pal.deep);
      if (showIndexBadges) {
        const badge = document.createElement('span');
        const isLeftStacked = sharedLegal.length >= 2 && off.dx < -0.05;
        badge.className = `token-hit-num${actionClass}${isLeftStacked ? ' is-left' : ''}`;
        badge.setAttribute('aria-hidden', 'true');
        badge.textContent = String(move.tokenIndex + 1);
        btn.appendChild(badge);
      }
      btn.addEventListener('mouseenter', () => { if (!animating) showMovePreview(color, move); });
      btn.addEventListener('focus', () => { if (!animating) showMovePreview(color, move); });
      btn.addEventListener('mouseleave', clearMovePreview);
      btn.addEventListener('blur', clearMovePreview);
      btn.addEventListener('click', () => {
        clearMovePreview();
        if (!animating) onTokenSelect(move.tokenIndex);
      });
      overlay.appendChild(btn);
    }

    if (showFirstMoveCoach && coachSpots.length > 0) {
      const holes = coachSpots
        .map(({ x, y, r }) => {
          const leftX = (x - r).toFixed(3);
          const rightX = (x + r).toFixed(3);
          const cy = y.toFixed(3);
          const rr = r.toFixed(3);
          return `M${leftX},${cy} A${rr},${rr} 0 1,0 ${rightX},${cy} A${rr},${rr} 0 1,0 ${leftX},${cy} Z`;
        })
        .join(' ');
      el('path', {
        d: `M-0.1,-0.1 H15.1 V15.1 H-0.1 Z ${holes}`,
        fill: 'rgba(10, 8, 9, 0.48)',
        'fill-rule': 'evenodd',
        class: 'coach-dim-overlay',
        'pointer-events': 'none',
      }, highlightLayer);
      for (const s of coachSpots) {
        el('circle', {
          cx: s.x,
          cy: s.y,
          r: s.r,
          fill: 'none',
          stroke: 'rgba(255, 255, 255, 0.72)',
          'stroke-width': 0.06,
          class: 'coach-spot-ring',
          'pointer-events': 'none',
        }, highlightLayer);
      }

      const focus = coachSpots[0];
      const onRightHalf = focus.x >= 7.5;
      const onBottomHalf = focus.y >= 7.5;
      const hand = document.createElement('img');
      hand.src = './assets/tap-hand.png?v=20261220zu';
      hand.alt = '';
      hand.setAttribute('aria-hidden', 'true');
      hand.className = `move-hand-cue${onRightHalf ? ' is-right' : ''}`;
      hand.style.left = `${(Math.min(13.8, Math.max(1.2, focus.x + (onRightHalf ? -1.5 : 1.5))) / 15) * 100}%`;
      hand.style.top = `${(Math.min(13.8, Math.max(1.2, focus.y - 0.28)) / 15) * 100}%`;
      overlay.appendChild(hand);

      const label = document.createElement('div');
      label.className = 'move-coach-label';
      label.setAttribute('aria-hidden', 'true');
      label.textContent = 'Select your piece to move';
      label.style.left = `${onRightHalf ? 29 : 71}%`;
      label.style.top = `${onBottomHalf ? 66 : 34}%`;
      overlay.appendChild(label);
    }
  };

  const renderCornerHud = (state) => {
    if (!state || state.phase === 'lobby') {
      cornerLayer.innerHTML = '';
      return;
    }

    const yardCenters = {
      ruby: [3, 3],
      emerald: [12, 3],
      saffron: [12, 12],
      sapphire: [3, 12],
    };
    const existing = new Map();
    for (const pill of [...cornerLayer.children]) {
      if (pill.dataset?.color) existing.set(pill.dataset.color, pill);
    }
    const kept = new Set();

    for (const color of COLORS) {
      const seat = state.seats[color];
      if (!seat || seat.type === 'empty') continue;
      kept.add(color);
      const [rcx, rcy] = rot(...yardCenters[color]);
      const isLeft = rcx < 7.5;
      const isTop = rcy < 7.5;
      const isCurrent = state.phase === 'playing' && (state.strategy?.simultaneous
        ? !state.strategy.out.includes(color) && !state.strategy.locked.includes(color) : state.currentColor === color);
      const isMine = callbacks.isSeatMine ? Boolean(callbacks.isSeatMine(color)) : false;
      const crownSvg = callbacks.getCornerCrownSvg ? callbacks.getCornerCrownSvg(color) : '';
      const labelText = callbacks.getSeatLabel ? callbacks.getSeatLabel(color) : COLOR_META[color].name;
      const key = `${seat.type}:${seat.ownerId || ''}:${isMine ? 1 : 0}:${crownSvg ? 1 : 0}:${isLeft ? 1 : 0}:${isTop ? 1 : 0}:${labelText}`;

      let pill = existing.get(color);
      if (pill && pill.dataset.key === key) {
        pill.classList.toggle('is-active', isCurrent);
        pill.classList.toggle('is-mine', isMine);
        continue;
      }
      if (pill) pill.remove();

      pill = document.createElement('div');
      pill.dataset.color = color;
      pill.dataset.key = key;
      pill.className = `board-corner-pill board-corner-pill--${color}${isCurrent ? ' is-active' : ''}${isMine ? ' is-mine' : ''}`;
      pill.style.left = `${((isLeft ? 3.0 : 12.0) / 15) * 100}%`;
      pill.style.top = `${((isTop ? 0.48 : 14.52) / 15) * 100}%`;

      if (crownSvg) {
        const crownEl = document.createElement('span');
        crownEl.className = 'corner-pill-crown';
        crownEl.setAttribute('aria-hidden', 'true');
        crownEl.innerHTML = crownSvg;
        pill.appendChild(crownEl);
      }
      const nameEl = document.createElement('span');
      nameEl.className = 'corner-pill-name';
      const customNode = callbacks.getSeatLabelNode ? callbacks.getSeatLabelNode(color) : null;
      if (customNode) {
        nameEl.appendChild(customNode);
      } else {
        nameEl.textContent = labelText;
      }
      pill.appendChild(nameEl);

      cornerLayer.appendChild(pill);
    }

    for (const [color, pill] of existing.entries()) {
      if (!kept.has(color)) pill.remove();
    }
  };

  const renderStakesAndShields = (state, colorStacks = []) => {
    const tokenKey = COLORS.map((c) => `${state.seats?.[c]?.type || ''}:${(state.tokens?.[c] || []).join(',')}`).join('|');
    const stackKey = colorStacks.map((s) => `${s.color}:${s.pos}:${s.count}`).join(',');
    const mysteryKey = Array.isArray(state.mysteryTiles) ? state.mysteryTiles.map((t) => t.globalIdx).join(',') : '';
    const stakesKey = `${state.seq}:${state.phase}:${state.turnPhase}:${state.currentColor}:${rotation}:${animating ? 1 : 0}:${tokenKey}:${stackKey}:${state.bountyTarget?.globalIdx ?? ''}:${mysteryKey}:${state.rules?.blockadeEnabled ? 1 : 0}:${state.rules?.mysteryTilesEnabled ? 1 : 0}:${state.rules?.bountyEnabled ? 1 : 0}`;
    if (stakesKey === lastStakesKey) return;
    lastStakesKey = stakesKey;
    stakesLayer.innerHTML = '';
    if (!state || state.phase === 'lobby') return;

    // 0. Same-color stack count badges on crowded track/home cells.
    if (!animating) {
      for (const st of colorStacks) {
        const [bx, by] = rot(...coords(st.color, 0, st.pos));
        const pal = PIECE_PALETTE[st.color];
        el('rect', {
          x: bx + 0.14,
          y: by + 0.14,
          width: 0.34,
          height: 0.28,
          rx: 0.08,
          fill: pal.fill,
          stroke: '#FFFFFF',
          'stroke-width': 0.03,
        }, stakesLayer);
        const cntTxt = el('text', {
          x: bx + 0.31,
          y: by + 0.34,
          'text-anchor': 'middle',
          'font-size': 0.2,
          'font-weight': 800,
          fill: st.color === 'saffron' ? '#261E00' : '#FFFFFF',
          'font-family': 'Avenir Next, Segoe UI, sans-serif',
        }, stakesLayer);
        cntTxt.textContent = `x${st.count}`;
      }
    }

    // 1. Pair Shield rings when blockade rule is active.
    if (state.rules?.blockadeEnabled) {
      for (const blk of getBlockadedSquares(state)) {
        const cell = MAIN_TRACK[blk.globalIdx];
        if (!cell) continue;
        const [cx, cy] = rot(cell[0] + 0.5, cell[1] + 0.5);
        const pal = PIECE_PALETTE[blk.color];
        el('rect', {
          x: cx - 0.44,
          y: cy - 0.44,
          width: 0.88,
          height: 0.88,
          rx: 0.22,
          fill: pal.fill,
          'fill-opacity': 0.14,
          stroke: pal.deep,
          'stroke-width': 0.075,
          class: 'shield-ring',
        }, stakesLayer);
        el('text', {
          x: cx,
          y: cy - 0.26,
          'text-anchor': 'middle',
          'font-size': 0.2,
          'font-weight': 700,
          fill: pal.deep,
        }, stakesLayer).textContent = 'SH';
      }
    }

    // 1b. Rotating Mystery Tiles (visible in both roll and move phases).
    if (state.rules?.mysteryTilesEnabled && Array.isArray(state.mysteryTiles)) {
      for (const tile of state.mysteryTiles) {
        const cell = MAIN_TRACK[tile.globalIdx];
        if (!cell) continue;
        const [mx, my] = rot(cell[0] + 0.5, cell[1] + 0.5);
        el('rect', {
          x: mx - 0.42,
          y: my - 0.42,
          width: 0.84,
          height: 0.84,
          rx: 0.16,
          fill: '#7C3AED',
          'fill-opacity': 0.18,
          stroke: '#6D28D9',
          'stroke-width': 0.06,
          'stroke-dasharray': '0.14 0.08',
          class: 'mystery-tile-ring',
        }, stakesLayer);
        el('text', {
          x: mx,
          y: my + 0.12,
          'text-anchor': 'middle',
          'font-size': 0.42,
          'font-weight': 800,
          fill: '#5B21B6',
          'font-family': 'Avenir Next, Segoe UI, sans-serif',
        }, stakesLayer).textContent = '?';
      }
    }

    // 1c. Mystery Temp Shield halos on protected tokens.
    const limit = getFormatTokenCount(state);
    for (const c of COLORS) {
      for (let i = 0; i < limit; i += 1) {
        if (!isTokenShielded(state, c, i)) continue;
        const pos = state.tokens?.[c]?.[i];
        if (pos === undefined || pos < 0 || pos >= 51) continue;
        const [sx, sy] = rot(...coords(c, i, pos));
        el('circle', {
          cx: sx,
          cy: sy,
          r: 0.43,
          fill: '#0EA5E9',
          'fill-opacity': 0.18,
          stroke: '#0284C7',
          'stroke-width': 0.065,
          class: 'shield-ring',
        }, stakesLayer);
      }
    }

    // 1d. Leader Bounty target ring.
    if (state.rules?.bountyEnabled && state.bountyTarget && state.bountyTarget.globalIdx !== null) {
      const bCell = MAIN_TRACK[state.bountyTarget.globalIdx];
      if (bCell) {
        const [bx, by] = rot(bCell[0] + 0.5, bCell[1] + 0.5);
        el('circle', {
          cx: bx,
          cy: by,
          r: 0.47,
          fill: '#F59E0B',
          'fill-opacity': 0.22,
          stroke: '#B45309',
          'stroke-width': 0.075,
          'stroke-dasharray': '0.16 0.08',
          class: 'bounty-ring',
        }, stakesLayer);
        el('rect', {
          x: bx - 0.25,
          y: by - 0.5,
          width: 0.5,
          height: 0.24,
          rx: 0.07,
          fill: '#B45309',
          stroke: '#FFFFFF',
          'stroke-width': 0.025,
        }, stakesLayer);
        el('text', {
          x: bx,
          y: by - 0.33,
          'text-anchor': 'middle',
          'font-size': 0.145,
          'font-weight': 800,
          fill: '#FFFFFF',
          'font-family': 'Avenir Next, Segoe UI, sans-serif',
        }, stakesLayer).textContent = 'BNTY';
      }
    }

    if (state.phase !== 'playing' || state.turnPhase !== 'roll' || animating) return;

    const stakes = state.telemetry?.stakes || getRollStakes(state, state.currentColor);

    // 2. Prey warning halo beneath current player's vulnerable tokens.
    for (const prey of stakes.preyTokens || []) {
      const cell = MAIN_TRACK[prey.globalIdx];
      if (!cell) continue;
      const [px, py] = rot(cell[0] + 0.5, cell[1] + 0.5);
      el('circle', {
        cx: px,
        cy: py + 0.04,
        r: 0.44,
        fill: '#F8DA16',
        'fill-opacity': 0.24,
        stroke: '#876E00',
        'stroke-width': 0.05,
        'stroke-dasharray': '0.14 0.08',
        class: 'prey-ring',
      }, stakesLayer);
    }

    // 3. Hunter target reticles with exact die pip needed to capture.
    const bySquare = new Map();
    for (const tgt of stakes.hunterTargets || []) {
      if (tgt.targetGlobalIdx === null) continue;
      const existing = bySquare.get(tgt.targetGlobalIdx);
      if (!existing) {
        bySquare.set(tgt.targetGlobalIdx, { dice: new Set([tgt.die]), isRevenge: tgt.isRevenge });
      } else {
        existing.dice.add(tgt.die);
        if (tgt.isRevenge) existing.isRevenge = true;
      }
    }

    for (const [gIdx, info] of bySquare.entries()) {
      const cell = MAIN_TRACK[gIdx];
      if (!cell) continue;
      const [cx, cy] = rot(cell[0] + 0.5, cell[1] + 0.5);
      const stroke = info.isRevenge ? '#9B110D' : '#DC2620';
      el('circle', {
        cx,
        cy,
        r: 0.46,
        fill: '#DC2620',
        'fill-opacity': info.isRevenge ? 0.2 : 0.12,
        stroke,
        'stroke-width': info.isRevenge ? 0.075 : 0.06,
        'stroke-dasharray': '0.16 0.09',
        class: 'hunter-ring',
      }, stakesLayer);

      const label = [...info.dice].sort((a, b) => a - b).slice(0, 2).join('/');
      const badgeW = label.length > 1 ? 0.46 : 0.34;
      el('rect', {
        x: cx + 0.46 - badgeW,
        y: cy - 0.52,
        width: badgeW,
        height: 0.3,
        rx: 0.09,
        fill: stroke,
        stroke: '#FFFFFF',
        'stroke-width': 0.03,
      }, stakesLayer);
      const numNode = el('text', {
        x: cx + 0.46 - badgeW / 2,
        y: cy - 0.295,
        'text-anchor': 'middle',
        'font-size': 0.22,
        'font-weight': 800,
        fill: '#FFFFFF',
        'font-family': 'Avenir Next, Segoe UI, sans-serif',
      }, stakesLayer);
      numNode.textContent = label;
    }
  };

  const closedLayer = el('g', { 'pointer-events': 'none' }, staticRotLayer);
  let ringSize = 52;
  const render = (state, legalMoves = [], canInteract = false, renderOpts = {}) => {
    arena = !!state.strategy?.arena;
    if ((state.openCells?.length ?? 52) !== ringSize) {
      ringSize = state.openCells?.length ?? 52;
      closedLayer.innerHTML = '';
      if (state.openCells) MAIN_TRACK.forEach(([x, y], i) => {
        if (state.openCells.includes(i)) return;
        el('rect', { x, y, width: 1, height: 1, fill: '#475569', opacity: 0.88 }, closedLayer);
        el('path', { d: 'M' + (x + .25) + ' ' + (y + .75) + 'l.5 -.5', stroke: '#fff', 'stroke-width': .07 }, closedLayer);
      });
    }
    const showLegalEmphasis = Boolean(canInteract && legalMoves.length > 0 && !animating);
    const legalKeys = new Set(
      showLegalEmphasis ? legalMoves.map((m) => `${state.currentColor}-${m.tokenIndex}`) : []
    );
    const { layout, colorStacks } = computeCellStacks(state, legalKeys);
    currentScaleOffsets = layout;
    const limit = getFormatTokenCount(state);
    const visualOffsets = new Map();

    const entries = [];
    for (const color of COLORS) {
      const seatActive = state.seats[color].type !== 'empty';
      for (let i = 0; i < TOKENS_PER_PLAYER; i += 1) {
        const key = `${color}-${i}`;
        const activeInFormat = i < limit && (!state.strategy || state.tokens[color][i] >= 0);
        const pos = state.tokens[color][i];
        const [bx, by] = rot(...coords(color, i, pos));
        const defaultOff = pos < 0
          ? { dx: 0, dy: 0.16, scale: 0.84, cellCount: 1 }
          : { dx: 0, dy: 0, scale: pos === FINISH_POS ? 0.64 : 0.96, cellCount: 1 };
        const off = currentScaleOffsets.get(key) || defaultOff;
        const isLegal = showLegalEmphasis && legalKeys.has(key);
        const isCrowded = (off.cellCount || 1) >= 2;
        const isCrowdedIdle = showLegalEmphasis && isCrowded && !isLegal;
        let effectiveScale = off.scale;
        if (isCrowded && showLegalEmphasis) {
          effectiveScale = isLegal ? Math.min(0.86, off.scale * 1.14) : off.scale * 0.84;
        }
        visualOffsets.set(key, { ...off, scale: effectiveScale });
        entries.push({
          key,
          seatActive,
          activeInFormat,
          isLegal,
          isCrowdedIdle,
          x: bx + off.dx,
          y: by + off.dy,
          scale: effectiveScale,
        });
      }
    }
    // Paint idle pins first and legal movable pins cleanly on top, ordered back-to-front within each group.
    entries.sort((a, b) => (a.isLegal !== b.isLegal ? (a.isLegal ? 1 : -1) : a.y - b.y));

    const orderedNodes = [];
    const hiddenNodes = [];
    for (const item of entries) {
      const node = tokenNodes.get(item.key);
      if (!node) continue;
      if (!item.activeInFormat || (!item.seatActive && (state.strategy || state.phase !== 'lobby'))) {
        if (lastTokenStates.get(item.key) !== 'hidden') {
          lastTokenStates.set(item.key, 'hidden');
          node.style.display = 'none';
          node.classList.remove('is-legal', 'is-crowded-idle');
        }
        hiddenNodes.push(node);
        continue;
      }
      const nextOpacity = !item.seatActive
        ? '0.68'
        : item.isCrowdedIdle
          ? '0.52'
          : showLegalEmphasis && !item.isLegal
            ? '0.78'
            : '1';
      const visKey = `${item.isLegal ? 1 : 0}:${item.isCrowdedIdle ? 1 : 0}:${nextOpacity}`;
      if (lastTokenStates.get(item.key) !== visKey) {
        lastTokenStates.set(item.key, visKey);
        node.style.display = '';
        node.classList.toggle('is-legal', item.isLegal);
        node.classList.toggle('is-crowded-idle', item.isCrowdedIdle);
        node.style.opacity = nextOpacity;
      }
      if (!animating) {
        setTransform(node, item.x, item.y, item.scale, item.scale, item.key);
        orderedNodes.push(node);
      }
    }
    if (!animating) {
      const desiredOrder = [...orderedNodes, ...hiddenNodes];
      const curChildren = tokensLayer.children;
      let orderMatches = curChildren.length === desiredOrder.length;
      if (orderMatches) {
        for (let i = 0; i < desiredOrder.length; i += 1) {
          if (curChildren[i] !== desiredOrder[i]) {
            orderMatches = false;
            break;
          }
        }
      }
      if (!orderMatches) {
        for (const node of desiredOrder) {
          tokensLayer.appendChild(node);
        }
      }
    }

    renderLastMove(state);
    renderStakesAndShields(state, colorStacks);
    renderLegalTargets(state, legalMoves, canInteract, Boolean(renderOpts.showFirstMoveCoach), visualOffsets);
    renderCornerHud(state, Boolean(renderOpts.canRoll));
  };

  // Once frames stop, finish the whole move instead of waiting per hop.
  let stalledToken = -1;
  const moveFrame = (tick, token) => {
    if (stalledToken === token || isPageHidden()) {
      tick(performance.now(), true);
      return;
    }
    nextFrame((now, stalled) => {
      if (stalled && token === animToken) stalledToken = token;
      tick(now, stalled);
    });
  };

  const animateArc = (node, startX, startY, endX, endY, peakLift, endScale, durationMs, token) =>
    new Promise((resolve) => {
      const start = performance.now();
      const tick = (now, stalled) => {
        if (token !== animToken) {
          resolve();
          return;
        }
        const t = stalled ? 1 : Math.min(1, (now - start) / durationMs);
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const x = startX + (endX - startX) * ease;
        const linearY = startY + (endY - startY) * ease;
        const lift = Math.sin(t * Math.PI) * peakLift;
        const sPop = 1 + Math.sin(t * Math.PI) * 0.14;
        setTransform(node, x, linearY - lift, endScale * sPop, endScale * sPop);
        if (t < 1) {
          moveFrame(tick, token);
        } else {
          setTransform(node, endX, endY, endScale, endScale);
          resolve();
        }
      };
      moveFrame(tick, token);
    });

  const squashBounce = (node, x, y, baseScale, token) =>
    new Promise((resolve) => {
      const start = performance.now();
      const dur = 95;
      const tick = (now, stalled) => {
        if (token !== animToken) {
          resolve();
          return;
        }
        const t = stalled ? 1 : Math.min(1, (now - start) / dur);
        const bounce = Math.sin(t * Math.PI);
        setTransform(node, x, y, baseScale * (1 + bounce * 0.15), baseScale * (1 - bounce * 0.13));
        if (t < 1) {
          moveFrame(tick, token);
        } else {
          setTransform(node, x, y, baseScale, baseScale);
          resolve();
        }
      };
      moveFrame(tick, token);
    });

  const cancelAnimation = () => {
    animToken += 1;
    animating = false;
    if (calloutTimer !== null) {
      window.clearTimeout(calloutTimer);
      calloutTimer = null;
    }
    if (calloutExitTimer !== null) {
      window.clearTimeout(calloutExitTimer);
      calloutExitTimer = null;
    }
    if (reactionTimer !== null) {
      window.clearTimeout(reactionTimer);
      reactionTimer = null;
    }
    if (reactionExitTimer !== null) {
      window.clearTimeout(reactionExitTimer);
      reactionExitTimer = null;
    }
    if (shakeTimer !== null) {
      window.clearTimeout(shakeTimer);
      shakeTimer = null;
    }
    if (confettiTimer !== null) {
      window.clearTimeout(confettiTimer);
      confettiTimer = null;
    }
    for (const n of tokenNodes.values()) {
      n.classList.remove('is-legal', 'is-crowded-idle', 'is-previewed');
    }
    previewedTokenKey = null;
    lastTokenTransforms.clear();
    lastTokenStates.clear();
    lastLastMoveKey = '';
    lastStakesKey = '';
    lastRenderedMoves = new Map();
    lastRenderedColor = null;
    const frame = container.closest('.board-frame');
    if (frame) frame.classList.remove('is-shaking');
    overlay.innerHTML = '';
    highlightLayer.innerHTML = '';
    previewLayer.innerHTML = '';
    fxBackLayer.innerHTML = '';
    fxFrontLayer.innerHTML = '';
    calloutLayer.innerHTML = '';
    confettiLayer.innerHTML = '';
    cornerLayer.innerHTML = '';
  };

  const animateReturnPath = (node, waypoints, durationMs, token) =>
    new Promise((resolve) => {
      if (waypoints.length < 2) {
        resolve();
        return;
      }
      const startTime = performance.now();
      const maxIdx = waypoints.length - 1;
      const tick = (now, stalled) => {
        if (token !== animToken) {
          resolve();
          return;
        }
        const t = stalled ? 1 : Math.min(1, (now - startTime) / durationMs);
        // Smooth steady speed along every reverse track cell (no mid-path warp or high-frequency flicker)
        const eased = t < 0.08
          ? (t / 0.08) * 0.05
          : 0.05 + ((t - 0.08) / 0.92) * 0.95;
        const scaled = eased * maxIdx;
        const idx = Math.min(maxIdx - 1, Math.floor(scaled));
        const frac = scaled - idx;
        const [x0, y0] = waypoints[idx];
        const [x1, y1] = waypoints[idx + 1];
        const x = x0 + (x1 - x0) * frac;
        const y = y0 + (y1 - y0) * frac;
        const lift = Math.sin(t * Math.PI) * 0.22;
        const scale = 0.94 + Math.sin(t * Math.PI) * 0.04;
        setTransform(node, x, y - lift, scale, scale);
        if (t < 1) {
          moveFrame(tick, token);
        } else {
          const [ex, ey] = waypoints[maxIdx];
          setTransform(node, ex, ey, 0.94, 0.94);
          resolve();
        }
      };
      moveFrame(tick, token);
    });

  const animateMove = async (color, tokenIndex, fromPos, toPos, onStepSound, opts = {}) => {
    if (isReducedMotion() || isPageHidden()) {
      return true;
    }

    const path = (opts.direct
      ? [getTokenGridCoords(color, tokenIndex, toPos)]
      : getMovePathCoords(color, tokenIndex, fromPos, toPos)
    ).map(([px, py]) => rot(px, py));
    if (path.length === 0) return true;

    const key = `${color}-${tokenIndex}`;
    const node = tokenNodes.get(key);
    if (!node) return true;

    const myToken = ++animToken;
    animating = true;
    for (const n of tokenNodes.values()) {
      n.classList.remove('is-legal', 'is-crowded-idle', 'is-previewed');
    }
    previewedTokenKey = null;
    try {
      overlay.innerHTML = '';
      highlightLayer.innerHTML = '';
      previewLayer.innerHTML = '';
      stakesLayer.innerHTML = '';
      lastStakesKey = '';
      lastTokenTransforms.clear();
      tokensLayer.appendChild(node);

      const pal = PIECE_PALETTE[color];
      let [curX, curY] = rot(...getTokenGridCoords(color, tokenIndex, fromPos));
      if (fromPos < 0) curY += 0.16;
      const isEntering = fromPos < 0 && toPos === 0;
      const captureLevel = opts.captured?.length > 0 ? Math.min(3, Math.max(1, opts.captureLevel || 1)) : 0;
      const isHighPayoff = Boolean(
        (opts.captured && opts.captured.length > 0) ||
        opts.finishedToken ||
        opts.suspense === 'clutch'
      );

      if (isEntering) {
        const [tx, ty] = path[0];
        await animateArc(node, curX, curY, tx, ty, 0.82, 0.96, 260, myToken);
        if (myToken !== animToken) return false;
        if (stalledToken === myToken || isPageHidden()) return true;
        onStepSound?.(0);
        spawnRipple(tx, ty, pal.fill, 0.78);
        await squashBounce(node, tx, ty, 0.96, myToken);
        if (myToken !== animToken) return false;
      } else {
        for (let i = 0; i < path.length; i += 1) {
          if (myToken !== animToken) return false;
          const [tx, ty] = path[i];
          const isLast = i === path.length - 1;
          const isCrescendo = isHighPayoff && i >= Math.max(0, path.length - 2);
          const targetScale = toPos === FINISH_POS && isLast ? 0.64 : 0.96;
          const isFinalBlow = isLast && (captureLevel === 3 || opts.winsMatch);
          const hopLift = isCrescendo ? 0.6 + Math.max(0, captureLevel - 1) * 0.09 : 0.36;
          const hopDur = isFinalBlow ? 240 : isCrescendo ? 160 : 110;
          await animateArc(node, curX, curY, tx, ty, hopLift, targetScale, hopDur, myToken);
          if (myToken !== animToken) return false;
          if (stalledToken === myToken || isPageHidden()) return true;
          onStepSound?.(i);
          if (isLast) {
            spawnRipple(tx, ty, pal.fill, isHighPayoff ? 0.82 : 0.66);
            await squashBounce(node, tx, ty, targetScale, myToken);
            if (myToken !== animToken) return false;
          }
          curX = tx;
          curY = ty;
        }
      }

      // Handle capture dramatic sequence (hitstop + burst + shake + victim flies back to yard)
      const [endX, endY] = path[path.length - 1];
      if (opts.captured && opts.captured.length > 0) {
        opts.onCapture?.();
        spawnBurst(endX, endY, 'capture', pal.fill, captureLevel);
        triggerShake(captureLevel);
        await new Promise((r) => window.setTimeout(r, [75, 125, 185][captureLevel - 1]));
        if (myToken !== animToken) return false;

        const capturedFrom = Array.isArray(opts.capturedFrom) ? opts.capturedFrom : [];
        const attackGlobal = toPos >= 0 && toPos < HOME_COL_START
          ? (COLOR_META[color].startIndex + toPos) % 52
          : -1;
        const returnJobs = opts.captured.map((hit) => {
          const vNode = tokenNodes.get(`${hit.color}-${hit.tokenIndex}`);
          if (!vNode) return Promise.resolve();
          vNode.style.display = '';
          tokensLayer.appendChild(vNode);
          const rec = capturedFrom.find(
            (item) => item && item.color === hit.color && item.tokenIndex === hit.tokenIndex
          );
          const victimStartPos = rec && typeof rec.fromPos === 'number'
            ? rec.fromPos
            : attackGlobal >= 0
              ? (attackGlobal - COLOR_META[hit.color].startIndex + 52) % 52
              : -1;
          const [hx, hy] = rot(...getTokenGridCoords(hit.color, hit.tokenIndex, -1));
          if (victimStartPos >= 0 && victimStartPos < HOME_COL_START) {
            const waypoints = [];
            for (let p = victimStartPos; p >= 0; p -= 1) {
              waypoints.push(rot(...getTokenGridCoords(hit.color, hit.tokenIndex, p)));
            }
            const trackDur = Math.max(320, Math.min(850, Math.round(victimStartPos * 22)));
            const [sx, sy] = waypoints[waypoints.length - 1];
            const run = waypoints.length >= 2
              ? animateReturnPath(vNode, waypoints, trackDur, myToken)
              : Promise.resolve();
            return run
              .then(() => (myToken === animToken ? animateArc(vNode, sx, sy, hx, hy + 0.16, 0.5, 0.84, 190, myToken) : null))
              .then(() => (myToken === animToken ? squashBounce(vNode, hx, hy + 0.16, 0.84, myToken) : null));
          }
          return animateArc(vNode, endX, endY, hx, hy + 0.16, 1.08, 0.84, 215, myToken).then(() =>
            squashBounce(vNode, hx, hy + 0.16, 0.84, myToken)
          );
        });
        await Promise.all(returnJobs);
        if (myToken !== animToken) return false;
      } else if (opts.finishedToken) {
        spawnBurst(endX, endY, 'home', pal.fill);
      } else if (opts.landedSafe) {
        spawnBurst(endX, endY, 'safe', '#F8DA16');
      }

      return myToken === animToken;
    } finally {
      if (myToken === animToken) {
        animating = false;
      }
    }
  };

  return {
    render,
    animateMove,
    cancelAnimation,
    setRotation,
    getRotation: () => rotation,
    showCallout,
    clearCallout,
    setCalloutsEnabled,
    showReaction,
    fireVictoryConfetti,
    previewMove: previewMoveByIndex,
    clearPreview: clearMovePreview,
    isAnimating: () => animating,
  };
}
