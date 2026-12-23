import * as THREE from 'three';
import { applyWorldUV } from './stylePipeline.js';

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
  ctx.fillStyle = 'rgba(241, 245, 249, 0.42)';
  ctx.fillText(text, 256, 54);
  ctx.fillStyle = 'rgba(239, 68, 68, 0.65)';
  ctx.fillRect(106, 86, 300, 7);

  const tex = new THREE.CanvasTexture(cvs);
  tex.needsUpdate = true;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(5.4, 1.35),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
}

// 发光战术灯箱（夜战时极其提神，增强室内/建筑叙事感）
function createGlowSign(text, bgHex = '#dc2626') {
  const cvs = document.createElement('canvas');
  cvs.width = 128; cvs.height = 48;
  const ctx = cvs.getContext('2d');
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, 128, 48);
  ctx.fillStyle = bgHex;
  ctx.fillRect(4, 4, 120, 40);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 64, 25);
  const tex = new THREE.CanvasTexture(cvs);
  return new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.36),
    new THREE.MeshBasicMaterial({ map: tex })
  );
}

// ===== 叙事小物件工厂（放在平台靠后 z = -0.68，不挡人物但极大提升场景信息量） =====
function addSandbagStack(group, style, x, floorY) {
  const bagGeo = new THREE.BoxGeometry(0.42, 0.16, 0.28);
  const coords = [
    [-0.22, 0.08], [0.22, 0.08],
    [-0.12, 0.24], [0.18, 0.24],
    [0.02, 0.40]
  ];
  for (const [ox, oy] of coords) {
    const m = style.createMesh(bagGeo, 'prop_sandbag', 0xa8997a, { outline: false, edges: true, texType: 'concrete' });
    m.position.set(x + ox, floorY + oy, -0.68);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
}

function addMilitaryCrates(group, style, x, floorY) {
  const c1 = style.createMesh(new THREE.BoxGeometry(0.68, 0.52, 0.56), 'prop_crate_olive', 0x4d5d42, { outline: false, edges: true, texType: 'metal' });
  c1.position.set(x, floorY + 0.26, -0.65);
  c1.castShadow = c1.receiveShadow = true;

  const c2 = style.createMesh(new THREE.BoxGeometry(0.52, 0.42, 0.46), 'prop_crate_tan', 0x8b7355, { outline: false, edges: true, texType: 'generic' });
  c2.position.set(x + 0.45, floorY + 0.21, -0.72);
  c2.castShadow = c2.receiveShadow = true;

  const c3 = style.createMesh(new THREE.BoxGeometry(0.44, 0.32, 0.40), 'prop_crate_olive', 0x4d5d42, { outline: false, edges: true, texType: 'metal' });
  c3.position.set(x + 0.08, floorY + 0.68, -0.65);
  c3.castShadow = c3.receiveShadow = true;

  group.add(c1, c2, c3);
}

function addTacticalConsole(group, style, x, floorY) {
  const base = style.createMesh(new THREE.BoxGeometry(0.92, 0.72, 0.42), 'prop_console', 0x334155, { outline: false, edges: true, texType: 'metal' });
  base.position.set(x, floorY + 0.36, -0.72);
  base.castShadow = base.receiveShadow = true;

  // 自发光雷达/终端屏幕（夜战下非常亮眼）
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.56, 0.26),
    new THREE.MeshBasicMaterial({ color: 0x22c55e })
  );
  screen.position.set(x - 0.1, floorY + 0.52, -0.50);

  const led = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.06, 0.06),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  led.position.set(x + 0.32, floorY + 0.56, -0.50);
  group.add(base, screen, led);
}

