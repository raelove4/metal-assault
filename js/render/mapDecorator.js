import * as THREE from 'three';
import { applyWorldUV } from './stylePipeline.js';
import { buildPropMesh } from './assets/propLibrary.js';

const S = 0.02;
const toX = (px) => px * S;
const toY = (py) => -py * S;

function createStencilDecal(text) {
  const cvs = document.createElement('canvas');
  cvs.width = 512; cvs.height = 128;
  const ctx = cvs.getContext('2d');
  ctx.clearRect(0, 0, 512, 128);
  ctx.font = '900 42px "Arial Black", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(241, 245, 249, 0.45)';
  ctx.fillText(text, 256, 54);
  ctx.fillStyle = 'rgba(239, 68, 68, 0.68)';
  ctx.fillRect(106, 86, 300, 7);
  const tex = new THREE.CanvasTexture(cvs);
  tex.needsUpdate = true;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 1.3),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
}

// 远景天际线
function buildMapSkyline(group, map, isDay) {
  const baseY = toY(map.groundY);

  if (map.id === 'maginot_m') {
    const mtnMat = new THREE.MeshBasicMaterial({ color: isDay ? 0x64748b : 0x1e293b });
    const snowMat = new THREE.MeshBasicMaterial({ color: isDay ? 0xf1f5f9 : 0x475569 });
    for (let x = 150; x < map.width; x += 420) {
      const h = 7 + (x % 4);
      const peak = new THREE.Mesh(new THREE.ConeGeometry(5.5, h, 3), mtnMat);
      peak.position.set(toX(x), baseY + h * 0.45, -10);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(2.1, h * 0.36, 3), snowMat);
      cap.position.set(toX(x), baseY + h * 0.77, -9.8);
      group.add(peak, cap);
    }
  } else if (map.id === 'memory_forest') {
    const farTree = new THREE.MeshBasicMaterial({ color: isDay ? 0x2d4a36 : 0x0a1c14 });
    const midTree = new THREE.MeshBasicMaterial({ color: isDay ? 0x1e3a28 : 0x0f291e });
    for (let x = 60; x < map.width; x += 140) {
      const h = 4.5 + ((x * 7) % 4);
      const t1 = new THREE.Mesh(new THREE.ConeGeometry(2.2, h, 5), farTree);
      t1.position.set(toX(x), baseY + h * 0.45, -9.5);
      const t2 = new THREE.Mesh(new THREE.ConeGeometry(1.7, h * 0.8, 5), midTree);
      t2.position.set(toX(x + 70), baseY + h * 0.35, -6.5);
      group.add(t1, t2);
    }
  } else if (map.id === 'twin_towers') {
    const towerMat = new THREE.MeshBasicMaterial({ color: isDay ? 0x94a3b8 : 0x0f172a });
    for (let x = 160; x < map.width; x += 320) {
      const h = 5 + ((x * 13) % 7);
      const b = new THREE.Mesh(new THREE.BoxGeometry(2.8, h, 0.2), towerMat);
      b.position.set(toX(x), baseY + h * 0.45, -9.2);
      const ant = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.5, 0.1), towerMat);
      ant.position.set(toX(x), baseY + h * 0.95 + 1.0, -9.2);
      group.add(b, ant);
    }
  } else if (map.theme === 'outdoor') {
    const hillMat = new THREE.MeshBasicMaterial({ color: isDay ? 0xb5a68a : 0x111c2e });
    for (let x = 140; x < map.width; x += 480) {
      const hill = new THREE.Mesh(new THREE.CircleGeometry(6.5, 14, 0, Math.PI), hillMat);
      hill.position.set(toX(x), baseY - 0.6, -9.5);
      hill.scale.set(1.6, 0.85, 1);
      group.add(hill);
    }
  }
}

export function decorateMap(group, map, style, timeOfDay) {
  const isDay = timeOfDay === 'day';

  // 1. 远景天际线
  buildMapSkyline(group, map, isDay);

  // 2. 室内房间背景结构（钢柱 + 伪 AO 阴影条）
  const aoMat = new THREE.MeshBasicMaterial({ color: 0x05070a, transparent: true, opacity: 0.32, depthWrite: false });
  for (const r of (map.rooms || [])) {
    if (r.type === 'sky') continue;
    const topAO = new THREE.Mesh(new THREE.PlaneGeometry(r.w * S, 0.42), aoMat);
    topAO.position.set(toX(r.x + r.w / 2), toY(r.y) - 0.21, -2.92);
    const botAO = new THREE.Mesh(new THREE.PlaneGeometry(r.w * S, 0.42), aoMat);
    botAO.position.set(toX(r.x + r.w / 2), toY(r.y + r.h) + 0.21, -2.92);
    group.add(topAO, botAO);

    for (let px = r.x + 140; px < r.x + r.w - 60; px += 260) {
      const colGeo = applyWorldUV(new THREE.BoxGeometry(0.42, r.h * S, 0.35), 0.42, r.h * S, 0.35, 1.4);
      const col = style.createMesh(colGeo, 'steel_pillar', isDay ? 0x475569 : 0x222c3c, { outline: false, edges: true, texType: 'metal' });
      col.position.set(toX(px), toY(r.y + r.h / 2), -2.65);
      group.add(col);
    }
  }

  // 3. 严格按 map.props 数据渲染（与地图编辑器 100% 同步，不再隐式生成）
  for (const pr of (map.props || [])) {
    const mesh = buildPropMesh(style, pr.type);
    mesh.position.set(toX(pr.x), toY(pr.y), pr.z ?? -0.72);
    group.add(mesh);
  }

  // 4. 平台边缘警示带
  if (map.id !== 'memory_forest' && map.id !== 'maginot_m') {
    for (const p of (map.platforms || [])) {
      if (p.y <= 0 || p.y >= map.groundY || p.x < 0 || p.x >= map.width) continue;
      if (p.type === 'solid' && p.w >= 160 && p.h <= 32) {
        const stripGeo = applyWorldUV(new THREE.BoxGeometry(p.w * S, 0.065, 0.04), p.w * S, 0.065, 0.04, 0.4);
        const strip = style.createMesh(stripGeo, 'hazard_strip', 0xffffff, { outline: false, edges: false, texType: 'hazard' });
        strip.position.set(toX(p.x + p.w / 2), toY(p.y + p.h) + 0.04, 1.12);
        group.add(strip);
      }
    }
  }

  // 5. 区域喷漆文字
  for (const lb of (map.labels || [])) {
    const decal = createStencilDecal(lb.text);
    decal.position.set(toX(lb.x), toY(lb.y), -2.85);
    group.add(decal);
  }
}