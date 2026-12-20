import { state } from '../state.js';

let ctx = null;
let noiseBuffer = null;

function getCtx() {
  if (!state.soundEnabled) return null;
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    ctx = new AudioCtx();
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function getNoiseBuffer(ac) {
  if (noiseBuffer) return noiseBuffer;
  const len = ac.sampleRate * 1.2;
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseBuffer = buf;
  return buf;
}

function playNoise(ac, duration, filterFreq, filterType, gainVal, startDelay = 0) {
  const t = ac.currentTime + startDelay;
  const src = ac.createBufferSource();
  src.buffer = getNoiseBuffer(ac);
  const filter = ac.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(filterFreq, t);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(Math.max(0.0001, gainVal), t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  src.connect(filter).connect(gain).connect(ac.destination);
  src.start(t);
  src.stop(t + duration);
}

function playTone(ac, type, startFreq, endFreq, duration, gainVal, startDelay = 0) {
  const t = ac.currentTime + startDelay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(startFreq, t);
  if (endFreq !== startFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + duration);
  gain.gain.setValueAtTime(Math.max(0.0001, gainVal), t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain).connect(ac.destination);
  osc.start(t);
  osc.stop(t + duration);
}

export function calcDistVolume(x, y, maxDist = 950) {
  if (!state.player) return 0.5;
  const d = Math.hypot(x - state.player.cx, y - state.player.cy);
  return Math.max(0, 1 - d / maxDist);
}

export function playShoot(weaponId, isSuppressed = false, vol = 1.0) {
  const ac = getCtx();
  if (!ac || vol <= 0.03) return;
  const v = vol * 0.28;

  if (weaponId === 'knife') {
    playNoise(ac, 0.09, 1800, 'bandpass', v * 0.8);
    return;
  }
  if (isSuppressed) {
    playNoise(ac, 0.055, 1100, 'bandpass', v * 0.55);
    playTone(ac, 'triangle', 260, 80, 0.05, v * 0.5);
    return;
  }
  if (weaponId === 'awp') {
    playNoise(ac, 0.28, 700, 'lowpass', v * 1.4);
    playTone(ac, 'sawtooth', 160, 38, 0.25, v * 1.2);
  } else if (weaponId === 'm870') {
    playNoise(ac, 0.2, 900, 'lowpass', v * 1.3);
    playTone(ac, 'square', 130, 42, 0.16, v * 0.9);
  } else if (weaponId === 'rpg') {
    playNoise(ac, 0.35, 500, 'bandpass', v * 1.1);
    playTone(ac, 'sawtooth', 220, 75, 0.3, v * 0.6);
  } else if (weaponId === 'mp5' || weaponId === 'g18') {
    playNoise(ac, 0.06, 1700, 'bandpass', v * 0.85);
    playTone(ac, 'square', 320, 110, 0.05, v * 0.5);
  } else {
    playNoise(ac, 0.1, 1300, 'bandpass', v * 1.0);
    playTone(ac, 'sawtooth', 240, 70, 0.08, v * 0.75);
  }
}

export function playHit(isHeadshot = false) {
  const ac = getCtx();
  if (!ac) return;
  if (isHeadshot) {
    playTone(ac, 'triangle', 1480, 1880, 0.09, 0.22);
    playTone(ac, 'sine', 2200, 1600, 0.12, 0.16, 0.02);
  } else {
    playTone(ac, 'triangle', 920, 420, 0.045, 0.16);
  }
}

export function playKill() {
  const ac = getCtx();
  if (!ac) return;
  playTone(ac, 'sine', 660, 880, 0.08, 0.16);
  playTone(ac, 'sine', 990, 1320, 0.14, 0.18, 0.07);
}

export function playStreak() {
  const ac = getCtx();
  if (!ac) return;
  playTone(ac, 'triangle', 523, 659, 0.1, 0.18, 0);
  playTone(ac, 'triangle', 659, 784, 0.1, 0.18, 0.08);
  playTone(ac, 'triangle', 784, 1046, 0.22, 0.22, 0.16);
}

export function playRevenge() {
  const ac = getCtx();
  if (!ac) return;
  playTone(ac, 'sawtooth', 330, 440, 0.12, 0.15, 0);
  playTone(ac, 'sawtooth', 440, 660, 0.24, 0.18, 0.1);
}

export function playRoundEnd(isWin) {
  const ac = getCtx();
  if (!ac) return;
  if (isWin) {
    playTone(ac, 'sine', 523, 523, 0.12, 0.16, 0);
    playTone(ac, 'sine', 659, 659, 0.12, 0.16, 0.12);
    playTone(ac, 'sine', 784, 1046, 0.3, 0.2, 0.24);
  } else {
    playTone(ac, 'sawtooth', 320, 240, 0.18, 0.14, 0);
    playTone(ac, 'sawtooth', 240, 160, 0.32, 0.16, 0.18);
  }
}

export function playExplosion(vol = 1.0) {
  const ac = getCtx();
  if (!ac || vol <= 0.04) return;
  playNoise(ac, 0.55, 360, 'lowpass', vol * 0.55);
  playTone(ac, 'sine', 110, 26, 0.45, vol * 0.45);
}

export function playReload() {
  const ac = getCtx();
  if (!ac) return;
  playTone(ac, 'square', 480, 320, 0.04, 0.1);
  playTone(ac, 'square', 680, 880, 0.05, 0.12, 0.08);
}

export function playGadget(type) {
  const ac = getCtx();
  if (!ac) return;
  if (type === 'sonar_pulse') {
    playTone(ac, 'sine', 900, 1500, 0.28, 0.18);
  } else {
    playTone(ac, 'sine', 440, 660, 0.1, 0.14);
    playTone(ac, 'sine', 660, 880, 0.14, 0.15, 0.09);
  }
}

export function playDoor(vol = 0.5) {
  const ac = getCtx();
  if (!ac || vol <= 0.05) return;
  playNoise(ac, 0.18, 600, 'bandpass', vol * 0.14);
}