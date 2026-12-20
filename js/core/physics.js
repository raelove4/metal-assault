import { getMapData } from '../config/maps.js';
import { state } from '../state.js';

export function rectOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

export function getActiveSolidRects() {
  const map = getMapData(state.currentMapId);
  const rects = [];
  for (const p of map.platforms) {
    if (p.type === 'solid') rects.push(p);
  }
  for (const d of state.doors) {
    const closedH = d.h * (1 - d.openAmount);
    if (closedH > 8) rects.push({ x: d.x, y: d.y, w: d.w, h: closedH, isDoor: true });
  }
  return rects;
}

export function raycastSolid(x0, y0, angle, maxDist) {
  const dx = Math.cos(angle), dy = Math.sin(angle);
  let minT = maxDist;
  for (const p of getActiveSolidRects()) {
    let tmin = 0, tmax = minT;
    if (Math.abs(dx) < 1e-6) { if (x0 < p.x || x0 > p.x + p.w) continue; }
    else {
      let tx1 = (p.x - x0) / dx, tx2 = (p.x + p.w - x0) / dx;
      if (tx1 > tx2) [tx1, tx2] = [tx2, tx1];
      tmin = Math.max(tmin, tx1); tmax = Math.min(tmax, tx2);
    }
    if (Math.abs(dy) < 1e-6) { if (y0 < p.y || y0 > p.y + p.h) continue; }
    else {
      let ty1 = (p.y - y0) / dy, ty2 = (p.y + p.h - y0) / dy;
      if (ty1 > ty2) [ty1, ty2] = [ty2, ty1];
      tmin = Math.max(tmin, ty1); tmax = Math.min(tmax, ty2);
    }
    if (tmax >= tmin && tmin > 0 && tmin < minT) minT = tmin;
  }
  return { x: x0 + dx * minT, y: y0 + dy * minT };
}

// export function emitSound(x, y, maxRadius, color, ownerTeam) {
//   if (!state.player) return;
//   if (ownerTeam && ownerTeam === state.player.team) return;
//   if (Math.hypot(x - state.player.cx, y - state.player.cy) > maxRadius * 5.5) return;
//   state.soundWaves.push({ x, y, r: 6, maxR: maxRadius, color, alpha: 0.9 });
//}