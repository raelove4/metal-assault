import {selectLobbySlot,leaveRange} from './lobbyActions.js';
import {roomVisual} from '../shared/roomLook.js';
import { initCloset, refreshCloset, leaveCloset } from './closet.js';
import { initAudioControls } from './audioControls.js';
import { NETWORK_CLOSE_CODE } from '../config/networkConfig.js';
import { refreshTuningScope } from '../core/gameplayTuning.js';
import { ATTACHMENT_SLOTS, WEAPONS_DB, ARMORS_DB, computeWeaponStats, getWeaponAttachments, findWeaponAttachment } from '../config/weapons.js';
import { PERK_SLOTS, PERKS_DB, GADGETS_DB, computePerksModifiers } from '../config/perks.js';
import { GAME_MODES, PVE_MODES_STUB, resolveMapFromPool, getMapPool, isMatchMode, MATCHMAKING, bothTeamsPresent, modeGoal } from '../config/modes.js';
import {
  currentRoom, quickMatch, createPrivateRoom, joinRoomById, leaveRoom, getRoomInviteLink,
  inviteFriendStub, sendUpdatePassword, sendAddBot, sendRemoveBot,
  sendSetBotDiff, sendStartPrivate, sendSwitchTeam, getSavedNickname
} from '../net/network.js';
import {
  getCurrentAccount,
  isGuestSession,
  loginAccountClient,
  registerAccountClient,
  logoutAccountClient,
  continueAsGuest,
  updateNicknameClient,
  updateAvatarClient,
  syncAccountProfileToCloud,
  recordMatchToCloud,
  openAuthModal,
  compressAvatarFile
} from '../core/authClient.js';
import { MAPS_DB } from '../config/maps.js';
import { state, savePresets } from '../state.js';
import { initMatchState, initOnlineMatchState } from '../core/world.js';
import {
  WEAPON_COSTS, COSMETICS_DB, AVATARS_DB, getProfile, getXpForNextLevel,
  isWeaponUnlocked, isAttachmentUnlocked, getWeaponKills, getWeaponStats, getAttachmentUnlockText,
  buyWeapon, sanitizePreset, claimMission,
  isCosmeticUnlocked, buyOrEquipCosmetic, getModeStats
} from '../core/progression.js';
import { EDITOR_CONFIG, loadSavedCustomMaps, openMapEditor } from './mapEditor.js';
import { BOT_DEBUG_CONFIG } from '../core/fighter.js';


const lobbyEl = document.getElementById('lobby-screen');
const modeEl = document.getElementById('mode-screen');
const loadoutEl = document.getElementById('loadout-screen');
const waitEl = document.getElementById('wait-screen');
const respawnBarEl = document.getElementById('respawn-bar');
const backBtnEl = document.getElementById('ingame-back-btn');
const pauseMenuEl = document.getElementById('pause-menu');
const deathReportEl = document.getElementById('death-report-panel');
const drBodyEl = document.getElementById('dr-body');
const drToggleIconEl = document.getElementById('dr-toggle-icon');
const canvas = document.getElementById('gameCanvas');

let lastRenderedDR = null;
let playTab = 'pvp_match'; // 'pvp_match' | 'bot_practice' | 'custom_room' | 'pve'
let selectedMapChoice = 'random'; // 'random' | mapId
let matchFillBots = MATCHMAKING.defaultFillBots;
let editingPrimarySlot = 1; // 1 = 主武器1, 2 = 主武器2

function commitPresetChanges() {
  savePresets();
  syncAccountProfileToCloud();
  renderGunsmith();
}

export function setPaused(paused) {
  state.isPaused = paused;
  if (paused) pauseMenuEl.querySelector('.pause-sub').textContent = state.isOnline
    ? '联机对战 · 战局仍在进行' : '本地练习 · 战局已冻结';
  pauseMenuEl.classList.toggle('active', paused);
  if (paused) {
    for (const k in state.keys) state.keys[k] = false;
    state.mouse.down = false;
    state.mouse.rightDown = false;
    state.mouse.justPressed = false;
  }
}

export function togglePause() {
  if (state.currentScreen !== 'game' || state.matchState === 'ended') return;
  setPaused(!state.isPaused);
}

export function setScreen(scr) {
  if(scr!=='lobby') leaveCloset();
  if(scr==='lobby')leaveRange(state);
  state.currentScreen = scr;
  refreshTuningScope();
  lobbyEl.classList.toggle('active', scr === 'lobby');
  modeEl.classList.toggle('active', scr === 'mode');
  loadoutEl.classList.toggle('active', scr === 'loadout');
  waitEl.classList.toggle('active', scr === 'wait');
  canvas.classList.toggle('in-game', scr === 'game');
  backBtnEl.style.display = scr === 'game' ? 'block' : 'none';

  // 联机模式下隐藏暂停菜单的「重新开始本局」按钮
  const restartBtn = document.getElementById('btn-pause-restart');
  if (restartBtn) restartBtn.style.display = state.isOnline ? 'none' : 'block';

  if (scr !== 'game') {
    respawnBarEl.classList.remove('active');
    deathReportEl.classList.remove('active');
    setPaused(false);
  }
  if (scr === 'lobby') {
    leaveRoom();
    state.isOnline = false;
    state.isBotMatch = true;
    renderLobby();
  }
  if (scr === 'mode') renderModeSelection();
  if (scr === 'loadout') renderGunsmith();
}

export function syncInGameUI() {
  if (!state.player) return;
  const showRespawnUI = !state.isPaused && state.matchState !== 'ended' && (state.matchState === 'countdown' || !state.player.alive);
  respawnBarEl.classList.toggle('active', showRespawnUI);
  canvas.classList.toggle('in-game', !state.isPaused && !showRespawnUI && state.matchState !== 'ended');

  const showDR = !state.isPaused && state.matchState === 'playing' && !state.player.alive && !!state.deathReport;
  deathReportEl.classList.toggle('active', showDR);
  deathReportEl.classList.toggle('collapsed', state.deathReportCollapsed);

  if (showDR && state.deathReport !== lastRenderedDR) {
    lastRenderedDR = state.deathReport;
    const dr = state.deathReport;
    drBodyEl.innerHTML = `
      <div class="dr-killer">被 ${dr.killerName} 淘汰</div>
      <div class="dr-weapon">武器：${dr.weaponName}${dr.isHeadshot ? ' (🎯爆头)' : ''}</div>
      <div class="dr-stats">
        致命伤害：-${dr.damage} &nbsp;|&nbsp; 距离：${dr.dist}m<br>
        对方剩余：HP ${dr.killerHp} / AP ${dr.killerAp}
      </div>
      ${dr.killerTeam !== 'neutral' ? '<div class="dr-revenge">🔥 已标记宿敌：下次击杀触发复仇</div>' : ''}
    `;
  }
}

