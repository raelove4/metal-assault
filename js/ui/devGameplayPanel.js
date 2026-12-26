import { GAMEPLAY_CONFIG } from '../config/gameplay.js';
import { WEAPONS_DB } from '../config/weapons.js';
import { state } from '../state.js';
import { canTune, tuningChanges, tuningValue, tuningScope, tuningFields, setTuning, resetTuning, onTuningScopeChange } from '../core/gameplayTuning.js';

const sections = {
  grenade:'手雷', fighter:'角色', combat:'战斗', interactables:'交互',
  gadgets:'道具', radar:'雷达', camera:'相机', match:'节奏', weapons:'武器'
};
const hints = {
  online:'联机只读 · 显示客户端基准值，实际规则由房间决定',
  locked:'只读 · 进入靶场即可调参，离开后自动还原',
  practice:'靶场调试 · 仅本地生效，联机前自动还原',
  dev:'本地开发 · 联机前自动还原'
};

export function initDevGameplayPanel() {
  if (document.getElementById('dev-gameplay-panel')) return;
  const panel = document.createElement('aside');
  panel.id = 'dev-gameplay-panel';
  panel.setAttribute('aria-label', '玩法调试');
  panel.hidden = true;
  panel.innerHTML = `
    <header><strong>玩法调试 <kbd>F8</kbd></strong><span id="gp-count"></span>
      <button id="gp-close" aria-label="关闭">×</button></header>
    <div id="gp-scope"></div>
    <nav id="gp-tabs"></nav>
    <select id="gp-weapon-sel" aria-label="选择武器"></select>
    <div id="gp-body"></div>
    <footer>
      <div id="gp-info" role="status"></div>
      <textarea id="gp-code" aria-label="手动复制配置" readonly hidden></textarea>
      <div class="gp-actions">
        <button id="gp-group">还原本组</button>
        <button id="gp-reset">全部还原</button>
        <button id="gp-export">复制配置</button>
      </div>
    </footer>`;
  document.body.appendChild(panel);
  const get = id => panel.querySelector('#gp-' + id);
  const body = get('body'), select = get('weapon-sel'), info = get('info'), code = get('code');
  let section = 'grenade';
  const prefix = () => section === 'weapons' ? 'weapons.' + select.value : section;
  for (const w of Object.values(WEAPONS_DB)) select.add(new Option(w.name, w.id));

  const updateStatus = () => {
    const changed = tuningChanges();
    get('count').textContent = '已改 ' + changed.length + ' 项';
    get('reset').disabled = !canTune() || !changed.length;
    get('group').disabled = !canTune() || !changed.some(path => path.startsWith(prefix() + '.'));
    get('group').textContent = section === 'weapons' ? '还原此武器' : '还原本组';
    code.hidden = true;
    info.textContent = section === 'weapons' ? '调整基础值，已装备的配件加成保留' : '修改即时生效，初始值在下次生成时使用';
  };

  function render() {
    if (panel.hidden) return;
    get('scope').textContent = hints[tuningScope()];
    panel.classList.toggle('gp-locked', !canTune());
    for (const tab of get('tabs').children) tab.setAttribute('aria-pressed', tab.dataset.key === section);
    select.hidden = section !== 'weapons';
    body.replaceChildren();
    for (const f of tuningFields(prefix())) {
      const row = document.createElement('div');
      row.className = 'gp-field';
      row.dataset.path = f.path;
      row.innerHTML = `<label></label><input class="gp-num" type="number">
        <button class="gp-undo">↺</button><input class="gp-rng" type="range">`;
      const [num, slider] = row.querySelectorAll('input');
      const undo = row.querySelector('button');
      const label = row.querySelector('label');
      label.textContent = f.label;
      label.title = f.path;
      label.htmlFor = num.id = 'gp-' + f.path;
      slider.setAttribute('aria-label', f.label);
      undo.title = '还原' + f.label + '为 ' + f.initial;
      for (const input of [num, slider]) {
        Object.assign(input, { min:f.min, max:f.max, step:f.step, disabled:!canTune() });
      }
      const showValue = value => {
        num.value = slider.value = value;
        undo.disabled = !canTune() || value === f.initial;
        row.classList.toggle('gp-changed', value !== f.initial);
      };
      const apply = raw => {
        const ok = setTuning(f.path, raw);
        const value = tuningValue(f.path);
        showValue(value);
        updateStatus();
        if (!ok || value !== Number(raw)) info.textContent = '已按允许范围和步长校正为 ' + value;
      };
      showValue(f.value);
      slider.oninput = () => apply(slider.value);
      num.onchange = () => apply(num.value);
      num.onblur = () => { if (!num.value) apply(''); };
      num.onkeydown = e => { if (e.key === 'Enter') num.blur(); };
      undo.onclick = () => apply(f.initial);
      body.appendChild(row);
    }
    updateStatus();
  }

  function switchTab(key) {
    section = key;
    if (key === 'weapons' && WEAPONS_DB[state.player?.weapon?.id]) select.value = state.player.weapon.id;
    render();
    body.scrollTop = 0;
  }
  for (const [key, text] of Object.entries(sections)) {
    const tab = document.createElement('button');
    tab.textContent = text;
    tab.dataset.key = key;
    tab.onclick = () => switchTab(key);
    get('tabs').appendChild(tab);
  }
  select.onchange = () => { render(); body.scrollTop = 0; };
  get('group').onclick = () => { resetTuning(prefix()); render(); };
  get('reset').onclick = () => { resetTuning(); render(); };
  get('export').onclick = async () => {
    const weapon = section === 'weapons';
    const value = weapon ? WEAPONS_DB[select.value] : GAMEPLAY_CONFIG;
    const text = (weapon ? select.value + ': ' : 'export const GAMEPLAY_CONFIG = ') +
      JSON.stringify(value, null, 2) + (weapon ? '' : ';');
    try {
      await navigator.clipboard.writeText(text);
      info.textContent = weapon ? '已复制 ' + value.name + ' 基础配置' : '已复制全部 GAMEPLAY_CONFIG';
      code.hidden = true;
    } catch {
      info.textContent = '浏览器无法自动复制，请手动复制下方配置';
      code.value = text;
      code.hidden = false;
      code.select();
    }
  };
  function toggle(show) {
    if (!show && panel.contains(document.activeElement)) document.activeElement.blur();
    panel.hidden = !show;
    if (show) render();
  }
  get('close').onclick = () => toggle(false);
  panel.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape') toggle(false);
  });
  window.addEventListener('keydown', e => {
    if (!['F7','F8'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) toggle(panel.hidden);
  }, true);
  onTuningScopeChange(render);
  toggle(new URLSearchParams(location.search).has('gp'));
}
