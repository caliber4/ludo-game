/**
 * Tabletop audio engine powered by bundled CC0 1.0 Public Domain recordings
 * (Kenney Casino Audio, Kenney Music Jingles, Pop sounds by cogitollc, and BOING! by Aeva
 * via OpenGameArt; see assets/sounds/CREDITS-CC0.txt), with synthesized Web Audio fallback
 * and strict Free4Talk MINIMIZED muting.
 */

const CLIP_FILES = {
  diceShake1: './assets/sounds/dice-shake-1.mp3',
  diceShake2: './assets/sounds/dice-shake-2.mp3',
  diceThrow1: './assets/sounds/dice-throw-1.mp3',
  chipLay1: './assets/sounds/chip-lay-1.mp3',
  chipsCollide: './assets/sounds/chips-collide.mp3?v=20261220zu',
  sixChime: './assets/sounds/six-chime.mp3',
  safeChime: './assets/sounds/safe-chime.mp3',
  homeChime: './assets/sounds/home-chime.mp3',
  victory: './assets/sounds/victory.mp3?v=20261220zj',
  forfeit: './assets/sounds/forfeit.mp3',
  turnAlert: './assets/sounds/turn-alert.mp3',
};

export function createSoundEngine() {
  let ctx = null;
  let masterGain = null;
  let volumeLevel = 0.85;
  let userMuted = false;
  let minimizedMuted = false;
  let activeShake = null;
  const buffers = new Map();
  const loading = new Map();

  const isEffectivelyMuted = () => userMuted || minimizedMuted;

  const syncMasterGain = () => {
    if (masterGain) {
      masterGain.gain.value = isEffectivelyMuted() ? 0 : volumeLevel;
    }
  };

  const ensureContext = () => {
    if (isEffectivelyMuted()) return null;
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      masterGain.gain.value = volumeLevel;
      masterGain.connect(ctx.destination);
    }
    syncMasterGain();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  };

  const loadBuffer = async (key) => {
    if (buffers.has(key)) return buffers.get(key);
    if (loading.has(key)) return loading.get(key);
    const url = CLIP_FILES[key];
    if (!url || !ctx) return null;

    const promise = fetch(url)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => (arr && ctx ? ctx.decodeAudioData(arr) : null))
      .then((buf) => {
        if (buf) buffers.set(key, buf);
        loading.delete(key);
        return buf;
      })
      .catch(() => {
        loading.delete(key);
        return null;
      });
    loading.set(key, promise);
    return promise;
  };

  const preloadAll = () => {
    if (isEffectivelyMuted() || buffers.size >= Object.keys(CLIP_FILES).length) return;
    if (!ensureContext()) return;
    Object.keys(CLIP_FILES).forEach((key) => {
      loadBuffer(key);
    });
  };

  const stopActiveShake = () => {
    if (!activeShake) return;
    const { src, gain, audio } = activeShake;
    activeShake = null;
    try {
      const now = audio?.currentTime ?? 0;
      if (gain?.gain?.setTargetAtTime) {
        gain.gain.setTargetAtTime(0.0001, now, 0.008);
      } else if (gain?.gain) {
        gain.gain.value = 0.0001;
      }
      src?.stop?.(now + 0.03);
    } catch {}
  };

  const playClip = (key, { volume = 0.72, rate = 1, delay = 0, offset = 0 } = {}) => {
    const audio = ensureContext();
    if (!audio) return null;
    const buf = buffers.get(key);
    if (!buf) {
      loadBuffer(key);
      return null;
    }
    const src = audio.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = audio.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    gain.connect(masterGain || audio.destination);
    const safeOffset = offset > 0 && typeof buf.duration === 'number'
      ? Math.min(offset, Math.max(0, buf.duration - 0.05))
      : 0;
    src.start(audio.currentTime + delay, safeOffset);
    return { src, gain, audio };
  };

  const tone = (freq, startOffset, duration, type = 'triangle', peak = 0.08, endFreq = null) => {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime + startOffset;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(masterGain || audio.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  };

  const pickAlt = (a, b) => (Math.random() < 0.5 ? a : b);

  return {
    unlock() {
      preloadAll();
    },

    setUserMuted(muted) {
      userMuted = Boolean(muted);
      syncMasterGain();
      if (userMuted && ctx && ctx.state === 'running') {
        ctx.suspend().catch(() => {});
      } else if (!isEffectivelyMuted()) {
        if (ctx && ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        preloadAll();
      }
    },

    setMinimizedMuted(muted) {
      minimizedMuted = Boolean(muted);
      syncMasterGain();
      if (minimizedMuted && ctx && ctx.state === 'running') {
        ctx.suspend().catch(() => {});
      } else if (!isEffectivelyMuted()) {
        if (ctx && ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        preloadAll();
      }
    },

    setVolume(val) {
      const num = Number(val);
      if (!Number.isFinite(num)) return;
      volumeLevel = Math.max(0, Math.min(1, num));
      syncMasterGain();
    },

    getVolume: () => volumeLevel,

    isUserMuted: () => userMuted,
    isMuted: () => isEffectivelyMuted(),

    playDiceShake(suspense = 'normal') {
      if (isEffectivelyMuted()) return;
      preloadAll();
      stopActiveShake();
      const key = pickAlt('diceShake1', 'diceShake2');
      // Trim measured dead leading silence so the rattle begins on the exact frame of the first flip
      const startOffset = key === 'diceShake1' ? 0.28 : 0.23;
      const played = playClip(key, {
        volume: suspense === 'clutch' ? 0.8 : 0.7,
        rate: suspense === 'clutch' ? 1.0 : 1.08 + Math.random() * 0.06,
        offset: startOffset,
      });
      if (played) {
        activeShake = played;
      } else {
        [0, 0.07, 0.15, 0.24, 0.35, 0.48, 0.62, 0.76].forEach((offset, idx) => {
          tone(215 + idx * 24 + Math.random() * 40, offset, 0.042, 'square', 0.028, 125);
        });
      }
      if (suspense === 'high' || suspense === 'clutch') {
        const startFreq = suspense === 'clutch' ? 220 : 196;
        const endFreq = suspense === 'clutch' ? 440 : 311;
        const dur = suspense === 'clutch' ? 0.72 : 0.56;
        tone(startFreq, 0.04, dur, 'sine', suspense === 'clutch' ? 0.046 : 0.03, endFreq);
      }
    },

    playDiceLand(value, { suppressSixChime = false } = {}) {
      if (isEffectivelyMuted()) return;
      stopActiveShake();
      const played = playClip('diceThrow1', {
        volume: 0.84,
        rate: 0.96 + Math.random() * 0.08,
      });
      if (!played) {
        tone(340, 0, 0.08, 'triangle', 0.075, 165);
      }
      if (value === 6 && !suppressSixChime) {
        const chime = playClip('sixChime', { volume: 0.55, delay: 0.06 });
        if (!chime) {
          tone(587.33, 0.06, 0.12, 'triangle', 0.07);
          tone(783.99, 0.14, 0.18, 'triangle', 0.075);
        }
      }
    },

    playRoll() {
      this.playDiceShake();
    },

    playStep(stepIndex = 0) {
      if (isEffectivelyMuted()) return;
      const rate = 0.94 + Math.min(stepIndex, 5) * 0.045;
      const played = playClip('chipLay1', {
        volume: 0.62,
        rate,
      });
      if (!played) {
        const base = 320 + Math.min(stepIndex, 6) * 28;
        tone(base, 0, 0.055, 'sine', 0.06, base * 0.72);
      }
    },

    playCapture(streak = 1, level = 1) {
      if (isEffectivelyMuted()) return;
      const semitoneBoost = Math.pow(2, Math.min(Math.max(streak - 1, 0), 4) / 6);
      const played = playClip('chipsCollide', {
        volume: level >= 2 ? 0.92 : 0.85,
        rate: 0.96 + Math.min(streak - 1, 3) * 0.05,
      });
      if (!played) {
        tone(420, 0, 0.1, 'sawtooth', 0.055, 160);
        tone(587.33 * semitoneBoost, 0.06, 0.12, 'triangle', 0.07, 880 * semitoneBoost);
      }
      if (level >= 3) tone(98, 0, 0.26, 'sine', 0.12, 49); // Low thud under the biggest captures
      if (level >= 2) {
        tone(783.99 * semitoneBoost, 0.15, 0.18, 'triangle', 0.075, 1046.5 * semitoneBoost);
      }
    },

    playSafe() {
      if (isEffectivelyMuted()) return;
      const played = playClip('safeChime', { volume: 0.52 });
      if (!played) {
        tone(523.25, 0, 0.12, 'sine', 0.065);
        tone(659.25, 0.08, 0.16, 'sine', 0.055);
      }
    },

    playHome() {
      if (isEffectivelyMuted()) return;
      const played = playClip('homeChime', { volume: 0.65 });
      if (!played) {
        tone(523.25, 0, 0.14, 'triangle', 0.08);
        tone(659.25, 0.1, 0.14, 'triangle', 0.08);
        tone(783.99, 0.2, 0.24, 'triangle', 0.09);
      }
    },

    playVictory() {
      if (isEffectivelyMuted()) return;
      const played = playClip('victory', { volume: 0.78 });
      if (!played) {
        [523.25, 659.25, 783.99, 1046.5].forEach((n, idx) => {
          tone(n, idx * 0.11, 0.35, 'triangle', 0.095);
        });
      }
    },

    playForfeit() {
      if (isEffectivelyMuted()) return;
      const played = playClip('forfeit', { volume: 0.62 });
      if (!played) {
        tone(290, 0, 0.14, 'triangle', 0.07, 175);
        tone(210, 0.12, 0.18, 'triangle', 0.065, 130);
      }
    },

    playTurnAlert() {
      if (isEffectivelyMuted()) return;
      const played = playClip('turnAlert', { volume: 0.48 });
      if (!played) {
        tone(493.88, 0, 0.08, 'sine', 0.04);
        tone(659.25, 0.06, 0.12, 'sine', 0.036);
      }
    },

    playTick(urgent = false) {
      if (isEffectivelyMuted()) return;
      tone(urgent ? 880 : 620, 0, 0.04, 'triangle', urgent ? 0.055 : 0.032, urgent ? 660 : 480);
    },

    playNearMiss() {
      if (isEffectivelyMuted()) return;
      tone(466.16, 0, 0.08, 'triangle', 0.05, 392);
      tone(349.23, 0.075, 0.12, 'triangle', 0.045, 293.66);
    },

    playLeadChange() {
      if (isEffectivelyMuted()) return;
      tone(523.25, 0, 0.08, 'triangle', 0.05);
      tone(659.25, 0.07, 0.14, 'triangle', 0.055);
    },

    playChargeReady() {
      if (isEffectivelyMuted()) return;
      tone(523.25, 0, 0.08, 'sine', 0.05);
      tone(659.25, 0.06, 0.08, 'sine', 0.05);
      tone(783.99, 0.12, 0.16, 'sine', 0.06);
    },

    playReaction() {
      if (isEffectivelyMuted()) return;
      tone(560, 0, 0.055, 'sine', 0.042, 720);
    },
  };
}
