const DEFAULT_CONFIG = {
  renderBackend: '3d',      // '3d' | '2d'
  shading: 'toon',          // 'toon' | 'pbr' | 'flat'
  hatching: true,           // 暗部斜线排线
  weathering: true,         // 金属战损与混凝土肌理
  outlineEnabled: true,     // 粗黑外描边 (法线外扩 Shader)
  outlineWidth: 0.022,      // 世界单位描边粗细 (0.01 ~ 0.05)
  edgeLines: true,          // 内部硬边结构线
  lightingPreset: 'auto',   // 'auto'(跟随地图) | 'day'(强制白天) | 'night'(强制夜晚)
  godRays: true,            // 体积光束 / 工矿吊灯光锥
  cameraMode: '2d_ortho',   // '2d_ortho' | '3d_inspect'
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