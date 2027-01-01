import { drawSurfaceWear, surfaceRandom } from './assets/surfaceWear.js';
import * as THREE from 'three';
import { VISUAL_CONFIG } from '../config/visualConfig.js';
import { disposeVisualTree } from './disposeVisuals.js';
import { renderConfig } from './renderConfig.js';

/**
 * 为任意几何体计算平滑顶点法线（用于背面剔除的等宽法线外扩描边，无接缝开裂）
 */
function buildSmoothOutlineGeometry(srcGeo) {
  // 玩家轮廓仅取首层实体，排除贴面的阴影与高光，避免内层描边刺穿脸部。
  const count = srcGeo.userData.silhouetteCount;
  const geo = count ? new THREE.BufferGeometry() :
    (srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone());
  if (count) {
    for(const key of ['position','normal']) {
      geo.setAttribute(key,new THREE.BufferAttribute(srcGeo.attributes[key].array.slice(0,count*3),3));
    }
  }
  if (!geo.attributes.normal) geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;

  const accum = new Map();
  const keyOf = (i) =>
    `${Math.round(pos.getX(i) * 500)},${Math.round(pos.getY(i) * 500)},${Math.round(pos.getZ(i) * 500)}`;

  for (let i = 0; i < pos.count; i++) {
    const k = keyOf(i);
    let v = accum.get(k);
    if (!v) {
      v = new THREE.Vector3();
      accum.set(k, v);
    }
    v.x += norm.getX(i);
    v.y += norm.getY(i);
    v.z += norm.getZ(i);
  }

  const smooth = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const v = accum.get(keyOf(i)).clone().normalize();
    if(count) v.multiplyScalar(0.52);
    smooth[i * 3] = v.x;
    smooth[i * 3 + 1] = v.y;
    smooth[i * 3 + 2] = v.z;
  }
  geo.setAttribute('aSmoothNormal', new THREE.BufferAttribute(smooth, 3));
  return geo;
}

/**
 * 按世界尺寸自动平铺 BoxGeometry / PlaneGeometry 的 UV（零额外贴图内存开销）
 */
export function applyWorldUV(geo, w, h, d = 1, tileSize = 1.6) {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  const rx = Math.max(0.5, w / tileSize);
  const ry = Math.max(0.5, h / tileSize);
  const rz = Math.max(0.5, d / tileSize);

  if (geo.type === 'PlaneGeometry') {
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * rx, uv.getY(i) * ry);
    }
  } else if (geo.type === 'BoxGeometry' && uv.count === 24) {
    // BoxGeometry 6 个面顺序: +x, -x, +y, -y, +z, -z
    const faceScales = [
      [rz, ry], [rz, ry],
      [rx, rz], [rx, rz],
      [rx, ry], [rx, ry]
    ];
    for (let f = 0; f < 6; f++) {
      const [su, sv] = faceScales[f];
      for (let k = 0; k < 4; k++) {
        const idx = f * 4 + k;
        uv.setXY(idx, uv.getX(idx) * su, uv.getY(idx) * sv);
      }
    }
  }
  uv.needsUpdate = true;
  return geo;
}

const materialCfg = VISUAL_CONFIG.materials;

export class StylePipeline {
  constructor() {
    this.materials = new Map(); // name -> { hexColor, texType, mat, meshes: Set }
    this.outlines = new Set();
    this.meshEntries = new WeakMap();
    this.edges = new Set();

    this.toonGradient = this._createToonGradient();
    this.outlineMat = new THREE.ShaderMaterial({
      uniforms: {
        uOutlineWidth: { value: renderConfig.get('outlineWidth') },
        uColor: { value: new THREE.Color(materialCfg.outlineColor) }
      },
      vertexShader: `
        attribute vec3 aSmoothNormal;
        uniform float uOutlineWidth;
        void main() {
          vec3 extruded = position + aSmoothNormal * uOutlineWidth;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(extruded, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        void main() {
          gl_FragColor = vec4(uColor, 1.0);
        }
      `,
      side: THREE.BackSide
    });

    this.edgeMat = new THREE.LineBasicMaterial({ color: materialCfg.outlineColor, transparent: true, opacity: materialCfg.edgeOpacity });

    this.textures = {};
    this._rebuildAllTextures();

    this.unsubscribe=renderConfig.subscribe((key, value, data, changed) => {
      if (changed.has('hatching') || changed.has('weathering')) this._rebuildAllTextures();
      if (['shading','hatching','weathering'].some(k=>changed.has(k))) this.rebuildMaterials();
      if (changed.has('outlineEnabled') || changed.has('outlineWidth')) this.syncOutlines();
      if (changed.has('edgeLines')) this.syncEdges();
    });
  }

