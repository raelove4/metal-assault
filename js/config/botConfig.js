// ==================== 1. 风格标签与差异化行为配置 ====================
export const BOT_STYLES = {
  aggressive: {
    name: '好战',
    idealMin: 75,
    idealMax: 185,
    healHp: 35,
    crouchShoot: false,
    highGroundBias: 0.25,
    repositionInterval: 6.5,
    dodgeChance: 0.14,
    rollChance: 0.30,
    grenadeChance: 0.032,
    burstOn: 1.05,
    burstCycle: 1.2,
    strafeSwitch: 0.45
  },
  steady: {
    name: '稳健',
    idealMin: 240,
    idealMax: 440,
    healHp: 75,
    crouchShoot: true,
    highGroundBias: 0.72,
    repositionInterval: 8.5,
    dodgeChance: 0.06,
    rollChance: 0.18,
    grenadeChance: 0.012,
    burstOn: 0.65,
    burstCycle: 1.35,
    strafeSwitch: 0.20
  },
  sneaky: {
    name: '阴险',
    idealMin: 180,
    idealMax: 380,
    healHp: 62,
    crouchShoot: true,
    highGroundBias: 0.90,
    repositionInterval: 7.0,
    dodgeChance: 0.05,
    rollChance: 0.22,
    grenadeChance: 0.020,
    burstOn: 0.85,
    burstCycle: 1.3,
    strafeSwitch: 0.15
  },
  skirmisher: {
    name: '游击',
    idealMin: 140,
    idealMax: 290,
    healHp: 58,
    crouchShoot: false,
    highGroundBias: 0.60,
    repositionInterval: 3.6,
    dodgeChance: 0.32,
    rollChance: 0.48,
    grenadeChance: 0.018,
    burstOn: 0.78,
    burstCycle: 1.25,
    strafeSwitch: 0.75
  }
};

export const STYLE_KEYS = Object.keys(BOT_STYLES);

export const BOT_DEBUG_CONFIG = { showStyleTag: true };

export const BOT_CONFIG = {
  difficulty: {
    normal: { think: 0.55, variation: 0.45, jitter: 0.14, serverSpread: 2, veteran: false },
    veteran: { think: 0.3, variation: 0.25, jitter: 0.045, serverSpread: 1.2, veteran: true }
  },
  sight: 920,
  hunt: { botsOnly: 0.6, lastDuel: 1.2, elimination: 3.5, continuous: 5.5 },
  ladder: { crowdCost: 900, reservationCost: 350, exitTime: 0.75, cooldown: 2.2,
    maxStay: 5, avoidTime: 6, lockTime: 2.4 },
  recovery: { minSpeed: 18, jumpAfter: 0.25, stuckAfter: 0.65, sampleTime: 1.8,
    minDistance: 75, detourTime: 1.6, avoidTime: 3.5 }
};

export function getBotDifficulty(key) {
  return key === 'veteran' ? BOT_CONFIG.difficulty.veteran : BOT_CONFIG.difficulty.normal;
}

// 热点导航尺寸使用世界 px，反应与恢复使用秒。只作用于服务端热点房。
export const HOT_BOTS={
  thinkSec:.35,spacing:48,screenGap:45,maxGuards:2,maxAdvance:2,
  previewLeadSec:8,lastPushSec:3,closeScore:5,criticalGap:12,clearBonus:300,
  platformWidth:130,stepHeight:92,jumpGap:116,jumpRise:85,
  stopPx:8,jumpLead:42,progressPx:15,jumpAfter:.28,stuckSec:1.05,
  avoidSec:4,escapeSec:.33,crowdCost:210,rerouteCost:3000
};

// 距离为世界像素，时间为秒，角散布为弧度。
export const SMOKE_BOT={
  range:420,spread:.32,hitMemory:.55,
  normal:{close:52,delay:.16,memory:1,burst:.44,pause:1.55},
  veteran:{close:68,delay:.10,memory:1.4,burst:.56,pause:1.3}
};
