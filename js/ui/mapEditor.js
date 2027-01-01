import {objectiveEditor,accessWarnings} from './objectiveEditor.js';
import {validateObjectives} from '../shared/hardpoint.js';
import {WEAPONS_DB} from '../config/weapons.js';
import {createPickup,validatePoints} from '../shared/weaponPickups.js';
import {readMapJSON,editPoint} from './weaponPointEditor.js';
import { VISUAL_CONFIG } from '../config/visualConfig.js';
import { MAPS_DB } from '../config/maps.js';
import { PROP_CATALOG } from '../render/assets/propLibrary.js';

export const editorVisible=()=>!!document.getElementById('map-editor-overlay')?.offsetHeight;
export const EDITOR_CONFIG = {
  enabled: true,
  requirePassword: true,
  password: 'iopzzz'
};

const CUSTOM_MAPS_KEY = 'ma_custom_maps_v1';
const GRID = 10;

// 模块初始化时备份所有内置默认地图，用于「一键还原」
const DEFAULT_MAPS_BACKUP = {};
Object.keys(MAPS_DB).forEach(id => {
  DEFAULT_MAPS_BACKUP[id] = JSON.parse(JSON.stringify(MAPS_DB[id]));
});

const ROOM_TYPES = [
  { id: 'cargo1F',    label: '1F 货舱背景', col: 'rgba(51, 65, 85, 0.45)' },
  { id: 'corridor2F', label: '2F 走廊背景', col: 'rgba(71, 85, 105, 0.45)' },
  { id: 'bunker3F',   label: '3F 掩体背景', col: 'rgba(63, 76, 94, 0.45)' },
  { id: 'stairwell',  label: '楼梯间背景',  col: 'rgba(30, 41, 59, 0.55)' },
  { id: 'atrium',     label: '中庭大厅',    col: 'rgba(30, 58, 138, 0.35)' },
  { id: 'blueBase',   label: '蓝队基地',    col: 'rgba(37, 99, 235, 0.35)' },
  { id: 'redBase',    label: '红队基地',    col: 'rgba(220, 38, 38, 0.35)' },
  { id: 'sky',        label: '露天/天空区', col: 'rgba(56, 189, 248, 0.18)' }
];

export function loadSavedCustomMaps() {
  try {
    const raw = localStorage.getItem(CUSTOM_MAPS_KEY);
    if (!raw) return;
    const list = JSON.parse(raw);
    Object.values(list).forEach(m => {
      if (!m?.id || Object.hasOwn(Object.prototype,m.id))return;
      try{validateObjectives(m);MAPS_DB[m.id]=m}
      catch(e){console.warn('跳过无效目标地图',m.id,e.message)}
    });
  } catch (e) {
    console.warn('读取本地自定义地图失败', e);
  }
}

function saveCustomMapToStorage(mapObj) {
  try {
    const raw = localStorage.getItem(CUSTOM_MAPS_KEY);
    const list = raw ? JSON.parse(raw) : {};
    list[mapObj.id] = mapObj;
    localStorage.setItem(CUSTOM_MAPS_KEY, JSON.stringify(list));
    MAPS_DB[mapObj.id]=mapObj;return true;
  } catch (e) {
    alert('保存失败 · '+e.message);return false;
  }
}

function removeCustomMapFromStorage(mapId) {
  try {
    const raw = localStorage.getItem(CUSTOM_MAPS_KEY);
    if (!raw) return;
    const list = JSON.parse(raw);
    if (list[mapId]) {
      delete list[mapId];
      localStorage.setItem(CUSTOM_MAPS_KEY, JSON.stringify(list));
    }
  } catch (e) {
    console.warn('清理本地地图缓存失败', e);
  }
}

function createBlankMap() {
  const w = 2400, h = 640, groundY = 590;
  const defSupply = { x: Math.round(w / 2 - 18), y: groundY - 34, w: 36, h: 34 };
  return {
    id: 'custom_' + Date.now().toString(36).slice(-4),
    name: '自定义地图',
    tag: '自定义 · UGC',
    desc: '通过内置地图编辑器创建的地图。',
    theme: 'outdoor',
    timeOfDay: 'day',
    width: w,
    height: h,
    groundY,
    navPoints: [400, 1200, 2000],
    labels: [],
    rooms: [{ x: 0, y: 36, w, h: groundY - 36, type: 'sky' }],
    platforms: [
      { x: 0, y: 0, w, h: 36, type: 'solid' },
      { x: 0, y: groundY, w, h: h - groundY, type: 'solid' },
      { x: -40, y: 0, w: 40, h, type: 'solid' },
      { x: w, y: 0, w: 40, h, type: 'solid' }
    ],
    doors: [],
    ladders: [],
    barrels: [],
    props: [],
    lights: [],
    skyline: [],
    supplyPoints: [defSupply],
    supplyPoint: { ...defSupply },
    spawns: {
      blue: [{ x: 80, y: groundY - 50 }],
      red: [{ x: w - 100, y: groundY - 50 }]
    }
  };
}

let overlayEl = null;
let editorCanvas = null;
let ectx = null;
let curMap = null;
let lastMapId = 'port_s';

let curTool = 'select';
let curBarrelVariant = 'barrel_explosive';
let curPropType = 'prop_sandbag';
let curLightType = 'light_lamp_warm';
let curSkylineType = 'sky_snow_peak';
let curRoomType = 'cargo1F';
let curLabelText = 'SECTOR 7';

const editorView = VISUAL_CONFIG.editor;
let camX = 0, camY = 0, zoom = editorView.initialZoom;
let movingPoint=null,objective;
let isDragging = false, isPanning = false;
let dragStart = null, dragCur = null, panStart = null;
let playtestCb = null;

// 撤回/重做栈 & 选中状态
let undoStack = [];
let redoStack = [];
let selectedRef = null; // { kind, index }
let sidebarFilter = 'all';

const snap = v => Math.round(v / GRID) * GRID;
const screenToWorld = (sx, sy) => ({ x: sx / zoom + camX, y: sy / zoom + camY });

function syncLegacySupply() {
  if (!curMap) return;
  curMap.supplyPoints = curMap.supplyPoints || [];
  curMap.supplyPoint = curMap.supplyPoints[0] ? { ...curMap.supplyPoints[0] } : null;
}

function pushHistory() {
  if (!curMap) return;
  undoStack.push(JSON.stringify(curMap));
  if (undoStack.length > 50) undoStack.shift();
  redoStack = [];
  updateHistoryButtons();
}

function undo() {
  if (!undoStack.length || !curMap) return;
  redoStack.push(JSON.stringify(curMap));
  objective.cancel();curMap = JSON.parse(undoStack.pop());
  selectedRef = null;
  syncTopFields();
  updateHistoryButtons();
  refreshSidebar();
  drawEditor();
}

function redo() {
  if (!redoStack.length || !curMap) return;
  undoStack.push(JSON.stringify(curMap));
  objective.cancel();curMap = JSON.parse(redoStack.pop());
  selectedRef = null;
  syncTopFields();
  updateHistoryButtons();
  refreshSidebar();
  drawEditor();
}

