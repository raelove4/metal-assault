import * as THREE from 'three';
import { renderConfig } from './renderConfig.js';
import { StylePipeline, applyWorldUV } from './stylePipeline.js';
import { LightingRig } from './lightingRig.js';
import { decorateMap } from './mapDecorator.js';
import { createTacticalFighter } from './assets/primitiveFactory.js';
import { VIEW_W, VIEW_H, ZOOM, WORLD_VIEW_W, WORLD_VIEW_H } from '../state.js';

const S = 0.02; // 换算比例：50px = 1 Three.js 单位
const toX = (px) => px * S;
const toY = (py) => -py * S;

export class World3D {
  constructor() {
    this.initialized = false;
    this.currentMapId = null;
    this.currentMapRef = null;
    this.style = new StylePipeline();

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    this.camera.position.set(0, 0, 50);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(VIEW_W, VIEW_H);

    this.lighting = new LightingRig(this.scene);

    this.mapGroup = new THREE.Group();
    this.entityGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();
    this.scene.add(this.mapGroup, this.entityGroup, this.fxGroup);

    this.doorMeshes = new Map();
    this.barrelMeshes = new Map();
    this.fighterMeshes = new Map();
    this.supplyMesh = null;

    this._lastTime = performance.now();

    // 监听 F9 面板昼夜与光束热切换
    renderConfig.subscribe((key) => {
      if (key === 'lightingPreset' && this.currentMapRef) {
        this.buildMap(this.currentMapRef);
      }
      if (key === 'godRays') {
        this.lighting.syncVisibility();
      }
    });
  }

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

  // ==================== 1. 读取 maps.js 自动生成 2.5D 精装地图 ====================
  buildMap(map) {
    this.mapGroup.clear();
    this.doorMeshes.clear();
    this.barrelMeshes.clear();
    this.currentMapId = map.id;
    this.currentMapRef = map;

    const tod = this.lighting.resolveTimeOfDay(map);
    const isDay = tod === 'day';
    this.lighting.apply(map);

    // 1.1 房间背景墙 (z = -3.0，白天/夜晚各自提亮以反衬黑色漫画描边)
    const dayRoomColors = {
      blueBase: 0x5c738f, redBase: 0x875f63, stairwell: 0x6b7280,
      cargo1F: 0x6e757d, corridor2F: 0x767f8a, atrium: 0x7b8c9e,
      bunker3F: 0x697078, sky: 0xd9c7a3
    };
    const nightRoomColors = {
      blueBase: 0x2c3f5e, redBase: 0x4d2b34, stairwell: 0x323b4a,
      cargo1F: 0x2d3545, corridor2F: 0x334054, atrium: 0x283a54,
      bunker3F: 0x354257, sky: 0x162238
    };
    const palette = isDay ? dayRoomColors : nightRoomColors;

    for (const r of (map.rooms || [])) {
      if (r.type === 'sky') continue; // 天空直接透出 scene.background + 远景山脉
      const w = r.w * S, h = r.h * S;
      const geo = applyWorldUV(new THREE.PlaneGeometry(w, h), w, h, 1, 2.2);
      const mesh = this.style.createMesh(
        geo,
        `room_${r.type}_${tod}`,
        palette[r.type] || (isDay ? 0x6b7280 : 0x323b4a),
        { outline: false, edges: false, texType: 'concrete' }
      );
      mesh.position.set(toX(r.x + r.w / 2), toY(r.y + r.h / 2), -3.0);
      this.mapGroup.add(mesh);
    }

    // 1.2 实体平台 & 单向平台 (z = 0，与碰撞箱 100% 重合)
    for (const p of (map.platforms || [])) {
      const isSolid = p.type === 'solid';
      const w = p.w * S, h = p.h * S, depth = isSolid ? 2.2 : 1.1;
      const geo = applyWorldUV(new THREE.BoxGeometry(w, h, depth), w, h, depth, 1.5);
      const mesh = this.style.createMesh(
        geo,
        isSolid ? `plat_solid_${tod}` : `plat_oneway_${tod}`,
        isSolid ? (isDay ? 0x8a94a0 : 0x4b586e) : (isDay ? 0x64748b : 0x5c6b82),
        { outline: false, edges: true, texType: isSolid ? 'concrete' : 'metal' }
      );
      mesh.position.set(toX(p.x + p.w / 2), toY(p.y + p.h / 2), 0);
      this.mapGroup.add(mesh);

      // 顶部高对比亮边（抬高 0.01 杜绝 Z-Fighting 闪烁）
      const capGeo = new THREE.BoxGeometry(w, 0.07, depth + 0.04);
      const cap = this.style.createMesh(
        capGeo,
        isSolid ? `cap_solid_${tod}` : 'cap_oneway',
        isSolid ? (isDay ? 0xcbd5e1 : 0x8ea0b8) : 0xf59e0b,
        { outline: false, edges: false, texType: 'metal' }
      );
      cap.position.set(toX(p.x + p.w / 2), toY(p.y) - 0.025, 0);
      this.mapGroup.add(cap);
    }

    // 1.3 竖梯 (z = -0.6)
    for (const l of (map.ladders || [])) {
      const railGeo = new THREE.BoxGeometry(0.08, l.h * S, 0.1);
      const leftRail = this.style.createMesh(railGeo, 'ladder', 0xb0bec5, { outline: false, edges: true, texType: 'metal' });
      leftRail.position.set(toX(l.x + 4), toY(l.y + l.h / 2), -0.6);
      const rightRail = this.style.createMesh(railGeo, 'ladder', 0xb0bec5, { outline: false, edges: true, texType: 'metal' });
      rightRail.position.set(toX(l.x + l.w - 4), toY(l.y + l.h / 2), -0.6);
      this.mapGroup.add(leftRail, rightRail);

      const rungGeo = new THREE.BoxGeometry((l.w - 8) * S, 0.06, 0.08);
      for (let ry = l.y + 12; ry < l.y + l.h; ry += 16) {
        const rung = this.style.createMesh(rungGeo, 'ladder', 0xb0bec5, { outline: false, edges: false, texType: 'metal' });
        rung.position.set(toX(l.x + l.w / 2), toY(ry), -0.6);
        this.mapGroup.add(rung);
      }
    }

    // 1.4 注入工业建筑装饰层（钢柱、管道、护栏、通风口、墙面喷漆）
    decorateMap(this.mapGroup, map, this.style, tod);
  }

