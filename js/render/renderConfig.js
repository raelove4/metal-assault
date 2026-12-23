export const QUALITY_PRESETS = {
  low: {
    shading: 'flat', outlineEnabled: false, edgeLines: false,
    hatching: false, weathering: false, shadowsEnabled: false,
    pointLightsEnabled: false, godRays: false, dustParticles: false
  },
  medium: {
    shading: 'toon', outlineEnabled: true, edgeLines: true,
    hatching: false, weathering: true, shadowsEnabled: false,
    pointLightsEnabled: true, godRays: false, dustParticles: false
  },
  high: {
    shading: 'toon', outlineEnabled: true, edgeLines: true,
    hatching: true, weathering: true, shadowsEnabled: true,
    pointLightsEnabled: true, godRays: true, dustParticles: false
  },
  ultra: {
    shading: 'toon', outlineEnabled: true, edgeLines: true,
    hatching: true, weathering: true, shadowsEnabled: true,
    pointLightsEnabled: true, godRays: true, dustParticles: true
  }
};

const DEFAULT_CONFIG = {
  renderBackend: '3d',
  qualityPreset: 'ultra',
  shading: 'toon',
  hatching: true,
  weathering: true,
  outlineEnabled: true,
  outlineWidth: 0.024,
  edgeLines: true,
  shadowsEnabled: true,
  pointLightsEnabled: true,
  lightingPreset: 'auto',
  godRays: true,
  dustParticles: true,
  showFps: true,
  cameraMode: '3d_inspect',
};

const QUALITY_KEYS = new Set(Object.keys(QUALITY_PRESETS.ultra));

class RenderConfigStore {
  constructor() {
    this.data = { ...DEFAULT_CONFIG };
    this._listeners = new Set();
    this._applyingPreset = false;
  }

  get(key) { return this.data[key]; }

  set(key, value) {
    if (this.data[key] === value) return;
    this.data[key] = value;
    if (!this._applyingPreset && QUALITY_KEYS.has(key) && this.data.qualityPreset !== 'custom') {
      this.data.qualityPreset = 'custom';
      this._emit('qualityPreset', 'custom');
    }
    this._emit(key, value);
  }

  applyQualityPreset(level) {
    const preset = QUALITY_PRESETS[level];
    if (!preset) return;
    this._applyingPreset = true;
    this.data.qualityPreset = level;
    for (const [k, v] of Object.entries(preset)) {
      if (this.data[k] !== v) {
        this.data[k] = v;
        this._emit(k, v);
      }
    }
    this._applyingPreset = false;
    this._emit('qualityPreset', level);
  }

  _emit(key, value) {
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