function updateHistoryButtons() {
  const bUndo = document.getElementById('ed-btn-undo');
  const bRedo = document.getElementById('ed-btn-redo');
  if (bUndo) bUndo.disabled = undoStack.length === 0;
  if (bRedo) bRedo.disabled = redoStack.length === 0;
}

function syncTopFields() {
  if (!curMap) return;
  document.getElementById('ed-map-name').value = curMap.name || '';
  document.getElementById('ed-theme').value = curMap.theme || 'indoor';
  document.getElementById('ed-tod').value = curMap.timeOfDay || (curMap.theme === 'indoor' ? 'night' : 'day');
}

function getCollection(kind) {
  if (!curMap) return [];
  if (kind === 'spawnBlue') return curMap.spawns.blue;
  if (kind === 'spawnRed') return curMap.spawns.red;
  return curMap[kind] || [];
}

function getSelectedItem() {
  if (!selectedRef || !curMap) return null;
  const col = getCollection(selectedRef.kind);
  return col[selectedRef.index] || null;
}

function buildEditorDOM() {
  if (overlayEl) return;
  overlayEl = document.createElement('div');
  overlayEl.id = 'map-editor-overlay';
  overlayEl.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#0b1120;color:#e2e8f0;display:none;flex-direction:column;font-family:sans-serif;user-select:none;';

  overlayEl.innerHTML = `
    <div style="display:flex;align-items:center;gap:6px;padding:7px 12px;background:#1e293b;border-bottom:1px solid #334155;flex-wrap:wrap;font-size:12px;">
      <b style="color:#facc15;font-size:14px;">🛠️ 地图编辑器</b>
      <select id="ed-load-select" style="background:#0f172a;color:#fff;border:1px solid #475569;padding:4px 6px;border-radius:4px;"></select>
      <button id="ed-btn-new" style="background:#334155;color:#fff;border:none;padding:5px 9px;border-radius:4px;cursor:pointer;">📄 新建</button>
      <button id="ed-btn-reset" title="还原默认地图的基础数据" style="background:#b45309;color:#fff;border:none;padding:5px 9px;border-radius:4px;cursor:pointer;">↺ 一键还原</button>
      <input id="ed-map-name" placeholder="地图名称" style="background:#0f172a;color:#fff;border:1px solid #475569;padding:4px 8px;border-radius:4px;width:110px;">
      <select id="ed-theme" style="background:#0f172a;color:#38bdf8;border:1px solid #475569;padding:4px 6px;border-radius:4px;">
        <option value="indoor">室内</option>
        <option value="outdoor">室外</option>
      </select>
      <select id="ed-tod" style="background:#0f172a;color:#facc15;border:1px solid #475569;padding:4px 6px;border-radius:4px;">
        <option value="day">☀️ 白天</option>
        <option value="night">🌙 夜晚</option>
      </select>
      <span style="color:#475569;">|</span>
      <button id="ed-btn-undo" title="撤回 (Ctrl+Z)" style="background:#334155;color:#fff;border:none;padding:5px 9px;border-radius:4px;cursor:pointer;">↶ 撤回</button>
      <button id="ed-btn-redo" title="向前 (Ctrl+Y)" style="background:#334155;color:#fff;border:none;padding:5px 9px;border-radius:4px;cursor:pointer;">↷ 向前</button>
      <div style="margin-left:auto;display:flex;gap:6px;">
        <button id="ed-btn-save" style="background:#0284c7;color:#fff;border:none;padding:5px 10px;border-radius:4px;cursor:pointer;">💾 保存</button>
        <button id="ed-btn-play" style="background:#16a34a;color:#fff;border:none;padding:5px 11px;border-radius:4px;cursor:pointer;font-weight:bold;">▶ 保存并试玩</button>
        <button id="ed-import" style="background:#334155;color:white;border:none;border-radius:4px">导入 JSON</button>
        <input hidden type="file" accept=".json,.txt" id="ed-file">
        <button id="ed-json" style="background:#0369a1;color:white;border:none;border-radius:4px">导出 JSON</button>
        <button id="ed-btn-export" style="background:#2563eb;color:#fff;border:none;padding:5px 10px;border-radius:4px;cursor:pointer;">📋 导出</button>
        <button id="ed-btn-close" style="background:#dc2626;color:#fff;border:none;padding:5px 10px;border-radius:4px;cursor:pointer;">✕ 退出</button>
      </div>
    </div>

    <div style="display:flex;flex-direction:column;gap:5px;padding:6px 12px;background:#0f172a;border-bottom:1px solid #334155;font-size:12px;">
      <div id="ed-tools" style="display:flex;gap:4px;flex-wrap:wrap;"></div>
      <div id="ed-sub-wrap" style="display:none;align-items:center;gap:5px;flex-wrap:wrap;padding-top:4px;border-top:1px dashed #1e293b;">
        <span id="ed-sub-label" style="color:#94a3b8;font-weight:bold;">子项:</span>
        <div id="ed-sub-pills" style="display:flex;gap:4px;flex-wrap:wrap;"></div>
        <input id="ed-label-input" value="SECTOR 7" placeholder="输入喷漆文字" style="display:none;background:#1e293b;color:#facc15;border:1px solid #475569;padding:3px 8px;border-radius:4px;font-size:12px;width:150px;">
      </div>
    </div>

    <div style="flex:1;display:flex;overflow:hidden;">
      <div style="flex:1;position:relative;overflow:hidden;">
        <canvas id="ed-canvas" style="display:block;width:100%;height:100%;cursor:crosshair;"></canvas>
        <div style="position:absolute;left:12px;bottom:10px;background:rgba(15,23,42,0.88);padding:6px 10px;border-radius:4px;font-size:12px;color:#94a3b8;pointer-events:none;">
          左键放置/选中 &nbsp;|&nbsp; 右键删除 &nbsp;|&nbsp; 中键/Space+左键拖动画布 &nbsp;|&nbsp; 滚轮缩放 &nbsp;|&nbsp; Ctrl+Z/Y 撤回重做
        </div>
      </div>

      <style>
        #ed-objectives {width:300px;flex:none;overflow:auto;background:#101c2f;border-left:1px solid #345;padding:0 12px 18px;font-size:12px}
        #ed-objectives h4 {font-size:14px;color:#63e7da;margin:15px 0 8px}
        #ed-objectives div {display:flex;gap:5px;align-items:center;flex-wrap:wrap;margin:7px 0}
        #ed-objectives label {display:flex;align-items:center;flex:1;min-width:0;gap:4px;white-space:nowrap}
        #ed-objectives :is(input,select,button) {background:#1b3049;color:#edf7ff;border:1px solid #3b536d;border-radius:4px;font:inherit;padding:5px;min-width:0}
        #ed-objectives :is(select,input:not([type=checkbox])) {flex:1;width:0}
        #ed-objectives button {cursor:pointer}
        #ed-objectives button:is(.active,:hover) {background:#185a60;border-color:#5de8d7}
        #ed-objectives button:disabled {opacity:.4}
        #ed-objectives small {display:block;line-height:1.6;color:#b0c5dd;font-size:11px;overflow-wrap:anywhere}
        #ed-objectives strong {display:block;color:#ffd477;margin:9px 0;overflow-wrap:anywhere}
        #ed-objectives output {display:block;position:sticky;bottom:0;background:#11283a;padding:10px;color:#8cebdb;border-top:1px solid #38536b}
      </style>
      <aside id="ed-objectives" hidden></aside>
      <!-- 右侧 Item 列表与精细微调面板 -->
      <div id="ed-sidebar" style="width:276px;background:#0f172a;border-left:1px solid #334155;display:flex;flex-direction:column;font-size:12px;">
        <div id="ed-inspector" style="overflow-y:auto;max-height:55vh;flex-shrink:0;padding:8px 10px;background:#1e293b;border-bottom:1px solid #334155;min-height:110px;">
          <div style="color:#94a3b8;font-size:11px;">在画布或下方列表点击 Item 进行高亮与精细调整</div>
        </div>
        <div style="padding:6px 10px;display:flex;align-items:center;gap:6px;border-bottom:1px solid #1e293b;">
          <b style="color:#facc15;">场景 Item 列表</b>
          <select id="ed-list-filter" style="margin-left:auto;background:#1e293b;color:#e2e8f0;border:1px solid #475569;padding:2px 6px;border-radius:4px;font-size:11px;">
            <option value="all">全部元素</option>
            <option value="props">装饰物 (Props)</option>
            <option value="lights">点光源 (Lights)</option>
            <option value="platforms">平台/墙体</option>
            <option value="barrels">油桶</option>
            <option value="doors">防爆门</option>
            <option value="ladders">梯子</option>
            <option value="weaponPickups">武器拾取点</option>
            <option value="supplyPoints">补给箱</option>
            <option value="skyline">远景天际</option>
            <option value="labels">喷漆文字</option>
            <option value="rooms">背景区</option>
            <option value="spawns">出生点</option>
          </select>
        </div>
        <div id="ed-item-list" style="flex:1;overflow-y:auto;padding:6px;display:flex;flex-direction:column;gap:4px;"></div>
      </div>
    </div>
  `;
  document.body.appendChild(overlayEl);

  const tools = [
    { id: 'select',    label: '🖱️ 选中' },
    { id: 'solid',     label: '🧱 实心墙' },
    { id: 'oneWay',    label: '➖ 单向台' },
    { id: 'ladder',    label: '🪜 梯子' },
    { id: 'door',      label: '🚪 防爆门' },
    { id: 'barrel',    label: '🛢️ 油桶' },
    { id: 'prop',      label: '🌳 装饰物' },
    { id: 'light',     label: '💡 点光源' },
    { id: 'skyline',   label: '🏔️ 远景天际' },
    { id: 'label',     label: '🏷️ 喷漆文字' },
    { id: 'room',      label: '🖼️ 背景区' },
    { id: 'objective', label: '◎ 目标区域与路线' },
    { id: 'weapon', label: '◆ 武器拾取点' },
    { id: 'supply',    label: '📦 补给箱' },
    { id: 'spawnBlue', label: '🔵 蓝出生点' },
    { id: 'spawnRed',  label: '🔴 红出生点' },
    { id: 'erase',     label: '🧹 橡皮擦' }
  ];
  const toolWrap = document.getElementById('ed-tools');
  objective=objectiveEditor(document.getElementById('ed-objectives'),pushHistory,()=>{refreshSidebar();drawEditor()});
  tools.forEach(t => {
    const b = document.createElement('button');
    b.dataset.tool = t.id;
    b.textContent = t.label;
    b.style.cssText = 'background:#1e293b;color:#e2e8f0;border:1px solid #475569;padding:4px 8px;border-radius:4px;cursor:pointer;font-size:12px;';
    b.onclick = () => { objective.cancel();curTool = t.id; selectedRef=null;updateToolHighlight(); refreshSubSelector();
      refreshSidebar();resizeCanvas();if(curTool==='objective')fitObjectives(); };
    toolWrap.appendChild(b);
  });

  document.getElementById('ed-label-input').oninput = (e) => { curLabelText = e.target.value || 'SECTOR'; };
  document.getElementById('ed-list-filter').onchange = (e) => { sidebarFilter = e.target.value; refreshSidebar(); };

  editorCanvas = document.getElementById('ed-canvas');
  ectx = editorCanvas.getContext('2d');

  // 顶部按钮事件
  document.getElementById('ed-load-select').onchange = (e) => {
    const m = MAPS_DB[e.target.value];
    if (m) loadIntoEditor(m);
  };
  document.getElementById('ed-btn-new').onclick = () => loadIntoEditor(createBlankMap());
  document.getElementById('ed-btn-reset').onclick = () => {
    if (!curMap) return;
    const base = DEFAULT_MAPS_BACKUP[curMap.id];
    if (!base) return alert('当前为自定义空白地图，没有默认基础数据可还原。');
    if (!confirm(`确定将【${base.name}】还原为初始默认数据吗？所有未导出修改将被清除。`)) return;
    removeCustomMapFromStorage(curMap.id);
    MAPS_DB[curMap.id] = JSON.parse(JSON.stringify(base));
    loadIntoEditor(MAPS_DB[curMap.id]);
  };
  document.getElementById('ed-btn-undo').onclick = undo;
  document.getElementById('ed-btn-redo').onclick = redo;
  document.getElementById('ed-map-name').oninput = (e) => { if (curMap) curMap.name = e.target.value; };
  document.getElementById('ed-theme').onchange = (e) => { if (curMap) { pushHistory(); curMap.theme = e.target.value; } };
  document.getElementById('ed-tod').onchange = (e) => { if (curMap) { pushHistory(); curMap.timeOfDay = e.target.value; } };
  document.getElementById('ed-btn-close').onclick = closeMapEditor;

  function valid(){
    try{
      validatePoints(curMap);
      const result=validateObjectives(curMap);
      if(!result)return true;
      const warnings=[...result.warnings,...accessWarnings(curMap,result)];
      return !warnings.length||confirm(warnings.join('\n')+'\n请检查可达性及重叠，继续？');
    }catch(e){alert(e.message);return false}
  }
  const file=document.getElementById('ed-file');
  document.getElementById('ed-import').onclick=()=>file.click();
  file.onchange=async()=>{
    const src=file.files[0];file.value='';
    if(!src)return;
    try{
      const next=readMapJSON(await src.text());
      if(confirm('载入地图会替换当前草稿，确认继续？'))loadIntoEditor(next);
    }catch(e){alert('导入失败 · '+e.message)}
  };
  document.getElementById('ed-json').onclick=()=>{
    if(!valid())return;
    syncLegacySupply();
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(curMap,null,2)],{type:'application/json'}));
    a.download=curMap.id+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  };
  document.getElementById('ed-btn-save').onclick = () => {
    if(!valid())return;
    if (!curMap) return;
    syncLegacySupply();
    if(!saveCustomMapToStorage(JSON.parse(JSON.stringify(curMap))))return;
    refreshMapSelect();
    alert('已保存到本地地图库！');
  };

  document.getElementById('ed-btn-export').onclick = () => {
    if(!valid())return;
    if (!curMap) return;
    syncLegacySupply();
    const code = `  ${curMap.id}: ${JSON.stringify(curMap, null, 2)}`;
    navigator.clipboard?.writeText(code).catch(() => {});
    alert('已复制地图配置代码到剪贴板！\n可直接粘贴进 js/config/maps.js 的 MAPS_DB 中。');
  };

  document.getElementById('ed-btn-play').onclick = () => {
    if(!valid())return;
    if (!curMap) return;
    if (!curMap.spawns.blue.length || !curMap.spawns.red.length) {
      return alert('请至少放置 1 个蓝队出生点和 1 个红队出生点！');
    }
    syncLegacySupply();
    const clone = JSON.parse(JSON.stringify(curMap));
    if(!saveCustomMapToStorage(clone))return;
    lastMapId = clone.id;
    closeMapEditor();
    if (playtestCb) playtestCb(clone.id);
  };

  // 键盘快捷键（Space 拖动画布 + Ctrl+Z / Ctrl+Y 撤回重做）
  let spaceDown = false;
  window.addEventListener('keydown', e => {
    if (!overlayEl || overlayEl.style.display === 'none') return;
    if (e.code === 'Space') spaceDown = true;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo(); else undo();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
    }
  });
  window.addEventListener('keyup', e => { if (e.code === 'Space') spaceDown = false; });

  editorCanvas.addEventListener('contextmenu', e => e.preventDefault());
  editorCanvas.addEventListener('wheel', e => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? editorView.zoomIn : editorView.zoomOut;
    zoom = Math.max(editorView.minZoom, Math.min(editorView.maxZoom, zoom * factor));
    drawEditor();
  }, { passive: false });

  editorCanvas.addEventListener('mousedown', e => {
    const rect = editorCanvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
    const wp = screenToWorld(sx, sy);

    if (e.button === 1 || (e.button === 0 && spaceDown)) {
      isPanning = true;
      panStart = { sx, sy, camX, camY };
      return;
    }
    if(curTool==='objective'){
      objective.down(curMap,wp.x,wp.y,e.button===2,zoom,e.shiftKey,e.altKey);return;
    }
    if (e.button === 2 || curTool === 'erase') {
      eraseAt(wp.x, wp.y);
      drawEditor();
      return;
    }
    if (e.button === 0) {
      if (curTool === 'select') {
        selectAt(wp.x, wp.y);
        if(selectedRef?.kind==='weaponPickups'){
          const item=getSelectedItem();
          movingPoint={item,dx:wp.x-item.x,dy:wp.y-item.y,moved:false};
        }
        refreshSidebar();
        drawEditor();
      } else if (['door', 'barrel', 'prop', 'light', 'skyline', 'label', 'supply', 'weapon', 'spawnBlue', 'spawnRed'].includes(curTool)) {
        placePointItem(curTool, snap(wp.x), snap(wp.y));
        refreshSidebar();
        drawEditor();
      } else {
        isDragging = true;
        dragStart = { x: snap(wp.x), y: snap(wp.y) };
        dragCur = { ...dragStart };
      }
    }
  });

  window.addEventListener('mousemove', e => {
    if (!overlayEl || overlayEl.style.display === 'none') return;
    const rect = editorCanvas.getBoundingClientRect();
    const sx = e.clientX - rect.left, sy = e.clientY - rect.top;

    if(curTool==='objective'&&!isPanning){
      const wp=screenToWorld(sx,sy);
      if(objective.move(curMap,wp.x,wp.y)){drawEditor();return}
    }
    if(movingPoint){
      const wp=screenToWorld(sx,sy),{item,dx,dy}=movingPoint;
      if(!movingPoint.moved){
        if(Math.hypot(wp.x-dx-item.x,wp.y-dy-item.y)<3)return;
        pushHistory();movingPoint.moved=true;
      }
      item.x=Math.max(0,Math.min(curMap.width-item.w,snap(wp.x-dx)));
      item.y=Math.max(0,Math.min(curMap.height-item.h,snap(wp.y-dy)));
      drawEditor();return;
    }
    if (isPanning && panStart) {
      camX = panStart.camX - (sx - panStart.sx) / zoom;
      camY = panStart.camY - (sy - panStart.sy) / zoom;
      drawEditor();
    } else if (isDragging && dragStart) {
      const wp = screenToWorld(sx, sy);
      dragCur = { x: snap(wp.x), y: snap(wp.y) };
      drawEditor();
    }
  });

  window.addEventListener('mouseup', () => {
    if(curMap&&curTool==='objective')objective.up();
    if(movingPoint){movingPoint=null;refreshSidebar()}
    if (isPanning) { isPanning = false; panStart = null; }
    if (isDragging && dragStart && dragCur) {
      const x = Math.min(dragStart.x, dragCur.x);
      const y = Math.min(dragStart.y, dragCur.y);
      const w = Math.max(GRID, Math.abs(dragCur.x - dragStart.x));
      const h = Math.max(GRID, Math.abs(dragCur.y - dragStart.y));

      pushHistory();
      if (curTool === 'solid' || curTool === 'oneWay') {
        curMap.platforms.push({ x, y, w, h: curTool === 'oneWay' ? Math.min(h, 14) : h, type: curTool });
        selectedRef = { kind: 'platforms', index: curMap.platforms.length - 1 };
      } else if (curTool === 'ladder') {
        curMap.ladders.push({ x, y, w: 30, h: Math.max(40, h) });
        selectedRef = { kind: 'ladders', index: curMap.ladders.length - 1 };
      } else if (curTool === 'room') {
        curMap.rooms.push({ x, y, w: Math.max(40, w), h: Math.max(40, h), type: curRoomType });
        selectedRef = { kind: 'rooms', index: curMap.rooms.length - 1 };
      }
      isDragging = false;
      dragStart = null;
      dragCur = null;
      refreshSidebar();
      drawEditor();
    }
  });

  window.addEventListener('resize', () => {
    if (overlayEl && overlayEl.style.display !== 'none') resizeCanvas();
  });
}

