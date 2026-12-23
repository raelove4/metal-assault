import * as THREE from 'three';
import { applyWorldUV } from './stylePipeline.js';

const S = 0.02;
const toX = (px) => px * S;
const toY = (py) => -py * S;

/**
 * 把 map.labels 转成带下划线的工业喷漆墙面贴花
 */
function createStencilDecal(text) {
  const cvs = document.createElement('canvas');
  cvs.width = 512;
  cvs.height = 128;
  const ctx = cvs.getContext('2d');

  ctx.clearRect(0, 0, 512, 128);
  ctx.font = '900 44px "Arial Black", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(241, 245, 249, 0.36)';
  ctx.fillText(text, 256, 54);

  // 红色/战术黄下划线（还原测试版 SECTOR 7 质感）
  ctx.fillStyle = 'rgba(239, 68, 68, 0.55)';
  ctx.fillRect(106, 86, 300, 7);

  const tex = new THREE.CanvasTexture(cvs);
  tex.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.4), mat);
}

/**
 * 自动读取 maps.js 数据，往碰撞体上“贴肉”生成工业细节
 */
export function decorateMap(group, map, style, timeOfDay) {
  const isDay = timeOfDay === 'day';

  // 1. 室外地图远景剪影（群山 / 拱形机库）
  if (map.theme === 'outdoor') {
    const hillColor = isDay ? 0xbcae93 : 0x1e2c44;
    const hillMat = new THREE.MeshBasicMaterial({ color: hillColor, transparent: true, opacity: 0.72 });
    for (let x = 200; x < map.width; x += 620) {
      const w = 10 + (x % 5);
      const h = 5.5 + (x % 3);
      const hill = new THREE.Mesh(new THREE.CircleGeometry(w * 0.5, 16, 0, Math.PI), hillMat);
      hill.position.set(toX(x), toY(map.groundY), -8.5);
      hill.scale.set(1.3, h / (w * 0.5), 1);
      group.add(hill);
    }
  }

  // 2. 房间背景墙垂直承重钢柱 + 金属百叶通风口 (z = -2.65)
  for (const r of (map.rooms || [])) {
    if (r.type === 'sky') continue;

    // 每隔 240px 立一根承重钢柱
    for (let px = r.x + 120; px < r.x + r.w - 60; px += 240) {
      const colGeo = applyWorldUV(new THREE.BoxGeometry(0.42, r.h * S, 0.35), 0.42, r.h * S, 0.35, 1.4);
      const col = style.createMesh(colGeo, 'steel_pillar', isDay ? 0x475569 : 0x2c3748, {
        outline: false, edges: true, texType: 'metal'
      });
      col.position.set(toX(px), toY(r.y + r.h / 2), -2.65);
      group.add(col);
    }

    // 宽房间内自动生成金属百叶通风口
    if (r.w >= 340 && r.h >= 150) {
      for (let vx = r.x + 200; vx < r.x + r.w - 140; vx += 420) {
        const ventFrame = style.createMesh(
          new THREE.BoxGeometry(1.1, 0.85, 0.16),
          'vent_frame', 0x1e293b,
          { outline: false, edges: true, texType: 'metal' }
        );
        ventFrame.position.set(toX(vx), toY(r.y + r.h * 0.45), -2.82);
        group.add(ventFrame);

        for (let i = -2; i <= 2; i++) {
          const slat = new THREE.Mesh(
            new THREE.BoxGeometry(0.92, 0.06, 0.2),
            new THREE.MeshBasicMaterial({ color: 0x0f172a })
          );
          slat.position.set(toX(vx), toY(r.y + r.h * 0.45) + i * 0.13, -2.78);
          group.add(slat);
        }
      }
    }
  }

  // 3. 平台建筑化装饰：下方工字钢横梁 + 棕色/暗灰工业管道 + 顶缘细护栏
  const ladders = map.ladders || [];
  for (const p of (map.platforms || [])) {
    // 跳过边界外墙与顶棚
    if (p.y <= 0 || p.x < 0 || p.x >= map.width || p.y >= map.groundY) continue;

    // 3.1 宽平台底部挂工业管道 + 工字钢托梁
    if (p.type === 'solid' && p.w >= 160 && p.h <= 32) {
      const pipeGeo = new THREE.CylinderGeometry(0.08, 0.08, p.w * S - 0.2, 6);
      pipeGeo.rotateZ(Math.PI / 2);
      const pipe = style.createMesh(pipeGeo, 'ind_pipe', 0x7c4d32, {
        outline: false, edges: false, texType: 'metal'
      });
      pipe.position.set(toX(p.x + p.w / 2), toY(p.y + p.h) - 0.16, -0.75);
      group.add(pipe);

      // 底部黄黑警示饰条（贴在平台前脸下沿）
      const stripGeo = applyWorldUV(new THREE.BoxGeometry(p.w * S, 0.065, 0.04), p.w * S, 0.065, 0.04, 0.4);
      const strip = style.createMesh(stripGeo, 'hazard_strip', 0xffffff, {
        outline: false, edges: false, texType: 'hazard'
      });
      strip.position.set(toX(p.x + p.w / 2), toY(p.y + p.h) + 0.04, 1.12);
      group.add(strip);
    }

    // 3.2 平台顶缘背景侧细金属护栏（z = -0.85，不挡角色）
    if (p.w >= 140 && p.h <= 24) {
      const hasLadderOverlap = ladders.some(l => l.x > p.x && l.x < p.x + p.w && Math.abs(l.y - p.y) < 20);
      if (!hasLadderOverlap) {
        const railY = toY(p.y) + 0.42;
        const topBar = style.createMesh(
          new THREE.BoxGeometry(p.w * S - 0.1, 0.045, 0.045),
          'railing', 0x64748b,
          { outline: false, edges: false, texType: 'metal' }
        );
        topBar.position.set(toX(p.x + p.w / 2), railY, -0.85);
        group.add(topBar);

        const postStep = Math.max(1.6, (p.w * S) / Math.ceil((p.w * S) / 2.2));
        for (let ox = 0.2; ox <= p.w * S - 0.2; ox += postStep) {
          const post = style.createMesh(
            new THREE.BoxGeometry(0.045, 0.42, 0.045),
            'railing', 0x64748b,
            { outline: false, edges: false, texType: 'metal' }
          );
          post.position.set(toX(p.x) + ox, toY(p.y) + 0.21, -0.85);
          group.add(post);
        }
      }
    }
  }

  // 4. 复用 maps.js 的 labels，生成墙面喷漆编号（如 1F 货舱区）
  for (const lb of (map.labels || [])) {
    const decal = createStencilDecal(lb.text);
    decal.position.set(toX(lb.x), toY(lb.y), -2.85);
    group.add(decal);
  }
}