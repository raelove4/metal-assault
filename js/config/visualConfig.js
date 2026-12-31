// Task13：画面与 HUD 的可维护默认值（无 DOM、无 WebGL 依赖）。
// 镜头前瞻/平滑等影响操作的参数继续由 GAMEPLAY_CONFIG.camera 与 F8 管理。
export const VIEW_CONFIG = Object.freeze({ width: 1180, height: 664, zoom: 1.48 });
export const VISUAL_CONFIG = {
  renderer: {
    worldScale: 0.02, // 游戏像素 -> 3D 单位；场景资产与地图装饰使用同一比例
    pixelRatioCap: 2, antialias: true, maxFrameStepSec: 0.05,
    camera: { near: 0.1, far: 200, orthoDistance: 50, inspectOffsetX: 1.8, inspectOffsetY: 1.5, inspectDistance: 48 },
    shadow: { mapSize: 1024, near: 1, far: 60, span: 16, bias: -0.0015, sunOffset: [10, 18, 14] }
  },
  materials: {
    toonSteps: [95, 185, 255], outlineColor: 0x0b0e12, edgeOpacity: 0.78, edgeThresholdDeg: 28,
    textureSize: 256, anisotropy: 4, roughness: 0.65, metalnessMetal: 0.35, metalnessOther: 0.12
  },
  lighting: {
    day: {
      indoor: { background:0x263140, sky:0xcbd5e1, ground:0x334155, hemi:0.72, keyColor:0xe2e8f0, key:1.15 },
      outdoor:{ background:0xd8c39e, sky:0xfff8e7, ground:0x7c6a53, hemi:0.95, keyColor:0xfff1d0, key:1.65 },
      rimColor:0x93c5fd, rim:0.35, outdoorRayOpacity:0.12, indoorRayOpacity:0.08
    },
    night: {
      indoor: { background:0x0e1420, sky:0x60a5fa, ground:0x111827, hemi:0.34, keyColor:0x93c5fd, key:0.35 },
      outdoor:{ background:0x0b1324, sky:0x60a5fa, ground:0x111827, hemi:0.42, keyColor:0x93c5fd, key:0.62 },
      rimColor:0x38bdf8, rim:0.32, outdoorRayOpacity:0.08, indoorRayOpacity:0.13
    },
    localLightDayMultiplier: 0.25, localLightDecay: 1.45
  },
  dust: { count:140, span:[34,18,6], color:0xfde68a, driftX:0.65, driftY:0.18 },
  flash: { poolSize:4, color:0xffaa33, spriteColor:0xfff3b0, distance:7.5, decay:1.5, intensity:9.5, lifetimeSec:0.075 },
  fx: {
    eliminationShake:7,
    explosion: { shake:12, radiusPx:650, falloffPx:800, hitStopSec:0.03 },
    screenShakeDecay:38, hitMarkerSec:0.16, floatTextFadeRate:1.8,
    blastRingSec:0.38, blastFillOpacity:0.14, blastEdgeOpacity:0.85, blastWaveOpacity:0.9
  },
  smokeInsideAlpha: 0.09, // 进入烟区后单层烟雾的不透明度倍率
  hud: {
    announcements: {
      revenge: { title:'🔥 复仇成功 REVENGE!', sub:'成功淘汰宿敌 {name}', color:'#f97316', durationSec:2.2 },
      multi: {
        2: { title:'双杀 DOUBLE KILL!', sub:'势不可挡', color:'#38bdf8', durationSec:1.9 },
        3: { title:'三杀 TRIPLE KILL!', sub:'战场主宰', color:'#c084fc', durationSec:2.1 }
      },
      ultra: { minimum:4, title:'超神连杀 ULTRA KILL!', sub:'{count} 连瞬间淘汰', color:'#facc15', durationSec:2.3 },
      streak: {
        3: { title:'大杀特杀 (3连杀)', sub:'保持火力压制', color:'#4ade80', durationSec:1.8 },
        5: { title:'无人能挡 (5连杀)', sub:'传奇战术兵', color:'#facc15', durationSec:2 }
      }
    },
    messages: { goSec:1, roundSec:2.3, toastSec:0.85, weaponSec:0.8, emptySwapSec:0.9 },
    timerWarningSec:30,
    hardpoint:{
      pxPerMeter:26,layerPx:46,
      colors:{neutral:'#c4cdd7',blue:'#66caff',red:'#ff8187',contested:'#ffb336',
        preview:'#59efed',overtime:'#ffbd52',alert:'#ff656b'}
    },
    score:{ width:326, height:60, top:8, teamOffset:73 },
    minimap:{ width:240, height:64, right:14, top:12, selfDot:3.6, otherDot:2.7 },
    killFeed:{ maxEntries:5, lifetimeSec:5.5, fadeSec:0.8, topGap:10, rowHeight:26, rowGap:6 },
    bottom:{ height:62, bottom:0, marginX:10, slotSize:68, slotGap:5, statWidth:115, statGap:12 },
    lowAmmoRatio:0.25,
    scoreboard:{ width:1020, rowHeight:48 },
    tacticalMap:{ width:860, height:440, padX:24, padTop:44, padBottom:38 },
    scope:{ innerRadius:120, outerWidthRatio:0.65, opacity:0.54 },
    crosshair:{ gapBase:6, spreadScale:140, armLength:8, scopeLength:42, scopeGap:6, scopeDot:2.2 },
    fps:{ sampleMs:400, goodAt:55, okAt:30 }
  },
  editor: { initialZoom:0.65, openingZoom:0.62, minZoom:0.25, maxZoom:2.5, zoomIn:1.12, zoomOut:0.89 }
};

export const QUALITY_PRESETS = {
  low:    { shading:'flat', outlineEnabled:false, edgeLines:false, hatching:false, weathering:false, shadowsEnabled:false, pointLightsEnabled:false, godRays:false, dustParticles:false },
  medium: { shading:'toon', outlineEnabled:true, edgeLines:true, hatching:false, weathering:true, shadowsEnabled:false, pointLightsEnabled:true, godRays:false, dustParticles:false },
  high:   { shading:'toon', outlineEnabled:true, edgeLines:true, hatching:true, weathering:true, shadowsEnabled:true, pointLightsEnabled:true, godRays:true, dustParticles:false },
  ultra:  { shading:'toon', outlineEnabled:true, edgeLines:true, hatching:true, weathering:true, shadowsEnabled:true, pointLightsEnabled:true, godRays:true, dustParticles:true }
};

// F9 动态字段；不含游戏缩放、雷达距离、碰撞或武器/地图数值。
const defaultQualityPreset='ultra';
export const DEFAULT_RENDER_SETTINGS = Object.freeze({
  renderBackend:'3d', qualityPreset:defaultQualityPreset, ...QUALITY_PRESETS[defaultQualityPreset],
  outlineWidth:0.024, lightingPreset:'auto', showFps:true, cameraMode:'3d_inspect',
  lightingIntensityScale:1, dustOpacity:0.42, dustSize:0.075
});
export const GRAPHICS_SLIDERS = Object.freeze({
  outlineWidth:{min:0.01,max:0.05,step:0.002,digits:3,label:'描边粗细'},
  lightingIntensityScale:{min:0.4,max:1.6,step:0.05,digits:2,label:'全局光照倍率'},
  dustOpacity:{min:0,max:0.8,step:0.01,digits:2,label:'沙尘透明度'},
  dustSize:{min:0.025,max:0.15,step:0.005,digits:3,label:'沙尘粒径'}
});
