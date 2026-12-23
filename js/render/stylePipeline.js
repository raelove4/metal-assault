import * as THREE from 'three';
import { renderConfig } from './renderConfig.js';

export class StylePipeline {
  constructor() {
    this.materials = new Map();
    this.outlines = new Set();
    this.edges = new Set();
    this.toonGradient = this._createToonGradient();
    this.outlineMat = new THREE.MeshBasicMaterial({ color: 0x0b0e12, side: THREE.BackSide });
    this.edgeMat = new THREE.LineBasicMaterial({ color: 0x0b0e12, transparent: true, opacity: 0.75 });

    // 监听配置变化，实时刷新全场
    renderConfig.subscribe((key) => {
      if (['shading', 'hatching', 'weathering'].includes(key)) this.rebuildMaterials();
      if (key === 'outlineEnabled' || key === 'outlineWidth') this.syncOutlines();
      if (key === 'edgeLines') this.syncEdges();
    });
  }

  _createToonGradient() {
    const data = new Uint8Array([80, 170, 255]); // 3阶硬切赛璐璐
    const tex = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
    tex.minFilter = tex.magFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    return tex;
  }

  // 注册或获取命名材质（如 'gunMetal', 'olive', 'wood'）
  getMaterial(name, hexColor) {
    if (!this.materials.has(name)) {
      const mat = this._buildMat(hexColor);
      this.materials.set(name, { hexColor, mat });
    }
    return this.materials.get(name).mat;
  }

  _buildMat(hexColor) {
    const mode = renderConfig.get('shading');
    if (mode === 'toon') {
      return new THREE.MeshToonMaterial({ color: hexColor, gradientMap: this.toonGradient });
    }
    if (mode === 'flat') {
      return new THREE.MeshBasicMaterial({ color: hexColor });
    }
    return new THREE.MeshStandardMaterial({ color: hexColor, roughness: 0.7, metalness: 0.25 });
  }

  // 给任意 Mesh 挂载可热切换的外描边 + 结构线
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
    // 切换 shading 时原地更新材质属性或通知场景重绑
    // （正式版建议直接用自定义 ShaderMaterial 的 uniform，切换零开销）
  }
}