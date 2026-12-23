import * as THREE from 'three';

/**
 * 供 mapEditor.js 与 world3d.js 共用的全量物件注册表
 * 后续新增任何油桶/楼梯/背景/装饰，只需在这里注册一项
 */
export const PROP_CATALOG = {
  // === 交互物件 ===
  barrel_explosive: { category: 'barrel', name: '红色易爆油桶', defaultW: 24, defaultH: 44 },
  barrel_toxic:     { category: 'barrel', name: '绿色生化桶',   defaultW: 24, defaultH: 44 },
  barrel_oil:       { category: 'barrel', name: '蓝锈机油桶',   defaultW: 24, defaultH: 44 },
  supply_med:       { category: 'supply', name: '战地医疗补给箱', defaultW: 36, defaultH: 34 },

  // === 场景叙事装饰（无碰撞，自动置于背景层 z = -0.68） ===
  prop_sandbag:     { category: 'prop', name: '沙袋掩体堆',   defaultW: 48, defaultH: 24 },
  prop_crate_mil:   { category: 'prop', name: '军用弹药箱组', defaultW: 54, defaultH: 34 },
  prop_console:     { category: 'prop', name: '战术雷达终端', defaultW: 46, defaultH: 36 },
  prop_container:   { category: 'prop', name: '港口集装箱(背景)', defaultW: 160, defaultH: 85 },
  prop_pine_tree:   { category: 'prop', name: '林地松树',     defaultW: 70, defaultH: 140 },
  prop_snow_pine:   { category: 'prop', name: '积雪冷杉',     defaultW: 70, defaultH: 140 },
  prop_rock:        { category: 'prop', name: '野外岩石',     defaultW: 50, defaultH: 30 },
  prop_barbed:      { category: 'prop', name: '蛇腹铁丝网',   defaultW: 90, defaultH: 32 }
};

/**
 * 高精度特征油桶（带上下卷边、双道加强筋、黄黑警示带、顶部注油口）
 */
export function buildBarrelMesh(style, w, h, variant = 'barrel_explosive') {
  const group = new THREE.Group();
  const r = w / 2;

  const colors = {
    barrel_explosive: { body: 0xc82323, band: 0xfacc15, rim: 0x7f1d1d },
    barrel_toxic:     { body: 0x15803d, band: 0xa3e635, rim: 0x14532d },
    barrel_oil:       { body: 0x1d4ed8, band: 0x94a3b8, rim: 0x1e3a8a }
  };
  const pal = colors[variant] || colors.barrel_explosive;

  // 1. 桶身主体
  const body = style.createMesh(
    new THREE.CylinderGeometry(r * 0.96, r * 0.96, h * 0.94, 14),
    `${variant}_body`, pal.body,
    { outline: true, edges: false, texType: 'metal' }
  );
  body.castShadow = body.receiveShadow = true;
  group.add(body);

  // 2. 上下加厚卷边轮缘
  [-h * 0.46, h * 0.46].forEach(y => {
    const rim = style.createMesh(
      new THREE.CylinderGeometry(r * 1.04, r * 1.04, h * 0.07, 14),
      `${variant}_rim`, pal.rim,
      { outline: false, edges: false, texType: 'metal' }
    );
    rim.position.y = y;
    group.add(rim);
  });

  // 3. 桶身双道凸起加强筋（油桶最核心的视觉特征）
  [-h * 0.16, h * 0.16].forEach(y => {
    const rib = style.createMesh(
      new THREE.CylinderGeometry(r * 1.06, r * 1.06, h * 0.045, 14),
      `${variant}_rib`, pal.rim,
      { outline: false, edges: false, texType: 'metal' }
    );
    rib.position.y = y;
    group.add(rib);
  });

  // 4. 中部高对比警示腰带
  const band = style.createMesh(
    new THREE.CylinderGeometry(r * 0.985, r * 0.985, h * 0.24, 14),
    `${variant}_band`, pal.band,
    { outline: false, edges: false, texType: 'generic' }
  );
  group.add(band);

  // 5. 顶部偏心注油盖 + 透气塞
  const cap1 = style.createMesh(new THREE.CylinderGeometry(r * 0.18, r * 0.18, h * 0.05, 8), 'barrel_cap', 0x1e293b, { outline: false, edges: false });
  cap1.position.set(r * 0.35, h * 0.49, 0.04);
  const cap2 = style.createMesh(new THREE.CylinderGeometry(r * 0.1, r * 0.1, h * 0.04, 8), 'barrel_cap', 0x1e293b, { outline: false, edges: false });
  cap2.position.set(-r * 0.32, h * 0.49, -0.04);
  group.add(cap1, cap2);

  return group;
}