  // ==================== 2. 每帧同步 state 并渲染 ====================
  syncAndRender(canvas2d, state, map) {
    this.mountBehind(canvas2d);
    this.setVisible(true);

    if (this.currentMapId !== map.id) {
      this.buildMap(map);
    }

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
      this.camera.position.set(camCenterX + 4, camCenterY + 3, 45);
      this.camera.lookAt(camCenterX, camCenterY, 0);
    } else {
      this.camera.position.set(camCenterX, camCenterY, 50);
      this.camera.lookAt(camCenterX, camCenterY, 0);
    }
    this.camera.updateProjectionMatrix();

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
        const w = d.w * S, h = d.h * S;
        const geo = applyWorldUV(new THREE.BoxGeometry(w, h, 1.8), w, h, 1.8, 1.0);
        mesh = this.style.createMesh(geo, 'door', 0x7b8a9e, { outline: false, edges: true, texType: 'metal' });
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
        mesh = this.style.createMesh(geo, 'barrel_red', 0xdc2626, { outline: true, edges: true, texType: 'metal' });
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
      this.supplyMesh = this.style.createMesh(geo, 'supply_green', 0x16a34a, { outline: true, edges: true, texType: 'metal' });
      this.entityGroup.add(this.supplyMesh);
    }
    this.supplyMesh.visible = !!supply.active;
    this.supplyMesh.position.set(toX(supply.x + supply.w / 2), toY(supply.y + supply.h / 2), 0);
  }

  _syncFighters(fighters) {
    const now = performance.now();
    const dt = Math.min(0.05, (now - this._lastTime) / 1000);
    this._lastTime = now;

    const activeIds = new Set();
    for (const f of fighters) {
      const id = f.id || f.name;
      activeIds.add(id);
      let rig = this.fighterMeshes.get(id);
      if (!rig) {
        rig = createTacticalFighter(this.style, f.team);
        this.entityGroup.add(rig.root);
        this.fighterMeshes.set(id, rig);
      }
      rig.root.visible = f.alive && !f.disconnected;
      if (!rig.root.visible) continue;

      rig.root.position.set(toX(f.cx), toY(f.cy), 0.25);
      rig.update(f, dt);
    }

    for (const [id, rig] of this.fighterMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.entityGroup.remove(rig.root);
        this.fighterMeshes.delete(id);
      }
    }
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