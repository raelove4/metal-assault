import { renderConfig } from './renderConfig.js';

export function initDevGraphicsPanel() {
  const isDevUrl = new URLSearchParams(location.search).has('gfx');
  const panel = document.createElement('div');
  panel.style.cssText = `
    position:fixed; top:12px; right:12px; z-index:9999; width:220px;
    background:rgba(15,18,22,0.92); color:#e5e7eb; border:2px solid #000;
    padding:10px; font:12px monospace; display:${isDevUrl ? 'block' : 'none'};
  `;

  panel.innerHTML = `
    <div style="font-weight:bold;margin-bottom:8px;color:#f59e0b">DEV GRAPHICS (F9)</div>
    <label>着色: <select id="g-shading">
      <option value="toon">Toon 赛璐璐</option>
      <option value="pbr">PBR 标准</option>
      <option value="flat">Flat 纯色</option>
    </select></label><br><br>
    <label><input type="checkbox" id="g-outline" checked> 粗黑外描边</label><br>
    <label><input type="checkbox" id="g-edges" checked> 内部结构线</label><br>
    <label><input type="checkbox" id="g-hatch" checked> 暗部排线</label><br><br>
    <button id="g-export" style="width:100%;cursor:pointer">复制当前配置 JSON</button>
  `;
  document.body.appendChild(panel);

  panel.querySelector('#g-shading').onchange = e => renderConfig.set('shading', e.target.value);
  panel.querySelector('#g-outline').onchange = e => renderConfig.set('outlineEnabled', e.target.checked);
  panel.querySelector('#g-edges').onchange = e => renderConfig.set('edgeLines', e.target.checked);
  panel.querySelector('#g-hatch').onchange = e => renderConfig.set('hatching', e.target.checked);
  panel.querySelector('#g-export').onclick = () => {
    navigator.clipboard.writeText(renderConfig.exportJSON());
    alert('配置 JSON 已复制到剪贴板');
  };

  window.addEventListener('keydown', (e) => {
    if (e.key === 'F9') {
      panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
    }
  });
}