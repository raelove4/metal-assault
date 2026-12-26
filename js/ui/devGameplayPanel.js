import { GAMEPLAY_CONFIG } from '../config/gameplay.js';
import { state } from '../state.js';
import * as WeaponsMod from '../config/weapons.js';

// 启动时深拷贝一份出厂默认值，用于一键还原
const DEFAULT_SNAPSHOT = JSON.parse(JSON.stringify(GAMEPLAY_CONFIG));

const SECTION_LABELS = {
  grenade:       '💣 手雷',
  fighter:       '🏃 角色',
  combat:        '⚔️ 战斗',
  interactables: '🚪 交互',
  gadgets:       '💉 道具',
  camera:        '🎥 相机',
  match:         '⏱️ 节奏',
  weapons:       '🔫 武器'
};

// 字段中文名与推荐微调步长（未列出的新增字段会自动回退显示键名）
const FIELD_META = {
  // 手雷
  'grenade.throwSpeed':         { label: '投掷初速度',     min: 200,  max: 1400, step: 10 },
  'grenade.liftVy':             { label: '向上抬升初速',   min: -500, max: 0,    step: 10 },
  'grenade.inheritVx':          { label: '移速惯性继承',   min: 0,    max: 1,    step: 0.02 },
  'grenade.gravityMult':        { label: '重力倍率',       min: 0.2,  max: 1.8,  step: 0.05 },
  'grenade.fuse':               { label: '引信时长(s)',    min: 0.4,  max: 4.0,  step: 0.05 },
  'grenade.cooldown':           { label: '投掷冷却(s)',    min: 0.1,  max: 3.0,  step: 0.1 },
  'grenade.bounceY':            { label: '垂直反弹系数',   min: -1,   max: 0,    step: 0.05 },
  'grenade.bounceFloorX':       { label: '落地水平保留',   min: 0.1,  max: 1,    step: 0.02 },
  'grenade.bounceWallX':        { label: '撞墙水平反弹',   min: -1,   max: 0,    step: 0.05 },
  'grenade.explosionRadius':    { label: '爆炸半径(px)',   min: 40,   max: 300,  step: 5 },
  'grenade.explosionDmg':       { label: '中心最大伤害',   min: 10,   max: 200,  step: 5 },
  'grenade.explosionKnockback': { label: '爆炸击退力度',   min: 0,    max: 600,  step: 10 },
  'grenade.startCount':         { label: '初始携带数',     min: 0,    max: 10,   step: 1 },
  'grenade.maxCount':           { label: '最大携带上限',   min: 1,    max: 10,   step: 1 },
  'grenade.previewStepDt':      { label: '预览线步长',     min: 0.01, max: 0.08, step: 0.005 },

  // 角色
  'fighter.gravity':           { label: '重力(px/s²)', min: 200, max: 3200, step: 10 },
  'fighter.scopedMoveMult':    { label: '开镜移速倍率', min: 0, max: 1.5, step: 0.01 },
  'fighter.castingMoveMult':   { label: '使用道具移速倍率', min: 0, max: 1.5, step: 0.01 },
  'fighter.ladderDropSec':     { label: '下梯穿透时间(s)', min: 0, max: 1, step: 0.01 },
  'fighter.platformDropSec':   { label: '下跳穿透时间(s)', min: 0, max: 1, step: 0.01 },
  'fighter.width':              { label: '碰撞宽度',       min: 14,   max: 48,   step: 1 },
  'fighter.height.stand':       { label: '站立高度',       min: 28,   max: 70,   step: 1 },
  'fighter.height.crouch':      { label: '下蹲高度',       min: 20,   max: 50,   step: 1 },
  'fighter.height.prone':       { label: '趴下高度',       min: 12,   max: 32,   step: 1 },
  'fighter.speed.stand':        { label: '站立移速',       min: 80,   max: 450,  step: 5 },
  'fighter.speed.crouch':       { label: '下蹲移速',       min: 40,   max: 300,  step: 5 },
  'fighter.speed.prone':        { label: '趴下移速',       min: 20,   max: 200,  step: 5 },
  'fighter.speed.ladderX':      { label: '爬梯横向移速',   min: 40,   max: 260,  step: 5 },
  'fighter.speed.ladderY':      { label: '爬梯上下速度',   min: 60,   max: 350,  step: 5 },
  'fighter.jumpVy':             { label: '跳跃初速度',     min: -950, max: -250, step: 5 },
  'fighter.ladderJumpVy':       { label: '离梯跳跃初速',   min: -800, max: -200, step: 10 },
  'fighter.maxFallSpeed':       { label: '最大下落速度',   min: 400,  max: 1600, step: 20 },
  'fighter.accel.ground':       { label: '地面加速度',     min: 400,  max: 4000, step: 50 },
  'fighter.accel.air':          { label: '空中加速度',     min: 200,  max: 3000, step: 50 },
  'fighter.roll.duration':      { label: '翻滚时长(s)',    min: 0.1,  max: 0.6,  step: 0.01 },
  'fighter.roll.speed':         { label: '翻滚速度',       min: 180,  max: 650,  step: 10 },
  'fighter.stamina.max':        { label: '最大耐力',       min: 50,   max: 300,  step: 10 },
  'fighter.stamina.regenPerSec':{ label: '耐力恢复/秒',    min: 2,    max: 60,   step: 1 },
  'fighter.maxHp':              { label: '基础最大血量',   min: 20,   max: 500,  step: 5 },
  'fighter.respawnTime':        { label: '重生等待(s)',    min: 0.5,  max: 15,   step: 0.5 },
  'fighter.invulnTime':         { label: '重生无敌(s)',    min: 0,    max: 5,    step: 0.1 },
  'fighter.combatExitTime':     { label: '脱战计时(s)',    min: 0.5,  max: 10,   step: 0.5 },

  // 战斗
  'combat.headBox.stand.rise': { label: '站立头框上移(px)', min: 0, max: 40, step: 1 },
  'combat.headBox.stand.height': { label: '站立头框高度(px)', min: 1, max: 40, step: 1 },
  'combat.headBox.crouch.rise': { label: '蹲伏头框上移(px)', min: 0, max: 40, step: 1 },
  'combat.headBox.crouch.height': { label: '蹲伏头框高度(px)', min: 1, max: 40, step: 1 },
  'combat.headBox.prone.rise': { label: '卧倒头框上移(px)', min: 0, max: 40, step: 1 },
  'combat.headBox.prone.height': { label: '卧倒头框高度(px)', min: 1, max: 40, step: 1 },
  'combat.headBox.prone.width': { label: '卧倒头框宽度(px)', min: 1, max: 40, step: 1 },
  'combat.headBox.prone.overhang': { label: '卧倒头框外伸(px)', min: 0, max: 40, step: 1 },
  'combat.selfBlastRatio': { label: '爆炸自伤倍率', min: 0, max: 1, step: 0.05 },
  'combat.meleeApDmgMult': { label: '近战破甲倍率', min: 0.5, max: 3, step: 0.1 },
  'combat.maxHeadshotMult': { label: '爆头倍率上限', min: 1, max: 6, step: 0.1 },
  'combat.maxApDmgMult': { label: '破甲倍率上限', min: 1, max: 6, step: 0.1 },
  'combat.bulletApAbsorbRatio': { label: '护甲弹药吸收比', min: 0,    max: 0.9,  step: 0.05 },
  'combat.blastApAbsorbRatio':  { label: '护甲爆炸吸收比', min: 0,    max: 0.9,  step: 0.05 },
  'combat.blastFalloffRatio':   { label: '爆炸距离衰减比', min: 0,    max: 1.0,  step: 0.05 },
  'combat.maxBlastResist':      { label: '爆炸抗性上限',   min: 0,    max: 0.95, step: 0.05 },
  'combat.assistWindowMs':      { label: '助攻窗口(ms)',   min: 1000, max: 15000,step: 500 },
  'combat.multiKillWindow':     { label: '连杀窗口(s)',    min: 1,    max: 12,   step: 0.5 },

  // 交互
  'interactables.door.triggerDist':        { label: '自动门感应距',   min: 30,  max: 200, step: 2 },
  'interactables.door.holdTime':           { label: '开门保持(s)',    min: 0.2, max: 5,   step: 0.1 },
  'interactables.door.openSpeed':          { label: '开门速度',       min: 1,   max: 12,  step: 0.2 },
  'interactables.door.closeSpeed':         { label: '关门速度',       min: 0.5, max: 10,  step: 0.2 },
  'interactables.barrel.hp':               { label: '油桶耐久',       min: 5,   max: 200, step: 5 },
  'interactables.barrel.respawnTime':      { label: '油桶刷新(s)',    min: 2,   max: 60,  step: 1 },
  'interactables.barrel.explosionRadius':  { label: '油桶爆炸半径',   min: 40,  max: 300, step: 5 },
  'interactables.barrel.explosionDmg':     { label: '油桶爆炸伤害',   min: 10,  max: 200, step: 5 },
  'interactables.barrel.explosionKnockback':{ label: '油桶击退力度',  min: 0,   max: 600, step: 10 },
  'interactables.supply.respawnTime':      { label: '补给刷新(s)',    min: 2,   max: 60,  step: 1 },
  'interactables.supply.healHp':           { label: '补给回血量',     min: 10,  max: 200, step: 5 },

  // 道具
  'gadgets.stimHeal':           { label: '急救针回血',     min: 10,   max: 150,  step: 5 },
  'gadgets.armorPlateAp':       { label: '插板回护甲',     min: 10,   max: 150,  step: 5 },
  'gadgets.sonarRadius':        { label: '声呐半径(px)',   min: 150,  max: 1500, step: 25 },
  'gadgets.sonarDuration':      { label: '声呐显形(s)',    min: 1,    max: 15,   step: 0.5 },

  // 相机与对局
  'camera.leadX':               { label: '普通水平前瞻',   min: 0,    max: 1.5,  step: 0.02 },
  'camera.leadY':               { label: '普通垂直前瞻',   min: 0,    max: 1.0,  step: 0.02 },
  'camera.scopedLeadX':         { label: '开镜水平前瞻',   min: 0,    max: 2.5,  step: 0.05 },
  'camera.scopedLeadY':         { label: '开镜垂直前瞻',   min: 0,    max: 1.5,  step: 0.05 },
  'camera.smooth':              { label: '普通跟随平滑',   min: 1,    max: 20,   step: 0.5 },
  'camera.scopedSmooth':        { label: '开镜跟随平滑',   min: 1,    max: 20,   step: 0.5 },
  'match.countdownSec':         { label: '开局倒计时(s)',  min: 0,    max: 10,   step: 0.5 },
  'match.roundCountdownSec':    { label: '回合倒计时(s)',  min: 0,    max: 10,   step: 0.5 },
  'match.roundEndDelaySec':     { label: '回合结束展示(s)',min: 0.5,  max: 8,    step: 0.2 }
};