export function decorateMap(group, map, style, timeOfDay) {
  const isDay = timeOfDay === 'day';

  // 1. 室外远景剪影（双层群山 + 远景军用机库/塔台）
  if (map.theme === 'outdoor') {
    const farColor = isDay ? 0xc2b294 : 0x0e1829;
    const nearColor = isDay ? 0xa39376 : 0x15233b;
    const farMat = new THREE.MeshBasicMaterial({ color: farColor });
    const nearMat = new THREE.MeshBasicMaterial({ color: nearColor });

    for (let x = 150; x < map.width; x += 560) {
      const hill = new THREE.Mesh(new THREE.CircleGeometry(6.5, 16, 0, Math.PI), farMat);
      hill.position.set(toX(x), toY(map.groundY) - 0.5, -9.5);
      hill.scale.set(1.5, 0.9, 1);
      group.add(hill);

      // 远景拱形机库或瞭望塔剪影
      const hangar = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.6, 0.2), nearMat);
      hangar.position.set(toX(x + 240), toY(map.groundY) + 1.1, -6.5);
      group.add(hangar);
    }
  }

  // 2. 房间背景墙：承重钢柱 + 百叶通风口 + 发光 EXIT/SECTOR 标牌
  for (const r of (map.rooms || [])) {
    if (r.type === 'sky') continue;

    for (let px = r.x + 120; px < r.x + r.w - 60; px += 240) {
      const colGeo = applyWorldUV(new THREE.BoxGeometry(0.42, r.h * S, 0.35), 0.42, r.h * S, 0.35, 1.4);
      const col = style.createMesh(colGeo, 'steel_pillar', isDay ? 0x475569 : 0x222c3c, {
        outline: false, edges: true, texType: 'metal'
      });
      col.position.set(toX(px), toY(r.y + r.h / 2), -2.65);
      col.receiveShadow = true;
      group.add(col);
    }

    if (r.w >= 320 && r.h >= 140) {
      const sign = createGlowSign(r.type === 'blueBase' ? 'BLUE HQ' : (r.type === 'redBase' ? 'RED HQ' : 'EXIT'), r.type === 'blueBase' ? '#2563eb' : '#dc2626');
      sign.position.set(toX(r.x + 90), toY(r.y + 38), -2.82);
      group.add(sign);

      for (let vx = r.x + 220; vx < r.x + r.w - 140; vx += 440) {
        const ventFrame = style.createMesh(
          new THREE.BoxGeometry(1.1, 0.85, 0.16),
          'vent_frame', 0x1e293b,
          { outline: false, edges: true, texType: 'metal' }
        );
        ventFrame.position.set(toX(vx), toY(r.y + r.h * 0.45), -2.82);
        group.add(ventFrame);
      }
    }
  }

  // 3. 平台结构 + 落地战地叙事物件（沙袋 / 军用弹药箱 / 控制台）
  const ladders = map.ladders || [];
  let propSeed = 0;

  for (const p of (map.platforms || [])) {
    if (p.y <= 0 || p.x < 0 || p.x >= map.width) continue;

    // 宽平台表面自动摆放叙事道具（避开梯子口）
    if (p.type === 'solid' && p.w >= 220 && p.h <= 65) {
      const floorY = toY(p.y);
      const step = 340;
      for (let ox = 110; ox < p.w - 110; ox += step) {
        const worldPx = p.x + ox;
        const nearLadder = ladders.some(l => Math.abs(l.x - worldPx) < 75);
        if (nearLadder) continue;

        const kind = propSeed % 3;
        propSeed++;
        if (kind === 0) addMilitaryCrates(group, style, toX(worldPx), floorY);
        else if (kind === 1) addSandbagStack(group, style, toX(worldPx), floorY);
        else addTacticalConsole(group, style, toX(worldPx), floorY);
      }
    }

    if (p.y >= map.groundY) continue;

    // 平台底部管道 + 黄黑警示带
    if (p.type === 'solid' && p.w >= 160 && p.h <= 32) {
      const pipeGeo = new THREE.CylinderGeometry(0.08, 0.08, p.w * S - 0.2, 6);
      pipeGeo.rotateZ(Math.PI / 2);
      const pipe = style.createMesh(pipeGeo, 'ind_pipe', 0x7c4d32, { outline: false, edges: false, texType: 'metal' });
      pipe.position.set(toX(p.x + p.w / 2), toY(p.y + p.h) - 0.16, -0.75);
      group.add(pipe);

      const stripGeo = applyWorldUV(new THREE.BoxGeometry(p.w * S, 0.065, 0.04), p.w * S, 0.065, 0.04, 0.4);
      const strip = style.createMesh(stripGeo, 'hazard_strip', 0xffffff, { outline: false, edges: false, texType: 'hazard' });
      strip.position.set(toX(p.x + p.w / 2), toY(p.y + p.h) + 0.04, 1.12);
      group.add(strip);
    }

    // 平台顶缘护栏
    if (p.w >= 140 && p.h <= 24) {
      const hasLadderOverlap = ladders.some(l => l.x > p.x && l.x < p.x + p.w && Math.abs(l.y - p.y) < 20);
      if (!hasLadderOverlap) {
        const railY = toY(p.y) + 0.42;
        const topBar = style.createMesh(new THREE.BoxGeometry(p.w * S - 0.1, 0.045, 0.045), 'railing', 0x64748b, { outline: false, edges: false, texType: 'metal' });
        topBar.position.set(toX(p.x + p.w / 2), railY, -0.85);
        group.add(topBar);
      }
    }
  }

  // 4. 墙面喷漆区域编号
  for (const lb of (map.labels || [])) {
    const decal = createStencilDecal(lb.text);
    decal.position.set(toX(lb.x), toY(lb.y), -2.85);
    group.add(decal);
  }
}