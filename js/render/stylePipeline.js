import * as THREE from 'three';
import { renderConfig } from './renderConfig.js';

/**
 * 为任意几何体计算平滑顶点法线（用于背面剔除的等宽法线外扩描边，无接缝开裂）
 */
function buildSmoothOutlineGeometry(srcGeo) {
  const geo = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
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

export class StylePipeline {
  constructor() {
    this.materials = new Map(); // name -> { hexColor, texType, mat, meshes: Set }
    this.outlines = new Set();
    this.edges = new Set();

    this.toonGradient = this._createToonGradient();
    this.outlineMat = new THREE.ShaderMaterial({
      uniforms: {
        uOutlineWidth: { value: renderConfig.get('outlineWidth') },
        uColor: { value: new THREE.Color(0x0b0e12) }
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

    this.edgeMat = new THREE.LineBasicMaterial({ color: 0x0b0e12, transparent: true, opacity: 0.78 });

    this.textures = {};
    this._rebuildAllTextures();

    renderConfig.subscribe((key) => {
      if (['shading', 'hatching', 'weathering'].includes(key)) {
        this._rebuildAllTextures();
        this.rebuildMaterials();
      }
      if (key === 'outlineEnabled' || key === 'outlineWidth') this.syncOutlines();
      if (key === 'edgeLines') this.syncEdges();
    });
  }

  _createToonGradient() {
    const data = new Uint8Array([95, 185, 255]); // 3阶硬切赛璐璐，暗部不过度死黑
    const tex = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    return tex;
  }

  _makeCanvasTex(drawFn, size = 256) {
    const cvs = document.createElement('canvas');
    cvs.width = cvs.height = size;
    const ctx = cvs.getContext('2d');
    drawFn(ctx, size);
    const tex = new THREE.CanvasTexture(cvs);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  }

  _rebuildAllTextures() {
    Object.values(this.textures).forEach(t => t && t.dispose());
    const useHatch = renderConfig.get('hatching');
    const useWear = renderConfig.get('weathering');

    const drawHatch = (ctx, s, alpha = 0.11) => {
      if (!useHatch) return;
      ctx.strokeStyle = `rgba(0,0,0,${alpha})`;
      ctx.lineWidth = 1.5;
      for (let i = -s; i < s * 2; i += 12) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i - s, s);
        ctx.stroke();
      }
    };

    // 1. 通用角色/武器战损排线贴图
    this.textures.generic = (!useHatch && !useWear) ? null : this._makeCanvasTex((ctx, s) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, s, s);
      if (useWear) {
        for (let i = 0; i < 450; i++) {
          ctx.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.12)';
          ctx.fillRect(Math.random() * s, Math.random() * s, 2, 2);
        }
        ctx.strokeStyle = 'rgba(0,0,0,0.14)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 20; i++) {
          const x = Math.random() * s, y = Math.random() * s;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + (Math.random() - 0.5) * 34, y + (Math.random() - 0.5) * 10);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(0,0,0,0.22)';
        ctx.lineWidth = 6;
        ctx.strokeRect(0, 0, s, s);
      }
      drawHatch(ctx, s, 0.11);
    });

    // 2. 工业混凝土（墙面/平台：水泥板缝 + 铆孔 + 污渍）
    this.textures.concrete = (!useHatch && !useWear) ? null : this._makeCanvasTex((ctx, s) => {
      ctx.fillStyle = '#f8f9fa';
      ctx.fillRect(0, 0, s, s);
      if (useWear) {
        for (let i = 0; i < 900; i++) {
          ctx.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.08)';
          ctx.fillRect(Math.random() * s, Math.random() * s, 3, 3);
        }
        // 混凝土预制板接缝
        ctx.strokeStyle = 'rgba(0,0,0,0.20)';
        ctx.lineWidth = 3;
        ctx.strokeRect(1.5, 1.5, s - 3, s - 3);
        ctx.beginPath();
        ctx.moveTo(0, s / 2); ctx.lineTo(s, s / 2);
        ctx.moveTo(s / 2, 0); ctx.lineTo(s / 2, s / 2);
        ctx.stroke();
        // 模板拉杆孔
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        [[28, 28], [s - 28, 28], [28, s - 28], [s - 28, s - 28]].forEach(([x, y]) => {
          ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
        });
      }
      drawHatch(ctx, s, 0.08);
    });

    // 3. 铆钉钢板（防爆门/钢梁/单向铁架）
    this.textures.metal = (!useHatch && !useWear) ? null : this._makeCanvasTex((ctx, s) => {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, s, s);
      if (useWear) {
        // 横向拉丝
        ctx.fillStyle = 'rgba(0,0,0,0.04)';
        for (let y = 0; y < s; y += 4) ctx.fillRect(0, y, s, 1);
        ctx.strokeStyle = 'rgba(0,0,0,0.28)';
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, s - 4, s - 4);
        // 四角铆钉
        ctx.fillStyle = 'rgba(0,0,0,0.42)';
        for (let x = 18; x < s; x += 44) {
          ctx.beginPath(); ctx.arc(x, 16, 3.5, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(x, s - 16, 3.5, 0, Math.PI * 2); ctx.fill();
        }
      }
      drawHatch(ctx, s, 0.12);
    });

    // 4. 黄黑工业斜纹警示带
    this.textures.hazard = this._makeCanvasTex((ctx, s) => {
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, 0, s, s);
      ctx.fillStyle = '#18181b';
      const stripe = 32;
      for (let i = -s; i < s * 2; i += stripe * 2) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + stripe, 0);
        ctx.lineTo(i + stripe - s, s);
        ctx.lineTo(i - s, s);
        ctx.closePath();
        ctx.fill();
      }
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
    const map = this.textures[texType] || null;
    const color = texType === 'hazard' ? 0xffffff : hexColor;

    if (mode === 'toon') {
      return new THREE.MeshToonMaterial({ color, gradientMap: this.toonGradient, map });
    }
    if (mode === 'flat') {
      return new THREE.MeshBasicMaterial({ color, map });
    }
    return new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: texType === 'metal' ? 0.35 : 0.12, map });
  }

  createMesh(geo, matName, hexColor, { outline = true, edges = true, texType = 'generic' } = {}) {
    const key = `${matName}_${texType}`;
    const mat = this.getMaterial(matName, hexColor, texType);
    const mesh = new THREE.Mesh(geo, mat);
    this.materials.get(key).meshes.add(mesh);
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
      const line = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 28), this.edgeMat);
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