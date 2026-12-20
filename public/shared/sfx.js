/**
 * Human CAPTCHA · Zero-Dependency Procedural Web Audio SFX Engine
 * Generates crisp sci-fi verification chimes, countdown ticks, and reveal impacts
 * purely in browser memory — zero remote audio files, toggleable mute state.
 */

const STORAGE_KEY = 'hc:sfx:muted';

let audioCtx = null;
let muted = false;

try {
  muted = localStorage.getItem(STORAGE_KEY) === '1';
} catch {
  muted = false;
}

function getContext() {
  if (muted) return null;
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone({ freq = 440, endFreq = null, type = 'sine', duration = 0.12, gain = 0.08, delay = 0 } = {}) {
  const ctx = getContext();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
    }
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(gain, start + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  } catch {
    // Ignore autoplay / audio context restrictions gracefully
  }
}

export function isMuted() {
  return muted;
}

export function toggleMute() {
  muted = !muted;
  try {
    localStorage.setItem(STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // ignore
  }
  if (!muted) {
    tone({ freq: 587.33, endFreq: 880, type: 'triangle', duration: 0.12, gain: 0.06 });
  }
  return muted;
}

export function playJoin() {
  tone({ freq: 523.25, type: 'triangle', duration: 0.09, gain: 0.06, delay: 0 });
  tone({ freq: 659.25, type: 'triangle', duration: 0.13, gain: 0.06, delay: 0.07 });
}

export function playStart() {
  tone({ freq: 392, type: 'triangle', duration: 0.1, gain: 0.07, delay: 0 });
  tone({ freq: 523.25, type: 'triangle', duration: 0.1, gain: 0.07, delay: 0.08 });
  tone({ freq: 783.99, type: 'triangle', duration: 0.22, gain: 0.08, delay: 0.16 });
}

export function playTick(urgent = false) {
  tone({
    freq: urgent ? 880 : 620,
    type: urgent ? 'square' : 'sine',
    duration: 0.045,
    gain: urgent ? 0.035 : 0.02,
  });
}

export function playPhaseFlip() {
  tone({ freq: 320, endFreq: 680, type: 'sine', duration: 0.18, gain: 0.06 });
}

export function playRevealStep(step, { isTwist = false } = {}) {
  if (step === 1) {
    tone({ freq: 196, endFreq: 165, type: 'triangle', duration: 0.22, gain: 0.09 });
    tone({ freq: 440, type: 'sine', duration: 0.12, gain: 0.05, delay: 0.08 });
  } else if (step === 2) {
    tone({ freq: 130.8, endFreq: 98, type: 'sawtooth', duration: 0.28, gain: 0.07 });
    tone({ freq: 523.25, endFreq: 784, type: 'triangle', duration: 0.2, gain: 0.07, delay: 0.06 });
  } else if (step === 3) {
    if (isTwist) {
      // Dramatic twist fanfare
      tone({ freq: 293.66, type: 'sawtooth', duration: 0.16, gain: 0.06, delay: 0 });
      tone({ freq: 349.23, type: 'sawtooth', duration: 0.16, gain: 0.06, delay: 0.12 });
      tone({ freq: 587.33, type: 'triangle', duration: 0.42, gain: 0.09, delay: 0.24 });
    } else {
      tone({ freq: 523.25, type: 'triangle', duration: 0.18, gain: 0.07, delay: 0 });
      tone({ freq: 659.25, type: 'triangle', duration: 0.18, gain: 0.07, delay: 0.09 });
      tone({ freq: 783.99, type: 'triangle', duration: 0.36, gain: 0.08, delay: 0.18 });
    }
  }
}
