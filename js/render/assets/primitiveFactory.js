import { buildOperator } from './operatorModel.js';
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

export function createTacticalFighter(style, team) {
  return buildOperator(style, team, buildModularRifle(style));
}