function renderLobby() {
  if(state.currentScreen==='lobby') refreshCloset();
  const prof = getProfile();
  const nextXp = getXpForNextLevel(prof.level);
  const xpPct = Math.min(100, (prof.xp / nextXp) * 100);
  const acc = getCurrentAccount();
  const matchStats = getModeStats('match');
  const badgeEl = document.getElementById('lobby-profile-badge');
  if (badgeEl) {
    const activeAvatarId = acc?.avatarId || prof.avatarId || 'vanguard';
    const activeAvatarUrl = acc ? (acc.avatarUrl || '') : (prof.avatarUrl || '');
    const curAvatar = AVATARS_DB.find(a => a.id === activeAvatarId) || AVATARS_DB[0];
    badgeEl.innerHTML = `
      <span class="avatar-box"></span>
      <span class="pilot-data">
        <strong></strong>
        <span class="rank-line">Lv.${prof.level} <i><b style="width:${xpPct}%"></b></i> ${prof.xp} / ${nextXp} XP</span>
      </span>
      <span class="lobby-stats">匹配 KDA <b>${matchStats.kda}</b><br>胜率 <b>${matchStats.winRate}</b></span>
      <span class="balance"><i>Ｃ</i> ${prof.credits}</span>`;
    badgeEl.querySelector('strong').textContent=acc ? acc.nickname : '游客试玩 · 本地';
    badgeEl.title=acc ? acc.nickname+' ('+acc.username+')' : '个人档案 · 游客进度仅保存在本机';
    const avatar=badgeEl.querySelector('.avatar-box');
    avatar.style.color=curAvatar.color;
    avatar.textContent=curAvatar.name.slice(0,2);
    if(activeAvatarUrl){
      const img=new Image();
      img.alt='';
      img.onerror=()=>{avatar.textContent=curAvatar.name.slice(0,2);};
      img.src=activeAvatarUrl;
      avatar.replaceChildren(img);
    }
    badgeEl.onclick=()=>window.openProfileDrawer?.('overview');
  }
  const slots=document.getElementById('lobby-slots');
  if(!slots.children.length){
    state.presets.forEach((_,idx)=>{
      const btn=document.createElement('button');
      btn.textContent=String(idx+1).padStart(2,'0');
      btn.onclick=()=>{
        if(!selectLobbySlot(state,idx))return;
        editingPrimarySlot=1;
        renderLobby();
      };
      slots.append(btn);
    });
  }
  Array.from(slots.children).forEach((btn,i)=>{
    btn.title=state.presets[i].name+' · 快捷键 '+(i+1);
    btn.setAttribute('aria-label',btn.title);
    btn.setAttribute('aria-pressed',i===state.activePresetIdx);
  });

  const p = sanitizePreset(state.presets[state.activePresetIdx]);
  const prim = WEAPONS_DB[p.primaryId];
  const prim2 = p.primary2Id ? WEAPONS_DB[p.primary2Id] : null;
  const sec = WEAPONS_DB[p.secondaryId];
  const arm = ARMORS_DB[p.armorId];
  const gad = GADGETS_DB[p.gadgetId] || GADGETS_DB.stim;
  const pMods = computePerksModifiers(p.perks);
  const attNames = ATTACHMENT_SLOTS.filter(s => s.active).map(s => {
    const a = findWeaponAttachment(p.primaryId, s.key, p.attachments[s.key]);
    return (a && a.id !== 'none') ? a.name : null;
  }).filter(Boolean);

  const details=document.getElementById('primary-details');
  details.innerHTML='<strong></strong><small></small>';
  details.querySelector('strong').textContent=prim.name;
  const attachments=attNames.join(' / ')||'原厂配置';
  details.querySelector('small').textContent=attachments;
  details.title=p.name+' · '+attachments;
  document.getElementById('lobby-loadout-summary').innerHTML = `
    <div><span>主武器 Ⅱ</span>${prim2?.name||'未装备'}</div><div><span>副武器</span>${sec.name}</div>
    <div><span>护甲</span>${arm.name}</div><div><span>道具 Q</span>${gad.name}</div>
    <section>${pMods.activeNames.map(x=>`<span><i style="background:${x.color}"></i>${x.name}</span>`).join('')}</section>`;

  const mList=document.getElementById('lobby-missions-list');
  const ready=prof.missions.filter(m=>m.progress>=m.target).length;
  document.getElementById('mission-count').textContent=ready ? ready+' 项可领取' : 'BOUNTIES';
  mList.replaceChildren();
  prof.missions.forEach(m=>{
    const done=m.progress>=m.target;
    const item=document.createElement('div');
    item.className='mission-item'+(done?' done':'');
    item.innerHTML=`
      <div class="mission-info">
        <div class="mission-title"><strong></strong><span>+${m.credits} 金币　+${m.xp} XP</span></div>
        <div class="mission-desc"></div>
        <div class="reward-track"><i style="width:${Math.min(100,100*m.progress/m.target)}%"></i></div>
      </div>
      ${done?'<button class="mission-btn">领取</button>':`<div class="mission-prog">${m.progress} / ${m.target}</div>`}`;
    item.querySelector('strong').textContent=m.title;
    item.querySelector('.mission-desc').textContent=m.desc;
    if (done) {
      item.querySelector('.mission-btn').onclick = () => {
        claimMission(m.id);
        syncAccountProfileToCloud();
        renderLobby();
      };
    }
    mList.appendChild(item);
  });
}

