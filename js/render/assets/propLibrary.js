import * as THREE from 'three';
import { VISUAL_CONFIG } from '../../config/visualConfig.js';
import { applyWorldUV } from '../stylePipeline.js';

export const PROP_CATALOG = {
  // === 交互油桶 ===
  barrel_explosive:  { category: 'barrel',  name: '红色易爆油桶',   defaultW: 24,  defaultH: 44 },
  barrel_toxic:      { category: 'barrel',  name: '绿色生化桶',     defaultW: 24,  defaultH: 44 },
  barrel_oil:        { category: 'barrel',  name: '蓝锈机油桶',     defaultW: 24,  defaultH: 44 },
  supply_med:        { category: 'supply',  name: '战地医疗补给箱', defaultW: 36,  defaultH: 34 },

  // === 军事场景叙事与建筑装饰（背景层，无碰撞） ===
  prop_mil_truck:    { category: 'prop',    name: '军用战术卡车',   defaultW: 150, defaultH: 76 },
  prop_blast_door:   { category: 'prop',    name: '重型铆钉防爆门', defaultW: 85,  defaultH: 115 },
  prop_steel_pillar: { category: 'prop',    name: '垂直承重钢柱',   defaultW: 22,  defaultH: 180 },
  prop_hazard_strip: { category: 'prop',    name: '黄黑警示饰条',   defaultW: 160, defaultH: 6 },
  prop_sandbag:      { category: 'prop',    name: '沙袋掩体堆',     defaultW: 54,  defaultH: 26 },
  prop_crate_mil:    { category: 'prop',    name: '军用弹药箱组',   defaultW: 56,  defaultH: 34 },
  prop_console:      { category: 'prop',    name: '战术雷达终端',   defaultW: 46,  defaultH: 36 },
  prop_container:    { category: 'prop',    name: '港口集装箱',     defaultW: 160, defaultH: 85 },
  prop_pine_tree:    { category: 'prop',    name: '林地松树',       defaultW: 70,  defaultH: 140 },
  prop_snow_pine:    { category: 'prop',    name: '积雪冷杉',       defaultW: 70,  defaultH: 140 },
  prop_rock:         { category: 'prop',    name: '野外岩石',       defaultW: 50,  defaultH: 30 },
  prop_barbed:       { category: 'prop',    name: '蛇腹铁丝网',     defaultW: 90,  defaultH: 32 },

  // === 独立点光源 Item ===
  light_lamp_warm:   { category: 'light',   name: '暖黄工矿吊灯',   color: 0xfbbf24, intensity: 4.5, distance: 12 },
  light_lamp_cold:   { category: 'light',   name: '冷白战术探照灯', color: 0xbae6fd, intensity: 4.2, distance: 13 },
  light_beacon_red:  { category: 'light',   name: '红色应急警示灯', color: 0xef4444, intensity: 3.8, distance: 9 },
  light_moon_fill:   { category: 'light',   name: '微弱月光补光',   color: 0x60a5fa, intensity: 2.6, distance: 18 },

  // === 远景天际线 Item（z = -9.5） ===
  sky_snow_peak:     { category: 'skyline', name: '雪山冰峰',       color: '#cbd5e1' },
  sky_forest_tree:   { category: 'skyline', name: '远景密林剪影',   color: '#22c55e' },
  sky_city_tower:    { category: 'skyline', name: '都市高楼天线',   color: '#64748b' },
  sky_hill:          { category: 'skyline', name: '战壕丘陵',       color: '#d6c7a1' },
  sky_hangar:        { category: 'skyline', name: '远景拱形机库',   color: '#94a3b8' }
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

export function buildLightItem(type, isNight, enablePointLight, scale = 1) {
  const meta = PROP_CATALOG[type] || PROP_CATALOG.light_lamp_warm;
  const g = new THREE.Group();

  if (type !== 'light_moon_fill') {
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.36), new THREE.MeshBasicMaterial({ color: 0x111827 }));
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.22), new THREE.MeshBasicMaterial({ color: meta.color }));
    bulb.position.y = -0.09;
    g.add(hood, bulb);

    const halo = new THREE.Mesh(
      new THREE.CircleGeometry(0.55, 12),
      new THREE.MeshBasicMaterial({ color: meta.color, transparent: true, opacity: isNight ? 0.22 : 0.07, depthWrite: false })
    );
    halo.position.set(0, -0.1, 0.15);
    g.add(halo);
  }

  if (enablePointLight) {
    const intensity = meta.intensity * (isNight ? 1 : VISUAL_CONFIG.lighting.localLightDayMultiplier) * scale;
    const pl = new THREE.PointLight(meta.color, intensity, meta.distance, VISUAL_CONFIG.lighting.localLightDecay);
    pl.position.set(0, -0.25, 1.25);
    g.add(pl);
  }
  return g;
}

