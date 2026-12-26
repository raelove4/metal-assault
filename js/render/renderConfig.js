import { DEFAULT_RENDER_SETTINGS, QUALITY_PRESETS, GRAPHICS_SLIDERS } from '../config/visualConfig.js';
export { QUALITY_PRESETS };
const QUALITY_KEYS = Object.keys(QUALITY_PRESETS.ultra);
const ENUMS = {
  renderBackend:['2d','3d'], cameraMode:['3d_inspect','2d_ortho'],
  lightingPreset:['auto','day','night'], shading:['toon','pbr','flat']
};
export class RenderConfigStore {
  constructor() {
    this.data = {...DEFAULT_RENDER_SETTINGS};
    this._listeners = new Set();
  }
  get(key) { return this.data[key]; }
  set(key,value) {
    if (!Object.hasOwn(DEFAULT_RENDER_SETTINGS,key) || key==='qualityPreset') return false;
    if (ENUMS[key] && !ENUMS[key].includes(value)) return false;
    if (typeof DEFAULT_RENDER_SETTINGS[key]==='boolean' && typeof value!=='boolean') return false;
    if (GRAPHICS_SLIDERS[key]) {
      const {min,max,step,digits}=GRAPHICS_SLIDERS[key];
      if (typeof value!=='number'||!Number.isFinite(value)) return false;
      value=Number((min+Math.round((Math.max(min,Math.min(max,value))-min)/step)*step).toFixed(digits));
    }
    const patch = {[key]:value};
    if (QUALITY_KEYS.includes(key) && value!==this.data[key]) patch.qualityPreset='custom';
    this._commit(patch);
    return true;
  }
  applyQualityPreset(level) {
    if (!Object.hasOwn(QUALITY_PRESETS,level)) return false;
    this._commit({...QUALITY_PRESETS[level], qualityPreset:level});
    return true;
  }
  reset() { this._commit(DEFAULT_RENDER_SETTINGS); }
  _commit(patch) {
    const keys=Object.keys(patch).filter(k=>this.data[k]!==patch[k]);
    if (!keys.length) return;
    Object.assign(this.data,patch);
    // 质量预设/重置为单次原子事务；纹理与场景不会被重复重建。
    const key=keys.length===1?keys[0]:'batch';
    this._listeners.forEach(fn=>fn(key,this.data[key],this.data,new Set(keys)));
  }
  subscribe(fn) {
    this._listeners.add(fn);
    return ()=>this._listeners.delete(fn);
  }
  exportJSON() { return JSON.stringify(this.data,null,2); }
}
export const renderConfig = new RenderConfigStore();
