/**
 * Smooth DPR-scaled Canvas2D dice renderer.
 * Renders a crisp beveled ivory die both at rest and mid-tumble with
 * continuous edge-on face swaps (zero DOM thrashing, zero preserve-3d seams).
 */

const PIP_COORDS = {
  1: [[0.5, 0.5]],
  2: [[0.27, 0.27], [0.73, 0.73]],
  3: [[0.27, 0.27], [0.5, 0.5], [0.73, 0.73]],
  4: [[0.27, 0.27], [0.73, 0.27], [0.27, 0.73], [0.73, 0.73]],
  5: [[0.27, 0.27], [0.73, 0.27], [0.5, 0.5], [0.27, 0.73], [0.73, 0.73]],
  6: [[0.28, 0.23], [0.72, 0.23], [0.28, 0.5], [0.72, 0.5], [0.28, 0.77], [0.72, 0.77]],
};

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

  const BLEED = 22; // Extra transparent space around die for hop, rotation & burst ring.

  function syncCanvasSize() {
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
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawFaceContents(size, value, alpha = 1) {
    const half = size / 2;
    const r = size * 0.2;

    if (value < 1 || value > 6) {
      ctx.save();
      ctx.globalAlpha = 0.72 * alpha;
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

    // Crisp ivory body with gentle vertical lighting.
    const grad = ctx.createLinearGradient(0, -half, 0, half);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.65, '#f6f5f4');
    grad.addColorStop(1, '#e4e1df');

    drawRoundRect(ctx, -half, -half, size, size, r);
    ctx.fillStyle = grad;
    ctx.fill();

    // Inner top specular rim for tactile plastic/ivory sheen.
    ctx.save();
    drawRoundRect(ctx, -half + 1.5, -half + 1.5, size - 3, size - 3, Math.max(2, r - 1.5));
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.restore();

    // Crisp dark border around die face.
    drawRoundRect(ctx, -half + 0.75, -half + 0.75, size - 1.5, size - 1.5, r);
    ctx.strokeStyle = '#252122';
    ctx.lineWidth = Math.max(1.6, size * 0.044);
    ctx.stroke();

    // Recessed glossy pips.
    const pips = PIP_COORDS[value];
    const pipR = size * 0.092;
    for (let i = 0; i < pips.length; i += 1) {
      const px = (pips[i][0] - 0.5) * size * 0.92;
      const py = (pips[i][1] - 0.5) * size * 0.92;

      // Subtle bottom bright catchlight on the pit rim.
      ctx.beginPath();
      ctx.arc(px, py + pipR * 0.16, pipR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
      ctx.fill();

      // Main pip dot with soft radial depth.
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

  function renderFrame({
    face = currentFace,
    offsetX = 0,
    offsetY = 0,
    scaleX = 1,
    scaleY = 1,
    rotate = 0,
    shadowLift = 0,
    flipDepth = 0, // -1..1 thickness edge shown during flip
    ringProgress = -1,
    ringColor = '#fbbf24',
  } = {}) {
    syncCanvasSize();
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

    ctx.save();
    ctx.translate(cx + offsetX, cy + offsetY);
    ctx.rotate(rotate);

    // Draw subtle 3D side thickness strip when edge-turning.
    const absD = Math.min(1, Math.abs(flipDepth));
    if (absD > 0.06) {
      const sideW = Math.max(4, s * (0.18 + absD * 0.06));
      const drawW = Math.max(sideW, Math.abs(scaleX) * s);
      const drawH = Math.max(4, Math.abs(scaleY) * s);
      const shift = flipDepth > 0 ? -sideW * 0.35 : sideW * 0.35;
      ctx.save();
      ctx.translate(shift, 0);
      drawRoundRect(ctx, -drawW / 2, -drawH / 2, drawW, drawH, s * 0.2);
      ctx.fillStyle = '#cfcac7';
      ctx.fill();
      ctx.strokeStyle = '#252122';
      ctx.lineWidth = Math.max(1.4, s * 0.036);
      ctx.stroke();
      ctx.restore();
    }

    ctx.scale(Math.max(0.06, Math.abs(scaleX)), Math.max(0.06, Math.abs(scaleY)));
    drawFaceContents(s, face);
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
    cancel();
    currentFace = value >= 1 && value <= 6 ? value : 0;
    renderFrame({ face: currentFace });
  }

  function roll(finalValue, { durationMs = 520, isSix = false, isMiss = false, reduced = false } = {}) {
    cancel();
    const myToken = rollToken;
    const target = finalValue >= 1 && finalValue <= 6 ? finalValue : 1;
    if (reduced || typeof requestAnimationFrame !== 'function') {
      currentFace = target;
      renderFrame({ face: target });
      return Promise.resolve(true);
    }

    const spinMs = Math.max(260, durationMs);
    const settleMs = isSix ? 280 : isMiss ? 220 : 120;
    const totalMs = spinMs + settleMs;
    const flips = spinMs <= 340 ? 2 : 3;
    const dir = Math.random() < 0.5 ? 1 : -1;

    const flipList = [currentFace >= 1 && currentFace <= 6 ? currentFace : 1];
    for (let i = 0; i < flips - 1; i += 1) {
      let next = 1 + Math.floor(Math.random() * 6);
      if (next === flipList[flipList.length - 1]) next = (next % 6) + 1;
      if (i === flips - 2 && next === target) next = (next % 6) + 1;
      flipList.push(next);
    }
    flipList.push(target);

    // Draw the launch frame synchronously so the die reacts on the exact tap millisecond.
    renderFrame({ face: flipList[0] });

    return new Promise((resolve) => {
      let settled = false;
      let start = null;
      let fallbackTimer = 0;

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
          currentFace = target;
          try {
            renderFrame({ face: target });
          } catch {
            // Keep state valid even if WebView drops canvas context briefly.
          }
        }
        resolve(completed);
      };

      // Guarantee the roll resolves cleanly even if a mobile WebView throttles rAF.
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
          if (elapsed < spinMs) {
            const u = clamp01(elapsed / spinMs);
            // Smooth parabolic jump up & crisp gravity drop back onto the tray.
            const lift = Math.sin(Math.PI * Math.pow(u, 0.85));
            const offsetY = -lift * (dieSize * 0.34);

            // Smooth decelerating spin angle across the total flip count.
            const eased = 1 - Math.pow(1 - u, 2.25);
            const phase = eased * flips * Math.PI;
            const cosP = Math.cos(phase);
            const flipIndex = Math.min(flipList.length - 1, Math.floor((phase + Math.PI / 2) / Math.PI));
            const shownFace = flipList[flipIndex];
            const sizePop = 1 + lift * 0.14;
            const squash = u > 0.88 ? Math.sin(((u - 0.88) / 0.12) * Math.PI) * 0.08 : 0;

            renderFrame({
              face: shownFace,
              offsetY,
              scaleX: Math.abs(cosP) * sizePop + squash,
              scaleY: sizePop - squash * 0.8,
              rotate: Math.sin(u * Math.PI * 2) * 0.22 * (1 - u * 0.55) * dir,
              shadowLift: lift,
              flipDepth: Math.sin(phase) * (1 - u * 0.15),
            });
          } else {
            // Weighted micro-settle + optional golden 6 ring or miss shake.
            const s = clamp01((elapsed - spinMs) / settleMs);
            let scaleX = 1;
            let scaleY = 1;
            let offsetX = 0;
            let offsetY = 0;
            let ringProgress = -1;

            if (isSix) {
              const pop = Math.sin(s * Math.PI) * (1 - s * 0.45);
              scaleX = 1 + pop * 0.14;
              scaleY = 1 + pop * 0.14;
              ringProgress = s;
            } else if (isMiss) {
              offsetX = Math.sin(s * Math.PI * 4) * (1 - s) * 3.5;
            } else {
              const bounce = Math.sin(s * Math.PI) * (1 - s);
              offsetY = -bounce * 2.5;
              scaleX = 1 + (1 - bounce) * 0.02 * (1 - s);
              scaleY = 1 - (1 - bounce) * 0.02 * (1 - s);
            }

            renderFrame({
              face: target,
              offsetX,
              offsetY,
              scaleX,
              scaleY,
              shadowLift: Math.max(0, -offsetY / 10),
              ringProgress,
            });
          }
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
    if (canvas && canvas.parentElement === host) {
      canvas.remove();
    }
    host.classList.remove('has-canvas');
  }

  setFace(0);
  return { setFace, roll, cancel, destroy };
}
