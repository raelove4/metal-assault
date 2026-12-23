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
  return new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.36), new THREE.MeshBasicMaterial({ map: tex }));
}

// 大型背景铆钉防爆铁门（还原图3中极具叙事感的墙面重型门）
function addBlastDoorDecal(group, style, x, floorY) {
  const frame = style.createMesh(new THREE.BoxGeometry(1.75, 2.35, 0.14), 'blast_frame', 0x1e2530, { outline: false, edges: true, texType: 'metal' });
  frame.position.set(x, floorY + 1.175, -2.86);

  const door = style.createMesh(applyWorldUV(new THREE.BoxGeometry(1.52, 2.15, 0.16), 1.52, 2.15, 0.16, 1.1), 'blast_door', 0x3b4654, { outline: false, edges: true, texType: 'metal' });
  door.position.set(x, floorY + 1.12, -2.82);

  // 门楣黄黑警示条
  const lintel = style.createMesh(applyWorldUV(new THREE.BoxGeometry(1.56, 0.18, 0.18), 1.56, 0.18, 0.18, 0.35), 'hazard_strip', 0xffffff, { outline: false, edges: false, texType: 'hazard' });
  lintel.position.set(x, floorY + 2.12, -2.80);

  group.add(frame, door, lintel);
}

// 连续铁丝网围栏（消除室外平台与天空之间的空旷感）
function addBarbedFence(group, xStart, width, floorY, zPos, isDay) {
  const mat = new THREE.MeshBasicMaterial({ color: isDay ? 0x333842 : 0x1c2536 });
  const step = 1.4;
  for (let ox = 0; ox <= width; ox += step) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.15, 0.05), mat);
    post.position.set(xStart + ox, floorY + 0.575, zPos);
    group.add(post);
  }
  // 横向铁丝 + 顶部蛇腹形铁丝网环
  [0.35, 0.72, 1.05].forEach(h => {
    const wire = new THREE.Mesh(new THREE.BoxGeometry(width, 0.025, 0.025), mat);
    wire.position.set(xStart + width / 2, floorY + h, zPos);
    group.add(wire);
  });
  const ringGeo = new THREE.TorusGeometry(0.18, 0.022, 4, 10);
  for (let ox = 0.2; ox < width - 0.2; ox += 0.38) {
    const ring = new THREE.Mesh(ringGeo, mat);
    ring.position.set(xStart + ox, floorY + 1.18, zPos);
    group.add(ring);
  }
}

// 室外中远景：拱形机库 + 雷达瞭望塔 + 塔吊 + 下垂电缆
function addOutdoorSkyline(group, map, isDay) {
  const farColor  = isDay ? 0xc2b294 : 0x0d1626;
  const midColor  = isDay ? 0xa3957c : 0x142035;
  const darkColor = isDay ? 0x7c7262 : 0x1a2840;

  const farMat  = new THREE.MeshBasicMaterial({ color: farColor });
  const midMat  = new THREE.MeshBasicMaterial({ color: midColor });
  const darkMat = new THREE.MeshBasicMaterial({ color: darkColor });

  const baseY = toY(map.groundY);

  // 1. 远景连绵山脊
  for (let x = 120; x < map.width; x += 480) {
    const hill = new THREE.Mesh(new THREE.CircleGeometry(7.2, 14, 0, Math.PI), farMat);
    hill.position.set(toX(x), baseY - 0.8, -10.0);
    hill.scale.set(1.6, 0.85, 1);
    group.add(hill);
  }

  // 2. 中远景军事建筑群（拱形机库 + 雷达塔台 + 工业烟囱/电线杆）
  let idx = 0;
  for (let x = 260; x < map.width - 150; x += 520) {
    const wx = toX(x);
    if (idx % 2 === 0) {
      // 拱形机库
      const body = new THREE.Mesh(new THREE.BoxGeometry(6.4, 2.4, 0.2), midMat);
      body.position.set(wx, baseY + 1.2, -7.2);
      const arch = new THREE.Mesh(new THREE.CircleGeometry(3.2, 16, 0, Math.PI), midMat);
      arch.position.set(wx, baseY + 2.4, -7.2);
      arch.scale.set(1, 0.55, 1);
      const door = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.8, 0.22), darkMat);
      door.position.set(wx, baseY + 0.9, -7.1);
      group.add(body, arch, door);
    } else {
      // 雷达瞭望塔台
      const legL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 5.2, 0.18), darkMat);
      legL.position.set(wx - 0.8, baseY + 2.6, -6.8);
      legL.rotation.z = -0.06;
      const legR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 5.2, 0.18), darkMat);
      legR.position.set(wx + 0.8, baseY + 2.6, -6.8);
      legR.rotation.z = 0.06;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, 0.2), midMat);
      cabin.position.set(wx, baseY + 5.2, -6.8);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.22, 0.2), darkMat);
      roof.position.set(wx, baseY + 5.9, -6.8);
      const dish = new THREE.Mesh(new THREE.CircleGeometry(0.65, 10, 0.4, Math.PI), darkMat);
      dish.position.set(wx + 0.5, baseY + 6.5, -6.8);
      group.add(legL, legR, cabin, roof, dish);
    }
    idx++;
  }

  // 3. 中景连续铁丝网围栏 + 电线杆与下垂电缆 (z = -4.2)
  addBarbedFence(group, toX(60), toX(map.width - 120), baseY, -4.2, isDay);

  const wireMat = new THREE.LineBasicMaterial({ color: darkColor, transparent: true, opacity: 0.75 });
  for (let x = 180; x < map.width - 200; x += 600) {
    const p1 = new THREE.Vector3(toX(x), baseY + 5.8, -4.5);
    const p2 = new THREE.Vector3(toX(x + 600), baseY + 5.8, -4.5);
    const mid = new THREE.Vector3(toX(x + 300), baseY + 4.9, -4.5);
    const curve = new THREE.QuadraticBezierCurve3(p1, mid, p2);
    const wire = new THREE.Line(new THREE.BufferGeometry().setFromPoints(curve.getPoints(12)), wireMat);

    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.12, 6.2, 0.12), darkMat);
    pole.position.set(toX(x), baseY + 3.1, -4.5);
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.1, 0.1), darkMat);
    cross.position.set(toX(x), baseY + 5.8, -4.5);
    group.add(wire, pole, cross);
  }
}