function refreshSubSelector() {
  const wrap = document.getElementById('ed-sub-wrap');
  const label = document.getElementById('ed-sub-label');
  const pills = document.getElementById('ed-sub-pills');
  const inp = document.getElementById('ed-label-input');

  pills.innerHTML = '';
  inp.style.display = 'none';

  const renderPills = (entries, activeKey, onPick) => {
    wrap.style.display = 'flex';
    entries.forEach(([k, name]) => {
      const btn = document.createElement('button');
      btn.textContent = name;
      const active = k === activeKey;
      btn.style.cssText = `padding:2px 8px;border-radius:4px;cursor:pointer;font-size:11px;border:1px solid ${active ? '#facc15' : '#475569'};background:${active ? '#854d0e' : '#1e293b'};color:${active ? '#fef08a' : '#cbd5e1'};`;
      btn.onclick = () => { onPick(k); refreshSubSelector(); };
      pills.appendChild(btn);
    });
  };

  if (curTool === 'barrel') {
    label.textContent = '油桶样式:';
    const items = Object.entries(PROP_CATALOG).filter(([, v]) => v.category === 'barrel').map(([k, v]) => [k, v.name]);
    renderPills(items, curBarrelVariant, k => { curBarrelVariant = k; });
  } else if (curTool === 'prop') {
    label.textContent = '装饰物件:';
    const items = Object.entries(PROP_CATALOG).filter(([, v]) => v.category === 'prop').map(([k, v]) => [k, v.name]);
    renderPills(items, curPropType, k => { curPropType = k; });
  } else if (curTool === 'light') {
    label.textContent = '点光源:';
    const items = Object.entries(PROP_CATALOG).filter(([, v]) => v.category === 'light').map(([k, v]) => [k, v.name]);
    renderPills(items, curLightType, k => { curLightType = k; });
  } else if (curTool === 'skyline') {
    label.textContent = '远景天际:';
    const items = Object.entries(PROP_CATALOG).filter(([, v]) => v.category === 'skyline').map(([k, v]) => [k, v.name]);
    renderPills(items, curSkylineType, k => { curSkylineType = k; });
  } else if (curTool === 'room') {
    label.textContent = '背景类型:';
    renderPills(ROOM_TYPES.map(r => [r.id, r.label]), curRoomType, k => { curRoomType = k; });
  } else if (curTool === 'label') {
    wrap.style.display = 'flex';
    label.textContent = '喷漆文字:';
    inp.style.display = 'inline-block';
  } else {
    wrap.style.display = 'none';
  }
}

