import { GAMEPLAY_CONFIG } from '../config/gameplay.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const tenth = value => Math.round((value + Number.EPSILON) * 10) / 10;

export function blastResistance(armor, perks) {
  return clamp((armor?.blastResist || 0) + (perks?.blastResistAdd || 0), 0, GAMEPLAY_CONFIG.combat.maxBlastResist);
}

// 以身体矩形最近点为准。范围外返回 0，范围内的系数同时用于本地击退。
export function blastFactor(x, y, radius, target) {
  const { fighter, combat } = GAMEPLAY_CONFIG;
  if (!(radius > 0)) return 0;
  const w = target.w ?? fighter.width;
  const h = target.h ?? fighter.height[target.stance] ?? fighter.height.stand;
  const d = Math.hypot(x - clamp(x, target.x, target.x + w), y - clamp(y, target.y, target.y + h));
  return d <= radius ? clamp(1 - d / radius * combat.blastFalloffRatio, 0, 1) : 0;
}

// baseDmg 已含距离衰减。自伤只在这里缩放一次；穿甲只增加 AP 消耗。
export function resolveDamage({ hp, ap, baseDmg, isBlast = false, self = false,
  blastResist = 0, isHeadshot = false, headshotMult = 1, apDmgMult = 1 }) {
  const c = GAMEPLAY_CONFIG.combat;
  if (!(baseDmg > 0) || !Number.isFinite(baseDmg) || (self && !isBlast)) return null;
  const head = !isBlast && isHeadshot;
  let raw = baseDmg;
  if (self) raw *= clamp(c.selfBlastRatio, 0, 1);
  if (isBlast) raw *= 1 - clamp(blastResist || 0, 0, c.maxBlastResist);
  if (head) raw *= clamp(headshotMult || 1, 1, c.maxHeadshotMult);
  if (!(raw > 0)) return null;
  const ratio = isBlast ? c.blastApAbsorbRatio : c.bulletApAbsorbRatio;
  const absorb = head ? 0 : Math.min(ap, raw * clamp(ratio, 0, 1));
  const apScale = isBlast ? 1 : clamp(apDmgMult || 1, 0.5, c.maxApDmgMult);
  const hpLoss = Math.min(hp, tenth(raw - absorb));
  const apLoss = Math.min(ap, tenth(absorb * apScale));
  return {
    hp: hpLoss ? tenth(hp - hpLoss) : hp,
    ap: apLoss ? tenth(ap - apLoss) : ap,
    hpLoss, apLoss
  };
}

export function damageText(loss, head) {
  const amount = tenth(loss);
  return head ? `爆头 -${amount}!` : `-${amount}`;
}
