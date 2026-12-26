import { renderIssues, reportRenderIssue } from './renderIssues.js';
import { getEquippedCosmetics } from '../core/progression.js';
import * as THREE from 'three';
import { renderConfig } from './renderConfig.js';
import { StylePipeline, applyWorldUV } from './stylePipeline.js';
import { LightingRig } from './lightingRig.js';
import { decorateMap } from './mapDecorator.js';
import { createRig, modelFor, syncAppearance } from './assets/fighterFactory.js';
import { buildBarrelMesh, buildSupplyMesh } from './assets/propLibrary.js';
import { VIEW_W, VIEW_H, WORLD_VIEW_W, WORLD_VIEW_H } from '../state.js';
import { VISUAL_CONFIG as visual } from '../config/visualConfig.js';
import { toX,toY,visualOrigin } from './viewGeometry.js';
import { disposeVisualTree } from './disposeVisuals.js';

const settings=visual.renderer,S=settings.worldScale;
const cam=settings.camera,flash=visual.flash,dust=visual.dust;

export class World3D {
  constructor() {
    this.initialized = false;
    this.currentMapId = null;
    this.currentMapRef = null;
    // 延迟创建，失败时不残留风格订阅；调用方可以回落 2D。
    this.renderer = new THREE.WebGLRenderer({antialias:settings.antialias,powerPreference:'high-performance'});
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio,settings.pixelRatioCap));
    this.style = new StylePipeline();
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1,1,1,-1,cam.near,cam.far);
    this.camera.position.set(0,0,cam.orthoDistance);
    this.renderer.setSize(VIEW_W, VIEW_H);
    this.renderer.shadowMap.enabled = !!renderConfig.get('shadowsEnabled');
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
    this.supplyMeshes = new Map();
    this.projectileMeshes = new Map();

    // 所有角色的战术激光池（fighterId -> THREE.Line）
    this.laserMeshes = new Map();

    // 开火动态火光点光源池
    this.seenBullets = new WeakSet();
    this.flashPool = [];
    for (let i = 0; i < flash.poolSize; i++) {
      const light = new THREE.PointLight(flash.color, 0, flash.distance, flash.decay);
      const sprite = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 6, 6),
        new THREE.MeshBasicMaterial({ color: flash.spriteColor, transparent: true, opacity: 0 })
      );
      light.add(sprite);
      this.scene.add(light);
      this.flashPool.push({ light, sprite, life: 0 });
    }
    this.flashCursor = 0;

    // 空气沙尘 / 工业微粒
    const dustCount = dust.count;
    const dustPos = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3]     = (Math.random() - 0.5) * dust.span[0];
      dustPos[i * 3 + 1] = (Math.random() - 0.5) * dust.span[1];
      dustPos[i * 3 + 2] = (Math.random() - 0.5) * dust.span[2];
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    this.dustPoints = new THREE.Points(
      dustGeo,
      new THREE.PointsMaterial({color:dust.color,size:renderConfig.get('dustSize'),transparent:true,opacity:renderConfig.get('dustOpacity')})
    );
    this.scene.add(this.dustPoints);

    this._lastTime = performance.now();

    renderConfig.subscribe((key,value,data,changed) => {
      if (changed.has('shadowsEnabled')) {
        this.renderer.shadowMap.enabled=data.shadowsEnabled;
        this.lighting.keyLight.castShadow=data.shadowsEnabled;
      }
      if (changed.has('dustSize')) this.dustPoints.material.size=data.dustSize;
      if (changed.has('dustOpacity')) this.dustPoints.material.opacity=data.dustOpacity;
      if (this.currentMapRef) {
        if (changed.has('lightingPreset')) this.buildMap(this.currentMapRef);
        else if (changed.has('pointLightsEnabled') || changed.has('lightingIntensityScale')) this.lighting.apply(this.currentMapRef);
      }
      if (changed.has('godRays')) this.lighting.syncVisibility();
      if (changed.has('pointLightsEnabled') && !data.pointLightsEnabled)
        for (const slot of this.flashPool) slot.light.intensity=0;
    });
    renderIssues.addEventListener('retry',()=>{
      for(const [id,rig] of this.fighterMeshes){
        if(rig.degraded || rig.warnedMuzzle) this._dropRig(id,rig);
      }
    });
    this.renderer.domElement.addEventListener('webglcontextlost',e=>{
      e.preventDefault();
      reportRenderIssue('WebGL 上下文丢失',new Error(e.statusMessage || 'context lost'),'已切换到 2D');
      this.setVisible(false);
      renderConfig.set('renderBackend','2d');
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
      left: 0;
      top: 0;
      width: 100%;
      height: 100%;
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
    this.style.releaseTree(this.mapGroup);
    this.style.releaseTree(this.mapEntityGroup);
    this.mapGroup.clear();
    this.mapEntityGroup.clear();
    this.doorMeshes.clear();
    this.barrelMeshes.clear();
    this.supplyMeshes.clear();

    // 构建中断后下次仍需完整重建，不能复用半成品。
    this.currentMapId = this.currentMapRef = null;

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
    this.currentMapId = map.id;
    this.currentMapRef = map;
  }

  _spawnMuzzleFlash(x, y) {
    if (!this.flashPool.length) return;
    const slot = this.flashPool[this.flashCursor];
    this.flashCursor = (this.flashCursor + 1) % this.flashPool.length;
    slot.light.position.set(x, y, 0.7);
    slot.light.intensity = renderConfig.get('pointLightsEnabled') ? flash.intensity : 0;
    slot.sprite.material.opacity = 0.95;
    slot.life = flash.lifetimeSec;
  }

  syncAndRender(canvas2d, state, map, origin = visualOrigin(state.camera,state.screenShake)) {
    this.stage = '画布挂载';
    if (this.renderer.getContext().isContextLost()) throw Error('WebGL context lost');
    this.mountBehind(canvas2d);
    this.setVisible(true);

    this.stage = '地图构建';
    if (this.currentMapId !== map.id || this.currentMapRef !== map) {
      this.buildMap(map);
    }

    const now = performance.now();
    const dt = Math.min(settings.maxFrameStepSec, (now - this._lastTime) / 1000);
    this._lastTime = now;

    this.stage = '镜头与灯光';
    const camCenterX = toX(origin.x + WORLD_VIEW_W/2);
    const camCenterY = toY(origin.y + WORLD_VIEW_H/2);

    this.lighting.updateCameraFollow(camCenterX, camCenterY);

    const halfW = (WORLD_VIEW_W * S) / 2;
    const halfH = (WORLD_VIEW_H * S) / 2;
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;

    if (renderConfig.get('cameraMode') === '3d_inspect') {
      this.camera.position.set(camCenterX + cam.inspectOffsetX, camCenterY + cam.inspectOffsetY, cam.inspectDistance);
      this.camera.lookAt(camCenterX, camCenterY, 0);
    } else {
      this.camera.position.set(camCenterX, camCenterY, cam.orthoDistance);
      this.camera.lookAt(camCenterX, camCenterY, 0);
    }
    this.camera.updateProjectionMatrix();

    // 空气微粒漂移（兼容未更新 renderConfig.js 的情况）
    this.stage = '沙尘粒子';
    this.dustPoints.visible = renderConfig.get('dustParticles') !== false;
    if (this.dustPoints.visible) {
      this.dustPoints.position.set(camCenterX, camCenterY, 0);
      const pos = this.dustPoints.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i) - dt * dust.driftX;
        let y = pos.getY(i) - dt * dust.driftY;
        if (x < -dust.span[0]/2) x = dust.span[0]/2;
        if (y < -dust.span[1]/2) y = dust.span[1]/2;
        pos.setXY(i, x, y);
      }
      pos.needsUpdate = true;
    }

    this.stage = '门';
    this._syncDoors(state.doors || [], map);
    this.stage = '油桶';
    this._syncBarrels(state.barrels || [], map);
    this.stage = '补给点';
    this._syncSupplies(state.supplies || [state.supply]);
    this.stage = '角色';
    this._syncFighters(state.fighters || [], state.player, dt);
    this.stage = '弹道';
    this._syncProjectiles(state.bullets || [], state.grenades || [], dt);

    this.stage = 'Three.js 绘制';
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
        this.style.releaseTree(mesh);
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
        if (entry) {this.mapEntityGroup.remove(entry.mesh);this.style.releaseTree(entry.mesh);}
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
        this.style.releaseTree(entry.mesh);
        this.barrelMeshes.delete(idx);
      }
    }
  }

  _syncSupplies(supplies) {
    const active=new Set();
    supplies.forEach((supply,index)=>{
      if (!supply) return;
      const key=supply.id || index;
      active.add(key);
      let mesh=this.supplyMeshes.get(key);
      if (!mesh) {
        mesh=buildSupplyMesh(this.style,supply.w*S,supply.h*S);
        this.mapEntityGroup.add(mesh);
        this.supplyMeshes.set(key,mesh);
      }
      mesh.visible=!!supply.active;
      mesh.position.set(toX(supply.x+supply.w/2),toY(supply.y+supply.h/2),0);
    });
    for (const [key,mesh] of this.supplyMeshes) if (!active.has(key)) {
      this.mapEntityGroup.remove(mesh);this.style.releaseTree(mesh);this.supplyMeshes.delete(key);
    }
  }

  _dropRig(id,rig) {
    this.fighterMeshes.delete(id);
    this.fighterGroup.remove(rig.root);
    this.style.releaseTree(rig.root);
  }

  _attachRig(id,rig) {
    rig.root.traverse(obj=>{
      if (obj.isMesh && obj.material !== this.style.outlineMat) obj.castShadow=true;
    });
    this.fighterGroup.add(rig.root);
    this.fighterMeshes.set(id,rig);
    return rig;
  }

  _pose(rig,f,dt,tint) {
    rig.root.visible = f.alive && !f.disconnected;
    if (!rig.root.visible) {rig.reset?.();return;}
    rig.root.position.set(toX(f.cx),toY(f.cy),0.25);
    rig.update(f,dt,tint);
  }

  _syncFighters(fighters, localPlayer, dt) {
    const activeIds = new Set();
    for (const f of fighters) {
      const id = f.id || f.name;
      activeIds.add(id);
      let rig = this.fighterMeshes.get(id);
      const model=modelFor(f);
      if (rig && (rig.team!==f.team || rig.model!==model ||
          (rig.degraded && rig.source!==f.appearance))) {
        this._dropRig(id,rig);
        rig=null;
      }
      try {
        if (!rig) rig=this._attachRig(id,createRig(this.style,f));
        if (!rig.degraded) syncAppearance(rig,f);
        const tint=rig.degraded ? null : f===localPlayer ? getEquippedCosmetics().visorColor : f.visorTint??null;
        this._pose(rig,f,dt,tint);
      } catch(error) {
        // 只替换出错的玩家外观。制式模型本身失败时保留全局安全回退。
        if (f.isBot || rig?.degraded) throw error;
        reportRenderIssue('玩家模型 '+model,error,'改用制式兵');
        if (rig) this._dropRig(id,rig);
        rig=createRig(this.style,{team:f.team,isBot:true});
        Object.assign(rig,{model,source:f.appearance,degraded:true});
        this._attachRig(id,rig);
        this._pose(rig,f,dt,null);
      }

      // 判定当前角色是否显示激光（联机远端读 f.hasLaser，本地/单机读 f.weapon.hasLaser）
      const showLaser = rig.root.visible && !rig.rolling && (
        f.isRemote
          ? !!f.hasLaser
          : !!(f.weapon && !f.weapon.isMelee && f.weapon.hasLaser)
      );
      let laser = this.laserMeshes.get(id);
      if (showLaser && (!Number.isFinite(rig.muzzle?.x) || !Number.isFinite(rig.muzzle?.y))) {
        if (laser) laser.visible=false;
        if (!rig.warnedMuzzle) {
          rig.warnedMuzzle=true;
          reportRenderIssue('激光挂点 '+model,new Error('无有效 muzzle 坐标'),'仅隐藏该角色激光');
        }
        continue;
      }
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
        laser.material.color.setHex(localPlayer && f.team !== localPlayer.team ? 0xf87171 : 0x34d399);
        const tip = rig.muzzle;
        const sx = rig.root.position.x + tip.x;
        const sy = rig.root.position.y + tip.y;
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


    }

    for (const [id, rig] of this.fighterMeshes.entries()) {
      if (!activeIds.has(id)) {
        this._dropRig(id,rig);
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
    const active=new Set();
    for (const b of bullets) {
      active.add(b);
      if (!this.seenBullets.has(b)) {
        this.seenBullets.add(b);
        const owner=b.owner;
        const rig=this.fighterMeshes.get(owner?.id);
        if(rig?.root.visible&&rig.muzzle&&rig.weapon?.userData.profile?.id===b.weaponId){
          this._spawnMuzzleFlash(rig.root.position.x+rig.muzzle.x,rig.root.position.y+rig.muzzle.y);
        }else this._spawnMuzzleFlash(toX(b.x),toY(b.y));
      }
      let mesh=this.projectileMeshes.get(b);
      if (!mesh) {
        mesh = new THREE.Mesh(new THREE.BoxGeometry(0.48,0.065,0.065),new THREE.MeshBasicMaterial({color:b.color||0xfacc15}));
        this.projectileMeshes.set(b,mesh);this.fxGroup.add(mesh);
      }
      mesh.position.set(toX(b.x),toY(b.y),0.3);
      mesh.rotation.z=-Math.atan2(b.vy,b.vx);
    }
    for (const slot of this.flashPool) {
      if (slot.life>0) {
        slot.life-=dt;
        const t=Math.max(0,slot.life/flash.lifetimeSec);
        slot.light.intensity=renderConfig.get('pointLightsEnabled')?flash.intensity*t:0;
        slot.sprite.material.opacity=t;
      } else {slot.light.intensity=0;slot.sprite.material.opacity=0;}
    }
    for (const g of grenades) {
      active.add(g);
      let mesh=this.projectileMeshes.get(g);
      if (!mesh) {
        mesh=new THREE.Mesh(new THREE.SphereGeometry(0.12,8,8),new THREE.MeshBasicMaterial({color:0x22c55e}));
        this.projectileMeshes.set(g,mesh);this.fxGroup.add(mesh);
      }
      mesh.position.set(toX(g.x),toY(g.y),0.3);
    }
    for (const [item,mesh] of this.projectileMeshes) if (!active.has(item)) {
      this.fxGroup.remove(mesh);disposeVisualTree(mesh);this.projectileMeshes.delete(item);
    }
  }
}

export let world3d=null;
export function getWorld3D() {return world3d || (world3d=new World3D());}