function renderModeSelection() {
  document.querySelectorAll('#play-nav-tabs .preset-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === playTab);
  });

  const box = document.getElementById('play-tab-content');
  box.innerHTML = '';

  if (playTab === 'pve') {
    box.innerHTML = `
      <div class="gs-panel" style="gap:14px;">
        <div class="gs-title">PvE 合作模式（接口已预留）</div>
        <p style="font-size:13px; color:#94a3b8;">规划流程：匹配 / 创建房间 → 选择地图/关卡 → 接入武器强化数值 → 开始游戏。</p>
        <div class="option-grid">
          ${Object.values(PVE_MODES_STUB).map(p => `
            <div class="opt-btn locked">
              🔒 ${p.name}<small>预留关卡：${p.stages.join(' / ')}</small>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    return;
  }

  // 所有对战/人机/自定义模式统一屏蔽靶场
  const selectableModes = Object.values(GAME_MODES).filter(m => isMatchMode(m) && getMapPool(m).length);
  if (!selectableModes.some(m => m.id === state.currentModeId)) {
    state.currentModeId = selectableModes[0]?.id || 'tdm';
    selectedMapChoice = 'random';
  }

  const modeSec = document.createElement('div');
  modeSec.innerHTML = `<div class="gs-title" style="margin-bottom:8px;">1. 选择模式</div>`;
  const modeGrid = document.createElement('div');
  modeGrid.className = 'option-grid';
  modeGrid.style.gridTemplateColumns = 'repeat(3, 1fr)';
  selectableModes.forEach(m => {
    const btn = document.createElement('button');
    btn.className = 'opt-btn' + (state.currentModeId === m.id ? ' selected' : '');
    btn.innerHTML = `${m.name}<small>${m.teamSize}v${m.teamSize} · ${modeGoal(m)}</small>`;
    btn.onclick = () => {
      state.currentModeId = m.id;
      if (selectedMapChoice !== 'random' && !getMapPool(m).includes(selectedMapChoice)) selectedMapChoice = 'random';
      renderModeSelection();
    };
    modeGrid.appendChild(btn);
  });
  modeSec.appendChild(modeGrid);
  box.appendChild(modeSec);

  const curMode = GAME_MODES[state.currentModeId] || GAME_MODES.tdm;
  const pool = getMapPool(curMode);
  if (!pool.includes(selectedMapChoice)) selectedMapChoice = 'random';
  const mapSec = document.createElement('div');
  mapSec.innerHTML = `<div class="gs-title" style="margin-bottom:8px;">2. 选择地图（${curMode.short} 专属地图池）</div>`;
  const mapRow = document.createElement('div');
  mapRow.className = 'map-selector-row';
  mapRow.style.gridTemplateColumns = `repeat(${pool.length + 1}, 1fr)`;

  const randCard = document.createElement('div');
  randCard.className = 'map-pick-card' + (selectedMapChoice === 'random' ? ' selected' : '');
  randCard.innerHTML = `<h4>🎲 随机地图</h4><p>从当前模式地图池中随机抽取</p>`;
  randCard.onclick = () => { selectedMapChoice = 'random'; renderModeSelection(); };
  mapRow.appendChild(randCard);

  pool.forEach(mid => {
    const m = MAPS_DB[mid];
    if (!m) return;
    const el = document.createElement('div');
    el.className = 'map-pick-card' + (selectedMapChoice === m.id ? ' selected' : '');
    el.innerHTML = `<h4>${m.name}</h4><p>${m.desc}</p>`;
    el.onclick = () => { selectedMapChoice = m.id; renderModeSelection(); };
    mapRow.appendChild(el);
  });
  mapSec.appendChild(mapRow);
  box.appendChild(mapSec);

  const actionSec = document.createElement('div');
  actionSec.className = 'gs-panel';

  if (playTab === 'pvp_match') {
    actionSec.innerHTML = `
      <div class="gs-title">3. 对战匹配规则</div>
      <label style="display:flex; align-items:center; gap:8px; font-size:13px; color:#e2e8f0; cursor:pointer;">
        <input type="checkbox" id="chk-fill-bots" ${matchFillBots ? 'checked' : ''} style="width:16px; height:16px;">
        <span>超时自动填充人机（需至少匹配到 1 名对方队伍的真人，新玩家加入后重新计时，${MATCHMAKING.fillDelaySec} 秒后补齐空位；不勾选则等待真人满员）</span>
      </label>
      <button class="btn-primary" id="btn-start-pvp-match" style="width:240px; text-align:center;">🌐 开始在线匹配</button>
    `;
    box.appendChild(actionSec);
    if (curMode.teamSize === 1) {
      document.getElementById('chk-fill-bots').closest('label').textContent = '匹配到一名真人对手后立即开局，不填充人机。';
    } else document.getElementById('chk-fill-bots').onchange = (e) => { matchFillBots = e.target.checked; };
    document.getElementById('btn-start-pvp-match').onclick = async () => {
      try {
        const room = await quickMatch(state.currentModeId, selectedMapChoice, matchFillBots, '战士');
        enterWaitRoom(room);
      } catch (e) { console.error(e); alert('匹配失败：' + (e.message || e)); }
    };
  } else if (playTab === 'bot_practice') {
    actionSec.innerHTML = `
      <div class="gs-title">3. 选择人机难度（1 名玩家 + 其余全员 Bot）</div>
      <div class="diff-selector-row" id="bot-diff-row"></div>
      <button class="btn-primary" id="btn-start-bot-match" style="width:240px; text-align:center;">🤖 开始人机对战</button>
    `;
    box.appendChild(actionSec);
    const diffRow = document.getElementById('bot-diff-row');
    [
      { id: 'normal', label: '普通人机 (Normal)', desc: '标准反应与枪法' },
      { id: 'veteran', label: '老兵人机 (Veteran)', desc: '精准点射 + 主动扔手雷 + 高频翻滚' }
    ].forEach(d => {
      const b = document.createElement('button');
      b.className = 'diff-btn' + (state.botDifficulty === d.id ? ' active' : '');
      b.innerHTML = `<b>${d.label}</b><small>${d.desc}</small>`;
      b.onclick = () => { state.botDifficulty = d.id; renderModeSelection(); };
      diffRow.appendChild(b);
    });
    document.getElementById('btn-start-bot-match').onclick = () => {
      state.currentMapId = resolveMapFromPool(state.currentModeId, selectedMapChoice);
      launchMatch();
    };
  } else if (playTab === 'custom_room') {
    actionSec.innerHTML = `
      <div class="gs-title">3. 创建自定义房间 或 通过房号加入</div>
      <div style="display:flex; gap:12px; align-items:center; flex-wrap:wrap;">
        <input id="input-create-pwd" placeholder="房间密码（留空=无密码）" style="background:#0f172a; border:1px solid #475569; color:#fff; padding:9px 12px; border-radius:4px; width:210px; font-size:13px;">
        <button class="btn-primary" id="btn-create-custom" style="padding:9px 18px; font-size:13px;">🏠 创建房间</button>
        <span style="color:#64748b;">|</span>
        <input id="input-join-id" placeholder="输入房间号..." style="background:#0f172a; border:1px solid #475569; color:#fff; padding:9px 12px; border-radius:4px; width:160px; font-size:13px;">
        <button class="btn-secondary" id="btn-join-custom" style="padding:9px 16px; font-size:13px;">加入房间</button>
      </div>
    `;
    box.appendChild(actionSec);
    document.getElementById('btn-create-custom').onclick = async () => {
      const pwd = document.getElementById('input-create-pwd').value;
      try { enterWaitRoom(await createPrivateRoom(state.currentModeId, selectedMapChoice, pwd, '房主')); }
      catch (e) { console.error(e); alert('创建失败：' + (e.message || e)); }
    };
    document.getElementById('btn-join-custom').onclick = async () => {
      const rid = document.getElementById('input-join-id').value;
      if (!rid.trim()) return alert('请输入房号');
      try { enterWaitRoom(await joinRoomById(rid, '挑战者')); }
      catch (e) { console.error(e); alert('加入失败：' + (e.message || e)); }
    };
  }
}