function placePointItem(tool, x, y) {
  pushHistory();
  if (tool === 'door') {
    curMap.doors.push({ id: 'd_' + Date.now().toString(36).slice(-3), x, y, w: 18, h: 96 });
    selectedRef = { kind: 'doors', index: curMap.doors.length - 1 };
  } else if (tool === 'barrel') {
    const meta = PROP_CATALOG[curBarrelVariant] || { defaultW: 24, defaultH: 44 };
    curMap.barrels.push({ x, y, w: meta.defaultW, h: meta.defaultH, variant: curBarrelVariant });
    selectedRef = { kind: 'barrels', index: curMap.barrels.length - 1 };
  } else if (tool === 'prop') {
    const meta = PROP_CATALOG[curPropType] || {};
    const item = { type: curPropType, x, y };
    if (curPropType === 'prop_steel_pillar') item.h = meta.defaultH || 180;
    if (curPropType === 'prop_hazard_strip') item.w = meta.defaultW || 160;
    curMap.props.push(item);
    selectedRef = { kind: 'props', index: curMap.props.length - 1 };
  } else if (tool === 'light') {
    curMap.lights.push({ type: curLightType, x, y });
    selectedRef = { kind: 'lights', index: curMap.lights.length - 1 };
  } else if (tool === 'skyline') {
    curMap.skyline.push({ type: curSkylineType, x, y, scale: 1 });
    selectedRef = { kind: 'skyline', index: curMap.skyline.length - 1 };
  } else if (tool === 'label') {
    curMap.labels.push({ text: curLabelText, x, y });
    selectedRef = { kind: 'labels', index: curMap.labels.length - 1 };
  } else if(tool==='weapon'){
    const point=createPickup(curMap.weaponPickups,x,y);
    point.x=Math.max(0,Math.min(x,curMap.width-point.w));
    point.y=Math.max(0,Math.min(y,curMap.height-point.h));
    curMap.weaponPickups.push(point);
    selectedRef={kind:'weaponPickups',index:curMap.weaponPickups.length-1};
  } else if (tool === 'supply') {
    curMap.supplyPoints.push({ x, y, w: 36, h: 34 });
    syncLegacySupply();
    selectedRef = { kind: 'supplyPoints', index: curMap.supplyPoints.length - 1 };
  } else if (tool === 'spawnBlue') {
    curMap.spawns.blue.push({ x, y });
    selectedRef = { kind: 'spawnBlue', index: curMap.spawns.blue.length - 1 };
  } else if (tool === 'spawnRed') {
    curMap.spawns.red.push({ x, y });
    selectedRef = { kind: 'spawnRed', index: curMap.spawns.red.length - 1 };
  }
}

