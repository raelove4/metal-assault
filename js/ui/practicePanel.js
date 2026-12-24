import { state } from '../state.js';
import * as WeaponsMod from '../config/weapons.js';
import * as ProgMod from '../core/progression.js';
import { playReload } from '../core/audio.js';

const SLOT_TABS = [
  { idx: 0, label: '主武器 1', isPrimary: true },
  { idx: 1, label: '主武器 2', isPrimary: true },
  { idx: 2, label: '副武器',   isPrimary: false }
];

// 兼容读取武器库与配件库（避免因导出名差异导致报错）
function getWeaponsList() {
  const db = WeaponsMod.WEAPONS_DB || WeaponsMod.WEAPONS || {};
  return Object.values(db).filter(w => w && w.id && !w.isMelee);
}

function getAttachmentsList() {
  // 自动查找 weapons.js 中任何包含 attachment/att 的导出对象
  const candidates = [
    WeaponsMod.ATTACHMENTS_DB,
    WeaponsMod.ATTACHMENTS,
    WeaponsMod.GUNSMITH_ATTACHMENTS,
    WeaponsMod.ATT_DB
  ];
  for (const [k, v] of Object.entries(WeaponsMod)) {
    if (/attach|att/i.test(k) && v && typeof v === 'object') candidates.push(v);
  }

  const out = [];
  const seen = new Set();
  const pushAtt = (item, fallbackId, fallbackSlot) => {
    if (!item || typeof item !== 'object') return;
    const id = item.id || fallbackId;
    if (!id || seen.has(id)) return;
    seen.add(id);
    out.push({ ...item, id, slot: item.slot || item.type || fallbackSlot || 'other' });
  };

  for (const db of candidates) {
    if (!db) continue;
    if (Array.isArray(db)) {
      db.forEach((a, i) => pushAtt(a, `att_${i}`, a?.slot));
    } else {
      for (const [k, v] of Object.entries(db)) {
        if (!v || typeof v !== 'object') continue;
        // 情况 A：直接是单个配件对象（含 name/id）
        if (v.name || v.id || v.dmgMult !== undefined || v.spreadMult !== undefined) {
          pushAtt(v, k, v.slot);
        } else {
          // 情况 B：按槽位分组（如 { muzzle: { comp: {...} }, optic: {...} }）
          const subList = Array.isArray(v) ? v : Object.entries(v);
          for (const entry of subList) {
            if (Array.isArray(entry)) pushAtt(entry[1], entry[0], k);
            else pushAtt(entry, entry?.id, k);
          }
        }
      }
    }
    if (out.length > 0) break;
  }
  return out;
}

// 判断武器是否已解锁
// 靶场模式全解锁所有枪械
function isWeaponUnlocked() {
  return true;
}

// 靶场模式全解锁所有配件
function isAttachmentUnlocked() {
  return true;
}

// 一键补充子弹、投掷物与血甲
function refillPlayerSupplies() {
  const p = state.player;
  if (!p || !p.alive) return;

  p.ammo = p.weapons.map(w => (w ? w.mag : 0));
  p.reserveAmmo = [...p.maxReserve];
  p.grenades = p.maxGrenades;
  p.grenadeCd = 0;
  p.gadgetCharges = p.gadget?.maxCharges ?? p.gadgetCharges;
  p.gadgetCd = 0;
  p.reloadTimer = 0;
  p.reloadTotal = 0;
  p.hp = p.maxHp;
  p.ap = p.maxAp;
  p.stamina = 100;

  try { playReload(); } catch (_) {}
  state.floatTexts.push({
    x: p.cx, y: p.y - 16, vy: -48,
    text: '📦 弹药 / 投掷物 / 血甲已补满',
    color: '#4ade80', life: 1.1
  });
}

