import * as THREE from 'three';
import { applyWorldUV } from '../stylePipeline.js';

export const PROP_CATALOG = {
  // === 交互油桶 ===
  barrel_explosive: { category: 'barrel', name: '红色易爆油桶', defaultW: 24, defaultH: 44 },
  barrel_toxic:     { category: 'barrel', name: '绿色生化桶',   defaultW: 24, defaultH: 44 },
  barrel_oil:       { category: 'barrel', name: '蓝锈机油桶',   defaultW: 24, defaultH: 44 },
  supply_med:       { category: 'supply', name: '战地医疗补给箱', defaultW: 36, defaultH: 34 },

  // === 军事场景叙事道具（无碰撞，背景层） ===
  prop_mil_truck:   { category: 'prop', name: '军用战术卡车',   defaultW: 150, defaultH: 76 },
  prop_blast_door:  { category: 'prop', name: '重型铆钉防爆门', defaultW: 85,  defaultH: 115 },
  prop_sandbag:     { category: 'prop', name: '沙袋掩体堆',     defaultW: 54,  defaultH: 26 },
  prop_crate_mil:   { category: 'prop', name: '军用弹药箱组',   defaultW: 56,  defaultH: 34 },
  prop_console:     { category: 'prop', name: '战术雷达终端',   defaultW: 46,  defaultH: 36 },
  prop_container:   { category: 'prop', name: '港口集装箱',     defaultW: 160, defaultH: 85 },
  prop_pine_tree:   { category: 'prop', name: '林地松树',       defaultW: 70,  defaultH: 140 },
  prop_snow_pine:   { category: 'prop', name: '积雪冷杉',       defaultW: 70,  defaultH: 140 },
  prop_rock:        { category: 'prop', name: '野外岩石',       defaultW: 50,  defaultH: 30 },
  prop_barbed:      { category: 'prop', name: '蛇腹铁丝网',     defaultW: 90,  defaultH: 32 },

  // === 独立点光源 Item（夜晚照明核心） ===
  light_lamp_warm:  { category: 'light', name: '暖黄工矿吊灯', color: 0xfbbf24, intensity: 4.5, distance: 12 },
  light_lamp_cold:  { category: 'light', name: '冷白战术探照灯', color: 0xbae6fd, intensity: 4.2, distance: 13 },
  light_beacon_red: { category: 'light', name: '红色应急警示灯', color: 0xef4444, intensity: 3.8, distance: 9 },
  light_moon_fill:  { category: 'light', name: '微弱月光补光',   color: 0x60a5fa, intensity: 2.6, distance: 18 }
};

export function buildBarrelMesh(style, w, h, variant = 'barrel_explosive') {
  const group = new THREE.Group();
  const r = w / 2;
  const colors = {
    barrel_explosive: { body: 0xc82323, band: 0xfacc15, rim: 0x7f1d1d },
    barrel_toxic:     { body: 0x15803d, band: 0xa3e635, rim: 0x14532d },
    barrel_oil:       { body: 0x1d4ed8, band: 0x94a3b8, rim: 0x1e3a8a }
  };
  const pal = colors[variant] || colors.barrel_explosive;

  const body = style.createMesh(new THREE.CylinderGeometry(r * 0.96, r * 0.96, h * 0.94, 14), `${variant}_body`, pal.body, { outline: true, edges: false, texType: 'metal' });
  body.castShadow = body.receiveShadow = true;
  group.add(body);

  [-h * 0.46, h * 0.46].forEach(y => {
    const rim = style.createMesh(new THREE.CylinderGeometry(r * 1.04, r * 1.04, h * 0.07, 14), `${variant}_rim`, pal.rim, { outline: false, edges: false, texType: 'metal' });
    rim.position.y = y;
    group.add(rim);
  });
  [-h * 0.16, h * 0.16].forEach(y => {
    const rib = style.createMesh(new THREE.CylinderGeometry(r * 1.06, r * 1.06, h * 0.045, 14), `${variant}_rib`, pal.rim, { outline: false, edges: false, texType: 'metal' });
    rib.position.y = y;
    group.add(rib);
  });
  group.add(style.createMesh(new THREE.CylinderGeometry(r * 0.985, r * 0.985, h * 0.24, 14), `${variant}_band`, pal.band, { outline: false, edges: false, texType: 'generic' }));

  const cap1 = style.createMesh(new THREE.CylinderGeometry(r * 0.18, r * 0.18, h * 0.05, 8), 'barrel_cap', 0x1e293b, { outline: false, edges: false });
  cap1.position.set(r * 0.35, h * 0.49, 0.04);
  group.add(cap1);
  return group;
}

