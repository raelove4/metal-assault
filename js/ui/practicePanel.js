import {GADGETS_DB,PERKS_DB,PERK_SLOTS} from '../config/perks.js';
import {throws} from '../shared/tactical.js';
import {badge} from './armoryIcons.js';
import {hint} from '../core/preferences.js';
import { GAMEPLAY_CONFIG } from '../config/gameplay.js';
import { state } from '../state.js';
import * as WeaponsMod from '../config/weapons.js';
import { playReload } from '../core/audio.js';

const SLOT_TABS = [
  { idx: 3, label:'战术 / 天赋' },
  { idx: 0, label: '主武器 1', isPrimary: true },
  { idx: 1, label: '主武器 2', isPrimary: true },
  { idx: 2, label: '副武器',   isPrimary: false }
];

// 一键补充子弹、投掷物与血甲
function refillPlayerSupplies() {
  const p = state.player;
  if (!p || !p.alive) return;

  p.ammo = p.weapons.map(w => (w ? w.mag : 0));
  p.reserveAmmo = [...p.maxReserve];
  p.grenades = p.maxGrenades;
  p.grenadeCd = 0;
  p.gadgetCharges = p.gadget ? p.gadget.maxCharges+(p.perkMods?.extraCharges||0) : p.gadgetCharges;
  p.gadgetCd = 0;
  p.reloadTimer = 0;
  p.reloadTotal = 0;
  p.hp = p.maxHp;
  state.tutorial?.signal('supply');
  p.ap = p.maxAp;
  p.stamina = GAMEPLAY_CONFIG.fighter.stamina.max;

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

  p.equipSlot(slotIdx, weaponId, attachments || {});
  p.weaponIdx = slotIdx;
  p.reloadTimer = 0;
  p.reloadTotal = 0;
  p.isScoped = false;
  p.showToast(`已装备: ${p.weapon.name}`, '#38bdf8', 0.9);
}

// 只改靶场角色，保留本局已换上的三把枪及各自配件。
export function applyPracticeSelection(p,d){
  const kit=p.practiceKit;
  const next={...kit,perks:{...kit.perks}};
  if(d.group.startsWith('slot'))next.perks[d.group]=d.id;else next[d.group]=d.id;
  const index=p.weaponIdx;
  ['primaryId','primary2Id','secondaryId'].forEach((key,i)=>{
    next[key]=p.weapons[i]?.id;next[['attachments','attachments2','sideAttachments'][i]]=p.weaponAttachments[i];
  });
  p.cancelGrenadeAim();p.applyLoadout(next);p.weaponIdx=index;
}

