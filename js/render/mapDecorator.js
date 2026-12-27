import { buildSceneModule } from './assets/sceneModules.js';
import * as THREE from 'three';
import { buildPropMesh, buildSkylineMesh } from './assets/propLibrary.js';

import { VISUAL_CONFIG } from '../config/visualConfig.js';
import { toX,toY } from './viewGeometry.js';
const S=VISUAL_CONFIG.renderer.worldScale;

function createStencilDecal(text) {
  const cvs = document.createElement('canvas');
  cvs.width = 512; cvs.height = 128;
  const ctx = cvs.getContext('2d');
  ctx.clearRect(0, 0, 512, 128);
  ctx.font = '900 42px "Arial Black", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(241, 245, 249, 0.45)';
  ctx.fillText(text, 256, 54);
  ctx.fillStyle = 'rgba(239, 68, 68, 0.68)';
  ctx.fillRect(106, 86, 300, 7);
  const tex = new THREE.CanvasTexture(cvs);
  tex.needsUpdate = true;
  return new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 1.3),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
}

export function decorateMap(group, map, style, timeOfDay) {
  const isDay = timeOfDay === 'day';

  // 1. 严格按 map.skyline 渲染远景天际线
  for (const sk of (map.skyline || [])) {
    const mesh = buildSkylineMesh(sk.type, isDay, sk.scale ?? 1);
    mesh.position.set(toX(sk.x), toY(sk.y), sk.z ?? -9.5);
    group.add(mesh);
  }

  // 2. 房间墙角基础接缝阴影（仅随 map.rooms 存在）
  const aoMat = new THREE.MeshBasicMaterial({ color: 0x05070a, transparent: true, opacity: 0.30, depthWrite: false });
  for (const r of (map.rooms || [])) {
    if (r.type === 'sky') continue;
    const topAO = new THREE.Mesh(new THREE.PlaneGeometry(r.w * S, 0.42), aoMat);
    topAO.position.set(toX(r.x + r.w / 2), toY(r.y) - 0.21, -2.92);
    const botAO = new THREE.Mesh(new THREE.PlaneGeometry(r.w * S, 0.42), aoMat);
    botAO.position.set(toX(r.x + r.w / 2), toY(r.y + r.h) + 0.21, -2.92);
    group.add(topAO, botAO);
  }

  // 3. 严格按 map.props 渲染所有装饰/钢柱/警示带
  for (const pr of (map.props || [])) {
    const mesh = buildPropMesh(style, pr.type, {
      mapId: map.id, tod: timeOfDay, anchorX:pr.x, anchorY:pr.y,
      w: pr.w ? pr.w * S : undefined,
      h: pr.h ? pr.h * S : undefined
    });
    mesh.position.set(toX(pr.x), toY(pr.y), pr.z ?? -0.72);
    group.add(mesh);
  }

  // 4. 严格按 map.labels 渲染墙面喷漆文字
  for (const lb of (map.labels || [])) {
    const decal = createStencilDecal(lb.text);
    decal.position.set(toX(lb.x), toY(lb.y), -2.85);
    group.add(decal);
  }
}

// 预览与实战使用同一装配流程。只读取地图定义，不添加物理对象。
export function buildStaticScene(group,map,style,tod) {
  function place(type,r,z) {
    const mesh=buildSceneModule(style,type,{w:r.w,h:r.h,mapId:map.id,tod,zone:r.type,anchorX:r.x+r.w/2,anchorY:r.y+r.h/2});
    mesh.position.set(toX(r.x+r.w/2),toY(r.y+r.h/2),z);
    group.add(mesh);
  }
  for(const r of map.rooms || []) if(r.type!=='sky') place('wall',r,-3);
  for(const p of map.platforms || []) place(p.type==='solid'?'solid':'oneWay',p,0);
  for(const l of map.ladders || []) place('ladder',l,-.6);
  decorateMap(group,map,style,tod);
}

export function buildGate(style,d,map,tod) {
  return buildSceneModule(style,'door',{w:d.w,h:d.h,mapId:map.id,tod});
}

export function positionGate(mesh,d) {
  const scale=Math.max(.02,1-(d.openAmount||0));
  mesh.scale.y=scale;
  mesh.position.set(toX(d.x+d.w/2),toY(d.y+d.h*scale/2),0);
}