export function buildSupplyMesh(style, w, h) {
  const group = new THREE.Group();
  const box = style.createMesh(new THREE.BoxGeometry(w, h, 0.72), 'supply_box', 0x15803d, { outline: true, edges: true, texType: 'metal' });
  box.castShadow = box.receiveShadow = true;
  group.add(box);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, h * 0.62, 0.76), new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(w * 0.14, h * 0.44, 0.78), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, h * 0.14, 0.78), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  const handle = style.createMesh(new THREE.BoxGeometry(w * 0.35, 0.08, 0.12), 'gun_barrel', 0x1e293b, { outline: false, edges: false });
  handle.position.y = h * 0.54;
  group.add(plate, crossV, crossH, handle);
  return group;
}

export function buildLightItem(type, isNight, enablePointLight) {
  const meta = PROP_CATALOG[type] || PROP_CATALOG.light_lamp_warm;
  const g = new THREE.Group();

  // 实体灯具外观（非纯月光补光时绘制灯罩和发光灯管）
  if (type !== 'light_moon_fill') {
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.36), new THREE.MeshBasicMaterial({ color: 0x111827 }));
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.22), new THREE.MeshBasicMaterial({ color: meta.color }));
    bulb.position.y = -0.09;
    g.add(hood, bulb);

    // 柔和光晕片
    const halo = new THREE.Mesh(
      new THREE.CircleGeometry(0.55, 12),
      new THREE.MeshBasicMaterial({ color: meta.color, transparent: true, opacity: isNight ? 0.22 : 0.07, depthWrite: false })
    );
    halo.position.set(0, -0.1, 0.15);
    g.add(halo);
  }

  // 真实点光源（夜晚全功率，白天微弱补光，受 F9 点光源总开关控制）
  if (enablePointLight) {
    const intensity = isNight ? meta.intensity : meta.intensity * 0.25;
    const pl = new THREE.PointLight(meta.color, intensity, meta.distance, 1.45);
    pl.position.set(0, -0.25, 1.25);
    g.add(pl);
  }
  return g;
}

