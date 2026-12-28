import { WEAPONS_DB } from '../config/weapons.js';

const sources = new Map(Object.values(WEAPONS_DB).map(w => [w.id, {
  id: w.id, name: w.name, short: w.short, blast: !!w.explosive
}]));
for (const [id, name] of [['grenade', '手雷'], ['claymore','阔剑手雷'],['antiTank','反坦克手雷'],['fire','燃烧弹'], ['barrel', '油桶']]) {
  sources.set(id, { id, name, short: name, blast: true });
}

// 兼容旧版只发简称的消息。显式非法 ID 或与伤害类型不符的来源不授予熟练度。
export function killSource(id, isBlast, legacyName = null) {
  let source = sources.get(id);
  if (id == null && legacyName) {
    const candidates = [...sources.values()].filter(s => s.short === legacyName || s.name === legacyName);
    if (candidates.length === 1) source = candidates[0];
  }
  if (source && source.blast === !!isBlast) return source;
  const name = isBlast ? '爆炸' : '未知武器';
  return { id: null, name, short: name, blast: !!isBlast };
}