  _createToonGradient() {
    const data = new Uint8Array(materialCfg.toonSteps); // 3阶硬切赛璐璐，暗部不过度死黑
    const tex = new THREE.DataTexture(data, data.length, 1, THREE.RedFormat);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    return tex;
  }

  _makeCanvasTex(drawFn, size = materialCfg.textureSize) {
    const cvs = document.createElement('canvas');
    cvs.width = cvs.height = size;
    const ctx = cvs.getContext('2d');
    drawFn(ctx, size);
    const tex = new THREE.CanvasTexture(cvs);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = materialCfg.anisotropy;
    tex.needsUpdate = true;
    return tex;
  }

  _rebuildAllTextures() {
    Object.values(this.textures).forEach(t => t && t.dispose());
    const random=surfaceRandom(205);
    const useHatch = renderConfig.get('hatching');
    const useWear = renderConfig.get('weathering');

    // 胶片/砂纸级颗粒噪点，彻底消除塑料光滑感
    const drawGrain = (ctx, s, count, alpha = 0.14) => {
      if (!useWear) return;
      for (let i = 0; i < count; i++) {
        const dark = random() > 0.45;
        ctx.fillStyle = dark ? `rgba(10,12,16,${alpha * random()})` : `rgba(255,255,255,${alpha * 0.7 * random()})`;
        const sz = random() > 0.8 ? 3 : 1.5;
        ctx.fillRect(random() * s, random() * s, sz, sz);
      }
    };

    const drawHatch = (ctx, s, alpha = 0.16, step = 10) => {
      if (!useHatch) return;
      ctx.strokeStyle = `rgba(0,0,0,${alpha})`;
      ctx.lineWidth = 1.6;
      for (let i = -s; i < s * 2; i += step) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i - s, s);
        ctx.stroke();
      }
    };

    for(const surface of ['sceneWall','sceneMetal']){
      this.textures[surface]=(!useHatch&&!useWear)?null:this._makeCanvasTex(
        (ctx,s)=>drawSurfaceWear(ctx,s,surface==='sceneWall',useWear,useHatch),512);
    }

    // 1. 通用角色/武器战损排线贴图
    this.textures.generic = (!useHatch && !useWear) ? null : this._makeCanvasTex((ctx, s) => {
      ctx.fillStyle = '#f4f4f2';
      ctx.fillRect(0, 0, s, s);
      drawGrain(ctx, s, 1400, 0.18);
      if (useWear) {
        ctx.strokeStyle = 'rgba(0,0,0,0.22)';
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 28; i++) {
          const x = random() * s, y = random() * s;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + (random() - 0.5) * 40, y + (random() - 0.5) * 14);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(0,0,0,0.32)';
        ctx.lineWidth = 8;
        ctx.strokeRect(0, 0, s, s);
      }
      drawHatch(ctx, s, 0.15, 11);
    });

    // 2. 重做旧工业混凝土（强颗粒 + 预制板缝 + 向下水渍流痕 + 墙面裂纹）
    this.textures.concrete = (!useHatch && !useWear) ? null : this._makeCanvasTex((ctx, s) => {
      ctx.fillStyle = '#ecebe6';
      ctx.fillRect(0, 0, s, s);
      drawGrain(ctx, s, 2600, 0.16);

      if (useWear) {
        // 大块污渍云斑（打破纯色平板感）
        for (let i = 0; i < 16; i++) {
          const x = random() * s, y = random() * s, r = 18 + random() * 42;
          const g = ctx.createRadialGradient(x, y, 2, x, y, r);
          g.addColorStop(0, 'rgba(30,28,24,0.14)');
          g.addColorStop(1, 'rgba(30,28,24,0)');
          ctx.fillStyle = g;
          ctx.fillRect(x - r, y - r, r * 2, r * 2);
        }

        // 向下垂流的水渍 / 锈迹条纹
        for (let i = 0; i < 14; i++) {
          const x = random() * s;
          const h = 40 + random() * 140;
          const g = ctx.createLinearGradient(0, 0, 0, h);
          g.addColorStop(0, 'rgba(40,32,24,0.22)');
          g.addColorStop(1, 'rgba(40,32,24,0)');
          ctx.fillStyle = g;
          ctx.fillRect(x, 0, 3 + random() * 6, h);
        }

        // 混凝土预制板接缝 + 伪 AO 暗边
        ctx.strokeStyle = 'rgba(0,0,0,0.34)';
        ctx.lineWidth = 3.5;
        ctx.strokeRect(2, 2, s - 4, s - 4);
        ctx.beginPath();
        ctx.moveTo(0, s / 2); ctx.lineTo(s, s / 2);
        ctx.moveTo(s / 2, 0); ctx.lineTo(s / 2, s / 2);
        ctx.stroke();

        // 锯齿状混凝土裂纹
        ctx.strokeStyle = 'rgba(15,15,15,0.38)';
        ctx.lineWidth = 1.4;
        for (let c = 0; c < 3; c++) {
          let cx = random() * s, cy = random() * s;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          for (let k = 0; k < 5; k++) {
            cx += (random() - 0.5) * 28;
            cy += random() * 24;
            ctx.lineTo(cx, cy);
          }
          ctx.stroke();
        }

        // 模板拉杆孔 + 孔下锈迹
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        [[28, 28], [s - 28, 28], [28, s - 28], [s - 28, s - 28]].forEach(([x, y]) => {
          ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(90,50,25,0.22)';
          ctx.fillRect(x - 2, y + 4, 4, 18);
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
        });
      }
      drawHatch(ctx, s, 0.11, 12);
    });

    // 3. 重工业铆钉钢板（拉丝 + 锈斑 + 粗边框 + 铆钉）
    this.textures.metal = (!useHatch && !useWear) ? null : this._makeCanvasTex((ctx, s) => {
      ctx.fillStyle = '#eaecef';
      ctx.fillRect(0, 0, s, s);
      drawGrain(ctx, s, 1600, 0.16);
      if (useWear) {
        ctx.fillStyle = 'rgba(0,0,0,0.07)';
        for (let y = 0; y < s; y += 3) ctx.fillRect(0, y, s, 1);
        // 边缘铁锈斑
        ctx.fillStyle = 'rgba(110,55,25,0.18)';
        ctx.fillRect(0, 0, s, 14);
        ctx.fillRect(0, s - 14, s, 14);
        ctx.strokeStyle = 'rgba(0,0,0,0.42)';
        ctx.lineWidth = 5;
        ctx.strokeRect(2.5, 2.5, s - 5, s - 5);

        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        for (let x = 18; x < s; x += 40) {
          ctx.beginPath(); ctx.arc(x, 18, 4, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x, s - 18, 4, 0, Math.PI * 2); ctx.fill();
        }
      }
      drawHatch(ctx, s, 0.15, 10);
    });

    // 4. 黄黑工业斜纹警示带（带磨损污渍）
    this.textures.hazard = this._makeCanvasTex((ctx, s) => {
      ctx.fillStyle = '#eab308';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#141418';
      const stripe = 28;
      for (let i = -s; i < s * 2; i += stripe * 2) {
        ctx.beginPath();
        ctx.moveTo(i, 0); ctx.lineTo(i + stripe, 0);
        ctx.lineTo(i + stripe - s, s); ctx.lineTo(i - s, s);
        ctx.closePath(); ctx.fill();
      }
      drawGrain(ctx, s, 450, 0.22);
    }, 128);
  }

  getMaterial(name, hexColor, texType = 'generic') {
    const key = `${name}_${texType}`;
    if (!this.materials.has(key)) {
      const mat = this._buildMat(hexColor, texType);
      this.materials.set(key, { hexColor, texType, mat, meshes: new Set() });
    }
    return this.materials.get(key).mat;
  }

  _buildMat(hexColor, texType = 'generic') {
    const mode = renderConfig.get('shading');
    const scenePart = texType.startsWith('scene');
    const vertexColors = texType === 'operator' || scenePart;
    const surface = scenePart ? (texType.startsWith('sceneWall') ? 'sceneWall' : 'sceneMetal') : texType;
    const map = this.textures[surface] || null;
    const color = new THREE.Color(texType === 'hazard' ? 0xffffff : hexColor);
    // 夜景冷光会压低暖色标线的亮度。仅补偿受光表面，保留墙板的较暗层次。
    if (scenePart && mode !== 'flat') {
      const night=texType.endsWith('Night');
      if(night) color.setRGB(4.2,3.1,2.2);
      else color.multiplyScalar(1.35);
      if(surface==='sceneWall')color.multiplyScalar(.72);
    }

    if (mode === 'toon') {
      return new THREE.MeshToonMaterial({ vertexColors, color, gradientMap: this.toonGradient, map });
    }
    if (mode === 'flat') {
      return new THREE.MeshBasicMaterial({ vertexColors, color, map });
    }
    return new THREE.MeshStandardMaterial({ vertexColors, color, roughness: materialCfg.roughness, metalness: texType === 'metal' ? materialCfg.metalnessMetal : materialCfg.metalnessOther, map });
  }

  createMesh(geo, matName, hexColor, { outline = true, edges = true, texType = 'generic' } = {}) {
    const key = `${matName}_${texType}`;
    const mat = this.getMaterial(matName, hexColor, texType);
    const mesh = new THREE.Mesh(geo, mat);
    const entry=this.materials.get(key);
    entry.meshes.add(mesh);
    this.meshEntries.set(mesh,entry);
    return this.decorateMesh(mesh, { outline, edges });
  }

  decorateMesh(mesh, { outline = true, edges = true } = {}) {
    if (outline) {
      const smoothGeo = buildSmoothOutlineGeometry(mesh.geometry);
      const hull = new THREE.Mesh(smoothGeo, this.outlineMat);
      hull.visible = renderConfig.get('outlineEnabled');
      mesh.add(hull);
      this.outlines.add(hull);
    }
    if (edges) {
      const line = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, materialCfg.edgeThresholdDeg), this.edgeMat);
      line.visible = renderConfig.get('edgeLines');
      mesh.add(line);
      this.edges.add(line);
    }
    return mesh;
  }

  syncOutlines() {
    const enabled = renderConfig.get('outlineEnabled');
    this.outlineMat.uniforms.uOutlineWidth.value = renderConfig.get('outlineWidth');
    this.outlines.forEach(hull => { hull.visible = enabled; });
  }

  syncEdges() {
    const enabled = renderConfig.get('edgeLines');
    this.edges.forEach(line => { line.visible = enabled; });
  }

  // 切图/重复调参后已退场的模型不再留在着色更新集合里。
  prune(){
    for(const [key,entry] of this.materials)if(!entry.meshes.size){
      entry.mat.dispose();
      this.materials.delete(key);
    }
  }
  dispose(){
    if(!this.unsubscribe)return;
    this.unsubscribe();this.unsubscribe=null;
    for(const entry of this.materials.values())entry.mat.dispose();
    this.materials.clear();this.edges.clear();this.outlines.clear();
    this.toonGradient.dispose();this.edgeMat.dispose();this.outlineMat.dispose();
    for(const tex of Object.values(this.textures))tex?.dispose();
    this.textures={};
  }
  releaseTree(root) {
    root.traverse(obj=>{
      this.outlines.delete(obj);
      this.edges.delete(obj);
      this.meshEntries.get(obj)?.meshes.delete(obj);
      this.meshEntries.delete(obj);
    });
    disposeVisualTree(root, new Set([this.outlineMat,this.edgeMat,...Array.from(this.materials.values(),e=>e.mat)]));
  }

  rebuildMaterials() {
    this.materials.forEach((entry) => {
      const oldMat = entry.mat;
      const newMat = this._buildMat(entry.hexColor, entry.texType);
      entry.mat = newMat;
      entry.meshes.forEach(m => { m.material = newMat; });
      oldMat.dispose();
    });
  }
}