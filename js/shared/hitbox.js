import { GAMEPLAY_CONFIG } from '../config/gameplay.js';

export function getHeadBox(f) {
  const { fighter, combat } = GAMEPLAY_CONFIG;
  const width = f.w ?? fighter.width;
  const boxes = combat.headBox;
  if (f.stance === 'prone') {
    const p = boxes.prone;
    const facing = f.facing ?? Math.cos(f.aimAngle ?? 0);
    const x = facing >= 0 ? f.x + width + p.overhang - p.width : f.x - p.overhang;
    return { x, y: f.y - p.rise, w: p.width, h: p.height };
  }
  const p = f.stance === 'crouch' ? boxes.crouch : boxes.stand;
  return { x: f.x, y: f.y - p.rise, w: width, h: p.height };
}

// 返回线段首次进入矩形的比例 [0, 1]。边界算命中，平行线避免除零。
export function entry(x, y, dx, dy, r) {
  let lo = 0, hi = 1;
  if (Math.abs(dx) < 1e-9) {
    if (x < r.x || x > r.x + r.w) return Infinity;
  } else {
    const a = (r.x - x) / dx, b = (r.x + r.w - x) / dx;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
    if (lo > hi) return Infinity;
  }
  if (Math.abs(dy) < 1e-9) {
    if (y < r.y || y > r.y + r.h) return Infinity;
  } else {
    const a = (r.y - y) / dy, b = (r.y + r.h - y) / dy;
    lo = Math.max(lo, Math.min(a, b));
    hi = Math.min(hi, Math.max(a, b));
  }
  return lo <= hi ? lo : Infinity;
}

// 近距离贴墙时，限制枪口位置，避免子弹从墙后生成。
export function muzzlePoint(f, length, solids) {
  const dx = Math.cos(f.aimAngle) * length, dy = Math.sin(f.aimAngle) * length;
  let t = 1, wall = null;
  for (const r of solids) {
    const dist = entry(f.cx, f.cy, dx, dy, r);
    if (dist <= t) { t = dist; wall = r; }
  }
  const x = f.cx + dx * t, y = f.cy + dy * t;
  if (!wall) return { x, y };
  // 消除浮点误差，确保下一次检测从墙面开始。
  return {
    x: Math.max(wall.x, Math.min(wall.x + wall.w, x)),
    y: Math.max(wall.y, Math.min(wall.y + wall.h, y))
  };
}

// 先比较实际接触距离。同距离时墙优先于油桶、角色，头身重叠处优先爆头。
export function traceShot(x, y, dx, dy, owner, fighters, solids, barrels = [], hitIds) {
  let stop = null;
  for (const r of solids) {
    if(r.kind==='shield'&&!r.hp)continue;
    const t = entry(x, y, dx, dy, r);
    if (t < (stop?.t ?? Infinity)) stop = r.kind==='shield'?{kind:'wall',t,shield:r}:{ kind: 'wall', t };
  }
  for (let index = 0; index < barrels.length; index++) {
    const br = barrels[index];
    if (!br.alive) continue;
    const t = entry(x, y, dx, dy, br);
    if (t < (stop?.t ?? Infinity)) stop = { kind: 'barrel', t, index };
  }
  const hits = [];
  const fc = GAMEPLAY_CONFIG.fighter;
  for (const f of fighters) {
    if (!f.alive || f.disconnected || f.team === owner.team || f.id === owner.id || hitIds?.has(f.id)) continue;
    const body = { x: f.x, y: f.y, w: f.w ?? fc.width, h: f.h ?? fc.height[f.stance] ?? fc.height.stand };
    const headT = entry(x, y, dx, dy, getHeadBox(f));
    const bodyT = entry(x, y, dx, dy, body);
    const t = Math.min(headT, bodyT);
    if (t < (stop?.t ?? Infinity)) hits.push({ kind: 'fighter', t, target: f, head: headT <= bodyT });
  }
  hits.sort((a, b) => a.t - b.t);
  if (stop) hits.push(stop);
  return hits;
}