/**
 * 高精度医疗补给箱（带金属护角、提手、立体红十字标）
 */
export function buildSupplyMesh(style, w, h) {
  const group = new THREE.Group();
  const box = style.createMesh(new THREE.BoxGeometry(w, h, 0.72), 'supply_box', 0x15803d, { outline: true, edges: true, texType: 'metal' });
  box.castShadow = box.receiveShadow = true;
  group.add(box);

  // 白色底牌 + 立体十字
  const plate = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, h * 0.62, 0.76), new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(w * 0.14, h * 0.44, 0.78), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, h * 0.14, 0.78), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  const handle = style.createMesh(new THREE.BoxGeometry(w * 0.35, 0.08, 0.12), 'gun_barrel', 0x1e293b, { outline: false, edges: false });
  handle.position.y = h * 0.54;
  group.add(plate, crossV, crossH, handle);
  return group;
}

/**
 * 通用装饰物件工厂（根据 type 生成对应 3D 模型）
 */
export function buildPropMesh(style, type) {
  const g = new THREE.Group();

  if (type === 'prop_sandbag') {
    const bagGeo = new THREE.BoxGeometry(0.42, 0.16, 0.28);
    [[-0.22, 0.08], [0.22, 0.08], [-0.12, 0.24], [0.18, 0.24], [0.02, 0.40]].forEach(([ox, oy]) => {
      const m = style.createMesh(bagGeo, 'prop_sandbag', 0xa8997a, { outline: false, edges: true, texType: 'concrete' });
      m.position.set(ox, oy, 0);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    });
  } else if (type === 'prop_crate_mil') {
    const c1 = style.createMesh(new THREE.BoxGeometry(0.68, 0.52, 0.56), 'prop_crate_olive', 0x4d5d42, { outline: false, edges: true, texType: 'metal' });
    c1.position.set(0, 0.26, 0);
    c1.castShadow = c1.receiveShadow = true;
    const c2 = style.createMesh(new THREE.BoxGeometry(0.50, 0.40, 0.44), 'prop_crate_tan', 0x8b7355, { outline: false, edges: true, texType: 'generic' });
    c2.position.set(0.44, 0.20, -0.06);
    c2.castShadow = c2.receiveShadow = true;
    g.add(c1, c2);
  } else if (type === 'prop_console') {
    const base = style.createMesh(new THREE.BoxGeometry(0.92, 0.72, 0.42), 'prop_console', 0x334155, { outline: false, edges: true, texType: 'metal' });
    base.position.set(0, 0.36, 0);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.26), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
    screen.position.set(-0.1, 0.52, 0.22);
    g.add(base, screen);
  } else if (type === 'prop_container') {
    const color = Math.random() > 0.5 ? 0x1e40af : 0x9a3412;
    const body = style.createMesh(new THREE.BoxGeometry(3.2, 1.7, 1.2), `container_${color}`, color, { outline: false, edges: true, texType: 'metal' });
    body.position.set(0, 0.85, -1.2);
    g.add(body);
  } else if (type === 'prop_pine_tree' || type === 'prop_snow_pine') {
    const isSnow = type === 'prop_snow_pine';
    const trunk = style.createMesh(new THREE.CylinderGeometry(0.12, 0.16, 0.9, 6), 'tree_trunk', 0x4a3525, { outline: false, edges: false });
    trunk.position.y = 0.45;
    g.add(trunk);
    const leafColor = isSnow ? 0x2f4f4f : 0x2d5a27;
    [
      { y: 1.25, r: 0.95, h: 1.1 },
      { y: 1.95, r: 0.72, h: 0.95 },
      { y: 2.55, r: 0.46, h: 0.75 }
    ].forEach(tier => {
      const cone = style.createMesh(new THREE.ConeGeometry(tier.r, tier.h, 7), isSnow ? 'snow_leaf' : 'pine_leaf', leafColor, { outline: false, edges: true });
      cone.position.y = tier.y;
      g.add(cone);
      if (isSnow) {
        const snowCap = new THREE.Mesh(new THREE.ConeGeometry(tier.r * 0.65, tier.h * 0.42, 7), new THREE.MeshBasicMaterial({ color: 0xe2e8f0 }));
        snowCap.position.y = tier.y + tier.h * 0.3;
        g.add(snowCap);
      }
    });
  } else if (type === 'prop_rock') {
    const rock = style.createMesh(new THREE.DodecahedronGeometry(0.45, 0), 'prop_rock', 0x64748b, { outline: false, edges: true, texType: 'concrete' });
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