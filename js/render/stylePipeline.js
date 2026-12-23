import * as THREE from 'three';
import { renderConfig } from './renderConfig.js';

export class StylePipeline {
  constructor() {
    this.materials = new Map();       // name -> { hexColor, mat, meshes: Set }
    this.outlines = new Set();
    this.edges = new Set();
    this.toonGradient = this._createToonGradient();
    this.outlineMat = new THREE.MeshBasicMaterial({ color: 0x0b0e12, side: THREE.BackSide });
    this.edgeMat = new THREE.LineBasicMaterial({ color: 0x0b0e12, transparent: true, opacity: 0.72 });

    this.texCache = null;
    this._rebuildProceduralTexture();

    renderConfig.subscribe((key) => {
      if (['shading', 'hatching', 'weathering'].includes(key)) {
        this._rebuildProceduralTexture();
        this.rebuildMaterials();
      }
      if (key === 'outlineEnabled' || key === 'outlineWidth') this.syncOutlines();
      if (key === 'edgeLines') this.syncEdges();
    });
  }

  _createToonGradient() {
    const data = new Uint8Array([85, 175, 255]); // 3阶硬切赛璐璐
    const tex = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    return tex;
  }

  // 程序化生成：金属战损划痕 + 漫画斜线排线贴图
  _rebuildProceduralTexture() {
    const useHatch = renderConfig.get('hatching');
    const useWear = renderConfig.get('weathering');
    if (!useHatch && !useWear) {
      this.texCache = null;
      return;
    }

    const size = 256;
    const cvs = document.createElement('canvas');
    cvs.width = cvs.height = size;
    const ctx = cvs.getContext('2d');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);

    if (useWear) {
      // 金属微噪点与边缘磨损斑
      for (let i = 0; i < 650; i++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        const r = Math.random() * 2.2;
        ctx.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.12)';
        ctx.fillRect(x, y, r, r);
      }
      // 细划痕
      ctx.strokeStyle = 'rgba(0,0,0,0.16)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 28; i++) {
        const x = Math.random() * size;
        const y = Math.random() * size;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (Math.random() - 0.5) * 32, y + (Math.random() - 0.5) * 10);
        ctx.stroke();
      }
      // 边缘暗化（模拟 AO 接缝）
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 8;
      ctx.strokeRect(0, 0, size, size);
    }

    if (useHatch) {
      // 漫画风 45° 斜向排线
      ctx.strokeStyle = 'rgba(0,0,0,0.13)';
      ctx.lineWidth = 1.5;
      for (let i = -size; i < size * 2; i += 10) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i - size, size);
        ctx.stroke();
      }
    }

    const tex = new THREE.CanvasTexture(cvs);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    this.texCache = tex;
  }

  getMaterial(name, hexColor) {
    if (!this.materials.has(name)) {
      const mat = this._buildMat(hexColor);
      this.materials.set(name, { hexColor, mat, meshes: new Set() });
    }
    return this.materials.get(name).mat;
  }

  _buildMat(hexColor) {
    const mode = renderConfig.get('shading');
    const map = this.texCache || null;
    if (mode === 'toon') {
      return new THREE.MeshToonMaterial({ color: hexColor, gradientMap: this.toonGradient, map });
    }
    if (mode === 'flat') {
      return new THREE.MeshBasicMaterial({ color: hexColor, map });
    }
    return new THREE.MeshStandardMaterial({ color: hexColor, roughness: 0.68, metalness: 0.25, map });
  }

  // 创建并自动注册到材质池（保证 F9 切换着色时实时生效）
  createMesh(geo, matName, hexColor, { outline = true, edges = true } = {}) {
    const mat = this.getMaterial(matName, hexColor);
    const mesh = new THREE.Mesh(geo, mat);
    this.materials.get(matName).meshes.add(mesh);
    return this.decorateMesh(mesh, { outline, edges });
  }

  decorateMesh(mesh, { outline = true, edges = true } = {}) {
    if (outline) {
      const hull = new THREE.Mesh(mesh.geometry, this.outlineMat);
      const s = 1 + renderConfig.get('outlineWidth');
      hull.scale.set(s, s, s);
      hull.visible = renderConfig.get('outlineEnabled');
      mesh.add(hull);
      this.outlines.add(hull);
    }
    if (edges) {
      const line = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 25), this.edgeMat);
      line.visible = renderConfig.get('edgeLines');
      mesh.add(line);
      this.edges.add(line);
    }
    return mesh;
  }

  syncOutlines() {
    const enabled = renderConfig.get('outlineEnabled');
    const s = 1 + renderConfig.get('outlineWidth');
    this.outlines.forEach(hull => {
      hull.visible = enabled;
      hull.scale.set(s, s, s);
    });
  }

  syncEdges() {
    const enabled = renderConfig.get('edgeLines');
    this.edges.forEach(line => { line.visible = enabled; });
  }

  rebuildMaterials() {
    this.materials.forEach((entry) => {
      const oldMat = entry.mat;
      const newMat = this._buildMat(entry.hexColor);
      entry.mat = newMat;
      entry.meshes.forEach(m => { m.material = newMat; });
      oldMat.dispose();
    });
  }
}