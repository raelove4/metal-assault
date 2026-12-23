import { MAPS_DB } from '../config/maps.js';
import { PROP_CATALOG } from '../render/assets/propLibrary.js';

export const EDITOR_CONFIG = {
  enabled: true,
  requirePassword: true,
  password: 'iopzzz'
};

const CUSTOM_MAPS_KEY = 'ma_custom_maps_v1';
const GRID = 10;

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
      if (m && m.id) MAPS_DB[m.id] = m;
    });
  } catch (e) {
    console.warn('读取本地自定义地图失败', e);
  }
}

function saveCustomMapToStorage(mapObj) {
  MAPS_DB[mapObj.id] = mapObj;
  try {
    const raw = localStorage.getItem(CUSTOM_MAPS_KEY);
    const list = raw ? JSON.parse(raw) : {};
    list[mapObj.id] = mapObj;
    localStorage.setItem(CUSTOM_MAPS_KEY, JSON.stringify(list));
  } catch (e) {
    console.warn('保存自定义地图失败', e);
  }
}

function createBlankMap() {
  const w = 2400, h = 640, groundY = 590;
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
    supplyPoint: { x: Math.round(w / 2 - 18), y: groundY - 34, w: 36, h: 34 },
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

let curTool = 'solid';
let curBarrelVariant = 'barrel_explosive';
let curPropType = 'prop_sandbag';
let curLightType = 'light_lamp_warm';
let curSkylineType = 'sky_snow_peak';
let curRoomType = 'cargo1F';
let curLabelText = 'SECTOR 7';

let camX = 0, camY = 0, zoom = 0.75;
let isDragging = false, isPanning = false;
let dragStart = null, dragCur = null, panStart = null;
let playtestCb = null;

const snap = v => Math.round(v / GRID) * GRID;
const screenToWorld = (sx, sy) => ({ x: sx / zoom + camX, y: sy / zoom + camY });

function buildEditorDOM() {
  if (overlayEl) return;
  overlayEl = document.createElement('div');
  overlayEl.id = 'map-editor-overlay';
  overlayEl.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#0b1120;color:#e2e8f0;display:none;flex-direction:column;font-family:sans-serif;user-select:none;';

  overlayEl.innerHTML = `
    <div style="display:flex;align-items:center;gap:8px;padding:8px 12px;background:#1e293b;border-bottom:1px solid #334155;flex-wrap:wrap;font-size:12px;">
      <b style="color:#facc15;font-size:14px;">🛠️ 地图编辑器</b>
      <select id="ed-load-select" style="background:#0f172a;color:#fff;border:1px solid #475569;padding:4px 6px;border-radius:4px;"></select>
      <button id="ed-btn-new" style="background:#334155;color:#fff;border:none;padding:5px 10px;border-radius:4px;cursor:pointer;">📄 新建空白</button>
      <input id="ed-map-name" placeholder="地图名称" style="background:#0f172a;color:#fff;border:1px solid #475569;padding:4px 8px;border-radius:4px;width:120px;">
      <select id="ed-theme" style="background:#0f172a;color:#38bdf8;border:1px solid #475569;padding:4px 6px;border-radius:4px;">
        <option value="indoor">室内 (Indoor)</option>
        <option value="outdoor">室外 (Outdoor)</option>
      </select>
      <select id="ed-tod" style="background:#0f172a;color:#facc15;border:1px solid #475569;padding:4px 6px;border-radius:4px;">
        <option value="day">☀️ 白天 (Day)</option>
        <option value="night">🌙 夜晚 (Night)</option>
      </select>
      <div style="margin-left:auto;display:flex;gap:6px;">
        <button id="ed-btn-play" style="background:#16a34a;color:#fff;border:none;padding:5px 12px;border-radius:4px;cursor:pointer;font-weight:bold;">▶ 保存并试玩</button>
        <button id="ed-btn-export" style="background:#2563eb;color:#fff;border:none;padding:5px 12px;border-radius:4px;cursor:pointer;">📋 导出代码</button>
        <button id="ed-btn-close" style="background:#dc2626;color:#fff;border:none;padding:5px 12px;border-radius:4px;cursor:pointer;">✕ 退出</button>
      </div>
    </div>
    <div style="display:flex;align-items:center;gap:6px;padding:6px 12px;background:#0f172a;border-bottom:1px solid #334155;flex-wrap:wrap;font-size:12px;">
      <div id="ed-tools" style="display:flex;gap:4px;flex-wrap:wrap;"></div>
      <span style="color:#475569;">|</span>
      <div id="ed-sub-wrap" style="display:flex;align-items:center;gap:6px;">
        <span id="ed-sub-label" style="color:#94a3b8;">子项:</span>
        <select id="ed-sub-select" style="background:#1e293b;color:#facc15;border:1px solid #475569;padding:3px 8px;border-radius:4px;font-size:12px;"></select>
        <input id="ed-label-input" value="SECTOR 7" placeholder="输入喷漆文字" style="display:none;background:#1e293b;color:#facc15;border:1px solid #475569;padding:3px 8px;border-radius:4px;font-size:12px;width:130px;">
      </div>
    </div>
    <div style="flex:1;position:relative;overflow:hidden;">
      <canvas id="ed-canvas" style="display:block;width:100%;height:100%;cursor:crosshair;"></canvas>
      <div style="position:absolute;left:12px;bottom:10px;background:rgba(15,23,42,0.88);padding:6px 10px;border-radius:4px;font-size:12px;color:#94a3b8;pointer-events:none;">
        左键拖拽/点击放置 &nbsp;|&nbsp; 右键点击删除元素 &nbsp;|&nbsp; 中键(或按住Space+左键)拖动画布 &nbsp;|&nbsp; 滚轮缩放
      </div>
    </div>
  `;
  document.body.appendChild(overlayEl);

  const tools = [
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
    { id: 'supply',    label: '📦 补给箱' },
    { id: 'spawnBlue', label: '🔵 蓝出生点' },
    { id: 'spawnRed',  label: '🔴 红出生点' },
    { id: 'erase',     label: '🧹 橡皮擦' }
  ];
  const toolWrap = document.getElementById('ed-tools');
  tools.forEach(t => {
    const b = document.createElement('button');
    b.dataset.tool = t.id;
    b.textContent = t.label;
    b.style.cssText = 'background:#1e293b;color:#e2e8f0;border:1px solid #475569;padding:4px 8px;border-radius:4px;cursor:pointer;font-size:12px;';
    b.onclick = () => { curTool = t.id; updateToolHighlight(); refreshSubSelector(); };
    toolWrap.appendChild(b);
  });

  document.getElementById('ed-sub-select').onchange = (e) => {
    if (curTool === 'barrel') curBarrelVariant = e.target.value;
    else if (curTool === 'prop') curPropType = e.target.value;
    else if (curTool === 'light') curLightType = e.target.value;
    else if (curTool === 'skyline') curSkylineType = e.target.value;
    else if (curTool === 'room') curRoomType = e.target.value;
  };
  document.getElementById('ed-label-input').oninput = (e) => { curLabelText = e.target.value || 'SECTOR'; };

  editorCanvas = document.getElementById('ed-canvas');
  ectx = editorCanvas.getContext('2d');

  document.getElementById('ed-load-select').onchange = (e) => {
    const m = MAPS_DB[e.target.value];
    if (m) loadIntoEditor(m);
  };
  document.getElementById('ed-btn-new').onclick = () => loadIntoEditor(createBlankMap());
  document.getElementById('ed-map-name').oninput = (e) => { if (curMap) curMap.name = e.target.value; };
  document.getElementById('ed-theme').onchange = (e) => { if (curMap) curMap.theme = e.target.value; };
  document.getElementById('ed-tod').onchange = (e) => { if (curMap) curMap.timeOfDay = e.target.value; };
  document.getElementById('ed-btn-close').onclick = closeMapEditor;

  document.getElementById('ed-btn-export').onclick = () => {
    if (!curMap) return;
    const code = `  ${curMap.id}: ${JSON.stringify(curMap, null, 2)}`;
    navigator.clipboard?.writeText(code).catch(() => {});
    alert('已复制地图配置代码到剪贴板！\n可直接粘贴进 js/config/maps.js 的 MAPS_DB 中。');
  };

  document.getElementById('ed-btn-play').onclick = () => {
    if (!curMap) return;
    if (!curMap.spawns.blue.length || !curMap.spawns.red.length) {
      return alert('请至少放置 1 个蓝队出生点和 1 个红队出生点！');
    }
    const clone = JSON.parse(JSON.stringify(curMap));
    saveCustomMapToStorage(clone);
    closeMapEditor();
    if (playtestCb) playtestCb(clone.id);
  };

  let spaceDown = false;
  window.addEventListener('keydown', e => { if (e.code === 'Space') spaceDown = true; });
  window.addEventListener('keyup', e => { if (e.code === 'Space') spaceDown = false; });

  editorCanvas.addEventListener('contextmenu', e => e.preventDefault());
  editorCanvas.addEventListener('wheel', e => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    zoom = Math.max(0.3, Math.min(2.0, zoom * factor));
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
    if (e.button === 2 || curTool === 'erase') {
      eraseAt(wp.x, wp.y);
      drawEditor();
      return;
    }
    if (e.button === 0) {
      if (['door', 'barrel', 'prop', 'light', 'skyline', 'label', 'supply', 'spawnBlue', 'spawnRed'].includes(curTool)) {
        placePointItem(curTool, snap(wp.x), snap(wp.y));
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
    if (isPanning) { isPanning = false; panStart = null; }
    if (isDragging && dragStart && dragCur) {
      const x = Math.min(dragStart.x, dragCur.x);
      const y = Math.min(dragStart.y, dragCur.y);
      const w = Math.max(GRID, Math.abs(dragCur.x - dragStart.x));
      const h = Math.max(GRID, Math.abs(dragCur.y - dragStart.y));

      if (curTool === 'solid' || curTool === 'oneWay') {
        curMap.platforms.push({ x, y, w, h: curTool === 'oneWay' ? Math.min(h, 14) : h, type: curTool });
      } else if (curTool === 'ladder') {
        curMap.ladders.push({ x, y, w: 30, h: Math.max(40, h) });
      } else if (curTool === 'room') {
        curMap.rooms.push({ x, y, w: Math.max(40, w), h: Math.max(40, h), type: curRoomType });
      }
      isDragging = false;
      dragStart = null;
      dragCur = null;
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
  const sel = document.getElementById('ed-sub-select');
  const inp = document.getElementById('ed-label-input');

  sel.style.display = 'inline-block';
  inp.style.display = 'none';

  if (curTool === 'barrel') {
    wrap.style.display = 'flex';
    label.textContent = '油桶样式:';
    const items = Object.entries(PROP_CATALOG).filter(([, v]) => v.category === 'barrel');
    sel.innerHTML = items.map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
    sel.value = curBarrelVariant;
  } else if (curTool === 'prop') {
    wrap.style.display = 'flex';
    label.textContent = '装饰物件:';
    const items = Object.entries(PROP_CATALOG).filter(([, v]) => v.category === 'prop');
    sel.innerHTML = items.map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
    sel.value = curPropType;
  } else if (curTool === 'light') {
    wrap.style.display = 'flex';
    label.textContent = '点光源类型:';
    const items = Object.entries(PROP_CATALOG).filter(([, v]) => v.category === 'light');
    sel.innerHTML = items.map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
    sel.value = curLightType;
  } else if (curTool === 'skyline') {
    wrap.style.display = 'flex';
    label.textContent = '远景天际:';
    const items = Object.entries(PROP_CATALOG).filter(([, v]) => v.category === 'skyline');
    sel.innerHTML = items.map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
    sel.value = curSkylineType;
  } else if (curTool === 'label') {
    wrap.style.display = 'flex';
    label.textContent = '喷漆文字:';
    sel.style.display = 'none';
    inp.style.display = 'inline-block';
  } else if (curTool === 'room') {
    wrap.style.display = 'flex';
    label.textContent = '背景类型:';
    sel.innerHTML = ROOM_TYPES.map(r => `<option value="${r.id}">${r.label}</option>`).join('');
    sel.value = curRoomType;
  } else {
    wrap.style.display = 'none';
  }
}

function placePointItem(tool, x, y) {
  if (tool === 'door') {
    curMap.doors.push({ id: 'd_' + Date.now().toString(36).slice(-3), x, y, w: 18, h: 96 });
  } else if (tool === 'barrel') {
    const meta = PROP_CATALOG[curBarrelVariant] || { defaultW: 24, defaultH: 44 };
    curMap.barrels.push({ x, y, w: meta.defaultW, h: meta.defaultH, variant: curBarrelVariant });
  } else if (tool === 'prop') {
    curMap.props = curMap.props || [];
    curMap.props.push({ type: curPropType, x, y });
  } else if (tool === 'light') {
    curMap.lights = curMap.lights || [];
    curMap.lights.push({ type: curLightType, x, y });
  } else if (tool === 'skyline') {
    curMap.skyline = curMap.skyline || [];
    curMap.skyline.push({ type: curSkylineType, x, y, scale: 1 });
  } else if (tool === 'label') {
    curMap.labels = curMap.labels || [];
    curMap.labels.push({ text: curLabelText, x, y });
  } else if (tool === 'supply') {
    curMap.supplyPoint = { x, y, w: 36, h: 34 };
  } else if (tool === 'spawnBlue') {
    curMap.spawns.blue.push({ x, y });
  } else if (tool === 'spawnRed') {
    curMap.spawns.red.push({ x, y });
  }
}

function eraseAt(wx, wy) {
  const hitRect = r => wx >= r.x && wx <= r.x + r.w && wy >= r.y && wy <= r.y + r.h;
  const hitPt = p => Math.hypot(wx - p.x, wy - p.y) <= 24;

  curMap.spawns.blue = curMap.spawns.blue.filter(p => !hitPt(p));
  curMap.spawns.red = curMap.spawns.red.filter(p => !hitPt(p));
  if (curMap.props) curMap.props = curMap.props.filter(p => !hitPt(p));
  if (curMap.lights) curMap.lights = curMap.lights.filter(p => !hitPt(p));
  if (curMap.skyline) curMap.skyline = curMap.skyline.filter(p => !hitPt(p));
  if (curMap.labels) curMap.labels = curMap.labels.filter(p => !hitPt(p));
  curMap.barrels = curMap.barrels.filter(r => !hitRect(r));
  curMap.doors = curMap.doors.filter(r => !hitRect(r));
  curMap.ladders = curMap.ladders.filter(r => !hitRect(r));
  curMap.platforms = curMap.platforms.filter((r, idx) => idx < 4 || !hitRect(r));

  if (curTool === 'room' && curMap.rooms.length > 1) {
    for (let i = curMap.rooms.length - 1; i >= 0; i--) {
      if (hitRect(curMap.rooms[i])) {
        curMap.rooms.splice(i, 1);
        break;
      }
    }
  }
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
  curMap.props = curMap.props || [];
  curMap.lights = curMap.lights || [];
  curMap.skyline = curMap.skyline || [];
  curMap.labels = curMap.labels || [];
  curMap.rooms = curMap.rooms || [];
  document.getElementById('ed-map-name').value = curMap.name || '';
  document.getElementById('ed-theme').value = curMap.theme || 'indoor';
  document.getElementById('ed-tod').value = curMap.timeOfDay || (curMap.theme === 'indoor' ? 'night' : 'day');
  camX = -40; camY = -40; zoom = 0.65;
  refreshMapSelect();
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

  // 远景天际线标记
  for (const sk of (curMap.skyline || [])) {
    const meta = PROP_CATALOG[sk.type];
    ectx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    ectx.beginPath();
    ectx.moveTo(sk.x, sk.y - 26);
    ectx.lineTo(sk.x - 16, sk.y);
    ectx.lineTo(sk.x + 16, sk.y);
    ectx.closePath();
    ectx.fill();
    ectx.strokeStyle = '#38bdf8'; ectx.lineWidth = 1.2; ectx.stroke();
    ectx.fillStyle = '#bae6fd'; ectx.font = 'bold 10px sans-serif'; ectx.textAlign = 'center';
    ectx.fillText(meta ? meta.name.slice(0, 4) : '远景', sk.x, sk.y - 30);
  }

  // 墙面喷漆文字
  for (const lb of (curMap.labels || [])) {
    ectx.fillStyle = 'rgba(241, 245, 249, 0.75)';
    ectx.font = 'bold 16px sans-serif';
    ectx.textAlign = 'center';
    ectx.fillText(lb.text, lb.x, lb.y);
    ectx.fillStyle = '#ef4444';
    ectx.fillRect(lb.x - 30, lb.y + 4, 60, 2);
  }

  // 梯子
  for (const l of curMap.ladders) {
    ectx.fillStyle = 'rgba(148,163,184,0.25)';
    ectx.fillRect(l.x, l.y, l.w, l.h);
    ectx.strokeStyle = '#94a3b8'; ectx.lineWidth = 2;
    ectx.strokeRect(l.x, l.y, l.w, l.h);
  }
  // 平台
  for (const p of curMap.platforms) {
    ectx.fillStyle = p.type === 'solid' ? '#334155' : '#f59e0b';
    ectx.fillRect(p.x, p.y, p.w, p.h);
    ectx.strokeStyle = '#94a3b8'; ectx.lineWidth = 1;
    ectx.strokeRect(p.x, p.y, p.w, p.h);
  }
  // 防爆门
  for (const d of curMap.doors) {
    ectx.fillStyle = '#eab308';
    ectx.fillRect(d.x, d.y, d.w, d.h);
  }
  // 油桶
  const barrelColors = { barrel_explosive: '#dc2626', barrel_toxic: '#16a34a', barrel_oil: '#2563eb' };
  for (const b of curMap.barrels) {
    ectx.fillStyle = barrelColors[b.variant] || '#dc2626';
    ectx.fillRect(b.x, b.y, b.w, b.h);
    ectx.strokeStyle = '#fef08a'; ectx.lineWidth = 1;
    ectx.strokeRect(b.x, b.y, b.w, b.h);
  }
  // 场景装饰物（含钢柱、警示带、卡车、防爆门等）
  for (const pr of (curMap.props || [])) {
    const meta = PROP_CATALOG[pr.type];
    ectx.fillStyle = 'rgba(168, 85, 247, 0.78)';
    ectx.beginPath(); ectx.arc(pr.x, pr.y, 7, 0, Math.PI * 2); ectx.fill();
    ectx.fillStyle = '#f3e8ff';
    ectx.font = 'bold 10px sans-serif';
    ectx.textAlign = 'center';
    ectx.fillText(meta ? meta.name.slice(0, 4) : pr.type, pr.x, pr.y - 10);
  }
  // 独立点光源 Item
  for (const lt of (curMap.lights || [])) {
    const meta = PROP_CATALOG[lt.type];
    const hex = '#' + (meta?.color ?? 0xfbbf24).toString(16).padStart(6, '0');
    ectx.strokeStyle = hex; ectx.lineWidth = 1.5;
    ectx.beginPath(); ectx.arc(lt.x, lt.y, 18, 0, Math.PI * 2); ectx.stroke();
    ectx.fillStyle = hex;
    ectx.beginPath(); ectx.arc(lt.x, lt.y, 6, 0, Math.PI * 2); ectx.fill();
    ectx.fillStyle = '#fef08a';
    ectx.font = 'bold 10px sans-serif';
    ectx.textAlign = 'center';
    ectx.fillText(meta ? meta.name.slice(0, 4) : '灯', lt.x, lt.y - 10);
  }
  // 补给箱
  if (curMap.supplyPoint) {
    const s = curMap.supplyPoint;
    ectx.fillStyle = '#16a34a';
    ectx.fillRect(s.x, s.y, s.w, s.h);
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
  if (!curMap) loadIntoEditor(MAPS_DB.port_s);
  else refreshMapSelect();
  resizeCanvas();
}

export function closeMapEditor() {
  if (overlayEl) overlayEl.style.display = 'none';
}