function renderGunsmith() {
  const prof = getProfile();
  document.getElementById('gunsmith-credits').textContent = `💰 ${prof.credits}`;

  state.presets[state.editingPresetIdx] = sanitizePreset(state.presets[state.editingPresetIdx]);
  const p = state.presets[state.editingPresetIdx];

  if (editingPrimarySlot === 2 && !p.primary2Id) editingPrimarySlot = 1;
  const activeWeaponId = editingPrimarySlot === 2 ? p.primary2Id : p.primaryId;
  const activeAtts = editingPrimarySlot === 2 ? p.attachments2 : p.attachments;

  const tabsEl = document.getElementById('preset-tabs');
  tabsEl.innerHTML = '';
  state.presets.forEach((_, idx) => {
    const btn = document.createElement('button');
    btn.className = 'preset-tab' + (idx === state.editingPresetIdx ? ' active' : '');
    btn.textContent = `配置 ${idx + 1}`;
    btn.onclick = () => {
      state.editingPresetIdx = idx; state.activePresetIdx = idx; state.pendingPresetIdx = idx;
      editingPrimarySlot = 1;
      renderGunsmith();
    };
    tabsEl.appendChild(btn);
  });

  const primEl = document.getElementById('primary-options');
  primEl.innerHTML = '';
  Object.values(WEAPONS_DB).filter(w => w.slot === 'primary').forEach(w => {
    const unlocked = isWeaponUnlocked(w.id);
    const cost = WEAPON_COSTS[w.id] || 0;
    const kills = getWeaponKills(w.id);
    const usedInP2 = p.primary2Id === w.id;
    const btn = document.createElement('button');
    btn.className = 'opt-btn' + (unlocked ? (p.primaryId === w.id ? ' selected' : (usedInP2 ? ' locked' : '')) : (prof.credits >= cost ? ' buyable' : ' locked'));
    btn.innerHTML = unlocked
      ? `${w.name}<small>${usedInP2 ? '已装备在主2' : `熟练度 ${kills} 杀`}</small>`
      : `🔒 ${w.name}<small style="color:#facc15;">💰 ${cost} 点击解锁</small>`;
    btn.onclick = () => {
      if (usedInP2) return;
      editingPrimarySlot = 1;
      if (unlocked) {
        if (p.primaryId !== w.id) { p.primaryId = w.id; commitPresetChanges(); }
        else renderGunsmith();
      } else if (buyWeapon(w.id)) {
        p.primaryId = w.id;
        commitPresetChanges();
      }
    };
    primEl.appendChild(btn);
  });

  const prim2El = document.getElementById('primary2-options');
  if (prim2El) {
    prim2El.innerHTML = '';
    Object.values(WEAPONS_DB).filter(w => w.slot === 'primary').forEach(w => {
      const unlocked = isWeaponUnlocked(w.id);
      const cost = WEAPON_COSTS[w.id] || 0;
      const kills = getWeaponKills(w.id);
      const usedInP1 = p.primaryId === w.id;
      const btn = document.createElement('button');
      btn.className = 'opt-btn' + (unlocked ? (p.primary2Id === w.id ? ' selected' : (usedInP1 ? ' locked' : '')) : (prof.credits >= cost ? ' buyable' : ' locked'));
      btn.innerHTML = unlocked
        ? `${w.name}<small>${usedInP1 ? '已装备在主1' : `熟练度 ${kills} 杀`}</small>`
        : `🔒 ${w.name}<small style="color:#facc15;">💰 ${cost} 点击解锁</small>`;
      btn.onclick = () => {
        if (usedInP1) return;
        editingPrimarySlot = 2;
        if (unlocked) {
          if (p.primary2Id !== w.id) { p.primary2Id = w.id; commitPresetChanges(); }
          else renderGunsmith();
        } else if (buyWeapon(w.id)) {
          p.primary2Id = w.id;
          commitPresetChanges();
        }
      };
      prim2El.appendChild(btn);
    });
  }

  const secEl = document.getElementById('secondary-options');
  secEl.innerHTML = '';
  Object.values(WEAPONS_DB).filter(w => w.slot === 'secondary').forEach(w => {
    const unlocked = isWeaponUnlocked(w.id);
    const cost = WEAPON_COSTS[w.id] || 0;
    const kills = getWeaponKills(w.id);
    const btn = document.createElement('button');
    btn.className = 'opt-btn' + (unlocked ? (p.secondaryId === w.id ? ' selected' : '') : (prof.credits >= cost ? ' buyable' : ' locked'));
    btn.innerHTML = unlocked
      ? `${w.name}<small>熟练度 ${kills} 杀</small>`
      : `🔒 ${w.name}<small style="color:#facc15;">💰 ${cost} 点击解锁</small>`;
    btn.onclick = () => {
      if (unlocked) { p.secondaryId = w.id; commitPresetChanges(); }
      else if (buyWeapon(w.id)) { p.secondaryId = w.id; commitPresetChanges(); }
    };
    secEl.appendChild(btn);
  });

  const armEl = document.getElementById('armor-options');
  armEl.innerHTML = '';
  Object.values(ARMORS_DB).forEach(a => {
    const btn = document.createElement('button');
    btn.className = 'opt-btn' + (p.armorId === a.id ? ' selected' : '');
    btn.innerHTML = `${a.name}<small>${a.desc}</small>`;
    btn.onclick = () => { p.armorId = a.id; commitPresetChanges(); };
    armEl.appendChild(btn);
  });

  const gadEl = document.getElementById('gadget-options');
  gadEl.innerHTML = '';
  Object.values(GADGETS_DB).forEach(g => {
    const btn = document.createElement('button');
    btn.className = 'opt-btn' + (p.gadgetId === g.id ? ' selected' : '');
    btn.innerHTML = `${g.name}<small>${g.desc}</small>`;
    btn.onclick = () => { p.gadgetId = g.id; commitPresetChanges(); };
    gadEl.appendChild(btn);
  });

  const attContainer = document.getElementById('attachment-slots-container');
  const perkContainer = document.getElementById('perk-slots-container');
  const cosContainer = document.getElementById('cosmetic-slots-container');
  document.getElementById('tab-attachments').classList.toggle('active', state.gunsmithMidTab === 'attachments');
  document.getElementById('tab-perks').classList.toggle('active', state.gunsmithMidTab === 'perks');
  document.getElementById('tab-cosmetics').classList.toggle('active', state.gunsmithMidTab === 'cosmetics');
  attContainer.style.display = state.gunsmithMidTab === 'attachments' ? 'flex' : 'none';
  perkContainer.style.display = state.gunsmithMidTab === 'perks' ? 'flex' : 'none';
  cosContainer.style.display = state.gunsmithMidTab === 'cosmetics' ? 'flex' : 'none';

  //const activeKills = getWeaponKills(activeWeaponId);
  attContainer.innerHTML = '';

  // 当前改装目标切换条（主武器1 / 主武器2）
  const slotSwitcher = document.createElement('div');
  slotSwitcher.style.cssText = 'display:flex; gap:8px; margin-bottom:4px;';
  const s1Btn = document.createElement('button');
  s1Btn.className = 'opt-btn' + (editingPrimarySlot === 1 ? ' selected' : '');
  s1Btn.style.flex = '1';
  s1Btn.innerHTML = `改装主1：${WEAPONS_DB[p.primaryId]?.short || p.primaryId}`;
  s1Btn.onclick = () => { editingPrimarySlot = 1; renderGunsmith(); };
  slotSwitcher.appendChild(s1Btn);

  if (p.primary2Id) {
    const s2Btn = document.createElement('button');
    s2Btn.className = 'opt-btn' + (editingPrimarySlot === 2 ? ' selected' : '');
    s2Btn.style.flex = '1';
    s2Btn.innerHTML = `改装主2：${WEAPONS_DB[p.primary2Id]?.short || p.primary2Id}`;
    s2Btn.onclick = () => { editingPrimarySlot = 2; renderGunsmith(); };
    slotSwitcher.appendChild(s2Btn);
  }
  attContainer.appendChild(slotSwitcher);

  ATTACHMENT_SLOTS.forEach(slot => {
    const row = document.createElement('div');
    row.className = 'slot-row';
    row.innerHTML = `<div class="slot-label">${slot.label}${slot.active ? '' : ' — [预留槽位]'}</div>`;
    const grid = document.createElement('div');
    grid.className = 'option-grid';

    if (!slot.active) {
      const lockBtn = document.createElement('button');
      lockBtn.className = 'opt-btn locked'; lockBtn.style.gridColumn = 'span 2';
      lockBtn.innerHTML = '接口已预留<small>后续可直接挂载对应配件数据</small>';
      grid.appendChild(lockBtn);
    } else {
      const list = getWeaponAttachments(activeWeaponId, slot.key);
      if (!list.length) {
        const emptyBtn = document.createElement('button');
        emptyBtn.className = 'opt-btn locked'; emptyBtn.style.gridColumn = 'span 2';
        emptyBtn.innerHTML = '该武器无此槽位配件<small>当前枪械未开放此改装项</small>';
        grid.appendChild(emptyBtn);
      } else {
        list.forEach(att => {
          const unlocked = isAttachmentUnlocked(activeWeaponId, att.id, slot.key);
          const lockTip = unlocked ? '' : getAttachmentUnlockText(activeWeaponId, slot.key, att.id);
          const btn = document.createElement('button');
          const cur = activeAtts[slot.key] || 'none';
          btn.className = 'opt-btn' + (!unlocked ? ' locked' : (cur === att.id ? ' selected' : ''));
          btn.innerHTML = unlocked
            ? `${att.name}<small>${att.desc}</small>`
            : `🔒 ${att.name}<small style="color:#facc15;">解锁条件：${lockTip}</small>`;
          if (unlocked) {
            btn.onclick = () => { activeAtts[slot.key] = att.id; commitPresetChanges(); };
          }
          grid.appendChild(btn);
        });
      }
    }
    row.appendChild(grid);
    attContainer.appendChild(row);
  });

  perkContainer.innerHTML = '';
  PERK_SLOTS.forEach(slot => {
    const row = document.createElement('div');
    row.className = 'slot-row';
    row.innerHTML = `<div class="slot-label"><span class="perk-badge-dot" style="background:${slot.color}"></span>${slot.label}${slot.active ? '（单选 1 个）' : ' — [后续扩展槽位]'}</div>`;
    const grid = document.createElement('div');
    grid.className = 'option-grid';
    if (!slot.active) {
      const lockBtn = document.createElement('button');
      lockBtn.className = 'opt-btn locked'; lockBtn.style.gridColumn = 'span 2';
      lockBtn.innerHTML = '天赋槽位接口已预留<small>开启后即可支持第 4 个天赋组</small>';
      grid.appendChild(lockBtn);
    } else {
      (PERKS_DB[slot.key] || []).forEach(pk => {
        const btn = document.createElement('button');
        const cur = p.perks[slot.key];
        btn.className = 'opt-btn' + (cur === pk.id ? ' selected' : '');
        btn.innerHTML = `${pk.name}<small>${pk.desc}</small>`;
        btn.onclick = () => { p.perks[slot.key] = pk.id; commitPresetChanges(); };
        grid.appendChild(btn);
      });
    }
    row.appendChild(grid);
    perkContainer.appendChild(row);
  });

  cosContainer.innerHTML = '';
  [
    { key: 'tracers', label: '曳光弹道特效（所有武器生效）', eqKey: 'equippedTracer' },
    { key: 'visors',  label: '战术发光护目镜（角色外观）',   eqKey: 'equippedVisor' }
  ].forEach(cat => {
    const row = document.createElement('div');
    row.className = 'slot-row';
    row.innerHTML = `<div class="slot-label">${cat.label}</div>`;
    const grid = document.createElement('div');
    grid.className = 'option-grid';
    COSMETICS_DB[cat.key].forEach(item => {
      const unlocked = isCosmeticUnlocked(cat.key, item.id);
      const equipped = (prof[cat.eqKey] || 'default') === item.id;
      const btn = document.createElement('button');
      btn.className = 'opt-btn' + (equipped ? ' selected' : (!unlocked ? (prof.credits >= item.cost ? ' buyable' : ' locked') : ''));
      const dot = item.color ? `<span class="perk-badge-dot" style="background:${item.color}; margin-right:5px;"></span>` : '';
      btn.innerHTML = unlocked
        ? `${dot}${item.name}<small>${equipped ? '已装备' : item.desc}</small>`
        : `🔒 ${dot}${item.name}<small style="color:#facc15;">💰 ${item.cost} 点击购买</small>`;
      btn.onclick = () => {
        if (buyOrEquipCosmetic(cat.key, item.id)) {
          syncAccountProfileToCloud();
          renderGunsmith();
        }
      };
      grid.appendChild(btn);
    });
    row.appendChild(grid);
    cosContainer.appendChild(row);
  });

  const wStats = computeWeaponStats(activeWeaponId, activeAtts, 'pvp');
  const arm = ARMORS_DB[p.armorId];
  const pMods = computePerksModifiers(p.perks);
  const gad = GADGETS_DB[p.gadgetId] || GADGETS_DB.stim;

  const finalSpread = wStats.baseSpread * pMods.spreadMult;
  const finalReload = wStats.reload * pMods.reloadMult;
  const finalMob = wStats.moveMult * arm.moveMult * pMods.moveMult;
  const dmgScore = Math.min(100, (wStats.dmg * (wStats.pellets || 1)) * 1.35);
  const accScore = Math.min(100, Math.max(10, 100 - finalSpread * 420));
  const mobScore = Math.min(100, finalMob * 72);

  const statsList = [
    { label: '单发威力', val: `${Math.round(wStats.dmg)}${wStats.pellets > 1 ? '×' + wStats.pellets : ''}`, pct: dmgScore, col: '#f87171' },
    { label: '弹道精准', val: `${Math.round(accScore)}`, pct: accScore, col: '#38bdf8' },
    { label: '综合机动', val: `${Math.round(finalMob * 100)}%`, pct: mobScore, col: '#4ade80' },
    { label: '有效护甲', val: `AP ${arm.ap + pMods.bonusAp}`, pct: Math.min(100, arm.ap + pMods.bonusAp), col: '#93c5fd' },
    { label: '弹匣 / 换弹', val: `${wStats.mag} 发 / ${finalReload.toFixed(2)}s`, pct: Math.min(100, wStats.mag * 2.5), col: '#fbbf24' }
  ];
  const wCombat = getWeaponStats(activeWeaponId);
  const activeWeaponName = WEAPONS_DB[activeWeaponId]?.name || activeWeaponId;

  document.getElementById('gunsmith-stats').innerHTML = statsList.map(s => `
    <div class="stat-row">
      <div class="stat-head"><span>${s.label}</span><b style="color:${s.col}">${s.val}</b></div>
      <div class="stat-bar-bg"><div class="stat-bar-fill" style="width:${s.pct}%; background:${s.col};"></div></div>
    </div>
  `).join('') + `
    <div style="margin-top:14px; padding-top:12px; border-top:1px solid #334155;">
      <div class="gs-title" style="margin-bottom:8px; font-size:13px;">枪械参战数据 · ${activeWeaponName}</div>
      <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:6px;">
        <div style="background:rgba(15,23,42,0.75); border:1px solid #334155; border-radius:4px; padding:6px 8px;">
          <div style="font-size:11px; color:#94a3b8;">击杀数量</div>
          <div style="font-size:15px; font-weight:bold; color:#f8fafc; margin-top:2px;">${wCombat.kills}</div>
        </div>
        <div style="background:rgba(15,23,42,0.75); border:1px solid #334155; border-radius:4px; padding:6px 8px;">
          <div style="font-size:11px; color:#94a3b8;">爆头数量</div>
          <div style="font-size:15px; font-weight:bold; color:#fb923c; margin-top:2px;">${wCombat.headshots}</div>
        </div>
        <div style="background:rgba(15,23,42,0.75); border:1px solid #334155; border-radius:4px; padding:6px 8px;">
          <div style="font-size:11px; color:#94a3b8;">爆头率</div>
          <div style="font-size:15px; font-weight:bold; color:#facc15; margin-top:2px;">${wCombat.headshotRate}</div>
        </div>
        <div style="background:rgba(15,23,42,0.75); border:1px solid #334155; border-radius:4px; padding:6px 8px;">
          <div style="font-size:11px; color:#94a3b8;">使用场次</div>
          <div style="font-size:15px; font-weight:bold; color:#e2e8f0; margin-top:2px;">${wCombat.matches}</div>
        </div>
        <div style="background:rgba(15,23,42,0.75); border:1px solid #334155; border-radius:4px; padding:6px 8px;">
          <div style="font-size:11px; color:#94a3b8;">胜场</div>
          <div style="font-size:15px; font-weight:bold; color:#4ade80; margin-top:2px;">${wCombat.wins}</div>
        </div>
        <div style="background:rgba(15,23,42,0.75); border:1px solid #334155; border-radius:4px; padding:6px 8px;">
          <div style="font-size:11px; color:#94a3b8;">胜率</div>
          <div style="font-size:15px; font-weight:bold; color:#38bdf8; margin-top:2px;">${wCombat.winRate}</div>
        </div>
      </div>
    </div>
  `;

  document.getElementById('gunsmith-perks-summary').innerHTML = [
    `<div class="perk-sum-item" style="border-color:${gad.color}"><b>[Q] ${gad.name}</b><span>${gad.desc} (CD ${(gad.cooldown * pMods.gadgetCdMult).toFixed(1)}s)</span></div>`,
    ...pMods.activeNames.map(x => `<div class="perk-sum-item" style="border-color:${x.color}"><b>${x.name}</b><span>${x.desc}</span></div>`)
  ].join('');
}

