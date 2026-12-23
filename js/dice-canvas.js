/**
 * Smooth DPR-scaled Canvas2D 3D dice renderer.
 * Projects a true rounded beveled ivory cube in 3D space synced frame-for-frame
 * with the acoustic wood-roll impacts (zero layout thrash, zero preserve-3d seams).
 */

const PIP_COORDS = {
  1: [[0.5, 0.5]],
  2: [[0.27, 0.27], [0.73, 0.73]],
  3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
  4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
  5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
  6: [[0.28, 0.23], [0.72, 0.23], [0.28, 0.5], [0.72, 0.5], [0.28, 0.77], [0.72, 0.77]],
};

// Local right-handed face frames: n = outward normal, u = face +X, v = face +Y.
const CUBE_FACES = [
  { id: 'front', n: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { id: 'back', n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
  { id: 'right', n: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
  { id: 'left', n: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { id: 'bottom', n: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
  { id: 'top', n: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
];

const LIGHT_DIR = (() => {
  const x = -0.34;
  const y = -0.54;
  const z = 0.77;
  const len = Math.hypot(x, y, z);
  return [x / len, y / len, z / len];
})();

function drawRoundRect(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function makeTrig(rx, ry, rz) {
  return {
    cx: Math.cos(rx), sx: Math.sin(rx),
    cy: Math.cos(ry), sy: Math.sin(ry),
    cz: Math.cos(rz), sz: Math.sin(rz),
  };
}

function rotateVec(v, t) {
  // Rz(rz) * Ry(ry) * Rx(rx) * v
  const x0 = v[0];
  const y1 = v[1] * t.cx - v[2] * t.sx;
  const z1 = v[1] * t.sx + v[2] * t.cx;

  const x2 = x0 * t.cy + z1 * t.sy;
  const y2 = y1;
  const z2 = -x0 * t.sy + z1 * t.cy;

  return [
    x2 * t.cz - y2 * t.sz,
    x2 * t.sz + y2 * t.cz,
    z2,
  ];
}

function buildFaceMap(startFace, target) {
  const sides = [];
  for (let n = 1; n <= 6; n += 1) {
    if (n !== startFace && n !== target) sides.push(n);
  }
  const sideFallback = [2, 3, 4, 5, 1, 6];
  for (let i = 0; sides.length < 4 && i < sideFallback.length; i += 1) {
    const candidate = sideFallback[i];
    if (candidate !== target && !sides.includes(candidate)) sides.push(candidate);
  }
  const backCandidate = sides.find((n) => n !== (7 - target)) || (7 - target);
  return {
    frontStart: startFace,
    frontEnd: target,
    back: backCandidate,
    top: sides[0],
    bottom: sides[1],
    left: sides[2],
    right: sides[3],
  };
}

function shadedIvoryHex(light) {
  // Blend from warm recessed shadow (#d5d0cd) to bright ivory (#ffffff).
  const t = clamp01(0.28 + light * 0.72);
  const r = Math.round(213 + (255 - 213) * t);
  const g = Math.round(208 + (255 - 208) * t);
  const b = Math.round(205 + (255 - 205) * t);
  return `rgb(${r}, ${g}, ${b})`;
}

export function createDiceRenderer(host) {
  if (!host || typeof document === 'undefined') return null;
  let canvas = null;
  let ctx = null;
  try {
    canvas = document.createElement('canvas');
    ctx = canvas.getContext && canvas.getContext('2d');
  } catch {
    return null;
  }
  if (!ctx) return null;

  canvas.className = 'die-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.classList.add('has-canvas');
  host.textContent = '';
  host.appendChild(canvas);

  let currentFace = 0;
  let rafId = 0;
  let rollToken = 0;
  let logicalW = 0;
  let logicalH = 0;
  let dieSize = 46;
  let dpr = 1;
  let sizeDirty = true;

  const BLEED = 26; // Extra transparent space around die for 3D tumble corners, hop & burst ring.

  function syncCanvasSize(force = false) {
    if (!force && !sizeDirty && logicalW > 0) return;
    sizeDirty = false;
    const rect = typeof host.getBoundingClientRect === 'function' ? host.getBoundingClientRect() : null;
    const raw = (rect && rect.width) || Number(host.offsetWidth) || 46;
    dieSize = Math.max(28, Math.round(raw));
    const nextW = dieSize + BLEED * 2;
    const nextH = dieSize + BLEED * 2;
    const nextDpr = Math.min(2, Math.max(1, (typeof window !== 'undefined' && window.devicePixelRatio) || 1));
    if (nextW !== logicalW || nextH !== logicalH || nextDpr !== dpr) {
      logicalW = nextW;
      logicalH = nextH;
      dpr = nextDpr;
      canvas.width = Math.round(logicalW * dpr);
      canvas.height = Math.round(logicalH * dpr);
      canvas.style.width = `${logicalW}px`;
      canvas.style.height = `${logicalH}px`;
    }
  }

  let resizeObserver = null;
  if (typeof ResizeObserver === 'function') {
    try {
      resizeObserver = new ResizeObserver(() => {
        sizeDirty = true;
      });
      resizeObserver.observe(host);
    } catch {
      resizeObserver = null;
    }
  }

  function drawFaceDetails(size, value, isFrontFlat = false) {
    const half = size / 2;
    const r = size * 0.2;

    if (value < 1 || value > 6) {
      ctx.save();
      ctx.globalAlpha = 0.72;
      drawRoundRect(ctx, -half + 1, -half + 1, size - 2, size - 2, r);
      ctx.fillStyle = '#f5f3f2';
      ctx.fill();
      ctx.lineWidth = Math.max(1.5, size * 0.045);
      ctx.setLineDash([size * 0.14, size * 0.1]);
      ctx.strokeStyle = '#6d7b8c';
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.08, 0, Math.PI * 2);
      ctx.fillStyle = '#6d7b8c';
      ctx.fill();
      ctx.restore();
      return;
    }

    if (isFrontFlat) {
      const grad = ctx.createLinearGradient(0, -half, 0, half);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.65, '#f6f5f4');
      grad.addColorStop(1, '#e4e1df');
      drawRoundRect(ctx, -half, -half, size, size, r);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.save();
      drawRoundRect(ctx, -half + 1.5, -half + 1.5, size - 3, size - 3, Math.max(2, r - 1.5));
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.restore();

      drawRoundRect(ctx, -half + 0.75, -half + 0.75, size - 1.5, size - 1.5, r);
      ctx.strokeStyle = '#252122';
      ctx.lineWidth = Math.max(1.6, size * 0.044);
      ctx.stroke();
    }

    // Recessed glossy pips in the face's projected local frame.
    const pips = PIP_COORDS[value];
    const pipR = size * 0.092;
    for (let i = 0; i < pips.length; i += 1) {
      const px = (pips[i][0] - 0.5) * size * 0.92;
      const py = (pips[i][1] - 0.5) * size * 0.92;

      ctx.beginPath();
      ctx.arc(px, py + pipR * 0.16, pipR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.fill();

      const pg = ctx.createRadialGradient(
        px - pipR * 0.25,
        py - pipR * 0.28,
        pipR * 0.12,
        px,
        py,
        pipR
      );
      pg.addColorStop(0, value === 6 ? '#3a3435' : '#2f2a2b');
      pg.addColorStop(1, '#120f10');
      ctx.beginPath();
      ctx.arc(px, py, pipR, 0, Math.PI * 2);
      ctx.fillStyle = pg;
      ctx.fill();
    }
  }

  function traceCoreQuad(ur, vr, nr, h) {
    const cx0 = nr[0] * h;
    const cy0 = nr[1] * h;
    ctx.beginPath();
    ctx.moveTo(cx0 - ur[0] * h - vr[0] * h, cy0 - ur[1] * h - vr[1] * h);
    ctx.lineTo(cx0 + ur[0] * h - vr[0] * h, cy0 + ur[1] * h - vr[1] * h);
    ctx.lineTo(cx0 + ur[0] * h + vr[0] * h, cy0 + ur[1] * h + vr[1] * h);
    ctx.lineTo(cx0 - ur[0] * h + vr[0] * h, cy0 - ur[1] * h + vr[1] * h);
    ctx.closePath();
  }

  function renderFrame({
    faceMap = null,
    useTargetFront = true,
    rx = 0,
    ry = 0,
    rz = 0,
    offsetX = 0,
    offsetY = 0,
    scaleX = 1,
    scaleY = 1,
    shadowLift = 0,
    ringProgress = -1,
    ringColor = '#fbbf24',
  } = {}) {
    syncCanvasSize(false);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, logicalW, logicalH);

    const cx = logicalW / 2;
    const cy = logicalH / 2;
    const s = dieSize;

    // Grounded contact shadow beneath the die.
    const liftNorm = clamp01(shadowLift);
    const shW = s * (0.42 + liftNorm * 0.14);
    const shH = s * (0.12 + liftNorm * 0.04);
    const shAlpha = 0.28 * (1 - liftNorm * 0.62);
    ctx.save();
    ctx.translate(cx + offsetX * 0.4, cy + s * 0.48);
    ctx.beginPath();
    ctx.ellipse(0, 0, shW, shH, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(0, 0, 0, ${shAlpha.toFixed(3)})`;
    ctx.fill();
    ctx.restore();

    // Expanding golden ring burst on rolling a 6.
    if (ringProgress >= 0 && ringProgress <= 1) {
      const rp = easeOutCubic(ringProgress);
      const ringR = s * (0.5 + rp * 0.48);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = ringColor;
      ctx.globalAlpha = Math.max(0, 0.85 * (1 - ringProgress));
      ctx.lineWidth = Math.max(1.5, 4.5 * (1 - ringProgress));
      ctx.stroke();
      ctx.restore();
    }

    const trig = makeTrig(rx, ry, rz);
    const visible = [];
    for (let i = 0; i < CUBE_FACES.length; i += 1) {
      const f = CUBE_FACES[i];
      const nr = rotateVec(f.n, trig);
      if (nr[2] <= 0.004) continue;
      const ur = rotateVec(f.u, trig);
      const vr = rotateVec(f.v, trig);
      let val = currentFace;
      if (faceMap) {
        val = f.id === 'front'
          ? (useTargetFront ? faceMap.frontEnd : faceMap.frontStart)
          : faceMap[f.id];
      }
      visible.push({ id: f.id, nr, ur, vr, val });
    }
    visible.sort((a, b) => a.nr[2] - b.nr[2]);

    ctx.save();
    ctx.translate(cx + offsetX, cy + offsetY);
    ctx.scale(scaleX, scaleY);

    // Exact flat resting shortcut for crisp pixel-locked static appearance.
    const flatFront = visible.length === 1 && visible[0].id === 'front' && visible[0].nr[2] > 0.999 && Math.abs(rz) < 0.005;
    if (flatFront && visible[0].val < 1) {
      drawFaceDetails(s, visible[0].val, true);
      ctx.restore();
      return;
    }

    // Minkowski sum of inner cube [-h, h]^3 with sphere radius R = 0.2*s
    // forms a watertight, gap-free 3D rounded beveled die from every angle.
    const half = s * 0.5;
    const cornerR = s * 0.2;
    const h = half - cornerR;
    const borderW = Math.max(1.6, s * 0.044);
    const innerLW = Math.max(1, (cornerR - borderW) * 2);

    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Pass 1: Unified dark outer border around the visible 3D silhouette.
    ctx.strokeStyle = '#252122';
    ctx.fillStyle = '#252122';
    ctx.lineWidth = cornerR * 2;
    for (let i = 0; i < visible.length; i += 1) {
      const vf = visible[i];
      traceCoreQuad(vf.ur, vf.vr, vf.nr, h);
      ctx.fill();
      ctx.stroke();
    }

    // Pass 2: Directionally-lit rounded ivory faces back-to-front + projected pips.
    for (let i = 0; i < visible.length; i += 1) {
      const vf = visible[i];
      const dot = vf.nr[0] * LIGHT_DIR[0] + vf.nr[1] * LIGHT_DIR[1] + vf.nr[2] * LIGHT_DIR[2];
      const tone = shadedIvoryHex(dot);
      traceCoreQuad(vf.ur, vf.vr, vf.nr, h);
      ctx.fillStyle = tone;
      ctx.strokeStyle = tone;
      ctx.lineWidth = innerLW;
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.transform(
        vf.ur[0], vf.ur[1],
        vf.vr[0], vf.vr[1],
        vf.nr[0] * half, vf.nr[1] * half
      );
      if (flatFront && vf.id === 'front') {
        drawFaceDetails(s, vf.val, true);
      } else {
        drawFaceDetails(s, vf.val, false);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  function cancel() {
    rollToken += 1;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function setFace(value) {
    const nextFace = value >= 1 && value <= 6 ? value : 0;
    if (!rafId && currentFace === nextFace && !sizeDirty && logicalW > 0) {
      return;
    }
    cancel();
    sizeDirty = true;
    currentFace = nextFace;
    try {
      renderFrame({ rx: 0, ry: 0, rz: 0, useTargetFront: true });
    } catch {
      // Keep UI responsive even if WebView drops canvas context briefly.
    }
  }

  function roll(finalValue, {
    durationMs = 230,
    isSix = false,
    isMiss = false,
    reduced = false,
    onImpact = null,
  } = {}) {
    cancel();
    sizeDirty = true;
    try {
      syncCanvasSize(true);
    } catch {
      // Keep roll progressing even if layout read fails momentarily.
    }
    const myToken = rollToken;
    const target = finalValue >= 1 && finalValue <= 6 ? finalValue : 1;
    if (reduced || typeof requestAnimationFrame !== 'function') {
      currentFace = target;
      try {
        renderFrame({ rx: 0, ry: 0, rz: 0, useTargetFront: true });
      } catch {
        // Keep state valid even if WebView drops canvas context briefly.
      }
      return Promise.resolve(true);
    }

    // Audio envelope of assets/sounds/dice-throw-1.mp3 (itinerantmonk108, 179ms):
    //   0ms:  Hit 1 (first wood contact, pk 0.444)
    //  30ms:  Hit 2 (heaviest roll bounce flat onto target, pk 0.615)
    //  95ms:  Hit 3 (crisp final settle tap, pk 0.430)
    // 179ms:  Quiet audio tail
    const HIT2_OFFSET_MS = 30;
    const HIT3_OFFSET_MS = 95;
    const AUDIO_TAIL_MS = 150;

    const tossMs = Math.max(115, Math.min(290, durationMs));
    const hit2Ms = tossMs + HIT2_OFFSET_MS;
    const postMs = isSix
      ? Math.max(AUDIO_TAIL_MS, HIT3_OFFSET_MS + 145)
      : isMiss
        ? Math.max(AUDIO_TAIL_MS, HIT3_OFFSET_MS + 115)
        : AUDIO_TAIL_MS;
    const totalMs = tossMs + postMs;

    const startFace = currentFace >= 1 && currentFace <= 6 ? currentFace : 0;
    const faceMap = buildFaceMap(startFace, target);
    const dirX = Math.random() < 0.5 ? 1 : -1;
    const dirY = Math.random() < 0.5 ? 1 : -1;
    const primaryPitch = Math.random() < 0.55;

    // Paint frame 0 cleanly so tap response is instant.
    try {
      renderFrame({ faceMap, useTargetFront: false, rx: 0, ry: 0, rz: 0 });
    } catch {
      // Keep animation promise alive even if frame 0 fails on a transient WebView context loss.
    }

    return new Promise((resolve) => {
      let settled = false;
      let impacted = false;
      let flippedToTarget = false;
      let start = null;
      let fallbackTimer = 0;

      const fireImpact = () => {
        if (impacted) return;
        impacted = true;
        if (typeof onImpact === 'function') {
          try {
            onImpact();
          } catch {
            // Never stall the animation if audio fails.
          }
        }
      };

      const finish = (completed) => {
        if (settled) return;
        settled = true;
        if (fallbackTimer) {
          clearTimeout(fallbackTimer);
          fallbackTimer = 0;
        }
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        if (completed) {
          fireImpact();
          currentFace = target;
          try {
            renderFrame({ rx: 0, ry: 0, rz: 0, useTargetFront: true });
          } catch {
            // Keep state valid even if WebView drops canvas context briefly.
          }
        }
        resolve(completed);
      };

      fallbackTimer = typeof window !== 'undefined' && window.setTimeout
        ? window.setTimeout(() => finish(myToken === rollToken), totalMs + 140)
        : 0;

      const tick = (now) => {
        if (settled) return;
        if (myToken !== rollToken) {
          finish(false);
          return;
        }
        if (start === null) start = typeof now === 'number' && Number.isFinite(now) ? now : 0;
        const safeNow = typeof now === 'number' && Number.isFinite(now) ? now : start;
        const elapsed = Math.max(0, safeNow - start);

        if (elapsed >= totalMs) {
          finish(true);
          return;
        }

        try {
          if (elapsed >= tossMs) fireImpact();

          // C1-smooth continuous spin trajectory reaching 2*PI at Hit 2 with tiny spring rock into Hit 3.
          let mainProgress = 1;
          if (elapsed <= hit2Ms) {
            const u = clamp01(elapsed / hit2Ms);
            mainProgress = 0.94 * (1 - Math.pow(1 - u, 1.85)) + 0.06 * u;
          } else {
            const over = elapsed - hit2Ms;
            const omega = Math.PI / (HIT3_OFFSET_MS - HIT2_OFFSET_MS); // Crosses zero at Hit 3 (95ms)
            const vEnd = 0.06 / hit2Ms;
            mainProgress = 1 + vEnd * (Math.sin(omega * over) / omega) * Math.exp(-over / 48);
          }

          const bow = Math.sin(Math.PI * clamp01(elapsed / hit2Ms));
          const rx = primaryPitch
            ? mainProgress * Math.PI * 2 * dirX
            : bow * 0.72 * dirX;
          const ry = primaryPitch
            ? bow * 0.72 * dirY
            : mainProgress * Math.PI * 2 * dirY;
          const rz = bow * 0.34 * dirX * dirY;

          // Swap front face from startFace -> target once completely hidden behind the cube.
          if (!flippedToTarget) {
            const frontN = rotateVec([0, 0, 1], makeTrig(rx, ry, rz));
            if (frontN[2] < -0.25 || mainProgress > 0.72) {
              flippedToTarget = true;
            }
          }

          // Vertical bounce arches synced cleanly to Hit 1 (0ms), Hit 2 (30ms), and Hit 3 (95ms).
          let offsetY = 0;
          let squash = 0;
          if (elapsed < tossMs) {
            const u = clamp01(elapsed / tossMs);
            const lift = Math.sin(Math.PI * Math.pow(u, 0.8));
            offsetY = -lift * (dieSize * 0.32);
          } else {
            const r = elapsed - tossMs;
            if (r < HIT2_OFFSET_MS) {
              const p = clamp01(r / HIT2_OFFSET_MS);
              offsetY = -Math.sin(p * Math.PI) * (dieSize * 0.075);
              squash = Math.exp(-p * 5.5) * 0.045;
            } else if (r < HIT3_OFFSET_MS) {
              const p = clamp01((r - HIT2_OFFSET_MS) / (HIT3_OFFSET_MS - HIT2_OFFSET_MS));
              offsetY = -Math.sin(p * Math.PI) * (dieSize * 0.052);
              squash = Math.exp(-p * 6.5) * 0.068;
            } else {
              const p = clamp01((r - HIT3_OFFSET_MS) / (AUDIO_TAIL_MS - HIT3_OFFSET_MS));
              offsetY = -Math.sin(p * Math.PI) * (1 - p) * (dieSize * 0.025);
              squash = Math.exp(-p * 6) * 0.036;
            }
          }

          const airLift = clamp01(-offsetY / (dieSize * 0.32));
          const popScale = 1 + airLift * 0.11;
          let scaleX = popScale + squash;
          let scaleY = popScale - squash * 0.88;
          let offsetX = 0;
          let ringProgress = -1;

          if (elapsed >= tossMs + HIT3_OFFSET_MS) {
            const t3 = elapsed - (tossMs + HIT3_OFFSET_MS);
            if (isSix) {
              const s6 = clamp01(t3 / 145);
              const pop = Math.sin(s6 * Math.PI) * (1 - s6 * 0.35) * 0.1;
              scaleX += pop;
              scaleY += pop;
              ringProgress = s6;
            } else if (isMiss) {
              const sm = clamp01(t3 / 115);
              offsetX = Math.sin(sm * Math.PI * 3) * (1 - sm) * 2.5;
            }
          }

          renderFrame({
            faceMap,
            useTargetFront: flippedToTarget,
            rx,
            ry,
            rz,
            offsetX,
            offsetY,
            scaleX,
            scaleY,
            shadowLift: airLift,
            ringProgress,
          });
        } catch {
          finish(true);
          return;
        }

        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
    });
  }

  function destroy() {
    cancel();
    if (resizeObserver) {
      try {
        resizeObserver.disconnect();
      } catch {}
      resizeObserver = null;
    }
    if (canvas && canvas.parentElement === host) {
      canvas.remove();
    }
    host.classList.remove('has-canvas');
  }

  setFace(0);
  return { setFace, roll, cancel, destroy };
}
