import { renderIssues } from './renderIssues.js';
import { GRAPHICS_SLIDERS, VISUAL_CONFIG } from '../config/visualConfig.js';
import { renderConfig } from './renderConfig.js';

export function initDevGraphicsPanel() {
  // ===== 1. 实时 FPS 监控浮窗（2D/3D 模式通用，受 showFps 控制） =====
  const fpsBadge = document.createElement('div');
  fpsBadge.id = 'fps-monitor-badge';
  fpsBadge.style.cssText = `
    position: fixed; top: 10px; left: 120px; z-index: 9998;
    background: rgba(15, 18, 24, 0.88); color: #4ade80;
    border: 2px solid #000; box-shadow: 2px 2px 0 #000;
    padding: 3px 8px; font: bold 12px monospace; pointer-events: none;
    display: ${renderConfig.get('showFps') ? 'block' : 'none'};
  `;
  fpsBadge.textContent = 'FPS --';
  document.body.appendChild(fpsBadge);

  let frames = 0;
  let lastFpsTime = performance.now();
  function tickFps(now) {
    frames++;
    if (now - lastFpsTime >= VISUAL_CONFIG.hud.fps.sampleMs) {
      const fps = Math.round((frames * 1000) / (now - lastFpsTime));
      fpsBadge.textContent = `FPS ${fps}`;
      fpsBadge.style.color = fps >= VISUAL_CONFIG.hud.fps.goodAt ? '#4ade80' : (fps >= VISUAL_CONFIG.hud.fps.okAt ? '#facc15' : '#ef4444');
      frames = 0;
      lastFpsTime = now;
    }
    requestAnimationFrame(tickFps);
  }
  requestAnimationFrame(tickFps);

  // ===== 2. F9 开发者画面设置面板 =====
  const extraSliders = Object.entries(GRAPHICS_SLIDERS).filter(([key])=>key!=='outlineWidth').map(([key,field])=>`<label style="display:block; margin:4px 0;">
    ${field.label} <input type="range" id="g-${key}" min="${field.min}" max="${field.max}" step="${field.step}" style="width:88px; vertical-align:middle;"> <span id="g-${key}-val"></span></label>`).join('');
  const isDevUrl = new URLSearchParams(location.search).has('gfx');
  const panel = document.createElement('div');
  panel.id = 'dev-graphics-panel';
  panel.style.cssText = `
    position: fixed; top: 12px; right: 12px; z-index: 9999; width: 270px; max-height:calc(100vh - 24px); overflow-y:auto;
    background: rgba(15, 18, 22, 0.95); color: #e5e7eb; border: 2px solid #000;
    box-shadow: 4px 4px 0 #000; padding: 10px 12px; font: 12px/1.6 monospace;
    display: ${isDevUrl ? 'block' : 'none'}; user-select: none;
  `;

  panel.innerHTML = `
    <div style="font-weight:bold; margin-bottom:8px; color:#f59e0b; border-bottom:1px solid #334155; padding-bottom:4px;">
      DEV GRAPHICS (F9 显隐) · P03-02V-12A
    </div>

    <div style="margin-bottom:6px;">
      <div id="g-issue" hidden>
        <strong style="color:#fbbf24">最近一次 3D 异常</strong>
        <pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:155px;overflow:auto;user-select:text"></pre>
        <button id="g-retry" type="button">重试 3D 和角色模型</button>
      </div>
      图像等级:
      <select id="g-quality" style="background:#1e293b; color:#facc15; font-weight:bold; border:1px solid #475569;">
        <option value="low">低 (Low · 极速)</option>
        <option value="medium">中 (Medium · 均衡)</option>
        <option value="high">高 (High · 推荐)</option>
        <option value="ultra">极高 (Ultra · 全特效)</option>
        <option value="custom" disabled>自定义 (Custom)</option>
      </select>
    </div>

    <div style="margin-bottom:6px;">
      渲染引擎:
      <select id="g-backend" style="background:#1e293b; color:#fff; border:1px solid #475569;">
        <option value="3d">3D (Three.js 2.5D)</option>
        <option value="2d">2D (原版 Canvas)</option>
      </select>
    </div>

    <div style="margin-bottom:6px;">
      相机视角:
      <select id="g-camera" style="background:#1e293b; color:#fff; border:1px solid #475569;">
        <option value="3d_inspect">3D 斜角实战</option>
        <option value="2d_ortho">2D 严格正交</option>
      </select>
    </div>

    <div style="margin-bottom:6px;">
      昼夜光照:
      <select id="g-lighting" style="background:#1e293b; color:#fff; border:1px solid #475569;">
        <option value="auto">跟随地图 (Auto)</option>
        <option value="day">强制白天 (Day)</option>
        <option value="night">强制夜晚 (Night)</option>
      </select>
    </div>

    <div style="margin-bottom:8px;">
      着色风格:
      <select id="g-shading" style="background:#1e293b; color:#fff; border:1px solid #475569;">
        <option value="toon">Toon 赛璐璐</option>
        <option value="pbr">PBR 标准光照</option>
        <option value="flat">Flat 纯色</option>
      </select>
    </div>

    <label style="display:block; cursor:pointer;"><input type="checkbox" id="g-outline"> 粗黑外描边 (Outline)</label>
    <div style="margin:2px 0 5px 18px; font-size:11px; color:#94a3b8;">
      粗细 <input type="range" id="g-outline-w" min="${GRAPHICS_SLIDERS.outlineWidth.min}" max="${GRAPHICS_SLIDERS.outlineWidth.max}" step="${GRAPHICS_SLIDERS.outlineWidth.step}" style="width:110px; vertical-align:middle;">
      <span id="g-outline-val"></span>
    </div>
    <label style="display:block; cursor:pointer;"><input type="checkbox" id="g-edges"> 内部结构棱线 (Edges)</label>
    <label style="display:block; cursor:pointer;"><input type="checkbox" id="g-hatch"> 暗部斜线排线 (Hatching)</label>
    <label style="display:block; cursor:pointer;"><input type="checkbox" id="g-wear"> 战损颗粒肌理 (Weathering)</label>
    <label style="display:block; cursor:pointer;"><input type="checkbox" id="g-shadows"> 实时投影 (Shadows)</label>
    <label style="display:block; cursor:pointer;"><input type="checkbox" id="g-plights"> 场景点光源 (Point Lights)</label>
    <label style="display:block; cursor:pointer;"><input type="checkbox" id="g-rays"> 体积光束 / 光锥 (God Rays)</label>
    <label style="display:block; cursor:pointer;"><input type="checkbox" id="g-dust"> 空气沙尘微粒 (Dust)</label>
    <label style="display:block; cursor:pointer; margin:6px 0 10px; color:#4ade80; border-top:1px solid #334155; padding-top:4px;">
      <input type="checkbox" id="g-fps"> 显示实时帧数 (FPS)
    </label>

    ${extraSliders}
    <div style="font-size:10px;color:#94a3b8;">光照与沙尘数值适用于 3D；2D 保留原版绘制，镜头手感/玩法数值仍在 F8。</div>
    <button id="g-reset" style="width:100%; padding:5px; margin:6px 0; cursor:pointer; background:#334155; color:white;">恢复全部画面默认值</button>
    <button id="g-export" style="width:100%; padding:5px; cursor:pointer; background:#f59e0b; color:#000; font-weight:bold; border:1px solid #000;">
      复制当前配置 JSON
    </button>
  `;
  document.body.appendChild(panel);

  const $ = (id) => panel.querySelector(id);
  renderIssues.addEventListener('issue',({detail})=>{
    $('#g-issue').hidden=false;
    $('#g-issue pre').textContent=detail;
  });
  $('#g-retry').onclick=()=>{
    renderIssues.dispatchEvent(new Event('retry'));
    renderConfig.set('renderBackend','3d');
  };
  const syncUI = () => {
    $('#g-quality').value   = renderConfig.get('qualityPreset');
    $('#g-backend').value   = renderConfig.get('renderBackend');
    $('#g-camera').value    = renderConfig.get('cameraMode');
    $('#g-lighting').value  = renderConfig.get('lightingPreset');
    $('#g-shading').value   = renderConfig.get('shading');
    $('#g-outline').checked = renderConfig.get('outlineEnabled');
    $('#g-outline-w').value = renderConfig.get('outlineWidth');
    $('#g-outline-val').textContent = Number(renderConfig.get('outlineWidth')).toFixed(3);
    $('#g-edges').checked   = renderConfig.get('edgeLines');
    $('#g-hatch').checked   = renderConfig.get('hatching');
    $('#g-wear').checked    = renderConfig.get('weathering');
    $('#g-shadows').checked = renderConfig.get('shadowsEnabled');
    $('#g-plights').checked = renderConfig.get('pointLightsEnabled');
    $('#g-rays').checked    = renderConfig.get('godRays');
    $('#g-dust').checked    = renderConfig.get('dustParticles');
    $('#g-fps').checked     = renderConfig.get('showFps');
    fpsBadge.style.display  = renderConfig.get('showFps') ? 'block' : 'none';
    for (const [key,field] of Object.entries(GRAPHICS_SLIDERS)) {
      if (key==='outlineWidth') continue;
      $('#g-'+key).value=renderConfig.get(key);
      $('#g-'+key+'-val').textContent=renderConfig.get(key).toFixed(field.digits);
    }
  };
  syncUI();
  renderConfig.subscribe(syncUI);

  $('#g-quality').onchange  = e => { if (e.target.value !== 'custom') renderConfig.applyQualityPreset(e.target.value); };
  $('#g-backend').onchange  = e => renderConfig.set('renderBackend', e.target.value);
  $('#g-camera').onchange   = e => renderConfig.set('cameraMode', e.target.value);
  $('#g-lighting').onchange = e => renderConfig.set('lightingPreset', e.target.value);
  $('#g-shading').onchange  = e => renderConfig.set('shading', e.target.value);
  $('#g-outline').onchange  = e => renderConfig.set('outlineEnabled', e.target.checked);
  $('#g-outline-w').oninput = e => renderConfig.set('outlineWidth', parseFloat(e.target.value));
  $('#g-edges').onchange    = e => renderConfig.set('edgeLines', e.target.checked);
  $('#g-hatch').onchange    = e => renderConfig.set('hatching', e.target.checked);
  $('#g-wear').onchange     = e => renderConfig.set('weathering', e.target.checked);
  $('#g-shadows').onchange  = e => renderConfig.set('shadowsEnabled', e.target.checked);
  $('#g-plights').onchange  = e => renderConfig.set('pointLightsEnabled', e.target.checked);
  $('#g-rays').onchange     = e => renderConfig.set('godRays', e.target.checked);
  $('#g-dust').onchange     = e => renderConfig.set('dustParticles', e.target.checked);
  $('#g-fps').onchange      = e => renderConfig.set('showFps', e.target.checked);

  for (const key of Object.keys(GRAPHICS_SLIDERS)) {
    if (key==='outlineWidth') continue;
    $('#g-'+key).oninput=e=>renderConfig.set(key,Number(e.target.value));
  }
  $('#g-reset').onclick = () => renderConfig.reset();
  $('#g-export').onclick = async () => {
    const json=renderConfig.exportJSON();
    try {
      await navigator.clipboard.writeText(json);
      alert('配置 JSON 已复制到剪贴板');
    } catch {
      window.prompt('自动复制失败，请手动复制当前画面配置：',json);
    }
  };

  window.addEventListener('keydown', (e) => {
    if (e.key === 'F9') {
      e.preventDefault();
      panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    }
  });
}