// COD 式分组天赋系统 + 战术道具配置（含读条时长 castTime）
export const PERK_SLOTS = [
  { key: 'slot1', label: '天赋组 1 · 机动与隐蔽', color: '#38bdf8', active: true },
  { key: 'slot2', label: '天赋组 2 · 火力与操控', color: '#f87171', active: true },
  { key: 'slot3', label: '天赋组 3 · 生存与战术', color: '#facc15', active: true },
  { key: 'slot4', label: '天赋组 4 · 终极专精',   color: '#c084fc', active: false }
];

export const PERKS_DB = {
  slot1: [
    {
      id: 'marathon', name: '轻装上阵',
      desc: '移速 +8% / 耐力恢复 +30%',
      mods: { moveMult: 1.08, staminaRegenMult: 1.3 }
    },
    {
      id: 'ghost', name: '幽灵潜行',
      desc: '雷达暴露时间 -65% / 蹲趴移速 +25%',
      mods: { radarRevealMult: 0.35, stealthMoveMult: 1.25 }
    },
    {
      id: 'parkour', name: '敏捷翻滚',
      desc: '翻滚耐力消耗降至 38（原 55）',
      mods: { rollCost: 38 }
    }
  ],
  slot2: [
    {
      id: 'sleight_of_hand', name: '灵巧之手',
      desc: '换弹速度 +25% / 切枪速度 +30%',
      mods: { reloadMult: 0.75, swapMult: 0.7 }
    },
    {
      id: 'steady_aim', name: '稳定瞄准',
      desc: '基础散布 -20% / 连射扩散 -20%',
      mods: { spreadMult: 0.8, bloomMult: 0.8 }
    },
    {
      id: 'scavenger', name: '拾荒者',
      desc: '击杀回复主武器 30% 弹药 / 开局 +1 手雷',
      mods: { ammoOnKill: 0.3, bonusGrenade: 1 }
    }
  ],
  slot3: [
    {
      id: 'flak_jacket', name: '防爆专家',
      desc: '受到的爆炸伤害额外降低 30%',
      mods: { blastResistAdd: 0.3 }
    },
    {
      id: 'quick_fix', name: '战地自愈',
      desc: '脱战 4s 或击杀后自动回血 (+6/秒)',
      mods: { quickFix: true }
    },
    {
      id: 'hardline', name: '战术充能',
      desc: '道具冷却 -25% / 开局额外 +10 AP',
      mods: { gadgetCdMult: 0.75, bonusAp: 10 }
    }
  ],
  slot4: []
};

export const GADGETS_DB = {
  stim: {
    id: 'stim', name: '战地急救针', short: '急救针',
    desc: '读条 1.4s 回复 40 HP 并回满耐力',
    cooldown: 14, castTime: 1.4, maxCharges: 2, color: '#4ade80'
  },
  armor_plate: {
    id: 'armor_plate', name: '防弹插板', short: '插板',
    desc: '读条 1.6s 修复 35 点 AP 护甲值',
    cooldown: 14, castTime: 1.6, maxCharges: 2, color: '#60a5fa'
  },
  ammo_pack: {
    id: 'ammo_pack', name: '战术弹药包', short: '弹药包',
    desc: '读条 1.2s 装满弹药并补 1 颗手雷',
    cooldown: 18, castTime: 1.2, maxCharges: 2, color: '#fbbf24'
  },
  sonar_pulse: {
    id: 'sonar_pulse', name: '声呐探测仪', short: '声呐',
    desc: '读条 0.4s 探测 650px 内敌方位置 4.5s',
    cooldown: 16, castTime: 0.4, maxCharges: 2, color: '#38bdf8'
  }
};

export function computePerksModifiers(perkSelection = {}) {
  const mods = {
    moveMult: 1.0,
    staminaRegenMult: 1.0,
    radarRevealMult: 1.0,
    stealthMoveMult: 1.0,
    rollCost: 55,
    reloadMult: 1.0,
    swapMult: 1.0,
    spreadMult: 1.0,
    bloomMult: 1.0,
    ammoOnKill: 0,
    bonusGrenade: 0,
    blastResistAdd: 0,
    quickFix: false,
    gadgetCdMult: 1.0,
    bonusAp: 0,
    activeNames: []
  };

  const usedIds = new Set();
  for (const slot of PERK_SLOTS) {
    if (!slot.active) continue;
    const pid = perkSelection[slot.key];
    if (!pid || usedIds.has(pid)) continue;
    const perk = (PERKS_DB[slot.key] || []).find(p => p.id === pid);
    if (!perk) continue;

    usedIds.add(pid);
    mods.activeNames.push({ name: perk.name, desc: perk.desc, color: slot.color });
    const m = perk.mods || {};
    if (m.moveMult) mods.moveMult *= m.moveMult;
    if (m.radarRevealMult) mods.radarRevealMult *= m.radarRevealMult;
    if (m.staminaRegenMult) mods.staminaRegenMult *= m.staminaRegenMult;
    if (m.stealthMoveMult) mods.stealthMoveMult *= m.stealthMoveMult;
    if (m.silentRoll) mods.silentRoll = true;
    if (m.rollCost) mods.rollCost = Math.min(mods.rollCost, m.rollCost);
    if (m.reloadMult) mods.reloadMult *= m.reloadMult;
    if (m.swapMult) mods.swapMult *= m.swapMult;
    if (m.spreadMult) mods.spreadMult *= m.spreadMult;
    if (m.bloomMult) mods.bloomMult *= m.bloomMult;
    if (m.ammoOnKill) mods.ammoOnKill += m.ammoOnKill;
    if (m.bonusGrenade) mods.bonusGrenade += m.bonusGrenade;
    if (m.blastResistAdd) mods.blastResistAdd += m.blastResistAdd;
    if (m.quickFix) mods.quickFix = true;
    if (m.gadgetCdMult) mods.gadgetCdMult *= m.gadgetCdMult;
    if (m.bonusAp) mods.bonusAp += m.bonusAp;
  }
  return mods;
}