// 实时应用新武器或配件到当前玩家身上
function applyWeaponToPlayer(slotIdx, weaponId, attachments) {
  const p = state.player;
  if (!p || !p.alive) return;

  const attObj = attachments ? { ...attachments } : {};
  const stats = WeaponsMod.computeWeaponStats(weaponId, attObj, 'pvp');
  p.weapons[slotIdx] = stats;
  p.ammo[slotIdx] = stats.mag;

  const rMult = p.perkMods?.reserveMult || 1;
  const rAdd = p.perkMods?.reserveAdd || 0;
  p.maxReserve[slotIdx] = stats.isMelee
    ? 0
    : Math.max(0, Math.round((stats.maxReserve ?? stats.mag * 3) * rMult + rAdd));
  p.reserveAmmo[slotIdx] = p.maxReserve[slotIdx];

  // 记录当前槽位的配件状态，方便切换槽位时回显
  p._practiceAtts = p._practiceAtts || [{}, {}, {}];
  p._practiceAtts[slotIdx] = attObj;

  p.weaponIdx = slotIdx;
  p.reloadTimer = 0;
  p.reloadTotal = 0;
  p.isScoped = false;
  p.showToast(`已装备: ${stats.name}`, '#38bdf8', 0.9);
}

export function initPracticePanel() {
  // 自动同步主菜单「靶场」按钮样式，与下方「军械库」按钮保持一致
  const rangeBtn = document.getElementById('btn-practice-range');
  if (rangeBtn) {
    const sibling = rangeBtn.nextElementSibling;
    if (sibling && sibling.tagName === 'BUTTON' && sibling.className) {
      rangeBtn.className = sibling.className;
      rangeBtn.removeAttribute('style');
    } else {
      rangeBtn.style.cssText = 'width:100%;padding:14px 18px;background:#161e2e;color:#e2e8f0;border:1px solid #334155;border-radius:6px;font-size:15px;font-weight:bold;text-align:left;cursor:pointer;';
    }
  }

  if (document.getElementById('practice-hud-bar')) return;

  // 1. 靶场顶部快捷栏
  const bar = document.createElement('div');
  bar.id = 'practice-hud-bar';
  bar.style.cssText = `
    position: fixed; top: 72px; left: 50%; transform: translateX(-50%);
    z-index: 9990; display: none; align-items: center; gap: 10px;
    background: rgba(15, 23, 42, 0.9); border: 1.5px solid #334155;
    box-shadow: 0 4px 14px rgba(0,0,0,0.45); border-radius: 6px;
    padding: 6px 12px; font-family: "Microsoft YaHei", sans-serif; user-select: none;
  `;
  bar.innerHTML = `
    <span style="color:#facc15;font-weight:bold;font-size:12px;">🎯 靶场模式</span>
    <button id="pr-btn-armory" style="background:#2563eb;color:#fff;border:none;padding:5px 12px;border-radius:4px;cursor:pointer;font-weight:bold;font-size:12px;">
      [B] 🔫 切换枪械 / 改配
    </button>
    <button id="pr-btn-refill" style="background:#16a34a;color:#fff;border:none;padding:5px 12px;border-radius:4px;cursor:pointer;font-weight:bold;font-size:12px;">
      [T] 📦 一键补给
    </button>
  `;
  document.body.appendChild(bar);

  // 2. 靶场军械与配件抽屉弹窗
  const modal = document.createElement('div');
  modal.id = 'practice-armory-modal';
  modal.style.cssText = `
    position: fixed; top: 120px; left: 50%; transform: translateX(-50%);
    width: 680px; max-width: calc(100vw - 32px); max-height: calc(100vh - 200px);
    z-index: 9995; display: none; flex-direction: column;
    background: rgba(15, 23, 42, 0.96); color: #e2e8f0;
    border: 2px solid #38bdf8; border-radius: 8px;
    box-shadow: 0 12px 32px rgba(0,0,0,0.65);
    font-family: "Microsoft YaHei", sans-serif; user-select: none; overflow: hidden;
  `;
  modal.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 14px;background:#1e293b;border-bottom:1px solid #334155;">
      <div style="display:flex;align-items:center;gap:10px;">
        <b style="color:#38bdf8;font-size:14px;">🔫 靶场军械台（实时生效）</b>
        <div id="pr-slot-tabs" style="display:flex;gap:6px;"></div>
      </div>
      <button id="pr-close" style="background:#dc2626;color:#fff;border:none;padding:3px 10px;border-radius:4px;cursor:pointer;font-size:12px;">✕ 关闭 (B)</button>
    </div>
    <div style="flex:1;display:grid;grid-template-columns:1.15fr 1fr;overflow:hidden;">
      <div style="padding:10px 12px;border-right:1px solid #334155;overflow-y:auto;">
        <div style="font-size:12px;color:#94a3b8;margin-bottom:8px;">选择枪械（靶场全解锁）</div>
        <div id="pr-weapon-grid" style="display:grid;grid-template-columns:1fr 1fr;gap:6px;"></div>
      </div>
      <div style="padding:10px 12px;overflow-y:auto;">
        <div style="font-size:12px;color:#94a3b8;margin-bottom:8px;">调整当前枪械配件（靶场全解锁）</div>
        <div id="pr-att-panel" style="display:flex;flex-direction:column;gap:8px;"></div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  // 阻止点击/滚轮穿透到画布导致开枪
  [bar, modal].forEach(el => {
    ['mousedown', 'mouseup', 'click', 'wheel'].forEach(evt => {
      el.addEventListener(evt, e => e.stopPropagation());
    });
  });

  let activeSlot = 0;

  const isInPractice = () =>
    state.currentScreen === 'game' &&
    state.currentModeId === 'practice' &&
    state.player &&
    state.matchState === 'playing' &&
    !state.isPaused;

  const renderModalContent = () => {
    const p = state.player;
    if (!p) return;
    const profile = typeof ProgMod.getProfile === 'function' ? ProgMod.getProfile() : null;

    // 同步当前槽位已有配件
    if (!p._practiceAtts) {
      const curPreset = state.presets?.[state.activePresetIdx] || {};
      p._practiceAtts = [
        { ...(curPreset.attachments || {}) },
        { ...(curPreset.attachments2 || {}) },
        {}
      ];
    }

    // 1. 渲染槽位标签
    const tabsEl = modal.querySelector('#pr-slot-tabs');
    tabsEl.innerHTML = '';
    SLOT_TABS.forEach(t => {
      const btn = document.createElement('button');
      const active = t.idx === activeSlot;
      btn.textContent = t.label;
      btn.style.cssText = `
        padding: 4px 10px; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: bold;
        border: 1px solid ${active ? '#38bdf8' : '#475569'};
        background: ${active ? '#0284c7' : '#0f172a'};
        color: ${active ? '#fff' : '#cbd5e1'};
      `;
      btn.onclick = () => { activeSlot = t.idx; renderModalContent(); };
      tabsEl.appendChild(btn);
    });

    // 2. 渲染枪械列表
    const gridEl = modal.querySelector('#pr-weapon-grid');
    gridEl.innerHTML = '';
    const slotMeta = SLOT_TABS.find(s => s.idx === activeSlot);
    const curW = p.weapons[activeSlot];
    const allWeapons = getWeaponsList().filter(w => {
      const isSec = w.slot === 'secondary' || w.category === 'pistol' || w.type === 'pistol';
      return slotMeta.isPrimary ? !isSec : isSec;
    });

    const listToShow = allWeapons.length > 0 ? allWeapons : getWeaponsList();
    listToShow.forEach(w => {
      const unlocked = isWeaponUnlocked(w, profile);
      const isEquipped = curW && curW.id === w.id;
      const card = document.createElement('button');
      card.disabled = !unlocked;
      card.style.cssText = `
        text-align: left; padding: 8px; border-radius: 5px; font-size: 12px;
        cursor: ${unlocked ? 'pointer' : 'not-allowed'};
        opacity: ${unlocked ? '1' : '0.42'};
        background: ${isEquipped ? 'rgba(37, 99, 235, 0.35)' : '#1e293b'};
        border: 1.5px solid ${isEquipped ? '#38bdf8' : '#334155'};
        color: #e2e8f0;
      `;
      card.innerHTML = `
        <div style="font-weight:bold;color:${isEquipped ? '#38bdf8' : '#f8fafc'};">${w.name || w.id}</div>
        <div style="font-size:11px;color:#94a3b8;margin-top:2px;">
          ${unlocked ? `伤害 ${w.dmg ?? '-'} · 弹匣 ${w.mag ?? '-'}` : '🔒 未解锁'}
        </div>
      `;
      card.onclick = () => {
        applyWeaponToPlayer(activeSlot, w.id, slotMeta.isPrimary ? {} : {});
        renderModalContent();
      };
      gridEl.appendChild(card);
    });

    // 3. 渲染配件调整区
    const attEl = modal.querySelector('#pr-att-panel');
    attEl.innerHTML = '';
    if (!slotMeta.isPrimary || !curW) {
      attEl.innerHTML = '<div style="color:#64748b;font-size:12px;">当前槽位无可用配件（请选择主武器 1 或主武器 2）。</div>';
      return;
    }

    const allAtts = getAttachmentsList();
    if (allAtts.length === 0) {
      attEl.innerHTML = '<div style="color:#64748b;font-size:12px;">未检测到配件数据。</div>';
      return;
    }

    // 按配件槽位分组（如 muzzle / optic / grip / mag / stock）
    const bySlot = new Map();
    allAtts.forEach(att => {
      if (att.weapons && Array.isArray(att.weapons) && !att.weapons.includes(curW.id)) return;
      const sKey = att.slot || att.type || 'other';
      if (!bySlot.has(sKey)) bySlot.set(sKey, []);
      bySlot.get(sKey).push(att);
    });

    const curAtts = p._practiceAtts[activeSlot] || {};
    const slotNames = { muzzle: '枪口', optic: '瞄具', scope: '瞄具', grip: '握把', underbarrel: '下挂', mag: '弹匣', magazine: '弹匣', stock: '枪托', laser: '战术挂件' };

    for (const [sKey, items] of bySlot.entries()) {
      const box = document.createElement('div');
      box.style.cssText = 'background:#1e293b;border:1px solid #334155;border-radius:5px;padding:7px 8px;';
      box.innerHTML = `<div style="font-size:11px;color:#facc15;font-weight:bold;margin-bottom:5px;">${slotNames[sKey] || sKey}</div>`;
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;flex-wrap:wrap;gap:5px;';

      // “无配件”选项
      const noneBtn = document.createElement('button');
      const isNone = !curAtts[sKey];
      noneBtn.textContent = '原厂';
      noneBtn.style.cssText = `
        padding: 3px 8px; border-radius: 4px; cursor: pointer; font-size: 11px;
        background: ${isNone ? '#0284c7' : '#0f172a'}; color: ${isNone ? '#fff' : '#94a3b8'};
        border: 1px solid ${isNone ? '#38bdf8' : '#475569'};
      `;
      noneBtn.onclick = () => {
        const next = { ...curAtts };
        delete next[sKey];
        applyWeaponToPlayer(activeSlot, curW.id, next);
        renderModalContent();
      };
      row.appendChild(noneBtn);

      items.forEach(att => {
        const unlocked = isAttachmentUnlocked(att, curW.id, profile);
        const selected = curAtts[sKey] === att.id;
        const btn = document.createElement('button');
        btn.disabled = !unlocked;
        btn.textContent = unlocked ? (att.name || att.id) : `🔒 ${att.name || att.id}`;
        btn.style.cssText = `
          padding: 3px 8px; border-radius: 4px; font-size: 11px;
          cursor: ${unlocked ? 'pointer' : 'not-allowed'};
          opacity: ${unlocked ? '1' : '0.4'};
          background: ${selected ? '#0284c7' : '#0f172a'};
          color: ${selected ? '#fff' : '#e2e8f0'};
          border: 1px solid ${selected ? '#38bdf8' : '#475569'};
        `;
        btn.onclick = () => {
          const next = { ...curAtts, [sKey]: att.id };
          applyWeaponToPlayer(activeSlot, curW.id, next);
          renderModalContent();
        };
        row.appendChild(btn);
      });

      box.appendChild(row);
      attEl.appendChild(box);
    }
  };

  const toggleModal = () => {
    if (!isInPractice()) return;
    const show = modal.style.display === 'none';
    modal.style.display = show ? 'flex' : 'none';
    if (show) renderModalContent();
  };

  bar.querySelector('#pr-btn-armory').onclick = toggleModal;
  bar.querySelector('#pr-btn-refill').onclick = refillPlayerSupplies;
  modal.querySelector('#pr-close').onclick = () => { modal.style.display = 'none'; };

  // 快捷键：[B] 打开/关闭改枪面板，[T] 一键补给
  window.addEventListener('keydown', (e) => {
    if (!isInPractice()) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.code === 'KeyB') {
      e.preventDefault();
      toggleModal();
    } else if (e.code === 'KeyT') {
      e.preventDefault();
      refillPlayerSupplies();
    } else if (e.code === 'Escape' && modal.style.display !== 'none') {
      modal.style.display = 'none';
    }
  });

  // 自动监听是否处于靶场模式，控制顶部栏显隐
  setInterval(() => {
    const active = isInPractice();
    bar.style.display = active ? 'flex' : 'none';
    if (!active && modal.style.display !== 'none') {
      modal.style.display = 'none';
    }
  }, 200);
}