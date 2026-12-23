import { renderConfig } from './renderConfig.js';

export function initDevGraphicsPanel() {
  const isDevUrl = new URLSearchParams(location.search).has('gfx');
  const panel = document.createElement('div');
  panel.id = 'dev-graphics-panel';
  panel.style.cssText = `
    position: fixed; top: 12px; right: 12px; z-index: 9999; width: 230px;
    background: rgba(15, 18, 22, 0.94); color: #e5e7eb; border: 2px solid #000;
    box-shadow: 4px 4px 0 #000; padding: 10px 12px; font: 12px/1.6 monospace;
    display: ${isDevUrl ? 'block' : 'none'}; user-select: none;
  `;

  panel.innerHTML = `
    <div style="font-weight:bold; margin-bottom:8px; color:#f59e0b; border-bottom:1px solid #334155; padding-bottom:4px;">
      DEV GRAPHICS (F9 显隐)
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
        <option value="2d_ortho">2D 严格正交</option>
        <option value="3d_inspect">3D 斜角检视</option>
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

    <label style="display:block; cursor:pointer;">
      <input type="checkbox" id="g-outline"> 粗黑外描边 (Outline)
    </label>
    <label style="display:block; cursor:pointer;">
      <input type="checkbox" id="g-edges"> 内部结构棱线 (Edges)
    </label>
    <label style="display:block; cursor:pointer; margin-bottom:10px;">
      <input type="checkbox" id="g-hatch"> 暗部排线 (Hatching)
    </label>

    <button id="g-export" style="width:100%; padding:5px; cursor:pointer; background:#f59e0b; color:#000; font-weight:bold; border:1px solid #000;">
      复制当前配置 JSON
    </button>
  `;
  document.body.appendChild(panel);

  // 初始化控件状态与 renderConfig 同步
  const elBackend = panel.querySelector('#g-backend');
  const elCamera = panel.querySelector('#g-camera');
  const elShading = panel.querySelector('#g-shading');
  const elOutline = panel.querySelector('#g-outline');
  const elEdges = panel.querySelector('#g-edges');
  const elHatch = panel.querySelector('#g-hatch');

  elBackend.value = renderConfig.get('renderBackend');
  elCamera.value = renderConfig.get('cameraMode');
  elShading.value = renderConfig.get('shading');
  elOutline.checked = renderConfig.get('outlineEnabled');
  elEdges.checked = renderConfig.get('edgeLines');
  elHatch.checked = renderConfig.get('hatching');

  // 绑定事件
  elBackend.onchange = (e) => renderConfig.set('renderBackend', e.target.value);
  elCamera.onchange = (e) => renderConfig.set('cameraMode', e.target.value);
  elShading.onchange = (e) => renderConfig.set('shading', e.target.value);
  elOutline.onchange = (e) => renderConfig.set('outlineEnabled', e.target.checked);
  elEdges.onchange = (e) => renderConfig.set('edgeLines', e.target.checked);
  elHatch.onchange = (e) => renderConfig.set('hatching', e.target.checked);

  panel.querySelector('#g-export').onclick = () => {
    navigator.clipboard.writeText(renderConfig.exportJSON());
    alert('配置 JSON 已复制到剪贴板');
  };

  window.addEventListener('keydown', (e) => {
    if (e.key === 'F9') {
      e.preventDefault();
      panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    }
  });
}