function selectAt(wx, wy) {
  const hitPt = p => Math.hypot(wx - p.x, wy - p.y) <= 22;
  const hitRect = r => wx >= r.x && wx <= r.x + r.w && wy >= r.y && wy <= r.y + r.h;

  const idx=curMap.weaponPickups.findLastIndex(hitRect);
  if(idx>=0){selectedRef={kind:'weaponPickups',index:idx};return}
  const ptChecks = ['lights', 'props', 'labels', 'skyline', 'spawnBlue', 'spawnRed'];
  for (const kind of ptChecks) {
    const col = getCollection(kind);
    for (let i = col.length - 1; i >= 0; i--) {
      if (hitPt(col[i])) { selectedRef = { kind, index: i }; return; }
    }
  }
  const rectChecks = ['supplyPoints', 'barrels', 'doors', 'ladders', 'platforms', 'rooms'];
  for (const kind of rectChecks) {
    const col = getCollection(kind);
    for (let i = col.length - 1; i >= 0; i--) {
      if (hitRect(col[i])) { selectedRef = { kind, index: i }; return; }
    }
  }
  selectedRef = null;
}

function deleteItem(kind, index) {
  if (kind === 'platforms' && index < 4) return alert('前 4 块为地图外边界墙，不可删除。');
  pushHistory();
  const col = getCollection(kind);
  col.splice(index, 1);
  if (kind === 'supplyPoints') syncLegacySupply();
  if(selectedRef?.kind===kind){
    if(selectedRef.index===index)selectedRef=null;
    else if(selectedRef.index>index)selectedRef.index--;
  }
  refreshSidebar();
  drawEditor();
}

function eraseAt(wx, wy) {
  const hitRect = r => wx >= r.x && wx <= r.x + r.w && wy >= r.y && wy <= r.y + r.h;
  const hitPt = p => Math.hypot(wx - p.x, wy - p.y) <= 24;

  const point=curMap.weaponPickups.findLastIndex(hitRect);
  if(point>=0)return deleteItem('weaponPickups',point);
  const before = JSON.stringify(curMap);
  curMap.spawns.blue = curMap.spawns.blue.filter(p => !hitPt(p));
  curMap.spawns.red = curMap.spawns.red.filter(p => !hitPt(p));
  curMap.props = curMap.props.filter(p => !hitPt(p));
  curMap.lights = curMap.lights.filter(p => !hitPt(p));
  curMap.skyline = curMap.skyline.filter(p => !hitPt(p));
  curMap.labels = curMap.labels.filter(p => !hitPt(p));
  curMap.supplyPoints = curMap.supplyPoints.filter(r => !hitRect(r));
  curMap.barrels = curMap.barrels.filter(r => !hitRect(r));
  curMap.doors = curMap.doors.filter(r => !hitRect(r));
  curMap.ladders = curMap.ladders.filter(r => !hitRect(r));
  curMap.platforms = curMap.platforms.filter((r, idx) => idx < 4 || !hitRect(r));

  if (curTool === 'room' && curMap.rooms.length > 1) {
    for (let i = curMap.rooms.length - 1; i >= 0; i--) {
      if (hitRect(curMap.rooms[i])) { curMap.rooms.splice(i, 1); break; }
    }
  }
  syncLegacySupply();
  if (JSON.stringify(curMap) !== before) {
    undoStack.push(before);
    if (undoStack.length > 50) undoStack.shift();
    redoStack = [];
    selectedRef = null;
    updateHistoryButtons();
    refreshSidebar();
  }
}

