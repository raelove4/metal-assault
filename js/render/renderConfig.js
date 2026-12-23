const DEFAULT_CONFIG = {
  renderBackend: '3d',        // '3d' | '2d'
  shading: 'toon',            // 'toon' | 'pbr' | 'flat'
  hatching: true,             // 暗部斜线排线
  weathering: true,           // 强颗粒感、裂纹、铁锈流痕与战损
  outlineEnabled: true,       // 粗黑外描边 (法线外扩 Shader)
  outlineWidth: 0.024,        // 世界单位描边粗细
  edgeLines: true,            // 内部硬边结构线
  lightingPreset: 'auto',     // 'auto' | 'day' | 'night'
  godRays: true,              // 体积光束 / 吊灯光锥
  dustParticles: true,        // 空气沙尘 / 工业微粒
  cameraMode: '3d_inspect',   // 默认开启 3D 斜角视角
};

class RenderConfigStore {
  constructor() {
    this.data = { ...DEFAULT_CONFIG };
    this._listeners = new Set();
  }

  get(key) { return this.data[key]; }

  set(key, value) {
    if (this.data[key] === value) return;
    this.data[key] = value;
    this._listeners.forEach(fn => fn(key, value, this.data));
  }

  subscribe(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  exportJSON() {
    return JSON.stringify(this.data, null, 2);
  }
}

export const renderConfig = new RenderConfigStore();