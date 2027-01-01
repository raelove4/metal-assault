// Web Audio 本地合成。频率为 Hz，时长和延迟为秒，音量为线性增益。
const tone = (wave, from, to, duration, gain, delay = 0) =>
  ({ wave, from, to, duration, gain, delay });
const noise = (filter, frequency, duration, gain) =>
  ({ filter, frequency, duration, gain, delay: 0 });

export const AUDIO_CONFIG = {
  enabled: true,
  mix: { master: 1, weapons: 1, scene: 1, feedback: 1, motors: 0.8 },
  distance: { shot: 950, explosion: 1100, door: 750, noListener: 0.5 },
  source: { local: 1, bot: 0.65, remote: 0.7 },
  threshold: { shot: 0.03, explosion: 0.04, door: 0.05 },
  door: { openBelow: 0.05, defaultVolume: 0.5 },
  shotGain: 0.28,
  weaponSounds: {
    akm:'akm', vector:'vector', svd:'svd',
    m4a1: 'rifle', lmg: 'rifle', deagle: 'rifle', mp5: 'compact', g18: 'compact',
    awp: 'awp', rpg: 'rpg', m870: 'm870', knife: 'knife', hammer:'knife',axe:'knife',saber:'knife',baton:'knife'
  },
  // 同一音效的多个声层共用起始时间。未单独指定的枪械使用 rifle。
  pointGapMs:700,pointAlertGapMs:300,
  sounds: {
    pointControl:[tone('sine',480,650,.105,.18)],
    pointPreview:[tone('triangle',670,950,.23,.24)],
    pointRotate:[noise('bandpass',1100,.12,.12),tone('triangle',880,460,.18,.28)],
    pointOvertime:[tone('triangle',190,410,.42,.34)],
    pointAlert:[tone('square',680,470,.13,.11),tone('square',680,470,.13,.10,.16)],
    akm:[noise('lowpass',1450,.135,1.12),tone('sawtooth',185,49,.12,.86)],
    vector:[noise('bandpass',2450,.045,.68),tone('square',365,126,.035,.38)],
    svd:[noise('lowpass',1250,.215,1.22),tone('triangle',215,42,.19,1.18)],
    knife: [noise('bandpass', 1800, 0.09, 0.8)],
    suppressed: [noise('bandpass', 1100, 0.055, 0.55), tone('triangle', 260, 80, 0.05, 0.5)],
    awp: [noise('lowpass', 700, 0.28, 1.4), tone('sawtooth', 160, 38, 0.25, 1.2)],
    m870: [noise('lowpass', 900, 0.2, 1.3), tone('square', 130, 42, 0.16, 0.9)],
    rpg: [noise('bandpass', 500, 0.35, 1.1), tone('sawtooth', 220, 75, 0.3, 0.6)],
    compact: [noise('bandpass', 1700, 0.06, 0.85), tone('square', 320, 110, 0.05, 0.5)],
    rifle: [noise('bandpass', 1300, 0.1, 1), tone('sawtooth', 240, 70, 0.08, 0.75)],
    hit: [tone('triangle', 920, 420, 0.045, 0.16)],
    headshot: [tone('triangle', 1480, 1880, 0.09, 0.22), tone('sine', 2200, 1600, 0.12, 0.16, 0.02)],
    kill: [tone('sine', 660, 880, 0.08, 0.16), tone('sine', 990, 1320, 0.14, 0.18, 0.07)],
    streak: [tone('triangle', 523, 659, 0.1, 0.18), tone('triangle', 659, 784, 0.1, 0.18, 0.08),
      tone('triangle', 784, 1046, 0.22, 0.22, 0.16)],
    revenge: [tone('sawtooth', 330, 440, 0.12, 0.15), tone('sawtooth', 440, 660, 0.24, 0.18, 0.1)],
    win: [tone('sine', 523, 523, 0.12, 0.16), tone('sine', 659, 659, 0.12, 0.16, 0.12),
      tone('sine', 784, 1046, 0.3, 0.2, 0.24)],
    loss: [tone('sawtooth', 320, 240, 0.18, 0.14), tone('sawtooth', 240, 160, 0.32, 0.16, 0.18)],
    explosion: [noise('lowpass', 360, 0.55, 0.55), tone('sine', 110, 26, 0.45, 0.45)],
    reload: [tone('square', 480, 320, 0.04, 0.1), tone('square', 680, 880, 0.05, 0.12, 0.08)],
    sonar: [tone('sine', 900, 1500, 0.28, 0.18)],
    gadget: [tone('sine', 440, 660, 0.1, 0.14), tone('sine', 660, 880, 0.14, 0.15, 0.09)],
    door: [noise('bandpass', 600, 0.18, 0.14)]
  }
};