export function initPracticePanel() {
  if (document.getElementById('practice-hud-bar')) return;

  // 1. 靶场顶部快捷栏
  const bar = document.createElement('div');
  bar.id = 'practice-hud-bar';
  bar.style.cssText = `
    position: absolute; top: 6.2cqw; left: 50%; transform: translateX(-50%);
    z-index: 14; display: none; align-items: center; gap: 10px;
    background: rgba(15, 23, 42, 0.9); border: 1.5px solid #334155;
    box-shadow: 0 4px 14px rgba(0,0,0,0.45); border-radius: 6px;
    padding: 6px 12px; font-family: "Microsoft YaHei", sans-serif; user-select: none;
  `;
  bar.innerHTML = `
    <span style="color:#facc15;font-weight:bold;font-size:12px;">靶场</span>
    <button id="pr-btn-armory" style="background:#2563eb;color:#fff;border:none;padding:5px 12px;border-radius:4px;cursor:pointer;font-weight:bold;font-size:12px;">
      B　靶场配装
    </button>
    <button id="pr-btn-refill" style="background:#16a34a;color:#fff;border:none;padding:5px 12px;border-radius:4px;cursor:pointer;font-weight:bold;font-size:12px;">
      T　补给
    </button>
  `;
  document.getElementById('game-wrap').appendChild(bar);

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

    const body=modal.querySelector('#pr-weapon-grid').parentElement.parentElement;
    let tactics=modal.querySelector('#pr-tactics');
    if(!tactics){
      tactics=document.createElement('div');tactics.id='pr-tactics';modal.appendChild(tactics);
      tactics.style.cssText='overflow:auto;padding:12px 16px';
    }
    body.style.display=activeSlot===3?'none':'grid';
    tactics.style.display=activeSlot===3?'block':'none';
    if(activeSlot===3){
      const kit=p.practiceKit;
      const groups=[['throwableId','投掷物 G',Object.values(throws)],['gadgetId','战术道具 Q',Object.values(GADGETS_DB)],
        ...PERK_SLOTS.filter(s=>s.active).map(s=>[s.key,s.label,PERKS_DB[s.key]])];
      tactics.innerHTML=groups.map(([key,title,items])=>{
        const current=key==='throwableId'?p.throwableId:key==='gadgetId'?p.gadget.id:kit.perks[key];
        return '<div style="color:#ffcd6a;margin:8px 0">'+title+'</div>'+items.map(o=>
          '<button data-group="'+key+'" data-id="'+o.id+'" title="'+o.desc+'" style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;padding:6px;margin:2px;color:white;border:1px solid '+(current===o.id?'#ffc55d;background:#624621':'#455970;background:#182c3e')+'">'+
          badge(o.id).replace('<svg ','<svg width="18" height="18" ')+o.name+'</button>').join('');
      }).join('');
      tactics.onclick=e=>{
        const d=e.target.closest('button')?.dataset;
        if(!d||!p.alive)return;
        applyPracticeSelection(p,d);
        renderModalContent();
      };
      return;
    }
    // 2. 渲染枪械列表
    const gridEl = modal.querySelector('#pr-weapon-grid');
    gridEl.innerHTML = '';
    const slotMeta = SLOT_TABS.find(s => s.idx === activeSlot);
    const curW = p.weapons[activeSlot];
    // 靶场全解锁，按正式配置的武器槽位分类。
    const slot = slotMeta.isPrimary ? 'primary' : 'secondary';
    Object.values(WeaponsMod.WEAPONS_DB).filter(w => w.slot === slot).forEach(w => {
      const isEquipped = curW && curW.id === w.id;
      const card = document.createElement('button');
      card.style.cssText = `
        text-align: left; padding: 8px; border-radius: 5px; font-size: 12px;
        cursor: pointer;
        background: ${isEquipped ? 'rgba(37, 99, 235, 0.35)' : '#1e293b'};
        border: 1.5px solid ${isEquipped ? '#38bdf8' : '#334155'};
        color: #e2e8f0;
      `;
      card.innerHTML = `
        <div style="font-weight:bold;color:${isEquipped ? '#38bdf8' : '#f8fafc'};">${w.name || w.id}</div>
        <div style="font-size:11px;color:#94a3b8;margin-top:2px;">
          伤害 ${w.dmg} · 弹匣 ${w.mag}
        </div>
      `;
      card.onclick = () => {
        applyWeaponToPlayer(activeSlot, w.id, {});
        renderModalContent();
      };
      gridEl.appendChild(card);
    });

  // 3. 渲染配件调整区（直接读取当前武器的独立配件池，靶场全解锁）
    const attEl = modal.querySelector('#pr-att-panel');
    attEl.innerHTML = '';
    if (!curW) {
      attEl.innerHTML = '<div style="color:#64748b;font-size:12px;">请先选择一把武器。</div>';
      return;
    }

    const activeSlots = (WeaponsMod.ATTACHMENT_SLOTS || []).filter(s => s.active);
    const curAtts = p.weaponAttachments[activeSlot] || {};
    let renderedCount = 0;

    for (const slot of activeSlots) {
      const items = WeaponsMod.getWeaponAttachments(curW.id, slot.key);
      if (!items.length) continue;
      renderedCount++;

      const box = document.createElement('div');
      box.style.cssText = 'background:#1e293b;border:1px solid #334155;border-radius:5px;padding:7px 8px;';
      box.innerHTML = `<div style="font-size:11px;color:#facc15;font-weight:bold;margin-bottom:5px;">${slot.label}</div>`;
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;flex-wrap:wrap;gap:5px;';

      items.forEach(att => {
        const curId = curAtts[slot.key] || 'none';
        const selected = curId === att.id;
        const btn = document.createElement('button');
        btn.title = att.desc || '';
        btn.textContent = att.name || att.id;
        btn.style.cssText = `
          padding: 3px 8px; border-radius: 4px; font-size: 11px; cursor: pointer;
          background: ${selected ? '#0284c7' : '#0f172a'};
          color: ${selected ? '#fff' : '#e2e8f0'};
          border: 1px solid ${selected ? '#38bdf8' : '#475569'};
        `;
        btn.onclick = () => {
          const next = { ...curAtts, [slot.key]: att.id };
          applyWeaponToPlayer(activeSlot, curW.id, next);
          renderModalContent();
        };
        row.appendChild(btn);
      });

      box.appendChild(row);
      attEl.appendChild(box);
    }

    if (renderedCount === 0) {
      attEl.innerHTML = '<div style="color:#64748b;font-size:12px;">当前武器暂无可用配件。</div>';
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

  window.addEventListener('bindings-changed',()=>{
    bar.querySelector('#pr-btn-armory').textContent=hint('KeyB')+'　靶场配装';
    bar.querySelector('#pr-btn-refill').textContent=hint('KeyT')+'　补给';
    modal.querySelector('#pr-close').textContent='关闭 ('+hint('KeyB')+')';
  });
  window.addEventListener('practice-command',e=>{
    if(!isInPractice())return;
    if(e.detail==='KeyB')toggleModal();
    else refillPlayerSupplies();
  });
  window.addEventListener('keydown', (e) => {
    if (!isInPractice()) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.code === 'Escape' && modal.style.display !== 'none') {
      modal.style.display = 'none';
    }
  });

  // 自动监听是否处于靶场模式，控制顶部栏显隐
  setInterval(() => {
    const active = isInPractice() && !state.keys.Tab && !state.showTacticalMap;
    bar.style.display = active ? 'flex' : 'none';
    if (!isInPractice() && modal.style.display !== 'none') {
      modal.style.display = 'none';
    }
  }, 200);
}