function focusItem(item) {
  if (!item || !editorCanvas) return;
  const cx = item.w ? item.x + item.w / 2 : item.x;
  const cy = item.h ? item.y + item.h / 2 : item.y;
  camX = cx - (editorCanvas.width / 2) / zoom;
  camY = cy - (editorCanvas.height / 2) / zoom;
}

function renderInspector() {
  const box = document.getElementById('ed-inspector');
  const item = getSelectedItem();
  if (!item || !selectedRef) {
    box.innerHTML = '<div style="color:#94a3b8;font-size:11px;line-height:1.6;">在画布（使用 🖱️选中 工具）或下方列表中点击任意 Item，即可高亮、删除或精细微调坐标。</div>';
    return;
  }

  const { kind, index } = selectedRef;
  const title = describeItem(kind, item, index);
  const hasWH = typeof item.w === 'number' || typeof item.h === 'number';
  const hasText = typeof item.text === 'string';

  box.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
      <b style="color:#38bdf8;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${title}</b>
      <button id="ins-del" style="background:#dc2626;color:#fff;border:none;padding:2px 6px;border-radius:3px;cursor:pointer;font-size:11px;">删除</button>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;margin-bottom:6px;">
      <label>X <input id="ins-x" type="number" value="${Math.round(item.x)}" style="width:68px;background:#0f172a;color:#fff;border:1px solid #475569;padding:2px 4px;"></label>
      <label>Y <input id="ins-y" type="number" value="${Math.round(item.y)}" style="width:68px;background:#0f172a;color:#fff;border:1px solid #475569;padding:2px 4px;"></label>
      ${hasWH ? `<label>W <input id="ins-w" type="number" value="${Math.round(item.w || 0)}" style="width:68px;background:#0f172a;color:#fff;border:1px solid #475569;padding:2px 4px;"></label>
      <label>H <input id="ins-h" type="number" value="${Math.round(item.h || 0)}" style="width:68px;background:#0f172a;color:#fff;border:1px solid #475569;padding:2px 4px;"></label>` : ''}
    </div>
    ${hasText ? `<div style="margin-bottom:6px;">文字 <input id="ins-txt" type="text" value="${item.text}" style="width:180px;background:#0f172a;color:#facc15;border:1px solid #475569;padding:2px 4px;"></div>` : ''}
    <div style="display:flex;align-items:center;gap:4px;flex-wrap:wrap;">
      <span style="color:#94a3b8;font-size:11px;">微调:</span>
      <button class="nudge" data-dx="-1" data-dy="0">←1</button>
      <button class="nudge" data-dx="1" data-dy="0">→1</button>
      <button class="nudge" data-dx="0" data-dy="-1">↑1</button>
      <button class="nudge" data-dx="0" data-dy="1">↓1</button>
      <button class="nudge" data-dx="-10" data-dy="0">←10</button>
      <button class="nudge" data-dx="10" data-dy="0">→10</button>
      <button class="nudge" data-dx="0" data-dy="-10">↑10</button>
      <button class="nudge" data-dx="0" data-dy="10">↓10</button>
    </div>
  `;

  if(kind==='weaponPickups')editPoint(box,item,patch=>{
    const next=curMap.weaponPickups.slice();
    next[index]={...item,...patch};
    try{validatePoints({...curMap,weaponPickups:next})}
    catch(e){alert(e.message);renderInspector();return}
    pushHistory();Object.assign(item,patch);refreshSidebar();drawEditor();
  },()=>{
    const copy=structuredClone(item);
    copy.id=createPickup(curMap.weaponPickups,0,0).id;
    copy.x=item.x+2*item.w+10<=curMap.width?item.x+item.w+10:Math.max(0,item.x-item.w-10);
    pushHistory();curMap.weaponPickups.push(copy);
    selectedRef={kind,index:curMap.weaponPickups.length-1};
    refreshSidebar();drawEditor();
  });
  box.querySelectorAll('.nudge').forEach(b => {
    b.style.cssText = 'background:#334155;color:#fff;border:none;padding:2px 5px;border-radius:3px;cursor:pointer;font-size:10px;';
    b.onclick = () => {
      pushHistory();
      item.x += Number(b.dataset.dx);
      item.y += Number(b.dataset.dy);
      if (kind === 'supplyPoints') syncLegacySupply();
      renderInspector();
      refreshSidebarListOnly();
      drawEditor();
    };
  });

  box.querySelector('#ins-del').onclick = () => deleteItem(kind, index);
  const bindNum = (id, prop) => {
    const el = box.querySelector(id);
    if (!el) return;
    el.onchange = () => {
      pushHistory();
      item[prop] = Number(el.value) || 0;
      if (kind === 'supplyPoints') syncLegacySupply();
      refreshSidebarListOnly();
      drawEditor();
    };
  };
  bindNum('#ins-x', 'x');
  bindNum('#ins-y', 'y');
  bindNum('#ins-w', 'w');
  bindNum('#ins-h', 'h');
  const txtEl = box.querySelector('#ins-txt');
  if (txtEl) {
    txtEl.onchange = () => { pushHistory(); item.text = txtEl.value; refreshSidebarListOnly(); drawEditor(); };
  }
}

function describeItem(kind, item, idx) {
  if (kind === 'props') return `🌳 ${PROP_CATALOG[item.type]?.name || item.type}`;
  if (kind === 'lights') return `💡 ${PROP_CATALOG[item.type]?.name || item.type}`;
  if (kind === 'skyline') return `🏔️ ${PROP_CATALOG[item.type]?.name || item.type}`;
  if (kind === 'barrels') return `🛢️ ${PROP_CATALOG[item.variant]?.name || '易爆油桶'}`;
  if (kind === 'platforms') return item.type === 'solid' ? `🧱 实心墙 #${idx}` : `➖ 单向台 #${idx}`;
  if (kind === 'ladders') return `🪜 梯子 #${idx}`;
  if (kind === 'doors') return `🚪 防爆门 ${item.id || idx}`;
  if(kind==='weaponPickups')return '◆ '+WEAPONS_DB[item.weaponId].short+' · '+item.id;
  if (kind === 'supplyPoints') return `📦 补给箱 #${idx}`;
  if (kind === 'labels') return `🏷️ ${item.text}`;
  if (kind === 'rooms') return `🖼️ ${ROOM_TYPES.find(r => r.id === item.type)?.label || item.type}`;
  if (kind === 'spawnBlue') return `🔵 蓝出生点 #${idx}`;
  if (kind === 'spawnRed') return `🔴 红出生点 #${idx}`;
  return `${kind} #${idx}`;
}