export function buildPropMesh(style, type) {
  const g = new THREE.Group();

  if (type === 'prop_mil_truck') {
    // 复刻截图风格：军绿战术卡车（车厢 + 驾驶室 + 挡风窗 + 双粗黑轮）
    const bed = style.createMesh(new THREE.BoxGeometry(1.85, 0.95, 1.0), 'truck_olive', 0x4f5d43, { outline: true, edges: true, texType: 'metal' });
    bed.position.set(-0.55, 0.88, -0.35);
    const cab = style.createMesh(new THREE.BoxGeometry(0.95, 0.85, 0.96), 'truck_olive', 0x4f5d43, { outline: true, edges: true, texType: 'metal' });
    cab.position.set(0.88, 0.82, -0.35);
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.34, 1.0), new THREE.MeshBasicMaterial({ color: 0x1e293b }));
    win.position.set(1.02, 0.95, -0.35);
    const bumper = style.createMesh(new THREE.BoxGeometry(2.95, 0.18, 1.02), 'truck_dark', 0x1f242b, { outline: false, edges: true });
    bumper.position.set(0.05, 0.38, -0.35);
    const wheelGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.32, 10).rotateX(Math.PI / 2);
    [-0.95, 0.92].forEach(wx => {
      const w = style.createMesh(wheelGeo, 'wheel_rubber', 0x181b20, { outline: true, edges: false });
      w.position.set(wx, 0.36, -0.35);
      g.add(w);
    });
    g.add(bed, cab, win, bumper);
  } else if (type === 'prop_blast_door') {
    // 复刻截图风格：深黑铆钉防爆门 + 顶部黄黑斜纹警示条
    const frame = style.createMesh(new THREE.BoxGeometry(1.75, 2.35, 0.14), 'blast_frame', 0x181d26, { outline: false, edges: true, texType: 'metal' });
    frame.position.set(0, 1.175, -1.9);
    const door = style.createMesh(applyWorldUV(new THREE.BoxGeometry(1.52, 2.15, 0.16), 1.52, 2.15, 0.16, 1.1), 'blast_door', 0x262d38, { outline: false, edges: true, texType: 'metal' });
    door.position.set(0, 1.12, -1.86);
    const lintel = style.createMesh(applyWorldUV(new THREE.BoxGeometry(1.56, 0.18, 0.18), 1.56, 0.18, 0.18, 0.35), 'hazard_strip', 0xffffff, { outline: false, edges: false, texType: 'hazard' });
    lintel.position.set(0, 2.12, -1.84);
    g.add(frame, door, lintel);
  } else if (type === 'prop_sandbag') {
    const bagGeo = new THREE.BoxGeometry(0.44, 0.17, 0.30);
    [[-0.24, 0.085], [0.24, 0.085], [-0.14, 0.25], [0.20, 0.25], [0.02, 0.41]].forEach(([ox, oy]) => {
      const m = style.createMesh(bagGeo, 'prop_sandbag', 0xb6a88c, { outline: true, edges: true, texType: 'concrete' });
      m.position.set(ox, oy, 0);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    });
  } else if (type === 'prop_crate_mil') {
    const c1 = style.createMesh(new THREE.BoxGeometry(0.72, 0.56, 0.58), 'prop_crate_olive', 0x556648, { outline: true, edges: true, texType: 'metal' });
    c1.position.set(0, 0.28, 0);
    c1.castShadow = c1.receiveShadow = true;
    const c2 = style.createMesh(new THREE.BoxGeometry(0.52, 0.42, 0.46), 'prop_crate_tan', 0x8f7758, { outline: true, edges: true, texType: 'generic' });
    c2.position.set(0.46, 0.21, -0.06);
    c2.castShadow = c2.receiveShadow = true;
    g.add(c1, c2);
  } else if (type === 'prop_console') {
    const base = style.createMesh(new THREE.BoxGeometry(0.92, 0.72, 0.42), 'prop_console', 0x334155, { outline: true, edges: true, texType: 'metal' });
    base.position.set(0, 0.36, 0);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.26), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
    screen.position.set(-0.1, 0.52, 0.22);
    g.add(base, screen);
  } else if (type === 'prop_container') {
    const body = style.createMesh(applyWorldUV(new THREE.BoxGeometry(3.2, 1.7, 1.2), 3.2, 1.7, 1.2, 1.2), 'container_blue', 0x25497d, { outline: true, edges: true, texType: 'metal' });
    body.position.set(0, 0.85, -1.1);
    g.add(body);
  } else if (type === 'prop_pine_tree' || type === 'prop_snow_pine') {
    const isSnow = type === 'prop_snow_pine';
    const trunk = style.createMesh(new THREE.CylinderGeometry(0.12, 0.16, 0.9, 6), 'tree_trunk', 0x4a3525, { outline: false, edges: false });
    trunk.position.y = 0.45;
    g.add(trunk);
    const leafColor = isSnow ? 0x2f4f4f : 0x2d5a27;
    [{ y: 1.25, r: 0.95, h: 1.1 }, { y: 1.95, r: 0.72, h: 0.95 }, { y: 2.55, r: 0.46, h: 0.75 }].forEach(tier => {
      const cone = style.createMesh(new THREE.ConeGeometry(tier.r, tier.h, 7), isSnow ? 'snow_leaf' : 'pine_leaf', leafColor, { outline: true, edges: true });
      cone.position.y = tier.y;
      g.add(cone);
      if (isSnow) {
        const snowCap = new THREE.Mesh(new THREE.ConeGeometry(tier.r * 0.65, tier.h * 0.42, 7), new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }));
        snowCap.position.y = tier.y + tier.h * 0.3;
        g.add(snowCap);
      }
    });
  } else if (type === 'prop_rock') {
    const rock = style.createMesh(new THREE.DodecahedronGeometry(0.45, 0), 'prop_rock', 0x64748b, { outline: true, edges: true, texType: 'concrete' });
    rock.scale.set(1.3, 0.75, 0.9);
    rock.position.y = 0.25;
    g.add(rock);
  } else if (type === 'prop_barbed') {
    const mat = new THREE.MeshBasicMaterial({ color: 0x334155 });
    const ringGeo = new THREE.TorusGeometry(0.22, 0.025, 4, 10);
    for (let ox = -0.8; ox <= 0.8; ox += 0.32) {
      const r = new THREE.Mesh(ringGeo, mat);
      r.position.set(ox, 0.24, 0);
      g.add(r);
    }
  }
  return g;
}