const WEAPON_FIELD_META = {
  dmg:          { label: '单发伤害',     min: 1,    max: 200,  step: 0.5 },
  fireRate:     { label: '射击间隔(s)',  min: 0.03, max: 2.0,  step: 0.01 },
  mag:          { label: '弹匣容量',     min: 1,    max: 150,  step: 1 },
  maxReserve:   { label: '最大备弹',     min: 0,    max: 600,  step: 5 },
  reload:       { label: '换弹时间(s)',  min: 0.2,  max: 5.0,  step: 0.05 },
  shellReload:  { label: '单发装填(s)',  min: 0.1,  max: 1.5,  step: 0.02 },
  speed:        { label: '子弹初速',     min: 200,  max: 2600, step: 20 },
  maxRange:     { label: '最大射程(px)', min: 150,  max: 2500, step: 25 },
  bulletLife:   { label: '子弹存活(s)',  min: 0.2,  max: 4.0,  step: 0.1 },
  baseSpread:   { label: '基础散布',     min: 0,    max: 0.3,  step: 0.005 },
  maxSpread:    { label: '最大散布',     min: 0,    max: 0.5,  step: 0.005 },
  bloomPerShot: { label: '单发扩散',     min: 0,    max: 0.1,  step: 0.002 },
  recoil:       { label: '视觉后坐力',   min: 0,    max: 20,   step: 0.5 },
  shake:        { label: '屏幕震动',     min: 0,    max: 15,   step: 0.5 },
  knockback:    { label: '命中击退',     min: 0,    max: 500,  step: 10 },
  moveMult:     { label: '持枪移速倍率', min: 0.4,  max: 1.4,  step: 0.02 },
  apDmgMult:    { label: '破甲倍率',     min: 0.5,  max: 3.0,  step: 0.1 },
  pellets:      { label: '单发弹丸数',   min: 1,    max: 16,   step: 1 },
  splashRadius: { label: '爆炸溅射半径', min: 20,   max: 300,  step: 5 },
  meleeRange:   { label: '近战攻击距离', min: 20,   max: 120,  step: 2 },
  headshotMult: { label: '爆头伤害倍率', min: 1.0,  max: 3.5,  step: 0.05 },
};