function refreshSidebarListOnly() {
  const listEl = document.getElementById('ed-item-list');
  if (!listEl || !curMap) return;
  listEl.innerHTML = '';

  const groups = [
    ['props', curMap.props],
    ['lights', curMap.lights],
    ['barrels', curMap.barrels],
    ['weaponPickups',curMap.weaponPickups],
    ['supplyPoints', curMap.supplyPoints],
    ['doors', curMap.doors],
    ['ladders', curMap.ladders],
    ['skyline', curMap.skyline],
    ['labels', curMap.labels],
    ['platforms', curMap.platforms],
    ['rooms', curMap.rooms],
    ['spawnBlue', curMap.spawns.blue],
    ['spawnRed', curMap.spawns.red]
  ];

  for (const [kind, arr] of groups) {
    if (sidebarFilter !== 'all') {
      if (sidebarFilter === 'spawns' && kind !== 'spawnBlue' && kind !== 'spawnRed') continue;
      if (sidebarFilter !== 'spawns' && sidebarFilter !== kind) continue;
    }
    (arr || []).forEach((item, idx) => {
      const isSel = selectedRef && selectedRef.kind === kind && selectedRef.index === idx;
      const row = document.createElement('div');
      row.style.cssText = `display:flex;align-items:center;justify-content:space-between;padding:4px 6px;border-radius:4px;cursor:pointer;background:${isSel ? '#1d4ed8' : '#1e293b'};border:1px solid ${isSel ? '#60a5fa' : '#334155'};`;
      row.innerHTML = `
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;">${describeItem(kind, item, idx)} <span style="color:#94a3b8;font-size:10px;">(${Math.round(item.x)},${Math.round(item.y)})</span></span>
        <button style="background:transparent;color:#f87171;border:none;cursor:pointer;font-size:12px;padding:0 4px;">✕</button>
      `;
      row.onclick = () => {
        selectedRef = { kind, index: idx };
        focusItem(item);
        refreshSidebar();
        drawEditor();
      };
      row.querySelector('button').onclick = (e) => {
        e.stopPropagation();
        deleteItem(kind, idx);
      };
      listEl.appendChild(row);
    });
  }
}

function refreshSidebar() {
  const active=curTool==='objective';
  document.getElementById('ed-objectives').hidden=!active;
  document.getElementById('ed-sidebar').style.display=active?'none':'flex';
  if(active)return objective.render(curMap);
  renderInspector();
  refreshSidebarListOnly();
}

function updateToolHighlight() {
  document.querySelectorAll('#ed-tools button').forEach(b => {
    const active = b.dataset.tool === curTool;
    b.style.background = active ? '#2563eb' : '#1e293b';
    b.style.borderColor = active ? '#60a5fa' : '#475569';
  });
}

function refreshMapSelect() {
  const sel = document.getElementById('ed-load-select');
  sel.innerHTML = Object.values(MAPS_DB).map(m => `<option value="${m.id}">${m.name} (${m.id})</option>`).join('');
  if (curMap && MAPS_DB[curMap.id]) sel.value = curMap.id;
}

function loadIntoEditor(mapObj) {
  curMap = JSON.parse(JSON.stringify(mapObj));
  objective.reset();movingPoint=null;curMap.weaponPickups??=[];
  lastMapId = curMap.id;
  curMap.props = curMap.props || [];
  curMap.lights = curMap.lights || [];
  curMap.skyline = curMap.skyline || [];
  curMap.labels = curMap.labels || [];
  curMap.rooms = curMap.rooms || [];
  if (!curMap.supplyPoints) {
    curMap.supplyPoints = curMap.supplyPoint ? [{ ...curMap.supplyPoint }] : [];
  }
  syncLegacySupply();

  undoStack = [];
  redoStack = [];
  selectedRef = null;
  syncTopFields();
  updateHistoryButtons();

  camX = -40; camY = -40; zoom = editorView.openingZoom;
  if(curTool==='objective')fitObjectives();
  refreshMapSelect();
  refreshSidebar();
  drawEditor();
}

function fitObjectives(){
  zoom=Math.max(.1,Math.min((editorCanvas.width-40)/curMap.width,(editorCanvas.height-72)/curMap.height,1));
  camX=(curMap.width-editorCanvas.width/zoom)/2;
  camY=(curMap.height-(editorCanvas.height-40)/zoom)/2;
  drawEditor();
}

function resizeCanvas() {
  editorCanvas.width = editorCanvas.clientWidth;
  editorCanvas.height = editorCanvas.clientHeight;
  drawEditor();
}

