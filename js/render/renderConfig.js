const DEFAULT_CONFIG = {
  renderBackend: '3d',      // '3d' | '2d'（方便随时切回旧渲染对比）
  shading: 'toon',          // 'toon' | 'pbr' | 'flat'
  hatching: true,           // 暗部斜线排线
  weathering: true,         // 金属战损划痕
  outlineEnabled: true,     // 粗黑外描边 (Inverted Hull)
  outlineWidth: 0.035,      // 描边粗细
  edgeLines: true,          // 内部硬边结构线
  lightingPreset: 'desert', // 'desert' | 'night'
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