function assignDeep(target, source) {
  for (const key of Object.keys(source)) {
    const val = source[key];
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      if (!target[key] || typeof target[key] !== 'object') target[key] = {};
      assignDeep(target[key], val);
    } else {
      target[key] = val;
    }
  }
}

// 递归拍平某一分类下的所有数值字段
function collectNumericFields(obj, prefix, out = []) {
  for (const [k, v] of Object.entries(obj)) {
    const path = `${prefix}.${k}`;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      collectNumericFields(v, path, out);
    } else if (typeof v === 'number') {
      out.push({ path, obj, key: k });
    }
  }
  return out;
}

// 将需要同步到场上存活实体的属性立即刷入 state
function syncLiveEntities(path) {
  const fc = GAMEPLAY_CONFIG.fighter;
  const gc = GAMEPLAY_CONFIG.grenade;
  const bc = GAMEPLAY_CONFIG.interactables.barrel;

  if (Array.isArray(state.fighters)) {
    for (const f of state.fighters) {
      if (path === 'fighter.width') f.w = fc.width;
      if (path.startsWith('fighter.height.')) {
        const targetH = fc.height[f.stance] ?? fc.height.stand;
        f.y += (f.h - targetH);
        f.h = targetH;
      }
      if (path === 'fighter.maxHp') {
        const ratio = f.maxHp > 0 ? f.hp / f.maxHp : 1;
        f.maxHp = fc.maxHp;
        if (f.alive) f.hp = Math.min(f.maxHp, Math.max(1, f.maxHp * ratio));
      }
      if (path === 'fighter.stamina.max') {
        f.stamina = Math.min(fc.stamina.max, f.stamina);
      }
      if (path === 'grenade.maxCount') {
        f.maxGrenades = gc.maxCount + (f.perkMods?.bonusGrenade || 0);
        f.grenades = Math.min(f.maxGrenades, f.grenades);
      }
    }
  }

  if (path === 'interactables.barrel.hp' && Array.isArray(state.barrels)) {
    for (const br of state.barrels) {
      if (br.alive) br.hp = bc.hp;
    }
  }
}