function drawEditor() {
  if (!ectx || !curMap) return;
  const cw = editorCanvas.width, ch = editorCanvas.height;
  ectx.fillStyle = '#090d16';
  ectx.fillRect(0, 0, cw, ch);

  ectx.save();
  ectx.scale(zoom, zoom);
  ectx.translate(-camX, -camY);

  // 地图底板与房间背景区
  ectx.fillStyle = '#131b2b';
  ectx.fillRect(0, 0, curMap.width, curMap.height);
  for (const r of (curMap.rooms || [])) {
    const rt = ROOM_TYPES.find(t => t.id === r.type);
    ectx.fillStyle = rt ? rt.col : 'rgba(51,65,85,0.35)';
    ectx.fillRect(r.x, r.y, r.w, r.h);
    ectx.strokeStyle = 'rgba(148,163,184,0.22)';
    ectx.lineWidth = 1;
    ectx.strokeRect(r.x, r.y, r.w, r.h);
  }

  // 网格
  ectx.strokeStyle = 'rgba(255,255,255,0.04)';
  ectx.lineWidth = 1;
  for (let gx = 0; gx <= curMap.width; gx += 40) {
    ectx.beginPath(); ectx.moveTo(gx, 0); ectx.lineTo(gx, curMap.height); ectx.stroke();
  }
  for (let gy = 0; gy <= curMap.height; gy += 40) {
    ectx.beginPath(); ectx.moveTo(0, gy); ectx.lineTo(curMap.width, gy); ectx.stroke();
  }

  // 远景天际线
  for (const sk of (curMap.skyline || [])) {
    const meta = PROP_CATALOG[sk.type];
    ectx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    ectx.beginPath();
    ectx.moveTo(sk.x, sk.y - 26); ectx.lineTo(sk.x - 16, sk.y); ectx.lineTo(sk.x + 16, sk.y); ectx.closePath();
    ectx.fill();
    ectx.strokeStyle = '#38bdf8'; ectx.lineWidth = 1.2; ectx.stroke();
    ectx.fillStyle = '#bae6fd'; ectx.font = 'bold 10px sans-serif'; ectx.textAlign = 'center';
    ectx.fillText(meta ? meta.name.slice(0, 4) : '远景', sk.x, sk.y - 30);
  }

  // 喷漆文字
  for (const lb of (curMap.labels || [])) {
    ectx.fillStyle = 'rgba(241, 245, 249, 0.75)';
    ectx.font = 'bold 16px sans-serif'; ectx.textAlign = 'center';
    ectx.fillText(lb.text, lb.x, lb.y);
    ectx.fillStyle = '#ef4444'; ectx.fillRect(lb.x - 30, lb.y + 4, 60, 2);
  }

  // 梯子、平台、防爆门、油桶、多补给箱
  for (const l of curMap.ladders) {
    ectx.fillStyle = 'rgba(148,163,184,0.25)'; ectx.fillRect(l.x, l.y, l.w, l.h);
    ectx.strokeStyle = '#94a3b8'; ectx.lineWidth = 2; ectx.strokeRect(l.x, l.y, l.w, l.h);
  }
  for (const p of curMap.platforms) {
    ectx.fillStyle = p.type === 'solid' ? '#334155' : '#f59e0b';
    ectx.fillRect(p.x, p.y, p.w, p.h);
    ectx.strokeStyle = '#94a3b8'; ectx.lineWidth = 1; ectx.strokeRect(p.x, p.y, p.w, p.h);
  }
  for (const d of curMap.doors) {
    ectx.fillStyle = '#eab308'; ectx.fillRect(d.x, d.y, d.w, d.h);
  }
  const barrelColors = { barrel_explosive: '#dc2626', barrel_toxic: '#16a34a', barrel_oil: '#2563eb' };
  for (const b of curMap.barrels) {
    ectx.fillStyle = barrelColors[b.variant] || '#dc2626'; ectx.fillRect(b.x, b.y, b.w, b.h);
    ectx.strokeStyle = '#fef08a'; ectx.lineWidth = 1; ectx.strokeRect(b.x, b.y, b.w, b.h);
  }
  for (const s of (curMap.supplyPoints || [])) {
    ectx.fillStyle = '#16a34a'; ectx.fillRect(s.x, s.y, s.w, s.h);
    ectx.strokeStyle = '#fff'; ectx.lineWidth = 1; ectx.strokeRect(s.x, s.y, s.w, s.h);
  }

  // 装饰物
  for (const pr of (curMap.props || [])) {
    const meta = PROP_CATALOG[pr.type];
    ectx.fillStyle = 'rgba(168, 85, 247, 0.8)';
    ectx.beginPath(); ectx.arc(pr.x, pr.y, 7, 0, Math.PI * 2); ectx.fill();
    ectx.fillStyle = '#f3e8ff'; ectx.font = 'bold 10px sans-serif'; ectx.textAlign = 'center';
    ectx.fillText(meta ? meta.name.slice(0, 4) : pr.type, pr.x, pr.y - 10);
  }

  // 点光源
  for (const lt of (curMap.lights || [])) {
    const meta = PROP_CATALOG[lt.type];
    const hex = '#' + (meta?.color ?? 0xfbbf24).toString(16).padStart(6, '0');
    ectx.strokeStyle = hex; ectx.lineWidth = 1.5;
    ectx.beginPath(); ectx.arc(lt.x, lt.y, 18, 0, Math.PI * 2); ectx.stroke();
    ectx.fillStyle = hex;
    ectx.beginPath(); ectx.arc(lt.x, lt.y, 6, 0, Math.PI * 2); ectx.fill();
    ectx.fillStyle = '#fef08a'; ectx.font = 'bold 10px sans-serif'; ectx.textAlign = 'center';
    ectx.fillText(meta ? meta.name.slice(0, 4) : '灯', lt.x, lt.y - 10);
  }

  // 出生点
  const drawSpawn = (pt, col, txt) => {
    ectx.fillStyle = col;
    ectx.beginPath(); ectx.arc(pt.x, pt.y, 12, 0, Math.PI * 2); ectx.fill();
    ectx.fillStyle = '#fff'; ectx.font = 'bold 11px sans-serif'; ectx.textAlign = 'center';
    ectx.fillText(txt, pt.x, pt.y + 4);
  };
  curMap.spawns.blue.forEach(p => drawSpawn(p, '#2563eb', 'B'));
  curMap.spawns.red.forEach(p => drawSpawn(p, '#ef4444', 'R'));

  for(const p of curMap.weaponPickups){
    ectx.save();
    ectx.fillStyle=p.enabled?'#452d0cee':'#263345';
    ectx.strokeStyle=p.enabled?'#ffc75c':'#8397a9';
    ectx.fillRect(p.x,p.y,p.w,p.h);ectx.strokeRect(p.x,p.y,p.w,p.h);
    ectx.fillStyle=ectx.strokeStyle;ectx.textAlign='center';ectx.font='bold 12px sans-serif';
    ectx.fillText(WEAPONS_DB[p.weaponId].short,p.x+p.w/2,p.y+p.h/2,p.w);
    ectx.fillText(p.loadedAmmo+'+'+p.reserveAmmo+' · '+p.respawnSec+'s',p.x+p.w/2,p.y-5);
    ectx.restore();
  }
  if(curTool==='objective')objective.draw(ectx,curMap,zoom);
  // 选中项高亮光框
  const selItem = getSelectedItem();
  if (selItem) {
    ectx.strokeStyle = '#22d3ee';
    ectx.lineWidth = 3 / zoom;
    ectx.setLineDash([6 / zoom, 4 / zoom]);
    if (selItem.w && selItem.h) {
      ectx.strokeRect(selItem.x - 4, selItem.y - 4, selItem.w + 8, selItem.h + 8);
    } else {
      ectx.beginPath();
      ectx.arc(selItem.x, selItem.y, 24, 0, Math.PI * 2);
      ectx.stroke();
    }
    ectx.setLineDash([]);
  }

  // 拖拽预览框
  if (isDragging && dragStart && dragCur) {
    const x = Math.min(dragStart.x, dragCur.x);
    const y = Math.min(dragStart.y, dragCur.y);
    const w = Math.max(GRID, Math.abs(dragCur.x - dragStart.x));
    const h = Math.max(GRID, Math.abs(dragCur.y - dragStart.y));
    ectx.strokeStyle = '#38bdf8'; ectx.lineWidth = 2;
    ectx.setLineDash([6, 4]);
    ectx.strokeRect(x, y, curTool === 'ladder' ? 30 : w, h);
    ectx.setLineDash([]);
  }

  ectx.restore();
}

export function openMapEditor(onPlaytest) {
  if (!EDITOR_CONFIG.enabled) return;
  if (EDITOR_CONFIG.requirePassword) {
    const pwd = window.prompt('请输入地图编辑器访问密码：');
    if (pwd !== EDITOR_CONFIG.password) {
      if (pwd !== null) alert('密码错误，拒绝访问。');
      return;
    }
  }
  playtestCb = onPlaytest;
  buildEditorDOM();
  overlayEl.style.display = 'flex';
  updateToolHighlight();
  refreshSubSelector();
  // 每次打开均从已保存的 MAPS_DB 重新加载，绝不残留上次未保存的草稿
  loadIntoEditor(MAPS_DB[lastMapId] || MAPS_DB.port_s);
  resizeCanvas();
  if(curTool==='objective')fitObjectives();
}

export function closeMapEditor() {
  if (overlayEl) overlayEl.style.display = 'none';
  objective?.reset();isPanning=isDragging=false;movingPoint=null;
  curMap = null;
  selectedRef = null;
  undoStack = [];
  redoStack = [];
}