export function renderRespawnPresets() {
  const wrap = document.getElementById('respawn-presets');
  wrap.innerHTML = '';
  state.presets.forEach((rawP, idx) => {
    const p = sanitizePreset(rawP);
    const btn = document.createElement('button');
    const gad = GADGETS_DB[p.gadgetId] || GADGETS_DB.stim;
    btn.className = 'rp-btn' + (idx === state.pendingPresetIdx ? ' active' : '');
    btn.innerHTML = `[F${idx + 1}] 配置 ${idx + 1}<small>${WEAPONS_DB[p.primaryId].short} · ${gad.short}</small>`;
    btn.onclick = () => selectInGamePreset(idx);
    wrap.appendChild(btn);
  });
}

export function selectInGamePreset(idx) {
  state.pendingPresetIdx = idx;
  if (state.matchState === 'countdown' && state.player) {
    state.activePresetIdx = idx;
    state.player.applyLoadout(state.presets[state.activePresetIdx]);
  }
  renderRespawnPresets();
}

function launchMatch() {
  state.isOnline = false;
  state.isBotMatch = true;
  setPaused(false);
  initMatchState();
  setScreen('game');
  renderRespawnPresets();
}

export function initUI() {
  initCloset();
  window.addEventListener('keydown',e=>{
    if(state.currentScreen!=='lobby'||document.getElementById('map-editor-overlay')?.offsetHeight||e.repeat||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||
       lobbyEl.classList.contains('fitting')||document.querySelector('.modal-backdrop.active')||
       e.target.closest?.('input,textarea,select,[contenteditable]'))return;
    if(/^[1-5]$/.test(e.key))document.getElementById('lobby-slots').children[Number(e.key)-1]?.click();
  });
  lobbyEl.querySelectorAll('[data-play]').forEach(btn=>{
    btn.onclick=()=>{playTab=btn.dataset.play;setScreen('mode');};
  });
  document.getElementById('btn-mode-back').onclick = () => setScreen('lobby');
  document.getElementById('lobby-edit').onclick =
  document.getElementById('btn-open-loadout').onclick = () => {
    state.editingPresetIdx=state.activePresetIdx;
    editingPrimarySlot=1;
    setScreen('loadout');
  };
  document.getElementById('btn-loadout-back').onclick = () => setScreen('lobby');
  document.getElementById('btn-loadout-play').onclick = () => {
    state.activePresetIdx = state.editingPresetIdx;
    state.pendingPresetIdx = state.editingPresetIdx;
    setScreen('mode');
  };
  document.getElementById('tab-attachments').onclick = () => { state.gunsmithMidTab = 'attachments'; renderGunsmith(); };
  document.getElementById('tab-perks').onclick = () => { state.gunsmithMidTab = 'perks'; renderGunsmith(); };
  document.getElementById('tab-cosmetics').onclick = () => { state.gunsmithMidTab = 'cosmetics'; renderGunsmith(); };

  backBtnEl.onclick = () => togglePause();
  document.getElementById('btn-pause-resume').onclick = () => setPaused(false);
  document.getElementById('btn-pause-restart').onclick = () => launchMatch();
  document.getElementById('btn-pause-lobby').onclick = () => setScreen('lobby');

  const soundBtn = document.getElementById('btn-pause-sound');
  initAudioControls(soundBtn);

  if (soundBtn && !document.getElementById('btn-pause-bot-tag')) {
    const botTagBtn = document.createElement('button');
    botTagBtn.id = 'btn-pause-bot-tag';
    botTagBtn.className = soundBtn.className;
    const syncLabel = () => {
      botTagBtn.textContent = BOT_DEBUG_CONFIG.showStyleTag
        ? '🤖 Bot风格标签：开启'
        : '🤖 Bot风格标签：关闭';
    };
    syncLabel();
    botTagBtn.onclick = () => {
      BOT_DEBUG_CONFIG.showStyleTag = !BOT_DEBUG_CONFIG.showStyleTag;
      syncLabel();
    };
    document.getElementById('audio-mix').insertAdjacentElement('afterend', botTagBtn);
  }

  document.getElementById('dr-toggle-btn').onclick = () => {
    state.deathReportCollapsed = !state.deathReportCollapsed;
    drToggleIconEl.textContent = state.deathReportCollapsed ? '◀ 展开' : '▼ 折叠';
    deathReportEl.classList.toggle('collapsed', state.deathReportCollapsed);
  };

  loadSavedCustomMaps();
  const editorBtn = document.getElementById('btn-open-editor');
  if (editorBtn && EDITOR_CONFIG.enabled) {
    editorBtn.style.display = 'flex';
    editorBtn.onclick = () => openMapEditor((customMapId) => {
      state.currentMapId = customMapId;
      launchMatch();
    });
  }

  document.querySelectorAll('#play-nav-tabs .preset-tab').forEach(btn => {
    btn.onclick = () => { playTab = btn.dataset.tab; renderModeSelection(); };
  });

  window.enterWaitRoom = enterWaitRoom;
  function enterWaitRoom(room) {
    if (currentRoom !== room) return;
    setScreen('wait');
    let started = false;
    const start = () => {
      if (started || currentRoom !== room || state.currentScreen !== 'wait' || !room.state.players?.has(room.sessionId)) return;
      started = true;
      initOnlineMatchState(room);
      setScreen('game');
      renderRespawnPresets();
    };
    const renderWait = (st) => {
      if (currentRoom !== room || !st.players?.has(room.sessionId)) return;
      if (st.matchState === 'countdown' || st.matchState === 'playing') return start();
      if (state.currentScreen !== 'wait') return;
      const isHost = st.hostId === room.sessionId;
      const modeName = GAME_MODES[st.modeId]?.name || st.modeId;
      const mapLabel = st.mapId === 'random' ? '随机地图' : (MAPS_DB[st.mapId]?.name || st.mapId);

      document.getElementById('wait-title').textContent = st.isPrivate
        ? `自定义房间 [${modeName} · ${mapLabel}] · 房号：${room.roomId} ${st.hasPassword ? '🔒' : '🔓'}`
        : `正在匹配 [${modeName} · ${mapLabel}]`;

      const subEl = document.getElementById('wait-sub');
      if (st.isPrivate) {
        subEl.textContent = isHost ? '你是房主：可自由添加/移除人机、修改人机难度与房间密码，双方均有成员后即可开局' : '等待房主调整阵容并开始游戏...';
      } else if (!st.fillBots) {
        subEl.textContent = `纯真人匹配中（${st.players.size} / ${st.teamSize * 2}），人满自动开局...`;
      } else {
        subEl.textContent = st.waitCountdown > 0
          ? `已匹配到对手！${st.waitCountdown} 秒后自动用人机补齐空位开战...`
          : '等待至少 1 名对手加入对面队伍...';
      }

      const copyIdBtn = document.getElementById('btn-wait-copy-id');
      if (copyIdBtn) copyIdBtn.style.display = st.isPrivate ? 'block' : 'none';
      document.getElementById('btn-wait-copy').style.display = st.isPrivate ? 'block' : 'none';
      document.getElementById('btn-wait-invite').style.display = st.isPrivate ? 'block' : 'none';
      if(st.damageFeed!==2)subEl.textContent+=' · 旧版房间，逐击信息可能不完整';
      document.getElementById('btn-wait-pwd').style.display = (st.isPrivate && isHost) ? 'block' : 'none';
      document.getElementById('btn-wait-switch').style.display = st.isPrivate ? 'block' : 'none';
      const startBtn = document.getElementById('btn-wait-start');
      startBtn.style.display = (st.isPrivate && isHost) ? 'block' : 'none';
      const canStart = bothTeamsPresent(st.players);
      startBtn.disabled = !canStart;
      startBtn.style.opacity = canStart ? '1' : '0.45';
      startBtn.style.cursor = canStart ? 'pointer' : 'not-allowed';
      startBtn.textContent = canStart ? '▶ 开始游戏' : '双方各需至少一名玩家或人机';

     const renderTeamSlots = (team, containerId) => {
        const list = [];
        st.players.forEach(p => { if (p.team === team) list.push(p); });
        const el = document.getElementById(containerId);
        el.innerHTML = '';

        for (let i = 0; i < st.teamSize; i++) {
          const p = list[i];
          const row = document.createElement('div');
          row.style.cssText = 'display:flex; justify-content:space-between; align-items:center; padding:6px 10px; background:rgba(30,41,59,0.75); border:1px solid #334155; border-radius:4px; font-size:13px;';

          if (p) {
            const info=roomVisual(p);
            const av = AVATARS_DB.find(a => a.id === info.avatar) || AVATARS_DB[0];
            const avatarInner = p.isBot
              ? `<span style="font-size:13px;">🤖</span>`
              : (p.avatarUrl
                ? `<img src="${p.avatarUrl}" alt="" style="width:100%; height:100%; object-fit:cover; display:block;">`
                : `<span style="color:${av.color}; font-size:10px; font-weight:bold;">${av.name.slice(0, 2)}</span>`);
            const avatarBox = `<span style="width:24px; height:24px; border-radius:4px; overflow:hidden; display:inline-flex; align-items:center; justify-content:center; background:#0f172a; border:1px solid ${p.isBot ? '#475569' : av.color}; flex-shrink:0;">${avatarInner}</span>`;
            const label = `${p.name}${p.id === room.sessionId ? ' (你)' : ''}${p.id === st.hostId ? ' 👑' : ''}`;
            row.innerHTML = `<span style="display:inline-flex; align-items:center; gap:8px;">${avatarBox}<span>${label}</span></span>`;

            if (!p.isBot) {
              const tag=document.createElement('small');
              tag.style.cssText='color:#a9bfd0;white-space:nowrap;margin-left:6px';
              tag.textContent=info.source==='missing'?'外观未同步':
                (info.look.preset==='ridge'?'山地侦察':'野战突击')+(info.source==='legacy'?' · 兼容':'');
              row.appendChild(tag);
            }
            if (p.isBot && st.isPrivate && isHost) {
              const ctrl = document.createElement('div');
              ctrl.style.cssText = 'display:flex; gap:6px; align-items:center;';
              const sel = document.createElement('select');
              sel.style.cssText = 'background:#0f172a; color:#facc15; border:1px solid #475569; border-radius:3px; padding:2px 6px; font-size:11.5px;';
              sel.innerHTML = `<option value="normal" ${p.difficulty === 'normal' ? 'selected' : ''}>普通难度</option><option value="veteran" ${p.difficulty === 'veteran' ? 'selected' : ''}>老兵难度</option>`;
              sel.onchange = () => sendSetBotDiff(p.id, sel.value);
              const del = document.createElement('button');
              del.textContent = '✕';
              del.style.cssText = 'background:#ef4444; color:#fff; border:none; border-radius:3px; padding:2px 7px; cursor:pointer; font-size:11px;';
              del.onclick = () => sendRemoveBot(p.id);
              ctrl.appendChild(sel);
              ctrl.appendChild(del);
              row.appendChild(ctrl);
            } else if (p.isBot) {
              row.innerHTML += `<span style="font-size:11px; color:#94a3b8;">${p.difficulty === 'veteran' ? '老兵' : '普通'}</span>`;
            }
          } else {
            row.style.borderStyle = 'dashed';
            row.innerHTML = `<span style="color:#64748b;">空位</span>`;
            if (st.isPrivate && isHost) {
              const addBtn = document.createElement('button');
              addBtn.textContent = '+ 添加人机';
              addBtn.style.cssText = 'background:#2563eb; color:#fff; border:none; border-radius:3px; padding:3px 9px; cursor:pointer; font-size:11.5px;';
              addBtn.onclick = () => sendAddBot(team, 'normal');
              row.appendChild(addBtn);
            }
          }
          el.appendChild(row);
        }
      };

      renderTeamSlots('blue', 'wait-blue-list');
      renderTeamSlots('red', 'wait-red-list');
    };

    room.onStateChange(renderWait);
    room.onMessage('match_start', start);
    if (room.state?.players?.has(room.sessionId)) renderWait(room.state);

    const copyIdBtn = document.getElementById('btn-wait-copy-id');
    if (copyIdBtn) {
      copyIdBtn.onclick = () => {
        navigator.clipboard?.writeText(room.roomId).catch(() => {});
        alert(`已复制房间号：${room.roomId}`);
      };
    }

    document.getElementById('btn-wait-copy').onclick = () => {
      const link = getRoomInviteLink(room.roomId);
      navigator.clipboard?.writeText(link).catch(() => {});
      alert(`已复制房间链接：\n${link}`);
    };
    document.getElementById('btn-wait-invite').onclick = () => inviteFriendStub(room.roomId);
    document.getElementById('btn-wait-pwd').onclick = () => {
      const newPwd = window.prompt('输入新密码（留空并确定 = 取消密码限制）：', '');
      if (newPwd !== null) sendUpdatePassword(newPwd);
    };
  }

  window.addEventListener('ma:room-disconnected', e => {
    if (state.currentScreen !== 'wait' && !(state.currentScreen === 'game' && state.isOnline)) return;
    // 比赛已结算时保留结果页；其他非主动断开不再在旧房间继续更新/发包。
    if (state.currentScreen === 'game' && state.matchState === 'ended') return;
    setScreen('lobby');
    alert(e.detail.code === NETWORK_CLOSE_CODE.duplicateUid ? '此账号已在另一连接加入房间，请重新匹配。' : '已与联机房间断开，请重新匹配。');
  });

  document.getElementById('btn-wait-start').onclick = () => sendStartPrivate();
  document.getElementById('btn-wait-switch').onclick = () => sendSwitchTeam();
  document.getElementById('btn-wait-leave').onclick = async () => { await leaveRoom(); setScreen('mode'); };

  const urlRoomId = new URLSearchParams(window.location.search).get('room');
  if (urlRoomId) {
    joinRoomById(urlRoomId, '链接玩家')
      .then(r => enterWaitRoom(r))
      .catch(e => alert('通过链接加入房间失败：' + (e.message || e)));
  }

  // ==================== 账户弹窗 & 个人档案抽屉 ====================
  let drawerTab = 'overview';
  const drawerEl = document.getElementById('profile-drawer');
  let statsSubTab = 'match'; // 'match' | 'bot' | 'pve'

  const renderDrawer = () => {
    const acc = getCurrentAccount();
    const prof = getProfile();
    document.getElementById('drawer-account-title').textContent = acc ? `${acc.nickname} (${acc.username})` : '游客模式（本地未入库）';
    document.getElementById('drawer-account-sub').textContent = `UID: ${acc?.uid || 'guest'} · 总场次 ${prof.totalMatches || 0} · 总击杀 ${prof.totalKills || 0}`;
    document.getElementById('btn-drawer-auth-action').textContent = acc ? '退出登录' : '登录 / 注册';
    document.querySelectorAll('#profile-drawer .mid-tab').forEach(b => b.classList.toggle('active', b.dataset.dtab === drawerTab));

    const content = document.getElementById('drawer-tab-content');
    if (drawerTab === 'overview') {
      const boundBili = acc?.externalProviders?.bilibili?.openId;
      const activeAvatarId = acc?.avatarId || prof.avatarId || 'vanguard';
      const activeAvatarUrl = acc ? (acc.avatarUrl || '') : (prof.avatarUrl || '');
      const curAvatar = AVATARS_DB.find(a => a.id === activeAvatarId) || AVATARS_DB[0];
      const avatarPreview = activeAvatarUrl
        ? `<img src="${activeAvatarUrl}" alt="avatar">`
        : `<span style="color:${curAvatar.color};">${curAvatar.name.slice(0, 2)}</span>`;

      content.innerHTML = `
        <div class="snapshot-card" style="display:flex; gap:12px; align-items:center;">
          <div class="avatar-box lg" style="border-color:${curAvatar.color};">${avatarPreview}</div>
          <div>
            <div><b>登录账号：</b>${acc?.username || '未绑定'}</div>
            <div><b>UID：</b>${acc?.uid || 'guest'}</div>
            <div><b>外部平台预留：</b>B 站账号 ${boundBili ? `已绑定 (${boundBili})` : '未绑定 · 即将开放'}</div>
          </div>
        </div>
        <div class="auth-field">
          <span>自定义上传头像（自动居中裁剪并压缩至 ~160×160 入库）</span>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
            <input id="drawer-avatar-file" type="file" accept="image/png,image/jpeg,image/webp" style="flex:1; font-size:12px; color:#cbd5e1;">
            <button type="button" class="btn-secondary" id="btn-drawer-clear-avatar" style="padding:7px 12px; font-size:12px;">恢复内置头像</button>
          </div>
        </div>
        <div class="auth-field">
          <span>选择战术头像</span>
          <div class="avatar-picker">
            ${AVATARS_DB.map(a => `
              <button type="button" class="avatar-opt ${activeAvatarId === a.id && !activeAvatarUrl ? 'selected' : ''}" data-aid="${a.id}">
                <span style="color:${a.color}; font-weight:bold;">[${a.name}]</span>
                <span style="color:#94a3b8;">${a.tag}</span>
              </button>
            `).join('')}
          </div>
        </div>
        <div class="auth-field">
          <span>外部头像链接（可选，支持 https://）</span>
          <div style="display:flex; gap:8px;">
            <input id="drawer-avatar-url" placeholder="https://..." value="${/^https:\/\//i.test(activeAvatarUrl) ? activeAvatarUrl : ''}" style="flex:1;">
            <button type="button" class="btn-secondary" id="btn-drawer-save-avatar" style="padding:8px 14px; font-size:12px;">应用链接</button>
          </div>
        </div>
        <div class="auth-field">
          <span>修改显示昵称</span>
          <div style="display:flex; gap:8px;">
            <input id="drawer-nick-input" maxlength="12" value="${acc?.nickname || getSavedNickname() || ''}" style="flex:1;">
            <button type="button" class="btn-primary" id="btn-drawer-save-nick" style="padding:8px 14px; font-size:12px;">保存</button>
          </div>
        </div>
      `;

      document.getElementById('drawer-avatar-file').onchange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const dataUrl = await compressAvatarFile(file, { size: 160, quality: 0.82 });
          const r = await updateAvatarClient({ avatarUrl: dataUrl });
          if (!r?.ok) alert(r?.error || '头像保存失败');
          else {
            renderLobby();
            renderDrawer();
          }
        } catch (err) {
          alert(err?.message || '头像处理失败');
        }
      };

      document.getElementById('btn-drawer-clear-avatar').onclick = async () => {
        const r = await updateAvatarClient({ avatarUrl: '' });
        if (!r?.ok) alert(r?.error || '重置失败');
        else {
          renderLobby();
          renderDrawer();
        }
      };

      content.querySelectorAll('.avatar-opt').forEach(btn => {
        btn.onclick = async () => {
          const r = await updateAvatarClient({ avatarId: btn.dataset.aid, avatarUrl: '' });
          if (!r?.ok) alert(r?.error || '切换失败');
          else {
            renderLobby();
            renderDrawer();
          }
        };
      });

      document.getElementById('btn-drawer-save-avatar').onclick = async () => {
        const rawUrl = document.getElementById('drawer-avatar-url').value.trim();
        if (rawUrl && !/^https:\/\//i.test(rawUrl)) {
          alert('仅支持 https:// 头像链接');
          return;
        }
        const r = await updateAvatarClient({ avatarUrl: rawUrl });
        if (!r?.ok) alert(r?.error || '保存失败');
        else {
          renderLobby();
          renderDrawer();
        }
      };
      document.getElementById('btn-drawer-save-nick').onclick = async () => {
        const val = document.getElementById('drawer-nick-input').value;
        const r = await updateNicknameClient(val);
        if (!r?.ok) alert(r?.error || '保存失败');
        else {
          renderLobby();
          renderDrawer();
        }
      };
    } else if (drawerTab === 'stats') {
      const renderStatCards = (s, label) => `
        <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:10px;">
          <div class="snapshot-card"><b>总场次</b><div style="font-size:20px; color:#f8fafc; margin-top:4px;">${s.matches}</div></div>
          <div class="snapshot-card"><b>胜率</b><div style="font-size:20px; color:#4ade80; margin-top:4px;">${s.winRate}</div></div>
          <div class="snapshot-card"><b>KDA</b><div style="font-size:20px; color:#38bdf8; margin-top:4px;">${s.kda}</div></div>
          <div class="snapshot-card"><b>胜 / 负 / 平</b><div style="font-size:16px; color:#facc15; margin-top:6px;">${s.wins} / ${s.losses} / ${s.draws}</div></div>
        </div>
        <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:10px; margin-top:10px;">
          <div class="snapshot-card"><b>总击杀</b><div style="font-size:18px; color:#e2e8f0; margin-top:4px;">${s.kills}</div></div>
          <div class="snapshot-card"><b>总阵亡</b><div style="font-size:18px; color:#94a3b8; margin-top:4px;">${s.deaths}</div></div>
          <div class="snapshot-card"><b>总助攻</b><div style="font-size:18px; color:#93c5fd; margin-top:4px;">${s.assists}</div></div>
          <div class="snapshot-card"><b>总爆头</b><div style="font-size:18px; color:#fb923c; margin-top:4px;">${s.headshots}</div></div>
        </div>
        <div style="font-size:12px; color:#64748b; margin-top:10px;">* 仅统计「${label}」对局数据；自定义房间不计入战绩与奖励。</div>
      `;

      const bodyHtml = statsSubTab === 'pve'
        ? `<div class="snapshot-card" style="min-height:180px;"></div>`
        : renderStatCards(getModeStats(statsSubTab), statsSubTab === 'match' ? '在线匹配' : '人机练习');

      content.innerHTML = `
        <div style="display:flex; gap:8px; margin-bottom:12px;">
          <button type="button" class="opt-btn ${statsSubTab === 'match' ? 'selected' : ''}" data-stab="match" style="flex:1;">🌐 在线匹配</button>
          <button type="button" class="opt-btn ${statsSubTab === 'bot' ? 'selected' : ''}" data-stab="bot" style="flex:1;">🤖 人机练习</button>
          <button type="button" class="opt-btn ${statsSubTab === 'pve' ? 'selected' : ''}" data-stab="pve" style="flex:1;">☣ PvE 模式</button>
        </div>
        ${bodyHtml}
      `;

      content.querySelectorAll('[data-stab]').forEach(btn => {
        btn.onclick = () => {
          statsSubTab = btn.dataset.stab;
          renderDrawer();
        };
      });  
    } else if (drawerTab === 'loadouts') {
      content.innerHTML = `<div class="snapshot-grid">${state.presets.map((pr, i) => {
        const sp = sanitizePreset(pr);
        return `<div class="snapshot-card">
          <b>配置 ${i + 1}</b>：${WEAPONS_DB[sp.primaryId]?.name || '-'} / ${sp.primary2Id ? WEAPONS_DB[sp.primary2Id]?.name : '空'} / ${WEAPONS_DB[sp.secondaryId]?.name || '-'}<br>
          <span style="color:#94a3b8;">护甲：${ARMORS_DB[sp.armorId]?.name || '-'} · 道具：${GADGETS_DB[sp.gadgetId]?.name || '-'}</span>
        </div>`;
      }).join('')}</div>`;
    } else {
      const list = prof.matchHistory || [];
      if (!list.length) {
        content.innerHTML = `<div style="color:#94a3b8; font-size:13px;">暂无已入库的比赛记录。</div>`;
      } else {
        content.innerHTML = `<table class="history-table"><thead><tr><th>时间</th><th>模式</th><th>结果</th><th>K/D/A</th><th>比分</th><th>奖励</th></tr></thead><tbody>${
          list.map(m => {
            const cls = m.result === 'win' ? 'res-win' : (m.result === 'loss' ? 'res-loss' : 'res-draw');
            const label = m.result === 'win' ? '胜利' : (m.result === 'loss' ? '失败' : '平局');
            const t = new Date(m.playedAt).toLocaleString();
            return `<tr><td>${t}</td><td>${m.mode}</td><td class="${cls}">${label}</td><td>${m.kills}/${m.deaths}/${m.assists}</td><td>${m.scoreBlue}:${m.scoreRed}</td><td>+${m.xpGained}XP / +${m.creditsGained}</td></tr>`;
          }).join('')
        }</tbody></table>`;
      }
    }
  };

  window.openProfileDrawer = (tab = 'overview') => {
    drawerTab = tab;
    drawerEl?.classList.add('active');
    renderDrawer();
  };
  document.getElementById('btn-drawer-close')?.addEventListener('click', () => drawerEl?.classList.remove('active'));
  document.querySelectorAll('#profile-drawer .mid-tab').forEach(b => {
    b.onclick = () => { drawerTab = b.dataset.dtab; renderDrawer(); };
  });
  document.getElementById('btn-drawer-auth-action')?.addEventListener('click', () => {
    drawerEl?.classList.remove('active');
    if (getCurrentAccount()) logoutAccountClient();
    else openAuthModal('login');
  });

  document.getElementById('auth-tab-login')?.addEventListener('click', () => openAuthModal('login'));
  document.getElementById('auth-tab-register')?.addEventListener('click', () => openAuthModal('register'));
  document.getElementById('btn-auth-guest')?.addEventListener('click', () => continueAsGuest());
  document.getElementById('btn-auth-submit')?.addEventListener('click', async () => {
    const mode = document.getElementById('auth-modal')?.dataset.mode || 'login';
    const u = document.getElementById('auth-username').value;
    const pw = document.getElementById('auth-password').value;
    const nick = document.getElementById('auth-nickname').value;
    const errEl = document.getElementById('auth-error');
    errEl.textContent = '';
    const r = mode === 'register'
      ? await registerAccountClient(u, pw, nick)
      : await loginAccountClient(u, pw);
    if (!r?.ok) errEl.textContent = r?.error || '操作失败';
  });

  window.reportMatchSettlement = async (payload) => {
    if (isGuestSession()) return;
    await syncAccountProfileToCloud({ immediate: true });
    await recordMatchToCloud(payload);
  };

  window.addEventListener('ma:profile-synced', () => {
    renderLobby();
    const drawer = document.getElementById('profile-drawer');
    if (drawer && drawer.classList.contains('active')) {
      renderDrawer();
    }
  });

  renderLobby();
}