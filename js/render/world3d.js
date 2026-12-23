import * as THREE from 'three';
import { renderConfig } from './renderConfig.js';
import { StylePipeline } from './stylePipeline.js';
import { VIEW_W, VIEW_H, ZOOM, WORLD_VIEW_W, WORLD_VIEW_H } from '../state.js';

const S = 0.02; // 换算比例：50px = 1 Three.js 单位
const toX = (px) => px * S;
const toY = (py) => -py * S;

export class World3D {
  constructor() {
    this.initialized = false;
    this.currentMapId = null;
    this.style = new StylePipeline();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0f131a);

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    this.camera.position.set(0, 0, 50);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(VIEW_W, VIEW_H);

    // 场景分组（方便切图时一键清理）
    this.mapGroup = new THREE.Group();
    this.entityGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();
    this.scene.add(this.mapGroup, this.entityGroup, this.fxGroup);

    // 动态实体缓存
    this.doorMeshes = new Map();
    this.barrelMeshes = new Map();
    this.fighterMeshes = new Map();
    this.supplyMesh = null;

    this._setupLights();
  }

  // 把 WebGL Canvas 自动垫在现有 2D Canvas 正下方
  mountBehind(canvas2d) {
    if (this.initialized) return;
    const parent = canvas2d.parentElement;
    if (getComputedStyle(parent).position === 'static') {
      parent.style.position = 'relative';
    }
    const glCanvas = this.renderer.domElement;
    glCanvas.id = 'world3d-canvas';
    glCanvas.style.cssText = `
      position: absolute;
      left: ${canvas2d.offsetLeft}px;
      top: ${canvas2d.offsetTop}px;
      width: ${canvas2d.clientWidth || VIEW_W}px;
      height: ${canvas2d.clientHeight || VIEW_H}px;
      pointer-events: none;
      z-index: 0;
    `;
    canvas2d.style.position = 'relative';
    canvas2d.style.zIndex = '1';
    parent.insertBefore(glCanvas, canvas2d);
    this.initialized = true;
  }

  setVisible(visible) {
    this.renderer.domElement.style.display = visible ? 'block' : 'none';
  }

  _setupLights() {
    this.ambient = new THREE.AmbientLight(0xdbeafe, 0.75);
    this.dirLight = new THREE.DirectionalLight(0xfff7ed, 1.35);
    this.dirLight.position.set(12, 22, 18);
    this.rimLight = new THREE.DirectionalLight(0x38bdf8, 0.45);
    this.rimLight.position.set(-15, -5, 10);
    this.scene.add(this.ambient, this.dirLight, this.rimLight);
  }

  // ==================== 1. 读取 maps.js 自动生成 2.5D 地图 ====================
  buildMap(map) {
    this.mapGroup.clear();
    this.doorMeshes.clear();
    this.barrelMeshes.clear();
    this.currentMapId = map.id;

    // 1.1 房间背景板 (z = -3.0，放在人物后方拉开景深)
    const roomColors = {
      blueBase: 0x1e2d44, redBase: 0x3b1f26, stairwell: 0x222834,
      cargo1F: 0x1c222e, corridor2F: 0x232d3d, atrium: 0x172438,
      bunker3F: 0x263040, sky: 0x12223d
    };
    for (const r of (map.rooms || [])) {
      const geo = new THREE.PlaneGeometry(r.w * S, r.h * S);
      const mat = this.style.getMaterial(`room_${r.type}`, roomColors[r.type] || 0x1b222c);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(toX(r.x + r.w / 2), toY(r.y + r.h / 2), -3.0);
      this.mapGroup.add(mesh);
    }

    // 1.2 实体平台 & 单向平台 (z = 0，与碰撞箱 100% 重合)
    for (const p of (map.platforms || [])) {
      const isSolid = p.type === 'solid';
      const depth = isSolid ? 2.2 : 1.1;
      const geo = new THREE.BoxGeometry(p.w * S, p.h * S, depth);
      const mat = this.style.getMaterial(
        isSolid ? 'plat_solid' : 'plat_oneway',
        isSolid ? 0x364152 : 0x526075
      );
      const mesh = this.style.decorateMesh(new THREE.Mesh(geo, mat), {
        outline: false, // 地形用棱线即可，避免拼接处黑边太粗
        edges: true
      });
      mesh.position.set(toX(p.x + p.w / 2), toY(p.y + p.h / 2), 0);
      this.mapGroup.add(mesh);

      // 顶部高对比亮边（还原弹头奇兵的落脚点可读性）
      const capGeo = new THREE.BoxGeometry(p.w * S, 0.07, depth + 0.04);
      const capMat = this.style.getMaterial(
        isSolid ? 'cap_solid' : 'cap_oneway',
        isSolid ? 0x7c8ea6 : 0xf59e0b
      );
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.position.set(toX(p.x + p.w / 2), toY(p.y) - 0.035, 0);
      this.mapGroup.add(cap);
    }

    // 1.3 竖梯 (z = -0.6)
    const ladderMat = this.style.getMaterial('ladder', 0x94a3b8);
    for (const l of (map.ladders || [])) {
      const railGeo = new THREE.BoxGeometry(0.08, l.h * S, 0.1);
      const leftRail = new THREE.Mesh(railGeo, ladderMat);
      leftRail.position.set(toX(l.x + 4), toY(l.y + l.h / 2), -0.6);
      const rightRail = leftRail.clone();
      rightRail.position.x = toX(l.x + l.w - 4);
      this.mapGroup.add(leftRail, rightRail);

      const rungGeo = new THREE.BoxGeometry((l.w - 8) * S, 0.06, 0.08);
      for (let ry = l.y + 12; ry < l.y + l.h; ry += 16) {
        const rung = new THREE.Mesh(rungGeo, ladderMat);
        rung.position.set(toX(l.x + l.w / 2), toY(ry), -0.6);
        this.mapGroup.add(rung);
      }
    }
  }

  // ==================== 2. 每帧同步 state 并渲染 ====================
  syncAndRender(canvas2d, state, map) {
    this.mountBehind(canvas2d);
    this.setVisible(true);

    if (this.currentMapId !== map.id) {
      this.buildMap(map);
    }

    // 2.1 同步相机（精确对齐 camera.x/y、ZOOM 和 screenShake）
    const shakeX = state.screenShake > 0 ? (Math.random() - 0.5) * state.screenShake / ZOOM : 0;
    const shakeY = state.screenShake > 0 ? (Math.random() - 0.5) * state.screenShake / ZOOM : 0;
    const camCenterX = toX(Math.round(state.camera.x) - shakeX + WORLD_VIEW_W / 2);
    const camCenterY = toY(Math.round(state.camera.y) - shakeY + WORLD_VIEW_H / 2);

    const halfW = (WORLD_VIEW_W * S) / 2;
    const halfH = (WORLD_VIEW_H * S) / 2;
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;

    if (renderConfig.get('cameraMode') === '3d_inspect') {
      // 调试视角：略微斜角俯瞰，方便检查 3D 体积与景深
      this.camera.position.set(camCenterX + 4, camCenterY + 3, 45);
      this.camera.lookAt(camCenterX, camCenterY, 0);
    } else {
      this.camera.position.set(camCenterX, camCenterY, 50);
      this.camera.lookAt(camCenterX, camCenterY, 0);
    }
    this.camera.updateProjectionMatrix();

    // 2.2 同步动态实体
    this._syncDoors(state.doors || []);
    this._syncBarrels(state.barrels || []);
    this._syncSupply(state.supply);
    this._syncFighters(state.fighters || []);
    this._syncProjectiles(state.bullets || [], state.grenades || []);

    this.renderer.render(this.scene, this.camera);
  }

  _syncDoors(doors) {
    for (const d of doors) {
      let mesh = this.doorMeshes.get(d.id);
      if (!mesh) {
        const geo = new THREE.BoxGeometry(d.w * S, d.h * S, 1.8);
        const mat = this.style.getMaterial('door', 0x64748b);
        mesh = this.style.decorateMesh(new THREE.Mesh(geo, mat));
        this.entityGroup.add(mesh);
        this.doorMeshes.set(d.id, mesh);
      }
      const closedScale = Math.max(0.02, 1 - d.openAmount);
      mesh.scale.y = closedScale;
      const closedH = d.h * closedScale;
      mesh.position.set(toX(d.x + d.w / 2), toY(d.y + closedH / 2), 0);
    }
  }

  _syncBarrels(barrels) {
    barrels.forEach((br, idx) => {
      let mesh = this.barrelMeshes.get(idx);
      if (!mesh) {
        const geo = new THREE.CylinderGeometry((br.w * S) / 2, (br.w * S) / 2, br.h * S, 10);
        const mat = this.style.getMaterial('barrel_red', 0xdc2626);
        mesh = this.style.decorateMesh(new THREE.Mesh(geo, mat));
        this.entityGroup.add(mesh);
        this.barrelMeshes.set(idx, mesh);
      }
      mesh.visible = !!br.alive;
      mesh.position.set(toX(br.x + br.w / 2), toY(br.y + br.h / 2), 0);
    });
  }

  _syncSupply(supply) {
    if (!supply) return;
    if (!this.supplyMesh) {
      const geo = new THREE.BoxGeometry(supply.w * S, supply.h * S, 0.8);
      const mat = this.style.getMaterial('supply_green', 0x16a34a);
      this.supplyMesh = this.style.decorateMesh(new THREE.Mesh(geo, mat));
      this.entityGroup.add(this.supplyMesh);
    }
    this.supplyMesh.visible = !!supply.active;
    this.supplyMesh.position.set(toX(supply.x + supply.w / 2), toY(supply.y + supply.h / 2), 0);
  }

  // 占位战术角色（后续直接替换为 primitiveFactory.js 或 gltfFactory.js）
  _syncFighters(fighters) {
    const activeIds = new Set();
    for (const f of fighters) {
      const id = f.id || f.name;
      activeIds.add(id);
      let rig = this.fighterMeshes.get(id);
      if (!rig) {
        rig = this._createPlaceholderFighter(f.team);
        this.entityGroup.add(rig.root);
        this.fighterMeshes.set(id, rig);
      }
      rig.root.visible = f.alive && !f.disconnected;
      if (!rig.root.visible) continue;

      rig.root.position.set(toX(f.cx), toY(f.cy), 0.2);
      const facing = Math.cos(f.aimAngle) >= 0 ? 1 : -1;
      rig.body.scale.y = f.stance === 'crouch' ? 0.72 : (f.stance === 'prone' ? 0.45 : 1);
      rig.gunPivot.rotation.z = -f.aimAngle;
      rig.gunPivot.scale.y = facing;
    }

    for (const [id, rig] of this.fighterMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.entityGroup.remove(rig.root);
        this.fighterMeshes.delete(id);
      }
    }
  }

  _createPlaceholderFighter(team) {
    const root = new THREE.Group();
    const color = team === 'blue' ? 0x3b82f6 : 0xef4444;
    const body = this.style.decorateMesh(
      new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.78, 0.36), this.style.getMaterial(`team_${team}`, color))
    );
    const head = this.style.decorateMesh(
      new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.32), this.style.getMaterial('helmet', 0x334155))
    );
    head.position.y = 0.56;
    body.add(head);

    const gunPivot = new THREE.Group();
    gunPivot.position.set(0, 0.12, 0.22);
    const gun = this.style.decorateMesh(
      new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.14, 0.12), this.style.getMaterial('gunMetal', 0x1e293b))
    );
    gun.position.x = 0.32;
    gunPivot.add(gun);

    root.add(body, gunPivot);
    return { root, body, gunPivot };
  }

  _syncProjectiles(bullets, grenades) {
    this.fxGroup.clear();
    for (const b of bullets) {
      const geo = new THREE.BoxGeometry(0.45, 0.06, 0.06);
      const mat = new THREE.MeshBasicMaterial({ color: b.color || 0xfacc15 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(toX(b.x), toY(b.y), 0.3);
      mesh.rotation.z = -Math.atan2(b.vy, b.vx);
      this.fxGroup.add(mesh);
    }
    for (const g of grenades) {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 8, 8),
        new THREE.MeshBasicMaterial({ color: 0x22c55e })
      );
      mesh.position.set(toX(g.x), toY(g.y), 0.3);
      this.fxGroup.add(mesh);
    }
  }
}

export const world3d = new World3D();