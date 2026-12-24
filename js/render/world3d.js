import * as THREE from 'three';
import { renderConfig } from './renderConfig.js';
import { StylePipeline, applyWorldUV } from './stylePipeline.js';
import { LightingRig } from './lightingRig.js';
import { decorateMap } from './mapDecorator.js';
import { createTacticalFighter } from './assets/primitiveFactory.js';
import { buildBarrelMesh, buildSupplyMesh } from './assets/propLibrary.js';
import { VIEW_W, VIEW_H, ZOOM, WORLD_VIEW_W, WORLD_VIEW_H } from '../state.js';

const S = 0.02;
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
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.lighting = new LightingRig(this.scene);

    // 彻底拆分：静态地图层 / 地图附属物层（门、油桶、补给箱）/ 角色层 / 特效层
    this.mapGroup = new THREE.Group();
    this.mapEntityGroup = new THREE.Group();
    this.fighterGroup = new THREE.Group();
    this.fxGroup = new THREE.Group();
    this.scene.add(this.mapGroup, this.mapEntityGroup, this.fighterGroup, this.fxGroup);

   this.doorMeshes = new Map();
    this.barrelMeshes = new Map(); // idx -> { mesh, variant }
    this.fighterMeshes = new Map();
    this.supplyMesh = null;

    // 所有角色的战术激光池（fighterId -> THREE.Line）
    this.laserMeshes = new Map();

    // 开火动态火光点光源池
    this.seenBullets = new WeakSet();
    this.flashPool = [];
    for (let i = 0; i < 4; i++) {
      const light = new THREE.PointLight(0xffaa33, 0, 7.5, 1.5);
      const sprite = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xfff3b0, transparent: true, opacity: 0 })
      );
      light.add(sprite);
      this.scene.add(light);
      this.flashPool.push({ light, sprite, life: 0 });
    }
    this.flashCursor = 0;

    // 空气沙尘 / 工业微粒
    const dustCount = 140;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3]     = (Math.random() - 0.5) * 34;
      dustPos[i * 3 + 1] = (Math.random() - 0.5) * 18;
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * 6;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    this.dustPoints = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({ color: 0xfde68a, size: 0.075, transparent: true, opacity: 0.42 })
    );
    this.scene.add(this.dustPoints);

    this._lastTime = performance.now();

    renderConfig.subscribe((key) => {
      if ((key === 'lightingPreset' || key === 'pointLightsEnabled') && this.currentMapRef) {
        this.buildMap(this.currentMapRef);
      }
      if (key === 'shadowsEnabled') {
        this.renderer.shadowMap.enabled = !!renderConfig.get('shadowsEnabled');
        this.lighting.keyLight.castShadow = !!renderConfig.get('shadowsEnabled');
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

  buildMap(map) {
    // 一次性清空静态地图和旧地图的门、油桶、补给箱
    this.mapGroup.clear();
    this.mapEntityGroup.clear();
    this.doorMeshes.clear();
    this.barrelMeshes.clear();
    this.supplyMesh = null;

    this.currentMapId = map.id;
    this.currentMapRef = map;

    const tod = this.lighting.resolveTimeOfDay(map);
    const isDay = tod === 'day';
    this.lighting.apply(map);

    const dayRoomColors = {
      blueBase: 0x5c738f, redBase: 0x875f63, stairwell: 0x6b7280,
      cargo1F: 0x6e757d, corridor2F: 0x767f8a, atrium: 0x7b8c9e,
      bunker3F: 0x697078
    };
    const nightRoomColors = {
      blueBase: 0x26354d, redBase: 0x3d2229, stairwell: 0x27303f,
      cargo1F: 0x232a38, corridor2F: 0x293447, atrium: 0x202e45,
      bunker3F: 0x2a3547
    };
    const palette = isDay ? dayRoomColors : nightRoomColors;

    for (const r of (map.rooms || [])) {
      if (r.type === 'sky') continue;
      const w = r.w * S, h = r.h * S;
      const geo = applyWorldUV(new THREE.PlaneGeometry(w, h), w, h, 1, 2.2);
      const mesh = this.style.createMesh(
        geo,
        `room_${r.type}_${tod}`,
        palette[r.type] || (isDay ? 0x6b7280 : 0x27303f),
        { outline: false, edges: false, texType: 'concrete' }
      );
      mesh.position.set(toX(r.x + r.w / 2), toY(r.y + r.h / 2), -3.0);
      mesh.receiveShadow = true;
      this.mapGroup.add(mesh);
    }

    for (const p of (map.platforms || [])) {
      const isSolid = p.type === 'solid';
      const w = p.w * S, h = p.h * S, depth = isSolid ? 2.2 : 1.1;
      const geo = applyWorldUV(new THREE.BoxGeometry(w, h, depth), w, h, depth, 1.5);
      const mesh = this.style.createMesh(
        geo,
        isSolid ? `plat_solid_${tod}` : `plat_oneway_${tod}`,
        isSolid ? (isDay ? 0x8a94a0 : 0x3d485c) : (isDay ? 0x64748b : 0x4b586e),
        { outline: false, edges: true, texType: isSolid ? 'concrete' : 'metal' }
      );
      mesh.position.set(toX(p.x + p.w / 2), toY(p.y + p.h / 2), 0);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.mapGroup.add(mesh);

      const capGeo = new THREE.BoxGeometry(w, 0.07, depth + 0.04);
      const cap = this.style.createMesh(
        capGeo,
        isSolid ? `cap_solid_${tod}` : 'cap_oneway',
        isSolid ? (isDay ? 0xcbd5e1 : 0x73849c) : 0xf59e0b,
        { outline: false, edges: false, texType: 'metal' }
      );
      cap.position.set(toX(p.x + p.w / 2), toY(p.y) - 0.025, 0);
      cap.receiveShadow = true;
      this.mapGroup.add(cap);
    }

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

    decorateMap(this.mapGroup, map, this.style, tod);
  }

  _spawnMuzzleFlash(x, y) {
    const slot = this.flashPool[this.flashCursor];
    this.flashCursor = (this.flashCursor + 1) % this.flashPool.length;
    slot.light.position.set(x, y, 0.7);
    slot.light.intensity = 9.5;
    slot.sprite.material.opacity = 0.95;
    slot.life = 0.075;
  }

  syncAndRender(canvas2d, state, map) {
    this.mountBehind(canvas2d);
    this.setVisible(true);

    if (this.currentMapId !== map.id || this.currentMapRef !== map) {
      this.buildMap(map);
    }

    const now = performance.now();
    const dt = Math.min(0.05, (now - this._lastTime) / 1000);
    this._lastTime = now;

    const shakeX = state.screenShake > 0 ? (Math.random() - 0.5) * state.screenShake / ZOOM : 0;
    const shakeY = state.screenShake > 0 ? (Math.random() - 0.5) * state.screenShake / ZOOM : 0;
    const camCenterX = toX(Math.round(state.camera.x) - shakeX + WORLD_VIEW_W / 2);
    const camCenterY = toY(Math.round(state.camera.y) - shakeY + WORLD_VIEW_H / 2);

    this.lighting.updateCameraFollow(camCenterX, camCenterY);

    const halfW = (WORLD_VIEW_W * S) / 2;
    const halfH = (WORLD_VIEW_H * S) / 2;
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;

    if (renderConfig.get('cameraMode') === '3d_inspect') {
      this.camera.position.set(camCenterX + 1.8, camCenterY + 1.5, 48);
      this.camera.lookAt(camCenterX, camCenterY, 0);
    } else {
      this.camera.position.set(camCenterX, camCenterY, 50);
      this.camera.lookAt(camCenterX, camCenterY, 0);
    }
    this.camera.updateProjectionMatrix();

    // 空气微粒漂移（兼容未更新 renderConfig.js 的情况）
    this.dustPoints.visible = renderConfig.get('dustParticles') !== false;
    if (this.dustPoints.visible) {
      this.dustPoints.position.set(camCenterX, camCenterY, 0);
      const pos = this.dustPoints.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i) - dt * 0.65;
        let y = pos.getY(i) - dt * 0.18;
        if (x < -17) x = 17;
        if (y < -9) y = 9;
        pos.setXY(i, x, y);
      }
      pos.needsUpdate = true;
    }

    this._syncDoors(state.doors || [], map);
    this._syncBarrels(state.barrels || [], map);
    this._syncSupply(state.supply);
    this._syncFighters(state.fighters || [], state.player, dt);
    this._syncProjectiles(state.bullets || [], state.grenades || [], dt);

    this.renderer.render(this.scene, this.camera);
  }

  _syncDoors(doors, map) {
    // 仅渲染属于当前 map.doors 的门，防止切图瞬间出现上一张图的残影门
    const validIds = new Set((map.doors || []).map(d => d.id));
    const activeIds = new Set();

    for (const d of doors) {
      if (!validIds.has(d.id)) continue;
      activeIds.add(d.id);
      let mesh = this.doorMeshes.get(d.id);
      if (!mesh) {
        const w = d.w * S, h = d.h * S;
        const geo = applyWorldUV(new THREE.BoxGeometry(w, h, 1.8), w, h, 1.8, 1.0);
        mesh = this.style.createMesh(geo, 'door', 0x7b8a9e, { outline: false, edges: true, texType: 'metal' });
        mesh.castShadow = mesh.receiveShadow = true;
        this.mapEntityGroup.add(mesh);
        this.doorMeshes.set(d.id, mesh);
      }
      const closedScale = Math.max(0.02, 1 - d.openAmount);
      mesh.scale.y = closedScale;
      const closedH = d.h * closedScale;
      mesh.position.set(toX(d.x + d.w / 2), toY(d.y + closedH / 2), 0);
    }

    for (const [id, mesh] of this.doorMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.mapEntityGroup.remove(mesh);
        this.doorMeshes.delete(id);
      }
    }
  }

  _syncBarrels(barrels, map) {
    const mapBarrels = map.barrels || [];
    const activeIdx = new Set();

    barrels.forEach((br, idx) => {
      if (idx >= mapBarrels.length) return;
      activeIdx.add(idx);
      const variant = br.variant || mapBarrels[idx]?.variant || 'barrel_explosive';
      let entry = this.barrelMeshes.get(idx);

      if (!entry || entry.variant !== variant) {
        if (entry) this.mapEntityGroup.remove(entry.mesh);
        const mesh = buildBarrelMesh(this.style, br.w * S, br.h * S, variant);
        this.mapEntityGroup.add(mesh);
        entry = { mesh, variant };
        this.barrelMeshes.set(idx, entry);
      }
      entry.mesh.visible = !!br.alive;
      entry.mesh.position.set(toX(br.x + br.w / 2), toY(br.y + br.h / 2), 0);
    });

    for (const [idx, entry] of this.barrelMeshes.entries()) {
      if (!activeIdx.has(idx)) {
        this.mapEntityGroup.remove(entry.mesh);
        this.barrelMeshes.delete(idx);
      }
    }
  }

  _syncSupply(supply) {
    if (!supply) {
      if (this.supplyMesh) this.supplyMesh.visible = false;
      return;
    }
    if (!this.supplyMesh) {
      this.supplyMesh = buildSupplyMesh(this.style, supply.w * S, supply.h * S);
      this.mapEntityGroup.add(this.supplyMesh);
    }
    this.supplyMesh.visible = !!supply.active;
    this.supplyMesh.position.set(toX(supply.x + supply.w / 2), toY(supply.y + supply.h / 2), 0);
  }

  _syncFighters(fighters, localPlayer, dt) {
    const activeIds = new Set();
    for (const f of fighters) {
      const id = f.id || f.name;
      activeIds.add(id);
      let rig = this.fighterMeshes.get(id);
      if (!rig) {
        rig = createTacticalFighter(this.style, f.team);
        rig.root.traverse(obj => { if (obj.isMesh) obj.castShadow = true; });
        this.fighterGroup.add(rig.root);
        this.fighterMeshes.set(id, rig);
      }
      rig.root.visible = f.alive && !f.disconnected;

      // 判定当前角色是否显示激光（联机远端读 f.hasLaser，本地/单机读 f.weapon.hasLaser）
      const showLaser = rig.root.visible && (
        f.isRemote
          ? !!f.hasLaser
          : !!(f.weapon && !f.weapon.isMelee && f.weapon.hasLaser)
      );
      let laser = this.laserMeshes.get(id);
      if (showLaser) {
        if (!laser) {
          const isEnemy = localPlayer && f.team !== localPlayer.team;
          const laserGeo = new THREE.BufferGeometry().setFromPoints([
            new THREE.Vector3(),
            new THREE.Vector3(1, 0, 0)
          ]);
          laser = new THREE.Line(
            laserGeo,
            new THREE.LineBasicMaterial({
              color: isEnemy ? 0xf87171 : 0x34d399, // 敌人红光，自己/队友绿光
              transparent: true,
              opacity: 0.72
            })
          );
          this.scene.add(laser);
          this.laserMeshes.set(id, laser);
        }
        laser.visible = true;
        const sx = toX(f.cx) + Math.cos(f.aimAngle) * 0.55;
        const sy = toY(f.cy) - Math.sin(f.aimAngle) * 0.55 + 0.08;
        const len = 11.5;
        const ex = sx + Math.cos(f.aimAngle) * len;
        const ey = sy - Math.sin(f.aimAngle) * len;
        const pos = laser.geometry.attributes.position;
        pos.setXYZ(0, sx, sy, 0.35);
        pos.setXYZ(1, ex, ey, 0.35);
        pos.needsUpdate = true;
      } else if (laser) {
        laser.visible = false;
      }

      if (!rig.root.visible) continue;
      rig.root.position.set(toX(f.cx), toY(f.cy), 0.25);
      rig.update(f, dt);
    }

    for (const [id, rig] of this.fighterMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.fighterGroup.remove(rig.root);
        this.fighterMeshes.delete(id);
      }
    }
    for (const [id, laser] of this.laserMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(laser);
        laser.geometry.dispose();
        laser.material.dispose();
        this.laserMeshes.delete(id);
      }
    }
  }

  _syncProjectiles(bullets, grenades, dt) {
    this.fxGroup.clear();
    for (const b of bullets) {
      if (!this.seenBullets.has(b)) {
        this.seenBullets.add(b);
        this._spawnMuzzleFlash(toX(b.x), toY(b.y));
      }
      const geo = new THREE.BoxGeometry(0.48, 0.065, 0.065);
      const mat = new THREE.MeshBasicMaterial({ color: b.color || 0xfacc15 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(toX(b.x), toY(b.y), 0.3);
      mesh.rotation.z = -Math.atan2(b.vy, b.vx);
      this.fxGroup.add(mesh);
    }

    for (const slot of this.flashPool) {
      if (slot.life > 0) {
        slot.life -= dt;
        const t = Math.max(0, slot.life / 0.075);
        slot.light.intensity = 9.5 * t;
        slot.sprite.material.opacity = t;
      } else {
        slot.light.intensity = 0;
        slot.sprite.material.opacity = 0;
      }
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