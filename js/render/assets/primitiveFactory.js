import * as THREE from 'three';

/**
 * 构建 25 零件高精度模块化战术步枪
 */
export function buildModularRifle(style, mods = {}) {
  const gun = new THREE.Group();
  const addPart = (geo, matName, color, x, y, z, opts = { outline: false, edges: true }) => {
    const m = style.createMesh(geo, matName, color, opts);
    m.position.set(x, y, z);
    gun.add(m);
    return m;
  };

  // 1. 机匣主体（上下机匣 + 抛壳窗 + 枪机 + 拉机柄）
  addPart(new THREE.BoxGeometry(0.42, 0.13, 0.10), 'gun_receiver', 0x3b424c, 0.08, 0.02, 0, { outline: true, edges: true });
  addPart(new THREE.BoxGeometry(0.40, 0.04, 0.11), 'gun_rail', 0x252a30, 0.08, 0.095, 0);
  addPart(new THREE.BoxGeometry(0.11, 0.045, 0.02), 'gun_port', 0x11151c, 0.12, 0.04, 0.048, { outline: false, edges: false });
  addPart(new THREE.BoxGeometry(0.08, 0.032, 0.025), 'gun_bolt', 0xcbd5e1, 0.11, 0.04, 0.05, { outline: false, edges: false });
  addPart(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 6), 'gun_bolt', 0xcbd5e1, 0.02, 0.02, 0.065);

  // 2. 蓝灰护木 + 散热槽 + 木质下护木
  addPart(new THREE.BoxGeometry(0.32, 0.115, 0.095), 'gun_handguard', 0x4b6274, 0.44, 0.02, 0, { outline: true, edges: true });
  for (let i = 0; i < 3; i++) {
    addPart(new THREE.BoxGeometry(0.022, 0.055, 0.102), 'gun_vent', 0x0f141a, 0.36 + i * 0.065, 0.02, 0, { outline: false, edges: false });
  }
  addPart(new THREE.BoxGeometry(0.28, 0.045, 0.088), 'gun_wood', 0x6b4226, 0.43, -0.05, 0);

  // 3. 侧边连杆 + 3 个卡箍（还原工业机械细节）
  const rod = addPart(new THREE.CylinderGeometry(0.011, 0.011, 0.56, 6), 'gun_rod', 0x475569, 0.12, -0.035, 0.062, { outline: false, edges: false });
  rod.rotation.z = Math.PI / 2;
  [-0.08, 0.12, 0.32].forEach(cx => {
    addPart(new THREE.BoxGeometry(0.035, 0.04, 0.035), 'gun_clamp', 0x94a3b8, cx, -0.035, 0.06);
  });

  // 4. 枪管 + 导气座 + 消音器/枪口制退器
  const barrel = addPart(new THREE.CylinderGeometry(0.022, 0.022, 0.22, 8), 'gun_barrel', 0x1e242b, 0.68, 0.025, 0);
  barrel.rotation.z = Math.PI / 2;
  addPart(new THREE.BoxGeometry(0.04, 0.09, 0.04), 'gun_sight', 0x1e242b, 0.62, 0.075, 0);
  const muzzle = addPart(new THREE.CylinderGeometry(0.034, 0.034, 0.18, 8), 'gun_muzzle', 0x161a20, 0.82, 0.025, 0, { outline: true, edges: false });
  muzzle.rotation.z = Math.PI / 2;

  // 5. 瞄具（后照门 + 战术红点镜 + 发光红点）
  addPart(new THREE.BoxGeometry(0.06, 0.08, 0.06), 'gun_sight', 0x262d36, -0.04, 0.13, 0);
  addPart(new THREE.BoxGeometry(0.11, 0.075, 0.075), 'gun_optic', 0x1e242b, 0.12, 0.145, 0, { outline: true, edges: true });
  const redDot = new THREE.Mesh(
    new THREE.BoxGeometry(0.025, 0.025, 0.025),
    new THREE.MeshBasicMaterial({ color: 0xff2a5f })
  );
  redDot.position.set(0.12, 0.145, 0);
  gun.add(redDot);

  // 6. 弹匣井 + 弹匣 + 握把 + 扳机护圈
  addPart(new THREE.BoxGeometry(0.12, 0.06, 0.095), 'gun_receiver', 0x3b424c, 0.20, -0.06, 0);
  const mag = addPart(new THREE.BoxGeometry(0.095, 0.24, 0.072), 'gun_mag', 0x2a313a, 0.21, -0.18, 0, { outline: true, edges: true });
  mag.rotation.z = 0.08;
  const grip = addPart(new THREE.BoxGeometry(0.075, 0.18, 0.075), 'gun_grip', 0x22272e, -0.05, -0.11, 0, { outline: true, edges: true });
  grip.rotation.z = -0.26;
  addPart(new THREE.BoxGeometry(0.10, 0.02, 0.04), 'gun_grip', 0x22272e, 0.06, -0.095, 0);

  // 7. 战术镂空枪托（上梁 + 下斜撑 + 橡胶底托）
  addPart(new THREE.BoxGeometry(0.28, 0.055, 0.075), 'gun_stock', 0x2b323b, -0.26, 0.045, 0, { outline: true, edges: true });
  const strut = addPart(new THREE.BoxGeometry(0.24, 0.035, 0.055), 'gun_stock', 0x2b323b, -0.24, -0.045, 0);
  strut.rotation.z = 0.32;
  addPart(new THREE.BoxGeometry(0.045, 0.19, 0.085), 'gun_pad', 0x161a20, -0.40, -0.01, 0, { outline: true, edges: true });

  gun.scale.setScalar(0.85);
  return gun;
}