export function buildSkylineMesh(type, isDay, scale = 1) {
  const g = new THREE.Group();
  if (type === 'sky_snow_peak') {
    const h = 7.5 * scale;
    const peak = new THREE.Mesh(new THREE.ConeGeometry(5.5 * scale, h, 3), new THREE.MeshBasicMaterial({ color: isDay ? 0x64748b : 0x1e293b }));
    peak.position.y = h * 0.45;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(2.1 * scale, h * 0.36, 3), new THREE.MeshBasicMaterial({ color: isDay ? 0xf1f5f9 : 0x475569 }));
    cap.position.set(0, h * 0.77, 0.2);
    g.add(peak, cap);
  } else if (type === 'sky_forest_tree') {
    const h = 5.2 * scale;
    const t = new THREE.Mesh(new THREE.ConeGeometry(2.2 * scale, h, 5), new THREE.MeshBasicMaterial({ color: isDay ? 0x264632 : 0x0b1f16 }));
    t.position.y = h * 0.45;
    g.add(t);
  } else if (type === 'sky_city_tower') {
    const h = 6.5 * scale;
    const mat = new THREE.MeshBasicMaterial({ color: isDay ? 0x94a3b8 : 0x0f172a });
    const b = new THREE.Mesh(new THREE.BoxGeometry(2.8 * scale, h, 0.2), mat);
    b.position.y = h * 0.45;
    const ant = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.5, 0.1), mat);
    ant.position.y = h * 0.95 + 1.0;
    g.add(b, ant);
  } else if (type === 'sky_hangar') {
    const mat = new THREE.MeshBasicMaterial({ color: isDay ? 0xa3957c : 0x142035 });
    const dark = new THREE.MeshBasicMaterial({ color: isDay ? 0x7c7262 : 0x1a2840 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(6.4 * scale, 2.4 * scale, 0.2), mat);
    body.position.y = 1.2 * scale;
    const arch = new THREE.Mesh(new THREE.CircleGeometry(3.2 * scale, 16, 0, Math.PI), mat);
    arch.position.y = 2.4 * scale;
    arch.scale.set(1, 0.55, 1);
    const door = new THREE.Mesh(new THREE.BoxGeometry(2.6 * scale, 1.8 * scale, 0.22), dark);
    door.position.set(0, 0.9 * scale, 0.1);
    g.add(body, arch, door);
  } else {
    // sky_hill
    const hill = new THREE.Mesh(new THREE.CircleGeometry(6.5 * scale, 14, 0, Math.PI), new THREE.MeshBasicMaterial({ color: isDay ? 0xb5a68a : 0x111c2e }));
    hill.position.y = -0.6;
    hill.scale.set(1.6, 0.85, 1);
    g.add(hill);
  }
  return g;
}

export function buildPropMesh(style, type, opts = {}) {
  const g = new THREE.Group();

  if (type === 'prop_steel_pillar') {
    const h = opts.h ?? 3.6;
    const colGeo = applyWorldUV(new THREE.BoxGeometry(0.42, h, 0.35), 0.42, h, 0.35, 1.4);
    const col = style.createMesh(colGeo, 'steel_pillar', 0x3b4759, { outline: false, edges: true, texType: 'metal' });
    col.position.set(0, h / 2, -1.9);
    g.add(col);
  } else if (type === 'prop_hazard_strip') {
    const w = opts.w ?? 3.2;
    const stripGeo = applyWorldUV(new THREE.BoxGeometry(w, 0.08, 0.05), w, 0.08, 0.05, 0.4);
    const strip = style.createMesh(stripGeo, 'hazard_strip', 0xffffff, { outline: false, edges: false, texType: 'hazard' });
    strip.position.set(0, 0, 1.84);
    g.add(strip);
  } else if (type === 'prop_mil_truck') {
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