function addSandbagStack(group, style, x, floorY) {
  const bagGeo = new THREE.BoxGeometry(0.42, 0.16, 0.28);
  const coords = [[-0.22, 0.08], [0.22, 0.08], [-0.12, 0.24], [0.18, 0.24], [0.02, 0.40]];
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
  group.add(c1, c2);
}

function addTacticalConsole(group, style, x, floorY) {
  const base = style.createMesh(new THREE.BoxGeometry(0.92, 0.72, 0.42), 'prop_console', 0x334155, { outline: false, edges: true, texType: 'metal' });
  base.position.set(x, floorY + 0.36, -0.72);
  base.castShadow = base.receiveShadow = true;

  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.26), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
  screen.position.set(x - 0.1, floorY + 0.52, -0.50);
  group.add(base, screen);
}

export function decorateMap(group, map, style, timeOfDay) {
  const isDay = timeOfDay === 'day';

  // 1. 室外天际线（机库、塔台、铁丝网、电缆）
  if (map.theme === 'outdoor') {
    addOutdoorSkyline(group, map, isDay);
  }

  // 2. 房间背景墙：钢柱 + 墙角伪 AO 阴影条 + 大型铆钉防爆门 + 百叶窗 + 发光标牌
  const aoMat = new THREE.MeshBasicMaterial({ color: 0x05070a, transparent: true, opacity: 0.32, depthWrite: false });
  for (const r of (map.rooms || [])) {
    if (r.type === 'sky') continue;

    // 墙体顶部与底部伪 AO 阴影条（让墙面和天花板/地板产生厚重接缝感）
    const topAO = new THREE.Mesh(new THREE.PlaneGeometry(r.w * S, 0.45), aoMat);
    topAO.position.set(toX(r.x + r.w / 2), toY(r.y) - 0.225, -2.92);
    const botAO = new THREE.Mesh(new THREE.PlaneGeometry(r.w * S, 0.45), aoMat);
    botAO.position.set(toX(r.x + r.w / 2), toY(r.y + r.h) + 0.225, -2.92);
    group.add(topAO, botAO);

    // 垂直承重钢柱 + 顶部斜撑桁架
    for (let px = r.x + 120; px < r.x + r.w - 60; px += 220) {
      const colGeo = applyWorldUV(new THREE.BoxGeometry(0.42, r.h * S, 0.35), 0.42, r.h * S, 0.35, 1.4);
      const col = style.createMesh(colGeo, 'steel_pillar', isDay ? 0x475569 : 0x222c3c, { outline: false, edges: true, texType: 'metal' });
      col.position.set(toX(px), toY(r.y + r.h / 2), -2.65);
      col.receiveShadow = true;
      group.add(col);
    }

    if (r.w >= 320 && r.h >= 140) {
      const sign = createGlowSign(
        r.type === 'blueBase' ? 'BLUE HQ' : (r.type === 'redBase' ? 'RED HQ' : 'EXIT'),
        r.type === 'blueBase' ? '#2563eb' : '#dc2626'
      );
      sign.position.set(toX(r.x + 95), toY(r.y + 38), -2.80);
      group.add(sign);

      // 宽房间内自动嵌一扇大型铆钉防爆铁门（极具工业叙事感）
      addBlastDoorDecal(group, style, toX(r.x + r.w * 0.28), toY(r.y + r.h));

      for (let vx = r.x + 240; vx < r.x + r.w - 140; vx += 420) {
        const ventFrame = style.createMesh(new THREE.BoxGeometry(1.1, 0.85, 0.16), 'vent_frame', 0x1e293b, { outline: false, edges: true, texType: 'metal' });
        ventFrame.position.set(toX(vx), toY(r.y + r.h * 0.42), -2.82);
        group.add(ventFrame);
      }
    }
  }

  // 3. 平台结构 + 粗细双管道 + 护栏 + 落地叙事物件
  const ladders = map.ladders || [];
  let propSeed = 0;

  for (const p of (map.platforms || [])) {
    if (p.y <= 0 || p.x < 0 || p.x >= map.width) continue;

    if (p.type === 'solid' && p.w >= 240 && p.h <= 65) {
      const floorY = toY(p.y);
      for (let ox = 120; ox < p.w - 120; ox += 380) {
        const worldPx = p.x + ox;
        if (ladders.some(l => Math.abs(l.x - worldPx) < 75)) continue;
        const kind = propSeed % 3;
        propSeed++;
        if (kind === 0) addMilitaryCrates(group, style, toX(worldPx), floorY);
        else if (kind === 1) addSandbagStack(group, style, toX(worldPx), floorY);
        else addTacticalConsole(group, style, toX(worldPx), floorY);
      }
    }

    if (p.y >= map.groundY) continue;

    if (p.type === 'solid' && p.w >= 160 && p.h <= 32) {
      // 双工业管道（粗棕管 + 细灰管）
      const pipe1 = style.createMesh(new THREE.CylinderGeometry(0.09, 0.09, p.w * S - 0.2, 6).rotateZ(Math.PI / 2), 'ind_pipe', 0x7c4d32, { outline: false, edges: false, texType: 'metal' });
      pipe1.position.set(toX(p.x + p.w / 2), toY(p.y + p.h) - 0.16, -0.72);
      const pipe2 = style.createMesh(new THREE.CylinderGeometry(0.05, 0.05, p.w * S - 0.2, 6).rotateZ(Math.PI / 2), 'ind_pipe2', 0x475569, { outline: false, edges: false, texType: 'metal' });
      pipe2.position.set(toX(p.x + p.w / 2), toY(p.y + p.h) - 0.34, -0.82);
      group.add(pipe1, pipe2);

      const stripGeo = applyWorldUV(new THREE.BoxGeometry(p.w * S, 0.065, 0.04), p.w * S, 0.065, 0.04, 0.4);
      const strip = style.createMesh(stripGeo, 'hazard_strip', 0xffffff, { outline: false, edges: false, texType: 'hazard' });
      strip.position.set(toX(p.x + p.w / 2), toY(p.y + p.h) + 0.04, 1.12);
      group.add(strip);
    }

    if (p.w >= 140 && p.h <= 24) {
      const hasLadderOverlap = ladders.some(l => l.x > p.x && l.x < p.x + p.w && Math.abs(l.y - p.y) < 20);
      if (!hasLadderOverlap) {
        const topBar = style.createMesh(new THREE.BoxGeometry(p.w * S - 0.1, 0.045, 0.045), 'railing', 0x64748b, { outline: false, edges: false, texType: 'metal' });
        topBar.position.set(toX(p.x + p.w / 2), toY(p.y) + 0.44, -0.85);
        group.add(topBar);
      }
    }
  }

  for (const lb of (map.labels || [])) {
    const decal = createStencilDecal(lb.text);
    decal.position.set(toX(lb.x), toY(lb.y), -2.85);
    group.add(decal);
  }
}