/**
 * 构建 3.5 头身《弹头奇兵》风格战术角色
 * 总体高度约 1.12 单位（对应 2D 碰撞箱 ~56px）
 */
export function createTacticalFighter(style, team) {
  const root = new THREE.Group();
  const isBlue = team === 'blue';

  const suitKey = isBlue ? 'suit_blue' : 'suit_red';
  const suitColor = isBlue ? 0x3b6ea5 : 0xa83c3c;
  const vestKey = isBlue ? 'vest_blue' : 'vest_red';
  const vestColor = isBlue ? 0x243447 : 0x3f2424;

  // 身体容器（用于处理下蹲/趴下缩放与翻转）
  const bodyRoot = new THREE.Group();
  root.add(bodyRoot);

  // --- 1. 双腿（带关节枢轴，支持跑步摆腿） ---
  const makeLeg = (zOffset) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, -0.14, zOffset);
    const thigh = style.createMesh(new THREE.BoxGeometry(0.15, 0.28, 0.15), suitKey, suitColor);
    thigh.position.y = -0.14;
    const boot = style.createMesh(new THREE.BoxGeometry(0.19, 0.12, 0.16), 'boot_dark', 0x1f242b);
    boot.position.set(0.02, -0.32, 0);
    pivot.add(thigh, boot);
    return pivot;
  };
  const legL = makeLeg(0.09);
  const legR = makeLeg(-0.09);
  bodyRoot.add(legL, legR);

  // --- 2. 躯干 + 防弹插板背心 + 弹匣包 + 战术背包 ---
  const torso = new THREE.Group();
  torso.position.y = 0.06;
  bodyRoot.add(torso);

  const chest = style.createMesh(new THREE.BoxGeometry(0.30, 0.38, 0.34), suitKey, suitColor);
  torso.add(chest);

  const vest = style.createMesh(new THREE.BoxGeometry(0.35, 0.30, 0.38), vestKey, vestColor);
  vest.position.y = 0.02;
  torso.add(vest);

  // 胸前 3 个弹匣包
  for (let i = -1; i <= 1; i++) {
    const pouch = style.createMesh(new THREE.BoxGeometry(0.06, 0.11, 0.08), 'pouch_tan', 0x7c6f5b, { outline: false, edges: true });
    pouch.position.set(0.19, -0.04, i * 0.10);
    torso.add(pouch);
  }

  // 战术背包
  const pack = style.createMesh(new THREE.BoxGeometry(0.16, 0.30, 0.26), 'pack_olive', 0x4b5340);
  pack.position.set(-0.22, 0.02, 0);
  torso.add(pack);

  // --- 3. 头部 + 战术头盔 + 护目镜 + 双筒夜视仪 (NVG) ---
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.37, 0);
  torso.add(headGroup);

  const head = style.createMesh(new THREE.BoxGeometry(0.24, 0.23, 0.24), 'skin_tone', 0xdcb492);
  headGroup.add(head);

  const helmet = style.createMesh(new THREE.BoxGeometry(0.29, 0.15, 0.29), vestKey, vestColor);
  helmet.position.set(-0.01, 0.08, 0);
  headGroup.add(helmet);

  const visor = style.createMesh(new THREE.BoxGeometry(0.06, 0.075, 0.23), 'visor_dark', 0x111827, { outline: false, edges: true });
  visor.position.set(0.11, 0.01, 0);
  headGroup.add(visor);

  // 夜视仪发光镜片（高对比战术点缀）
  const nvgMount = style.createMesh(new THREE.BoxGeometry(0.09, 0.05, 0.14), 'gun_barrel', 0x1e242b, { outline: false, edges: false });
  nvgMount.position.set(0.15, 0.12, 0);
  headGroup.add(nvgMount);

  const nvgLensMat = new THREE.MeshBasicMaterial({ color: isBlue ? 0x38bdf8 : 0xf43f5e });
  [-0.04, 0.04].forEach(z => {
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.06, 6), nvgLensMat);
    lens.rotation.z = Math.PI / 2;
    lens.position.set(0.19, 0.12, z);
    headGroup.add(lens);
  });

  // --- 4. 武器枢轴 + 25 零件步枪 ---
  const gunPivot = new THREE.Group();
  gunPivot.position.set(0.02, 0.08, 0.23);
  root.add(gunPivot);

  const rifle = buildModularRifle(style);
  rifle.position.set(0.14, 0, 0);
  gunPivot.add(rifle);

  // 动画状态
  let animPhase = Math.random() * 10;

  return {
    root,
    update(f, dt) {
      const facing = Math.cos(f.aimAngle) >= 0 ? 1 : -1;

      // 朝向翻转（角色面向瞄准方向）
      bodyRoot.scale.x = facing;

      // 姿态适配（站立 / 蹲下 / 趴下）
      if (f.stance === 'prone') {
        bodyRoot.rotation.z = facing * -1.35;
        // 固定卧姿缩放，避免继承蹲姿缩放；枪口与瞄准轴对齐。
        bodyRoot.scale.y = 0.58;
        bodyRoot.position.y = 0.04;
        gunPivot.position.y = 0;
      } else if (f.stance === 'crouch') {
        bodyRoot.rotation.z = 0;
        bodyRoot.scale.y = 0.76;
        bodyRoot.position.y = -0.14;
        gunPivot.position.y = -0.02;
      } else {
        bodyRoot.rotation.z = 0;
        bodyRoot.scale.y = 1;
        bodyRoot.position.y = 0;
        gunPivot.position.y = 0.08;
      }

      // 跑步摆腿动画
      const speed = Math.abs(f.vx || 0);
      if (speed > 15 && !f.onLadder) {
        animPhase += dt * Math.min(18, speed * 0.055);
        const swing = Math.sin(animPhase) * 0.65;
        legL.rotation.z = swing;
        legR.rotation.z = -swing;
        torso.position.y = 0.06 + Math.abs(Math.cos(animPhase)) * 0.035;
      } else {
        legL.rotation.z *= 0.8;
        legR.rotation.z *= 0.8;
        torso.position.y = 0.06;
      }

      // 武器随鼠标 360° 瞄准
      gunPivot.rotation.z = -f.aimAngle;
      gunPivot.scale.y = facing;
    }
  };
}