export function initDevGameplayPanel() {
  if (document.getElementById('dev-gameplay-panel')) return;

  const isDevUrl = new URLSearchParams(location.search).has('gp');
  const panel = document.createElement('div');
  panel.id = 'dev-gameplay-panel';
  panel.style.cssText = `
    position: fixed; top: 48px; left: 12px; z-index: 9999; width: 320px; max-height: calc(100vh - 70px);
    display: ${isDevUrl ? 'flex' : 'none'}; flex-direction: column;
    background: rgba(15, 18, 22, 0.96); color: #e5e7eb; border: 2px solid #000;
    box-shadow: 4px 4px 0 #000; font: 12px/1.5 monospace; user-select: none;
  `;

  const weaponsDB = WeaponsMod.WEAPONS_DB || WeaponsMod.WEAPONS || {};
  const weaponIds = Object.keys(weaponsDB);
  let activeWeaponId = weaponIds[0] || '';

  const sections = [...Object.keys(GAMEPLAY_CONFIG), 'weapons'];
  let activeSection = sections[0];

  panel.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:#111827;border-bottom:1px solid #334155;">
      <span style="font-weight:bold;color:#38bdf8;">⚙️ GAMEPLAY 数值调配 (F8)</span>
      <button id="gp-close" style="background:transparent;color:#94a3b8;border:none;cursor:pointer;font-size:14px;">✕</button>
    </div>
    <div id="gp-tabs" style="display:flex;flex-wrap:wrap;gap:4px;padding:6px 8px;background:#0f172a;border-bottom:1px solid #334155;"></div>
    <div id="gp-body" style="flex:1;overflow-y:auto;padding:8px 10px;display:flex;flex-direction:column;gap:7px;"></div>
    <div style="display:flex;gap:6px;padding:8px 10px;background:#111827;border-top:1px solid #334155;">
      <button id="gp-reset" style="flex:1;padding:5px;cursor:pointer;background:#334155;color:#fff;font-weight:bold;border:1px solid #000;">↺ 恢复默认</button>
      <button id="gp-export" style="flex:1.4;padding:5px;cursor:pointer;background:#38bdf8;color:#000;font-weight:bold;border:1px solid #000;">📋 复制配置代码</button>
    </div>
  `;
  document.body.appendChild(panel);

  // 阻止面板内交互穿透到游戏画布（防止调数值时误开枪或移动）
  ['mousedown', 'mouseup', 'click', 'wheel'].forEach(evt => {
    panel.addEventListener(evt, e => e.stopPropagation());
  });
  ['keydown', 'keyup'].forEach(evt => {
    panel.addEventListener(evt, e => {
      if (e.key !== 'F8') e.stopPropagation();
    });
  });

  const tabsEl = panel.querySelector('#gp-tabs');
  const bodyEl = panel.querySelector('#gp-body');

  const renderTabs = () => {
    tabsEl.innerHTML = '';
    for (const sec of sections) {
      const btn = document.createElement('button');
      const active = sec === activeSection;
      btn.textContent = SECTION_LABELS[sec] || sec;
      btn.style.cssText = `
        padding: 3px 7px; border-radius: 3px; cursor: pointer; font-size: 11px;
        border: 1px solid ${active ? '#38bdf8' : '#334155'};
        background: ${active ? '#0369a1' : '#1e293b'};
        color: ${active ? '#fff' : '#cbd5e1'};
      `;
      btn.onclick = () => { activeSection = sec; renderTabs(); renderFields(); };
      tabsEl.appendChild(btn);
    }
  };

  const renderFields = () => {
    bodyEl.innerHTML = '';

    if (activeSection === 'weapons') {
      if (!weaponIds.length) {
        bodyEl.innerHTML = '<div style="color:#94a3b8;">未检测到武器库数据</div>';
        return;
      }
      // 优先选中玩家当前手持武器
      const curHeld = state.player?.weapon?.id;
      if (curHeld && weaponsDB[curHeld] && !activeWeaponId) activeWeaponId = curHeld;

      const selRow = document.createElement('div');
      selRow.style.cssText = 'display:flex;align-items:center;gap:6px;padding-bottom:6px;border-bottom:1px solid #334155;';
      selRow.innerHTML = `
        <span style="color:#facc15;font-weight:bold;">武器:</span>
        <select id="gp-weapon-sel" style="flex:1;background:#1e293b;color:#fff;border:1px solid #475569;padding:3px 6px;border-radius:3px;font-size:12px;">
          ${weaponIds.map(id => `<option value="${id}" ${id === activeWeaponId ? 'selected' : ''}>${weaponsDB[id].name || id} (${id})</option>`).join('')}
        </select>
      `;
      selRow.querySelector('#gp-weapon-sel').onchange = (e) => {
        activeWeaponId = e.target.value;
        renderFields();
      };
      bodyEl.appendChild(selRow);

      const wObj = weaponsDB[activeWeaponId];
      for (const [k, val] of Object.entries(wObj)) {
        if (typeof val !== 'number') continue;
        const meta = WEAPON_FIELD_META[k] || {};
        const label = meta.label || k;
        const step = meta.step ?? (Math.abs(val) < 2 ? 0.05 : 1);
        const min = meta.min ?? 0;
        const max = meta.max ?? Math.max(10, val * 2.5);

        const row = document.createElement('div');
        row.style.cssText = 'display:flex;flex-direction:column;gap:2px;padding-bottom:5px;border-bottom:1px dashed #1e293b;';
        row.innerHTML = `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
            <span title="${k}" style="color:#e2e8f0;font-size:11.5px;">${label}</span>
            <input class="gp-num" type="number" step="${step}" value="${val}"
              style="width:74px;background:#1e293b;color:#facc15;border:1px solid #475569;padding:1px 4px;font:bold 11.5px monospace;text-align:right;">
          </div>
          <input class="gp-rng" type="range" min="${min}" max="${max}" step="${step}" value="${val}" style="width:100%;margin:0;cursor:pointer;">
        `;
        const numEl = row.querySelector('.gp-num');
        const rngEl = row.querySelector('.gp-rng');
        const applyW = (raw) => {
          const num = parseFloat(raw);
          if (Number.isNaN(num)) return;
          wObj[k] = num;
          numEl.value = num;
          rngEl.value = Math.min(max, Math.max(min, num));
          // 实时同步到场上所有装备了该武器的角色
          for (const f of (state.fighters || [])) {
            f.weapons?.forEach((w, idx) => {
              if (w && w.id === activeWeaponId) {
                w[k] = num;
                if (k === 'mag' && f.ammo[idx] > num) f.ammo[idx] = num;
              }
            });
          }
        };
        rngEl.oninput = (e) => applyW(e.target.value);
        numEl.onchange = (e) => applyW(e.target.value);
        bodyEl.appendChild(row);
      }
      return;
    }

    const fields = collectNumericFields(GAMEPLAY_CONFIG[activeSection], activeSection);

    for (const f of fields) {
      const val = f.obj[f.key];
      const meta = FIELD_META[f.path] || {};
      const label = meta.label || f.path.slice(activeSection.length + 1);
      const step = meta.step ?? (Math.abs(val) < 2 ? 0.05 : 1);
      const min = meta.min ?? (val < 0 ? val * 2 : 0);
      const max = meta.max ?? (val <= 0 ? Math.max(0, -val) : Math.max(10, val * 2.5));

      const row = document.createElement('div');
      row.style.cssText = 'display:flex;flex-direction:column;gap:2px;padding-bottom:5px;border-bottom:1px dashed #1e293b;';
      row.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
          <span title="${f.path}" style="color:#e2e8f0;font-size:11.5px;">${label}</span>
          <input class="gp-num" type="number" step="${step}" value="${val}"
            style="width:74px;background:#1e293b;color:#facc15;border:1px solid #475569;padding:1px 4px;font:bold 11.5px monospace;text-align:right;">
        </div>
        <input class="gp-rng" type="range" min="${min}" max="${max}" step="${step}" value="${val}" style="width:100%;margin:0;cursor:pointer;">
      `;

      const numEl = row.querySelector('.gp-num');
      const rngEl = row.querySelector('.gp-rng');

      const applyVal = (raw) => {
        const num = parseFloat(raw);
        if (Number.isNaN(num)) return;
        f.obj[f.key] = num;
        numEl.value = num;
        rngEl.value = Math.min(max, Math.max(min, num));
        syncLiveEntities(f.path);
      };

      rngEl.oninput = (e) => applyVal(e.target.value);
      numEl.onchange = (e) => applyVal(e.target.value);
      bodyEl.appendChild(row);
    }
  };

  panel.querySelector('#gp-close').onclick = () => { panel.style.display = 'none'; };

  panel.querySelector('#gp-reset').onclick = () => {
    assignDeep(GAMEPLAY_CONFIG, DEFAULT_SNAPSHOT);
    ['fighter.width', 'fighter.height.stand', 'fighter.maxHp', 'fighter.stamina.max', 'grenade.maxCount', 'interactables.barrel.hp']
      .forEach(syncLiveEntities);
    renderFields();
  };

  panel.querySelector('#gp-export').onclick = () => {
    if (activeSection === 'weapons' && weaponsDB[activeWeaponId]) {
      const code = `${activeWeaponId}: ${JSON.stringify(weaponsDB[activeWeaponId], null, 2)}`;
      navigator.clipboard?.writeText(code).catch(() => {});
      alert(`已复制武器【${weaponsDB[activeWeaponId].name || activeWeaponId}】配置代码到剪贴板！`);
      return;
    }
    const code = `export const GAMEPLAY_CONFIG = ${JSON.stringify(GAMEPLAY_CONFIG, null, 2)};`;
    navigator.clipboard?.writeText(code).catch(() => {});
    alert('已复制当前 GAMEPLAY_CONFIG 配置代码到剪贴板！\n可直接覆盖粘贴进 js/config/gameplay.js。');
  };

  window.addEventListener('keydown', (e) => {
    if (e.key === 'F8' || e.key === 'F7') {
      e.preventDefault();
      const show = panel.style.display === 'none';
      panel.style.display = show ? 'flex' : 'none';
      if (show) { renderTabs(); renderFields(); }
    }
  }, true);

  renderTabs();
  renderFields();
}