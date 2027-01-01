import { state } from '../state.js';
import { AUDIO_CONFIG as cfg } from '../config/audioConfig.js';

const mix = { ...cfg.mix };
let ctx, master, channels, noiseBuffer;

export function getAudioMix() { return { ...mix }; }

export function setAudioLevel(key, value) {
  if (!Object.hasOwn(mix, key) || !Number.isFinite(value)) return;
  mix[key] = Math.max(0, Math.min(1, value));
  if (!ctx || ctx.state === 'closed') return;
  const node = key === 'master' ? master : channels[key];
  node.gain.value = key === 'master' && !state.soundEnabled ? 0 : mix[key];
}

export function setSoundEnabled(enabled) {
  state.soundEnabled = Boolean(enabled);
  setAudioLevel('master', mix.master);
  if (state.soundEnabled) unlockAudio();
}

export function resetAudioMix() {
  for (const [key, value] of Object.entries(cfg.mix)) setAudioLevel(key, value);
}

// 复用一条总线与四个分组。只在用户操作或首次实际播放时创建。
export function unlockAudio() {
  if (!state.soundEnabled || !mix.master) return null;
  try {
    if (!ctx || ctx.state === 'closed') {
      const AudioCtx = globalThis.window?.AudioContext || globalThis.window?.webkitAudioContext;
      if (!AudioCtx) return null;
      const ac = new AudioCtx();
      master = ac.createGain();
      master.gain.value = mix.master;
      master.connect(ac.destination);
      channels = {};
      for (const key of ['weapons', 'scene', 'feedback', 'motors']) {
        const node = ac.createGain();
        node.gain.value = mix[key];
        node.connect(master);
        channels[key] = node;
      }
      noiseBuffer = null;
      ctx = ac;
    }
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().catch(() => {});
    return ctx;
  } catch {
    // 浏览器拒绝创建音频上下文时，战斗仍然可以继续。
    return null;
  }
}

function getNoiseBuffer(ac, duration) {
  if (noiseBuffer && noiseBuffer.duration >= duration) return noiseBuffer;
  noiseBuffer = ac.createBuffer(1, Math.ceil(ac.sampleRate * Math.max(1.2, duration)), ac.sampleRate);
  const samples = noiseBuffer.getChannelData(0);
  // 使用独立噪声序列，音效开关不消耗武器散布和 Bot 决策的随机数。
  let seed = 2026;
  for (let i = 0; i < samples.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    samples[i] = seed / 2147483648 - 1;
  }
  return noiseBuffer;
}

// 移动声源也连接到同一个主音量和分组，避免额外创建 AudioContext。
export function audioBus(channel) {
  if (!mix[channel]) return null;
  const ac = unlockAudio();
  return ac ? { ac, output: channels[channel] } : null;
}

function play(channel, name, volume = 1) {
  playLayers(channel, cfg.sounds[name], volume);
}

export function playLayers(channel, layers, volume = 1, pan = 0) {
  if (!mix[channel] || !Number.isFinite(volume) || volume <= 0) return;
  const ac = unlockAudio();
  if (!ac) return;
  const now = ac.currentTime;
  let out = channels[channel];
  if (pan && ac.createStereoPanner) {
    out = ac.createStereoPanner();
    out.pan.value = Math.max(-1, Math.min(1, pan));
    out.connect(channels[channel]);
  }
  for (const layer of layers) {
    const { duration, delay, gain } = layer;
    if (!(duration > 0 && gain > 0)) continue;
    const start = now + delay;
    const end = start + duration;
    const envelope = ac.createGain();
    envelope.gain.setValueAtTime(Math.max(0.0001, gain * volume), start);
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    envelope.connect(out);
    let source;
    if (layer.filter) {
      source = ac.createBufferSource();
      source.buffer = getNoiseBuffer(ac, duration);
      const filter = ac.createBiquadFilter();
      filter.type = layer.filter;
      filter.frequency.setValueAtTime(layer.frequency, start);
      source.connect(filter).connect(envelope);
    } else {
      source = ac.createOscillator();
      source.type = layer.wave;
      source.frequency.setValueAtTime(layer.from, start);
      if (layer.from !== layer.to) source.frequency.exponentialRampToValueAtTime(Math.max(20, layer.to), end);
      source.connect(envelope);
    }
    source.start(start);
    source.stop(end);
  }
}

export function calcDistVolume(x, y, maxDist = cfg.distance.shot) {
  if (!state.player) return cfg.distance.noListener;
  const d = Math.hypot(x - state.player.cx, y - state.player.cy);
  return maxDist > 0 && Number.isFinite(d) ? Math.max(0, 1 - d / maxDist) : 0;
}

export function playWeaponSound(shooter, weapon, suppressed = weapon.silentRadar) {
  const volume = shooter.isRemote || shooter.isBot
    ? calcDistVolume(shooter.cx, shooter.cy) * (shooter.isRemote ? cfg.source.remote : cfg.source.bot)
    : cfg.source.local;
  playShoot(weapon.id, suppressed, volume * (weapon.soundMult ?? 1));
}

export function playShoot(id, suppressed = false, volume = 1) {
  if (volume <= cfg.threshold.shot) return;
  const name = Object.hasOwn(cfg.weaponSounds, id) ? cfg.weaponSounds[id] : 'rifle';
  play('weapons', suppressed && name !== 'knife' ? 'suppressed' : name, volume * cfg.shotGain);
}
export function playExplosion(volume = 1) {
  if (volume > cfg.threshold.explosion) play('scene', 'explosion', volume);
}
export function playDoor(volume = cfg.door.defaultVolume) {
  if (volume > cfg.threshold.door) play('scene', 'door', volume);
}
export function playHit(headshot = false) { play('feedback', headshot ? 'headshot' : 'hit'); }
export function playKill() { play('feedback', 'kill'); }
export function playStreak() { play('feedback', 'streak'); }
export function playRevenge() { play('feedback', 'revenge'); }
export function playRoundEnd(win) { play('feedback', win ? 'win' : 'loss'); }
export function playReload() { play('weapons', 'reload'); }
export function playGadget(type) { play('feedback', type === 'sonar_pulse' ? 'sonar' : 'gadget'); }

// 每次入房独立限频。初始快照和重连只建立基准，不重放断线时的事件。
export function pointFeedback(emit=name=>play('feedback',name)){
  let prior,last=-Infinity,urgent=-Infinity;
  return (p,reset=false)=>{
    const old=prior;
    prior=p;
    if(reset||!old||!p||p.elapsedMs<old.elapsedMs)return;
    const key=p.graceLeftMs!=null&&old.graceLeftMs==null?'pointAlert':
      p.phase!==old.phase?'pointOvertime':
      p.period!==old.period?'pointRotate':
      p.next&&p.next!==old.next?'pointPreview':
      p.control!==old.control?'pointControl':null;
    if(!key)return;
    const now=p.elapsedMs;
    if(key==='pointAlert'||key==='pointOvertime'){
      if(now-urgent<cfg.pointAlertGapMs)return;
      urgent=now;
    }else if(now-last<cfg.pointGapMs)return;
    last=now;
    emit(key);
  };
}
