import {TOY,ONLINE,RELEASE} from '../config/channel.js';
import {requestExit} from '../shared/recovery.js';
import {resultLabel,eligibility} from '../shared/matchEligibility.js';
import {renameEnabled} from '../config/outfits.js';
import {HARDPOINT} from '../config/hardpoint.js';
import {gunLines} from '../shared/gunCredit.js';
import {refreshGoals,goalTag} from './modeGoals.js';
import {API_BASE} from '../net/authAdapter.js';
import {roomToken} from '../core/authClient.js';
import {initChat} from './chat.js';
import {queues,vehicles} from '../config/queues.js';
import {initQueue,exitWaiting,followedOut,allowed,squadSize,startQueue} from './queue.js';
import {joinLocked} from '../net/network.js';
import {initFriends,inviteFriends,closeFriends} from './friends.js';
import {openShop,closeShop} from './shop.js';

import {paintGun} from '../config/weaponLevels.js';
import {catalog,titleBadge} from './achievements.js';
import {wearTitle} from '../shared/achievements.js';
import {bindTaskCenter} from './taskCenter.js';
import {activityView} from '../shared/activity.js';
import {remaining} from '../shared/dailyMissions.js';
import {rankLabel,unlockLevel,canUseAvatar} from '../config/ranks.js';
import {rankPanel} from './rankPanel.js';
import {PROTOCOL} from '../shared/version.js';
import {careerPanel,vehicleDetails} from './vehicleCareer.js';
import {vehiclePool,battlefieldImage,fleetBrief,trainingPage} from './deployment.js';
import {arenas,rules as vehicleRules} from '../config/vehicles.js';
import {stopCourse} from './tutorial.js';
import {hint} from '../core/preferences.js';
import {boardOpen} from '../render/combatInfo.js';
import {thumb} from '../render/armoryView.js';
import {weaponFor} from '../core/armoryStats.js';
import {openArmory} from './armory.js';
import {selectLobbySlot,leaveRange} from './lobbyActions.js';
import {roomVisual} from '../shared/roomLook.js';
import { initCloset, refreshCloset, leaveCloset, fitOutfit } from './closet.js';
import { initAudioControls } from './audioControls.js';
import { NETWORK_CLOSE_CODE } from '../config/networkConfig.js';
import { refreshTuningScope } from '../core/gameplayTuning.js';
import { ATTACHMENT_SLOTS, WEAPONS_DB, ARMORS_DB, findWeaponAttachment } from '../config/weapons.js';
import { GADGETS_DB, computePerksModifiers } from '../config/perks.js';
import { GAME_MODES, PVE_MODES_STUB, resolveMapFromPool, getMapPool, isMatchMode, MATCHMAKING, bothTeamsPresent } from '../config/modes.js';
import {
  currentRoom, botMatch, quickMatch, createPrivateRoom, joinRoomById, leaveRoom, getRoomInviteLink,
  sendUpdatePassword, sendAddBot, sendRemoveBot,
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

  openAuthModal,
  compressAvatarFile
} from '../core/authClient.js';
import { MAPS_DB } from '../config/maps.js';
import { state } from '../state.js';
import { initMatchState, initOnlineMatchState } from '../core/world.js';
import {
  AVATARS_DB, getProfile, saveProfile, getXpForNextLevel,
  sanitizePreset, claimGuestActivity, claimMission, recoverGuestMissions, replaceGuestMission, getModeStats
} from '../core/progression.js';
import { editorVisible, EDITOR_CONFIG, loadSavedCustomMaps, openMapEditor } from './mapEditor.js';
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
let combined=false,vehicleMap='random',preference='tank',privateFill=true;
let opening=false;
async function vehicleLayer(show){
  if(opening||document.getElementById('vehicle-hub')?.open)return;
  const screen=state.currentScreen;
  opening=true;
  try{
    const hub=await import('../vehicles/client.js');
    if(state.currentScreen===screen){
      opening=false;
      await show(hub);
    }
  }catch(e){console.error(e);alert('载具模块加载失败，请刷新后重试')}
  finally{opening=false}
}
let playTab = ONLINE?'pvp_match':'bot_practice'; // 'pvp_match' | 'bot_practice' | 'custom_room' | 'pve'
let selectedMapChoice = 'random'; // 'random' | mapId
let armorOnly=false;

export function setPaused(paused) {
  state.isPaused = paused;
  if (paused) pauseMenuEl.querySelector('.pause-sub').textContent = state.isOnline
    ? '联机对战 · 战局仍在进行' : '本地练习 · 战局已冻结';
  pauseMenuEl.classList.toggle('active', paused);
  if (paused) {
    window.dispatchEvent(new Event('clear-game-input'));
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

export function setScreen(scr,shopSelection=null) {
  closeFriends();
  if(state.currentScreen==='shop')closeShop();
  window.dispatchEvent(new Event('clear-game-input'));
  if(scr!=='lobby') leaveCloset();
  if(scr!=='game'&&state.tutorial)stopCourse();
  if(scr!=='wait'){
    waitEl.classList.remove('success');
    if(state.currentScreen==='wait')document.getElementById('squad-confirm').close('cancel');
  }
  if(scr==='lobby'){leaveRange(state);window.dispatchEvent(new Event('world-lobby'));}
  state.currentScreen = scr;
  if(scr==='mode'||scr==='wait'||(scr==='game'&&state.isOnline))refreshGoals();
  waitEl.dataset.private='';
  refreshTuningScope();
  lobbyEl.classList.toggle('active', scr === 'lobby');
  modeEl.classList.toggle('active', scr === 'mode'||scr==='training');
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
    state.arms=null;state.weaponPoints=[];
    state.isBotMatch = true;
    renderLobby();
  }
  if(scr==='mode'||scr==='training'){
    const training=scr==='training';
    modeEl.querySelector('.op-top h2').textContent=training?'教学训练':'作战部署';
    document.getElementById('play-nav-tabs').hidden=training;
    if(training)trainingPage(document.getElementById('play-tab-content'),i=>vehicleLayer(hub=>hub.train(i,setScreen)));
    else renderModeSelection();
  }
  if(scr==='shop')openShop((row,keep)=>{
    if(row?.type==='weapon'||row?.type==='weaponSkin')return setScreen('loadout',row);
    if(row?.type==='vehicleSkin'){
      setScreen('lobby');
      return vehicleLayer(hub=>hub.workshop(setScreen,row.key));
    }
    setScreen('lobby');
    if(row?.type==='avatar')return window.openProfileDrawer?.('overview');
    if(row?.type==='outfit'||row?.type==='part')fitOutfit(row,keep);
    else document.getElementById('btn-open-shop').focus();
  },shopSelection);
  if(scr==='loadout')openArmory((dest,sku)=>dest==='garage'?vehicleLayer(hub=>hub.workshop(setScreen)):setScreen(dest,sku),shopSelection);
}

export function syncInGameUI() {
  if (!state.player) return;
  backBtnEl.style.display=state.matchState==='ended'?'none':'block';
  const covered=boardOpen(state)||state.showTacticalMap;
  const showRespawnUI = state.currentModeId!=='arms_race' && !covered && !state.isPaused && state.matchState !== 'ended' && (state.matchState === 'countdown' || !state.player.alive);
  respawnBarEl.classList.toggle('active', showRespawnUI);
  canvas.classList.toggle('in-game', !state.isPaused && !showRespawnUI && state.matchState !== 'ended');

  const showDR = !covered && !state.isPaused && ['playing','round_end'].includes(state.matchState) && !state.player.alive && !!state.deathReport;
  deathReportEl.classList.toggle('active', showDR);
  deathReportEl.classList.toggle('collapsed', state.deathReportCollapsed);

  if (showDR && state.deathReport !== lastRenderedDR) {
    lastRenderedDR = state.deathReport;
    const dr = state.deathReport;
    drBodyEl.innerHTML = `
      <div class="dr-killer">被 ${esc(dr.killerName)} 淘汰</div>
      <div class="dr-weapon">武器：${esc(dr.weaponName)}${dr.isHeadshot ? ' (🎯爆头)' : ''}</div>
      <div class="dr-stats">
        致命伤害：-${dr.damage} &nbsp;|&nbsp; 距离：${dr.dist}m<br>
        对方剩余：HP ${dr.killerHp} / AP ${dr.killerAp}
      </div>
      ${dr.killerTeam !== 'neutral' ? '<div class="dr-revenge">🔥 已标记宿敌：下次击杀触发复仇</div>' : ''}
    `;
  }
}

function avatarMark(a){
  if(!a.path)return a.name.slice(0,2);
  return `<svg role="img" aria-label="${a.name}" width="82%" height="82%" viewBox="0 0 32 36" fill="none" stroke="${a.color}" stroke-width="2" stroke-linejoin="round"><path d="M16 2l14 5v15l-14 12L2 22V7z"/><path d="${a.path}"/></svg>`;
}
let activityTab='tasks',missionPage=0,missionBusy=false,shownDay;
function renderLobby() {

  if(state.currentScreen==='lobby') refreshCloset();
  if(isGuestSession())recoverGuestMissions();
  const prof = getProfile();
  const nextXp = getXpForNextLevel(prof.level);
  const xpPct = nextXp?Math.min(100, (prof.xp / nextXp) * 100):100;
  const acc = getCurrentAccount();
  const matchStats = getModeStats('match');
  const badgeEl = document.getElementById('lobby-profile-badge');
  if (badgeEl) {
    const activeAvatarId = acc?.avatarId || prof.avatarId || 'vanguard';
    const activeAvatarUrl = TOY ? '' : acc ? (acc.avatarUrl || '') : (prof.avatarUrl || '');
    const curAvatar = AVATARS_DB.find(a => a.id === activeAvatarId) || AVATARS_DB[0];
    badgeEl.innerHTML = `
      <span class="avatar-box"></span>
      <span class="pilot-data">
        <span class="pilot-name"><strong></strong>${titleBadge(prof)}</span>
        <span class="rank-line"><em>${rankLabel(prof.level)}</em> <i><b style="width:${xpPct}%"></b></i> ${nextXp?prof.xp+' / '+nextXp+' XP':'已满阶'}</span>
      </span>
      <span class="lobby-stats">匹配 KDA <b>${matchStats.kda}</b><br>胜率 <b>${matchStats.winRate}</b></span>
      <span class="balance"><i>Ｃ</i> ${prof.credits}</span>`;
    badgeEl.querySelector('strong').textContent=acc ? acc.nickname : (getSavedNickname()||'游客试玩')+' · 本地';
    badgeEl.title=acc ? acc.nickname+' ('+acc.username+')' : '个人档案 · 游客进度仅保存在本机';
    const avatar=badgeEl.querySelector('.avatar-box');
    avatar.style.color=curAvatar.color;
    avatar.innerHTML=avatarMark(curAvatar);
    if(activeAvatarUrl){
      const img=new Image();
      img.alt='';
      img.onerror=()=>{avatar.innerHTML=avatarMark(curAvatar);};
      img.src=activeAvatarUrl;
      avatar.replaceChildren(img);
    }
    badgeEl.onclick=()=>window.openProfileDrawer?.('overview');
  }
  renderDailyTasks(prof);
}

export function renderDailyTasks(prof,redraw=renderLobby) {
  const mList=document.getElementById('lobby-missions-list');
  bindTaskCenter(prof,act,missionBusy);
  const tasks=prof.missions,day=prof.missionDay?.key;
  if(shownDay!==day){missionPage=0;shownDay=day}
  for(const kind of ['tasks','daily','weekly']){
    const tab=document.getElementById('activity-'+kind);
    tab.disabled=missionBusy;
    tab.className=kind===activityTab?'selected':'';
    tab.onclick=()=>{activityTab=kind;redraw()};
    if(kind==='tasks')continue;
    const view=activityView(prof,kind);
    tab.textContent=(kind==='daily'?'日活跃 ':'周活跃 ')+view.points+'/'+view.goal+
      (view.rows.some(r=>r.earned&&!r.paid)?' ◆':'');
    tab.title=kind==='daily'?'完成任务自动计分，每日 05:00 刷新':'累计每天实际获得的活跃度，周一 05:00 刷新';
  }
  const pages=Math.max(1,Math.ceil(tasks.length/3));
  missionPage=Math.min(missionPage,pages-1);
  const ready=tasks.filter(m=>!m.claimed&&m.progress>=m.target);
  const left=remaining(prof);
  const daily=activityView(prof,'daily');
  document.getElementById('mission-count').textContent=tasks.filter(m=>m.progress>=m.target).length+' / '+tasks.length;
  const all=document.getElementById('daily-all'),page=document.getElementById('daily-page');
  page.textContent=(missionPage+1)+' / '+pages+'　下一页 ›';
  page.disabled=pages===1||missionBusy;
  page.onclick=()=>{missionPage=(missionPage+1)%pages;redraw()};
  document.getElementById('daily-left').textContent='免费替换 '+left+' 次';
  all.textContent='一键领取'+(ready.length?' ('+ready.length+')':'');
  all.disabled=!ready.length||missionBusy;
  all.onclick=()=>act({claimAll:true});
  async function act(action){
    if(missionBusy)return;
    missionBusy=true;
    all.disabled=page.disabled=true;
    const previous=prof.level,credits=prof.credits;
    const center=document.getElementById('task-center');
    const fromCenter=center.open;
    const seen=new Set(prof.rewardBook?.recent?.map(r=>r.id));
    let ok=false;
    try{
      if(isGuestSession()){
        recoverGuestMissions();
        if(action.rerollId)ok=replaceGuestMission(action.rerollId);
        if(action.claimAll)ok=ready.map(m=>claimMission(m.id)).some(Boolean);
        if(action.claimId?.startsWith('mission:'))ok=claimMission(action.claimId.slice(8));
        const scope=action.claimActivity||action.claimId?.split(':')[0];
        for(const kind of scope==='all'?['daily','weekly']:[scope]){
          if(kind==='daily'||kind==='weekly')ok=claimGuestActivity(kind,action.claimId)||ok;
        }
      }else ok=await syncAccountProfileToCloud({immediate:true,...action});
    }finally{
      missionBusy=false;
      if(state.currentScreen==='lobby'){
        redraw();
        if(fromCenter&&center.open){
          const receipts=(prof.rewardBook?.recent||[]).filter(r=>!seen.has(r.id)&&r.method==='manual');
          const xp=receipts.reduce((sum,r)=>sum+r.xp,0);
          document.getElementById('tc-status').textContent=!ok?'操作未确认，请检查时间同步与网络后重试':
            action.rerollId?'任务已替换':!receipts.length?'进度已同步，请查看领取状态':'领取成功　+'+Math.max(0,prof.credits-credits)+' 金币　+'+xp+' XP'+
            (prof.level>previous?'　已升至 '+rankLabel(prof.level):'');
        }else if(ok&&prof.level>previous&&!center.open)window.openProfileDrawer?.('ranks');
      }
    }
  }
  mList.replaceChildren();
  if(activityTab!=='tasks'){
    const {rows}=activityView(prof,activityTab);
    page.textContent='‹ 每日任务';
    page.disabled=missionBusy;
    page.onclick=()=>{activityTab='tasks';redraw()};
    document.getElementById('daily-left').textContent=activityTab==='daily'?'每日 05:00 刷新':'周一 05:00 刷新';
    const count=rows.filter(r=>r.earned&&!r.paid).length;
    all.textContent='一键领取'+(count?' ('+count+')':'');
    all.disabled=!count||missionBusy;
    all.onclick=()=>act({claimActivity:activityTab});
    if(!rows.length)mList.textContent='等待服务器同步活跃度';
    for(const row of rows){
      const item=document.createElement('div');
      item.className='activity-stage';
      item.innerHTML='<strong>'+row.at+' 点</strong><span>'+row.items.credits+' 金币　'+row.items.xp+' XP</span><button class="mission-btn"></button>';
      const btn=item.querySelector('button');
      btn.textContent=row.paid?'已领取':row.earned?'领取':'未达成';
      btn.disabled=missionBusy||row.paid||!row.earned;
      btn.onclick=()=>act({claimId:row.id});
      mList.appendChild(item);
    }
    return;
  }
  tasks.slice(missionPage*3,missionPage*3+3).forEach(m=>{
    const done=m.progress>=m.target;
    const item=document.createElement('div');
    item.className='mission-item'+(done?' done':'');
    item.innerHTML=`
      <div class="mission-info">
        <div class="mission-title"><strong></strong><span>+${m.credits} 金币　+${m.xp} XP</span></div>
        <div class="mission-desc"></div>
        <div class="reward-track"><i style="width:${Math.min(100,100*m.progress/m.target)}%"></i></div>
      </div>
      ${m.claimed?'<span class="daily-paid">已领取</span>':done?'<button class="mission-btn">领取</button>':`<div class="mission-prog">${m.progress} / ${m.target}${left&&day?'<button class="daily-change">替换</button>':''}</div>`}`;
    item.querySelector('strong').textContent=m.title;
    item.querySelector('.mission-desc').textContent=m.desc+(!done&&daily.points>=daily.goal?'　今日活跃已满':m.activity?'　+'+m.activity+' 活跃':'');
    const button=item.querySelector('button');
    if(button){
      button.disabled=missionBusy;
      button.onclick=()=>{
        if(done)return act({claimId:'mission:'+m.id});
        if(confirm('替换「'+m.title+'」将清除该项进度并使用 1 次免费机会。确定替换？'))
          return act({rerollId:m.id});
      };
    }
    mList.appendChild(item);
  });
}

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const mapName=id=>id==='random'?'随机地图':arenas[id]?.name||MAPS_DB[id]?.name.split('/')[0].trim()||id;
function mapArt(id,pool){
  const image=k=>arenas[k]?'<img alt="" src="'+battlefieldImage(k)+'">':'<img alt="" src="./assets/maps/'+encodeURIComponent(k)+'.webp">';
  return id==='random'?'<span class="map-mix">'+pool.slice(-3).map(image).join('')+'</span>':image(id);
}
const modeGlyph={
 hardpoint:'M12 2v5m0 10v5M2 12h5m10 0h5M12 4a8 8 0 1 0 .01 0M12 10a2 2 0 1 0 .01 0',
 arms_race:'M3 18l9-5 9 5M3 12l9-5 9 5M3 6l9-5 9 5',
 tdm:'M3 9l9-6 9 6v8l-9 5-9-5zM7 11l5 3 5-3M7 15l5 3 5-3',
 elimination:'M3 3l5 2 12 15m1-17-5 2L4 20M3 16l5 5m8 0 5-5',
 solo:'M4 4l6 8-6 8m16-16-6 8 6 8'
};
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

  const curMode=combined?{teamSize:5,timeLimitSec:vehicleRules.seconds}:GAME_MODES[state.currentModeId];
  const modeKey=combined?(armorOnly?'armor':'combined'):curMode.id;
  const pool=combined?queues[modeKey].modeMapPool.map(m=>m.id):getMapPool(curMode);
  const visibleMaps=playTab==='custom_room'?pool:queues[modeKey].modeMapPool.filter(m=>m.optional===true).map(m=>m.id);
  if(!visibleMaps.includes(vehicleMap))vehicleMap='random';
  if(!visibleMaps.includes(selectedMapChoice))selectedMapChoice='random';
  if(!combined&&!pool.includes(selectedMapChoice))selectedMapChoice='random';
  const selection=combined?vehicleMap:selectedMapChoice;
  const chosen=combined?arenas[selection]:MAPS_DB[selection];
  const summary=(combined?(armorOnly?'纯载具':'人载联合'):curMode.short)+' · '+goalTag(modeKey);
  const arms=modeKey==='arms_race',hot=modeKey==='hardpoint';
  const sec=curMode.timeLimitSec;
  box.innerHTML=`
    <main class="op-select">
      <h3>作战模式</h3>
      <div class="op-modes">${selectableModes.map(m=>`
        <button data-mode="${m.id}" aria-disabled="${m.teamSize<squadSize()}" aria-pressed="${curMode===m}">
          <svg viewBox="0 0 24 24"><path d="${modeGlyph[m.id]||modeGlyph.tdm}"/></svg>
          <span>${m.name}<small>${m.teamSize}v${m.teamSize}　·　${goalTag(m.id)}</small></span>
        </button>`).join('')}
        <button data-combined aria-pressed="${combined&&!armorOnly}"><svg viewBox="0 0 24 24"><path d="M2 13h20l-3 6H5zM5 13l2-5h8l2 5M15 9l8-4M8 16h8"/></svg>
        <span>人载联合<small>5v5 · ${goalTag('combined')}</small></span></button>
        <button data-armor aria-pressed="${combined&&armorOnly}"><span>纯载具<small>5v5 · ${goalTag('armor')}</small></span></button></div>
      <h3>选择战场<small>${pool.length} 张地图</small></h3>
      <div class="op-maps">${['random',...visibleMaps].map((id,i)=>`
        <button data-map="${esc(id)}" aria-pressed="${selection===id}">
          ${mapArt(id,pool)}<small>${i?String(i).padStart(2,'0'):'RND'}</small>
          <b>${esc(mapName(id))}</b>
        </button>`).join('')}</div>
    </main>
    <aside class="op-brief">
      <h3>战场简报<small>${curMode.teamSize} V ${curMode.teamSize}</small></h3>
      ${chosen?`<button id="op-expand" class="op-pan" aria-label="放大战场全景">${mapArt(selection,pool)}<span>放大 ↗</span></button>`:
        `<div class="op-pan">${mapArt('random',pool)}</div>`}
      <h2>${esc(mapName(selection))}</h2>
      <p>${chosen?esc(combined?chosen.brief:chosen.desc):'从当前模式的 '+pool.length+' 张地图中随机抽取一张。'}</p>
      <div class="op-rule"><span>${summary}</span><span>${curMode.isRoundBased?'每回合':'时限'} ${Math.floor(sec/60)}:${String(sec%60).padStart(2,'0')}</span></div>
      ${combined?fleetBrief(chosen,preference):''}
      ${hot?`<p>单方控制每 ${HARDPOINT.pointIntervalMs/1000} 秒 +1 分，双方争夺或无人时停分。每 ${HARDPOINT.rotationSec} 秒换点，提前 ${HARDPOINT.previewSec} 秒预告。常规配装与天赋，加时守住最后一点。首尾居中，中段分差较大时有机会优先刷新在落后方一侧。</p>`:''}
      ${arms?'<p>按团队击杀决胜。时间或击杀推动军备升级，存活时保留原枪，重生按最高阶段抽枪。刷新机会只保留一次。禁用天赋，地图可拾取普通 RPG。</p>':''}
      <section id="op-action"></section>
    </aside>`;
  if(chosen)document.getElementById('op-expand').onclick=()=>{
    const dialog=document.getElementById('map-view');
    dialog.querySelector('h3').textContent=chosen.name;
    dialog.querySelector('img').src=document.querySelector('#op-expand img').src;
    dialog.showModal();
  };
  function pick(key,value){
    const saved=['input-create-pwd','input-join-id'].map(id=>[id,document.getElementById(id)?.value]);
    if(key==='map'){
      if(combined)vehicleMap=value;else selectedMapChoice=value;
    }else{combined=false;state.currentModeId=value}
    renderModeSelection();
    for(const [id,v] of saved)if(v&&document.getElementById(id))document.getElementById(id).value=v;
    box.querySelector('[data-'+key+'][aria-pressed=true]')?.focus({preventScroll:true});
  }
  for(const btn of box.querySelectorAll('[data-mode]'))btn.onclick=()=>{if(allowed(GAME_MODES[btn.dataset.mode].teamSize))pick('mode',btn.dataset.mode)};
  for(const btn of box.querySelectorAll('[data-map]'))btn.onclick=()=>pick('map',btn.dataset.map);
  box.querySelector('[data-combined]').onclick=()=>{combined=true;armorOnly=false;renderModeSelection()};
  box.querySelector('[data-armor]').onclick=()=>{combined=true;armorOnly=true;renderModeSelection()};
  for(const btn of box.querySelectorAll('[data-priority]'))btn.onclick=()=>{
    preference=btn.dataset.priority;
    for(const other of box.querySelectorAll('[data-priority]'))other.setAttribute('aria-pressed',other===btn);
  };
  function deploy(options={}){
    const level=selection==='random'?pool[Math.floor(Math.random()*pool.length)]:selection;
    const formalBot=ONLINE&&playTab==='bot_practice'&&!isGuestSession()&&!options.practice;
    const online=formalBot||playTab!=='bot_practice';
    if(online&&!allowed())return;
    const opts={formalBot,wait:vehicleWaiting,difficulty:state.botDifficulty,fillBots:false,...options};
    return vehicleLayer(hub=>hub.deploy(level,preference,online,opts,setScreen));
  }
  const actionSec=document.getElementById('op-action');

  if(!ONLINE && (playTab!=='bot_practice'||arms||hot)){
    actionSec.textContent='此模式需要联机服务，当前仅开放普通步战与载具本机练习。';return;
  }
  if (playTab === 'pvp_match') {
    actionSec.innerHTML='<button class="btn-primary" id="btn-start-pvp-match">开始在线匹配　›</button>';
    document.getElementById('btn-start-pvp-match').onclick=()=>startQueue(modeKey,selection);
  } else if (playTab === 'bot_practice') {
    actionSec.innerHTML = `
      <h3>人机难度</h3>
      <div id="bot-diff-row"></div>
      <button class="btn-primary" id="btn-start-bot-match">${!ONLINE||isGuestSession()?'本机练习 · 无收益':'开始人机匹配'}　›</button>
      ${!ONLINE||isGuestSession()?'':'<button id="btn-local-bot">本机练习 · 无收益</button>'}
    `;
    if((arms||hot)&&isGuestSession()){
      actionSec.innerHTML='<p>正式人机需登录。游客可在自定义房间添加 Bot，无收益。</p><button class="btn-primary" id="arms-private">前往自定义房间</button>';
      document.getElementById('arms-private').onclick=()=>{playTab='custom_room';renderModeSelection()};
      return;
    }
    if(arms||hot)document.getElementById('btn-local-bot')?.remove();
    const diffRow = document.getElementById('bot-diff-row');
    [
      { id: 'normal', label: '普通', desc: '标准反应与枪法' },
      { id: 'veteran', label: '老兵', desc: combined?'增强预判与持续压制':'精准点射、手雷与翻滚' }
    ].forEach(d => {
      const b = document.createElement('button');
      b.className = 'diff-btn' + (state.botDifficulty === d.id ? ' active' : '');
      b.innerHTML = `<b>${d.label}</b><small>${d.desc}</small>`;
      b.onclick = () => { state.botDifficulty = d.id; renderModeSelection(); };
      diffRow.appendChild(b);
    });
    document.getElementById('btn-start-bot-match').onclick = async () => {
      if(!ONLINE||isGuestSession())return practice();
      startQueue(modeKey,selection,state.botDifficulty);
    };
    const local=document.getElementById('btn-local-bot');
    if(local)local.onclick=practice;
    function practice(){
      if(combined)return deploy({practice:true});
      state.currentMapId = resolveMapFromPool(state.currentModeId, selectedMapChoice);
      launchMatch();
    };
  } else if (playTab === 'custom_room') {
    actionSec.innerHTML = `
      <h3>房间设置</h3>
      ${hot?`<label>每队人数 <select id="hot-size">${Array.from({length:curMode.teamSize},(_,i)=>curMode.teamSize-i).map(n=>`<option value="${n}">${n} 人</option>`).join('')}</select></label>`:''}
      ${combined?'<label><input type="checkbox" id="private-fill" '+(privateFill?'checked':'')+'> 允许补充人机</label>':''}
      <div><input type="password" aria-label="房间密码" id="input-create-pwd" ${combined?'maxlength="32"':''} placeholder="房间密码（可选）"><button class="btn-primary" id="btn-create-custom">创建房间</button></div>
      <div><input id="input-join-id" aria-label="房间号" placeholder="输入已有房间号"><button id="btn-join-custom">加入房间</button></div>
    `;
    if(combined)document.getElementById('private-fill').onchange=e=>{privateFill=e.target.checked};
    document.getElementById('btn-create-custom').onclick = async () => {
      const size=hot?Number(document.getElementById('hot-size').value):curMode.teamSize;
      if(!allowed(size))return;
      const pwd = document.getElementById('input-create-pwd').value;
      if(combined)return deploy({password:pwd,create:true,fillBots:privateFill});
      try { enterWaitRoom(await createPrivateRoom(state.currentModeId, selectedMapChoice, pwd, '房主',size)); }
      catch (e) { console.error(e); alert('创建失败：' + (e.message || e)); }
    };
    document.getElementById('btn-join-custom').onclick = async () => {
      if(!allowed(curMode.teamSize))return;
      const rid = document.getElementById('input-join-id').value;
      if (!rid.trim()) return alert('请输入房号');
      if(TOY&&!/^[a-zA-Z0-9_-]{1,64}$/.test(rid.trim()))return alert('请输入正确的游戏房间号');
      if(combined)return deploy({code:rid.trim(),password:document.getElementById('input-create-pwd').value});
      try { enterWaitRoom(await joinRoomById(rid, '挑战者',document.getElementById('input-create-pwd').value)); }
      catch (e) { console.error(e); alert('加入失败：' + (e.message || e)); }
    };
  }
}

export function renderRespawnPresets() {
  const wrap = document.getElementById('respawn-presets');
  wrap.innerHTML = '';
  if(state.currentModeId==='arms_race')return;
  state.presets.forEach((rawP, idx) => {
    const p = sanitizePreset(rawP);
    const btn = document.createElement('button');
    const gad = GADGETS_DB[p.gadgetId] || GADGETS_DB.stim;
    btn.className = 'rp-btn' + (idx === state.pendingPresetIdx ? ' active' : '');
    btn.innerHTML = `<b>${hint('F'+(idx+1))}　配置 ${idx + 1}</b>${thumb(paintGun(getProfile(),weaponFor(p,0)))}<small>${WEAPONS_DB[p.primaryId].short} · ${gad.short}</small>`;
    btn.onclick = () => selectInGamePreset(idx);
    wrap.appendChild(btn);
  });
}

export function selectInGamePreset(idx) {
  if(state.currentModeId==='arms_race')return;
  state.pendingPresetIdx = idx;
  if (state.matchState === 'countdown' && state.player) {
    state.activePresetIdx = idx;
    state.player.applyLoadout(state.presets[state.activePresetIdx]);
    if(state.isOnline)currentRoom?.send('set_loadout',state.player.practiceKit);
  }
  renderRespawnPresets();
}

export function redeployArms(){
  const modeId=state.currentModeId;
  const tab=state.isPrivateRoom?'custom_room':playTab==='bot_practice'?'bot_practice':'pvp_match';
  setScreen('lobby');
  if(!allowed())return;
  combined=false;playTab=tab;state.currentModeId=modeId;
  setScreen('mode');
}

function launchMatch() {
  if(['arms_race','hardpoint'].includes(state.currentModeId))state.currentModeId='tdm';
  state.isOnline = false;
  state.isBotMatch = true;
  setPaused(false);
  initMatchState();
  setScreen('game');
  renderRespawnPresets();
}

function paintWaiting(room,st,vehicle=false){
      waitEl.dataset.private=st.isPrivate?'yes':'';
      const isHost = st.hostId === room.sessionId;
      const modeName = vehicle?(arenas[st.mapId].only?'纯载具':'联合战场'):GAME_MODES[st.modeId]?.name || st.modeId;
      const id=vehicle?st.mapId:Object.hasOwn(MAPS_DB,st.mapId)?st.mapId:'random';
      const brief=document.getElementById('wait-brief');
      const mode=vehicle?{id:'combined',targetKills:vehicleRules.score}:GAME_MODES[st.modeId]||GAME_MODES.tdm;
      if(brief.dataset.key!==mode.id+'/'+id){
        brief.dataset.key=mode.id+'/'+id;
        brief.innerHTML=`<div class="op-pan">${mapArt(id,vehicle?vehiclePool:getMapPool(mode))}</div>
          <div><small>${esc(modeName)}　 /　 ${st.teamSize}v${st.teamSize}　 ·　 ${goalTag(vehicle&&arenas[st.mapId].only?'armor':mode.id)}</small>
          <h2>${esc(mapName(id))}</h2></div><strong></strong>`;
      }
      brief.querySelector('strong').textContent=st.players.size+' / '+st.teamSize*2;
      document.getElementById('wait-title').textContent = st.isPrivate
        ? '自定义房间　'+room.roomId+(st.hasPassword?' · 已加密':''):'正在匹配';
      const subEl = document.getElementById('wait-sub');
      if (st.isPrivate) {
        subEl.textContent = vehicle&&st.fillBots?(isHost?'你是房主，开局时自动补齐人机':'等待房主开始游戏，空位将由人机补齐'):isHost ? '你是房主，双方均有成员后即可开局' : '等待房主调整阵容并开始游戏...';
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
      const pending=st.isPrivate&&st.waitingCount>0;
      if(pending)subEl.textContent='等待 '+st.waitingCount+' 人入房或恢复连接，席位释放后可继续。';
      const canStart = !pending&&(vehicle&&st.fillBots||bothTeamsPresent(st.players));
      startBtn.disabled = !canStart;
      startBtn.style.opacity = canStart ? '1' : '0.45';
      startBtn.style.cursor = canStart ? 'pointer' : 'not-allowed';
      startBtn.textContent = pending?'等待成员连接':canStart ? '▶ 开始游戏' : '双方各需至少一名玩家或人机';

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
              ? `<span style="font-size:13px;">AI</span>`
              : (!TOY && p.avatarUrl
                ? `<img src="${esc(p.avatarUrl)}" alt="" style="width:100%; height:100%; object-fit:cover; display:block;">`
                : av.path?avatarMark(av):`<span style="color:${av.color}; font-size:10px; font-weight:bold;">${av.name.slice(0, 2)}</span>`);
            const avatarBox = `<span style="width:24px; height:24px; border-radius:4px; overflow:hidden; display:inline-flex; align-items:center; justify-content:center; background:#0f172a; border:1px solid ${p.isBot ? '#475569' : av.color}; flex-shrink:0;">${avatarInner}</span>`;
            const label = `${esc(p.name)}${p.id === room.sessionId ? ' (你)' : ''}${st.isPrivate && p.id === st.hostId ? ' · 房主' : ''}`;
            row.innerHTML = `<span style="display:inline-flex; align-items:center; gap:8px;">${avatarBox}<span>${label}</span></span>`;

            if (!p.isBot) {
              const tag=document.createElement('small');
              tag.style.cssText='color:#a9bfd0;white-space:nowrap;margin-left:6px';
              tag.textContent=p.level===0?'游客':p.level?rankLabel(p.level):info.source==='missing'?'外观未同步':
                '角色外观'+(info.source==='legacy'?' · 兼容':'');
              row.appendChild(tag);
            }
            if (p.isBot && st.isPrivate && isHost) {
              const ctrl = document.createElement('div');
              ctrl.style.cssText = 'display:flex; gap:6px; align-items:center;';
              const sel = document.createElement('select');
              sel.style.cssText = 'background:#0f172a; color:#facc15; border:1px solid #475569; border-radius:3px; padding:2px 6px; font-size:11.5px;';
              sel.innerHTML = `<option value="normal" ${p.difficulty === 'normal' ? 'selected' : ''}>普通难度</option><option value="veteran" ${p.difficulty === 'veteran' ? 'selected' : ''}>老兵难度</option>`;
              sel.onchange = () => vehicle?room.send('bot',{action:'level',id:p.id,difficulty:sel.value}):sendSetBotDiff(p.id, sel.value);
              const del = document.createElement('button');
              del.textContent = '✕';
              del.style.cssText = 'background:#ef4444; color:#fff; border:none; border-radius:3px; padding:2px 7px; cursor:pointer; font-size:11px;';
              del.onclick = () => vehicle?room.send('bot',{action:'remove',id:p.id}):sendRemoveBot(p.id);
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
              addBtn.onclick = () => vehicle?room.send('bot',{action:'add',team}):sendAddBot(team, 'normal');
              row.appendChild(addBtn);
            }
          }
          el.appendChild(row);
        }
      };

      renderTeamSlots('blue', 'wait-blue-list');
      renderTeamSlots('red', 'wait-red-list');
}

export function vehicleWaiting(root,room,leave){
  const buttons=[...waitEl.querySelectorAll('button[id]')];
  const previous=buttons.map(b=>b.onclick);
  if(!room.plan)setScreen('wait');
  const bind=(key,fn)=>document.getElementById('btn-wait-'+key).onclick=fn;
  bind('leave',()=>exitWaiting(leave));
  bind('switch',()=>room.send('switch'));
  bind('start',()=>room.send('start'));
  bind('pwd',()=>{
    const password=prompt('输入新密码，留空取消密码限制');
    if(password!==null)room.send('password',password.slice(0,32));
  });
  async function copy(value){
    try{await navigator.clipboard.writeText(value);alert('已复制 '+value)}
    catch{prompt('请手动复制',value)}
  }
  bind('copy-id',()=>copy(room.roomId));
  if(!TOY)bind('copy',()=>copy(location.origin+location.pathname+'?vehicleRoom='+encodeURIComponent(room.roomId)));
  bind('invite',()=>inviteFriends());
  let last='',active=true;
  return {
    update(l,portraits){
      const key=JSON.stringify(l)+portraits.size;
      if(!active||key===last)return;
      last=key;waitEl.classList.add("active");
      const players=new Map(l.players.map((p,i)=>[p.id??i,{...p,avatarUrl:portraits.get(p.id),appearance:JSON.stringify(p.look)}]));
      paintWaiting(room,{players,teamSize:5,modeId:'combined',mapId:l.arena,isPrivate:l.custom,
        hostId:l.host,waitingCount:l.waitingCount,hasPassword:l.locked,fillBots:l.fill,waitCountdown:players.size>=2?l.seconds:0,damageFeed:2},true);
    },
    dispose(){
      if(!active)return;
      active=false;closeFriends();document.getElementById('squad-confirm').close('cancel');
      buttons.forEach((b,i)=>b.onclick=previous[i]);
      waitEl.classList.remove('active','success');
    }
  };
}

export function initUI() {
  initChat();
  async function visit(invite){
    combined=invite.vehicle;playTab='custom_room';
    closeFriends();
    try{
      if(combined)return await vehicleLayer(hub=>hub.deploy(invite.map||'bridge',preference,true,{code:invite.id,visit:invite.visit,wait:vehicleWaiting},setScreen));
      enterWaitRoom(await joinRoomById(invite.id,'挑战者','',invite.visit));
    }catch{alert('邀请已失效、房间已满或已开局')}
  }
  function onlineLobby(){
  if(TOY){
    document.documentElement.classList.add('toy-online');
    document.getElementById('btn-open-modes').dataset.play='pvp_match';
  }
  const exitSquad=initFriends(visit,avatarMark);
  initQueue(setScreen,async plan=>{
    playTab=plan.waiting?'custom_room':plan.bot?'bot_practice':'pvp_match';
    combined=vehicles(plan.mode);armorOnly=plan.mode==='armor';
    if(!combined)state.currentModeId=plan.mode;
    setScreen('wait');
    if(!plan.rejoin){
    waitEl.classList.add('success');
    const until=performance.now()+plan.left;
    const st={mapId:plan.map,modeId:plan.mode,teamSize:queues[plan.mode].teamSize,damageFeed:2,
     players:new Map(plan.players.map(p=>[p.id,p]))};
    paintWaiting({sessionId:plan.sid},st,combined);
    document.getElementById('wait-title').textContent='匹配成功';
    const tick=()=>{
      if(!waitEl.classList.contains('success'))return;
      const left=Math.max(0,Math.ceil((until-performance.now())/1000));
      document.getElementById('wait-sub').textContent='即将开始游戏，倒计时'+left+'秒';
      if(left)setTimeout(tick,150);
    };
    tick();
    }
    if(combined)return vehicleLayer(hub=>hub.deploy(plan.map,preference,true,{plan,wait:vehicleWaiting},setScreen));
    enterWaitRoom(await joinLocked(plan));
  },visit,exitSquad,q=>{
    const mode=GAME_MODES[q.mode]?.short||(q.mode==='armor'?'纯载具':'人载联合');
    return (q.bot?'人机 · ':'')+mode+' · '+mapName(q.map||'random');
  });
  }
  if(TOY)window.addEventListener('toy-online',()=>{if(ONLINE)onlineLobby()},{once:true});
  else onlineLobby();
  document.getElementById('btn-course').onclick=()=>setScreen('training');
  initCloset();
  document.getElementById('btn-open-shop').onclick=()=>setScreen('shop');
  window.addEventListener('ma:shop',event=>{if(state.currentScreen==='lobby')setScreen('shop',event.detail)});
  window.addEventListener('keydown',e=>{
    if(editorVisible())return;
    if(state.currentScreen!=='lobby'||e.repeat||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||
       lobbyEl.classList.contains('fitting')||document.querySelector('.modal-backdrop.active')||
       e.target.closest?.('input,textarea,select,[contenteditable]'))return;
    if(document.querySelector('dialog[open]'))return;
    if(!RELEASE&&e.code==='KeyM'&&EDITOR_CONFIG.enabled){
      e.preventDefault();
      openMapEditor(id=>{state.currentMapId=id;launchMatch()});
      return;
    }
    if(/^[1-5]$/.test(e.key)&&selectLobbySlot(state,Number(e.key)-1))renderLobby();
  });
  lobbyEl.querySelectorAll('[data-play]').forEach(btn=>{
    btn.onclick=()=>{if(!allowed())return;combined=false;playTab=btn.dataset.play;setScreen('mode');};
  });
  document.getElementById('btn-mode-back').onclick = () => setScreen('lobby');
  document.getElementById('btn-open-loadout').onclick = () => {
    state.editingPresetIdx=state.activePresetIdx;
    setScreen('loadout');
  };

  backBtnEl.onclick = () => togglePause();
  document.getElementById('btn-pause-resume').onclick = () => setPaused(false);
  document.getElementById('btn-pause-restart').onclick = () => launchMatch();
  document.getElementById('btn-pause-lobby').onclick = async () => {if(await requestExit(currentRoom))setScreen('lobby')};

  const soundBtn = document.getElementById('btn-pause-sound');
  initAudioControls(soundBtn);
  window.addEventListener('bindings-changed',()=>{if(state.currentScreen==='game')renderRespawnPresets()});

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

  if(!RELEASE)loadSavedCustomMaps();
  document.querySelectorAll('#play-nav-tabs .preset-tab').forEach(btn => {
    btn.onclick = () => { playTab = btn.dataset.tab; renderModeSelection(); };
  });

  window.enterWaitRoom = enterWaitRoom;
  function enterWaitRoom(room) {
    if (currentRoom !== room) return;
    setScreen('wait');
    let started = false;
    const incompatible=()=>{
      if(currentRoom!==room)return;
      setScreen('lobby');alert('联机服务版本不一致，请检查 /health 并刷新游戏。');
    };
    const start = () => {
      if(room.state?.players?.has(room.sessionId)&&room.state.protocol!==PROTOCOL)return incompatible();
      if (started || currentRoom !== room || state.currentScreen !== 'wait' || !room.state.players?.has(room.sessionId)) return;
      started = true;
      initOnlineMatchState(room);
      setScreen('game');
      renderRespawnPresets();
    };
    const renderWait = (st) => {
      if (currentRoom !== room || !st.players?.has(room.sessionId)) return;
      if(st.protocol!==PROTOCOL)return incompatible();
      if (st.matchState === 'countdown' || st.matchState === 'playing'||st.matchState==='round_end') return start();
      if (state.currentScreen !== 'wait') return;
      if(!room.plan||room.plan.waiting)paintWaiting(room,st);
    };

    room.onStateChange(renderWait);
    room.onMessage('match_start', data=>{room.receiptId=data?.matchId;start()});
    if (room.state?.players?.has(room.sessionId)) renderWait(room.state);

    const copyIdBtn = document.getElementById('btn-wait-copy-id');
    if (copyIdBtn) {
      copyIdBtn.onclick = () => {
        navigator.clipboard?.writeText(room.roomId).catch(() => {});
        alert(`已复制房间号：${room.roomId}`);
      };
    }

    if(!TOY)document.getElementById('btn-wait-copy').onclick = () => {
      const link = getRoomInviteLink(room.roomId);
      navigator.clipboard?.writeText(link).catch(() => {});
      alert(`已复制房间链接：\n${link}`);
    };
    document.getElementById('btn-wait-invite').onclick = () => inviteFriends();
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
    if(e.detail.code===4021)return followedOut();
    if(e.detail.room?.accountBound&&e.detail.room.state?.isPrivate&&e.detail.room.state.matchState==='waiting')return;
    alert(e.detail.code===4015?'队伍集合超时或队员已退出，请重新准备。':e.detail.code === NETWORK_CLOSE_CODE.duplicateUid ? '此账号已在另一连接加入房间，请重新匹配。' : e.detail.room?.accountBound?'连接已断开。如仍有保留席位，可在大厅返回对局。':'连接已断开，游客仅支持原页面自动恢复。');
  });

  document.getElementById('btn-wait-start').onclick = () => sendStartPrivate();
  document.getElementById('btn-wait-switch').onclick = () => sendSwitchTeam();
  document.getElementById('btn-wait-leave').onclick = () => exitWaiting(async grouped=>{ await leaveRoom(); setScreen(grouped?'lobby':'mode'); });

  if(!TOY){
  const urlRoomId = new URLSearchParams(window.location.search).get('room');
  const vehicleId=new URLSearchParams(window.location.search).get('vehicleRoom');
  if(vehicleId){
    combined=true;playTab='custom_room';setScreen('mode');
    document.getElementById('input-join-id').value=vehicleId;
    document.getElementById('input-create-pwd').focus();
  }else if (urlRoomId) {
    joinRoomById(urlRoomId, '链接玩家')
      .then(r => enterWaitRoom(r))
      .catch(e => alert('通过链接加入房间失败：' + (e.message || e)));
  }

  }
  // ==================== 账户弹窗 & 个人档案抽屉 ====================
  let drawerTab = 'overview',honorFilter='全部',titleBusy=false;
  const drawerEl = document.getElementById('profile-drawer');
  let statsSubTab = 'match',careerType;

  let visitor=null,request=0;
  window.addEventListener('ma:player',async({detail:id})=>{
    const owner=getCurrentAccount()?.uid;
    if(!owner||id===owner||state.currentScreen!=='lobby')return;
    const seq=++request;
    try{
      const res=await fetch(API_BASE+'/api/players/'+encodeURIComponent(id),{
        headers:{Authorization:'Bearer '+roomToken()},cache:'no-store',signal:AbortSignal.timeout(6500)});
      const data=await res.json();
      if(seq!==request||owner!==getCurrentAccount()?.uid||state.currentScreen!=='lobby'||document.querySelector('dialog[open]'))return;
      if(!res.ok||data.player?.uid!==id)throw Error(data.error||'档案不可用');
      visitor=data.player;drawerTab='overview';statsSubTab='match';
      renderDrawer();drawerEl.classList.add('active');
      document.getElementById('btn-drawer-close').focus();
    }catch(e){if(seq===request&&state.currentScreen==='lobby')alert(e.message)}
  });
  const renderDrawer = () => {
    drawerEl.classList.toggle('visiting',!!visitor);
    if(visitor){
      const p=visitor,content=document.getElementById('drawer-tab-content');
      const av=AVATARS_DB.find(a=>a.id===p.avatarId)||AVATARS_DB[0];
      document.getElementById('file-id').innerHTML=`
        <div class="file-pic" style="--ink:${av.color}">${avatarMark(av)}</div>
        <h2>${esc(p.nickname)}</h2><small>UID　${esc(p.uid)}</small>
        <strong class="relation">${p.friend?'已是好友':'非好友'}</strong>
        <div class="file-level">${rankLabel(p.level)}</div>`;
      drawerEl.querySelectorAll('.mid-tab').forEach(b=>b.classList.toggle('active',b.dataset.dtab===drawerTab));
      const cells=items=>'<div class="file-stats">'+items.map(([k,v])=>`<div><small>${k}</small><b>${esc(v)}</b></div>`).join('')+'</div>';
      content.scrollTop=0;
      if(drawerTab==='stats'){
        content.innerHTML=['match','bot'].map(key=>{
          const b=p[key];
          return '<h3>'+(key==='match'?'在线匹配':'人机匹配')+'</h3>'+cells([['场次',b.matches],['胜 / 负 / 平',[b.wins,b.losses,b.draws].join(' / ')],['击杀',b.kills],['阵亡',b.deaths],['助攻',b.assists],['爆头',b.headshots]]);
        }).join('');
      }else content.innerHTML='<h3>战绩总览</h3>'+cells([['总场次',p.totalMatches],['胜场',p.totalWins],['胜率',p.totalMatches?(100*p.totalWins/p.totalMatches).toFixed(1)+'%':'—'],['击杀',p.totalKills],['阵亡',p.totalDeaths],['助攻',p.totalAssists]]);
      return;
    }
    const acc = getCurrentAccount();
    const prof = getProfile();
    const name=acc?.nickname||getSavedNickname()||'游客';
    const activeAvatarId=acc?.avatarId||prof.avatarId||'vanguard';
    const activeAvatarUrl=TOY?'':acc?(acc.avatarUrl||''):(prof.avatarUrl||'');
    const avatar=AVATARS_DB.find(a=>a.id===activeAvatarId)||AVATARS_DB[0];
    const next=getXpForNextLevel(prof.level);
    const file=document.getElementById('file-id');
    file.innerHTML=`
      <div class="file-pic" style="--ink:${avatar.color}">${avatarMark(avatar)}</div>
      <h2 id="drawer-account-title">${esc(name)}</h2>
      ${titleBadge(prof)}
      <small id="drawer-account-sub">${acc?'UID　'+esc(acc.uid):'游客 · 进度保存在本机'}</small>
      <div class="file-level"><b>${rankLabel(prof.level)}</b><small>${next?prof.xp+' / '+next+' XP':'已满阶'}</small></div>
      <progress value="${next?prof.xp:1}" max="${next||1}"></progress>
      <div class="file-totals">${[['总场次',prof.totalMatches],['胜场',prof.totalWins],['总击杀',prof.totalKills]].map(([label,n])=>`<span>${label}<b>${Number(n)||0}</b></span>`).join('')}</div>
      <div class="file-gun">${thumb(paintGun(getProfile(),weaponFor(sanitizePreset(state.presets[state.activePresetIdx]),0)))}<small>当前配置　0${state.activePresetIdx+1}</small></div>`;
    if(activeAvatarUrl){
      const pic=file.querySelector('.file-pic');
      const img=new Image();
      img.alt='当前头像';
      img.onload=()=>{if(pic.isConnected)pic.replaceChildren(img)};
      img.src=activeAvatarUrl;
    }
    if(!TOY)document.getElementById('btn-drawer-auth-action').textContent = acc ? '退出登录' : '登录 / 注册';
    document.querySelectorAll('#profile-drawer .mid-tab').forEach(b => b.classList.toggle('active', b.dataset.dtab === drawerTab));

    const content = document.getElementById('drawer-tab-content');
    content.scrollTop=0;
    if (drawerTab === 'overview') {
      const boundBili = acc?.externalProviders?.bilibili?.openId;
      content.innerHTML=`
        ${TOY?'':renameEnabled?`<h3>显示昵称</h3>
        <div class="file-line">
          <input aria-label="显示昵称" maxlength="12" id="drawer-nick-input" placeholder="输入昵称，最多 12 字">
          <button id="btn-drawer-save-nick">保存昵称</button>
        </div>`:''}
        <h3>战术头像<small>选择后立即生效</small></h3>
        <div class="file-icons">${AVATARS_DB.map((a,i)=>`
          <button class="avatar-opt" aria-pressed="${activeAvatarId===a.id&&!activeAvatarUrl}" style="--ink:${a.color}" ${canUseAvatar(a.id,prof.level,prof.rewardBook)?'':'disabled'} data-aid="${a.id}">
            <svg viewBox="0 0 32 36"><path d="M16 2l14 5v15l-14 12L2 22V7z"/>
            <path d="${['M8 21l8-9 8 9m-16 5 8-9 8 9','M16 8v18M7 17h18M16 11a6 6 0 1 0 .01 0','M9 23V12l7-3 7 3v11l-4-3-3 3-3-3zM12 15l2 1m4 0 2-1','M8 12v11h16V12l-5 3-3-4-3 4z','M13 10h6v5h5v5h-5v5h-6v-5H8v-5h5z','M10 10l12 4-12 6 12 4'][i]||a.path}"/></svg>
            <span>${a.name}<small>${a.tag||(rankLabel(unlockLevel('avatar',a.id))+(canUseAvatar(a.id,prof.level,prof.rewardBook)?' 已解锁':' 解锁'))}</small></span>
          </button>`).join('')}</div>
        ${TOY?'':`<h3>自定义头像<small>自动裁剪为 160 × 160</small></h3>
        <div class="file-line"><label class="file-upload">从设备上传<input id="drawer-avatar-file" type="file" accept="image/png,image/jpeg,image/webp"></label>
          <button id="btn-drawer-clear-avatar">恢复内置头像</button></div>
        <div class="file-line"><input aria-label="头像链接" id="drawer-avatar-url" type="url" placeholder="https:// 头像链接"><button id="btn-drawer-save-avatar">应用链接</button></div>
        <div class="file-binding">登录账号　${esc(acc?.username||'未登录')}<span>B 站账号　${boundBili?'已绑定':'未绑定'}</span></div>`}`;
      if(!TOY){
      if(renameEnabled)document.getElementById('drawer-nick-input').value=acc?.nickname||getSavedNickname()||'';
      if(/^https:/i.test(activeAvatarUrl))document.getElementById('drawer-avatar-url').value=activeAvatarUrl;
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

      }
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

      if(!TOY){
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
      if(renameEnabled)document.getElementById('btn-drawer-save-nick').onclick = async () => {
        const val = document.getElementById('drawer-nick-input').value;
        const r = await updateNicknameClient(val);
        if (!r?.ok) alert(r?.error || '保存失败');
        else {
          renderLobby();
          renderDrawer();
        }
      };
      }
    } else if(drawerTab==='achievements'){
      content.innerHTML=catalog(prof,honorFilter);
      content.querySelectorAll('[data-honor-filter]').forEach(btn=>{
        btn.onclick=()=>{honorFilter=btn.dataset.honorFilter;renderDrawer()};
      });
      content.querySelectorAll('[data-honor]').forEach(btn=>{
        btn.disabled=titleBusy;
        btn.onclick=async()=>{
          if(titleBusy)return;
          const id=btn.dataset.honor,scroll=content.scrollTop;
          titleBusy=true;
          content.querySelectorAll('[data-honor]').forEach(b=>b.disabled=true);
          try{
            if(isGuestSession()){
              if(wearTitle(prof,id))saveProfile();
            }else if(!await syncAccountProfileToCloud({immediate:true,equipTitle:id})){
              alert('称号保存未确认，请检查网络或重新登录核对。');
            }
          }finally{
            titleBusy=false;
            if(state.currentScreen==='lobby')renderLobby();
            if(drawerTab==='achievements'&&drawerEl.classList.contains('active')){
              renderDrawer();content.scrollTop=scroll;
            }
          }
        };
      });
    } else if (drawerTab === 'ranks') {
      content.innerHTML=rankPanel(prof);
    } else if (drawerTab === 'stats') {
      const stats=getModeStats(statsSubTab);
      content.innerHTML=`<div class="file-line">${[['match','在线匹配'],['bot','人机练习']].map(([k,label])=>
        `<button data-stab="${k}" aria-pressed="${statsSubTab===k}">${label}</button>`).join('')}</div>
        <div class="file-stats">${[
          ['总场次',stats.matches],['胜率',stats.winRate],['KDA',stats.kda],['胜 / 负 / 平',[stats.wins,stats.losses,stats.draws].join(' / ')],
          ['击杀',stats.kills],['阵亡',stats.deaths],['助攻',stats.assists],['爆头',stats.headshots]
        ].map(([k,v])=>`<div><small>${k}</small><b>${esc(v)}</b></div>`).join('')}</div>
        <h3>胜负分布</h3><div class="file-bar">${[stats.wins,stats.losses,stats.draws].map(n=>`<i style="width:${100*n/(stats.matches||1)}%"></i>`).join('')}</div>
        <div class="file-key"><span>胜利　${stats.wins}</span><span>失败　${stats.losses}</span><span>平局　${stats.draws}</span></div>
        <p>自定义、脱战和断线仅保留单局详情，不计入正式统计与奖励。</p>`;
      content.querySelectorAll('[data-stab]').forEach(btn => {
        btn.onclick = () => {
          statsSubTab = btn.dataset.stab;
          renderDrawer();
        };
      });  
    } else if (drawerTab === 'vehicles') {
      content.innerHTML=careerPanel(prof,statsSubTab,careerType);
      content.querySelectorAll('[data-stab]').forEach(b=>b.onclick=()=>{
        statsSubTab=b.dataset.stab;careerType=undefined;renderDrawer();
      });
      content.querySelectorAll('[data-model]').forEach(b=>b.onclick=()=>{
        careerType=b.dataset.model;renderDrawer();
      });
    } else if (drawerTab === 'loadouts') {
      content.innerHTML=state.presets.map((pr,i)=>{
        const sp=sanitizePreset(pr);
        return `<div class="file-kit ${i===state.activePresetIdx?'current':''}"><b>0${i+1}</b>
          ${thumb(paintGun(getProfile(),weaponFor(sp,0)))}<span>${[sp.primaryId,sp.primary2Id,sp.secondaryId,sp.meleeId].map(id=>WEAPONS_DB[id]?.name||'空').join('　/　')}
          <small>${ARMORS_DB[sp.armorId]?.name||'-'}　·　${GADGETS_DB[sp.gadgetId]?.name||'-'}</small></span></div>`;
      }).join('');
    } else {
      const list = prof.matchHistory || [];
      if (!list.length) {
        content.innerHTML = `<div class="file-empty">暂无比赛记录<small>完成对局后可在这里查看比分与奖励</small></div>`;
      } else {
        content.innerHTML = `<table class="history-table"><thead><tr><th>时间</th><th>模式</th><th>结果</th><th>K/D/A</th><th>比分</th><th>奖励</th></tr></thead><tbody>${
          list.map(m => {
            const cls = eligibility(m).exit?'res-draw':m.result === 'win' ? 'res-win' : (m.result === 'loss' ? 'res-loss' : 'res-draw');
            const label=resultLabel(m);
            const t = new Date(m.playedAt).toLocaleString();
            return `<tr><td>${t}</td><td>${eligibility(m).custom?'自定义':m.queueType==='bot'?'人机':m.queueType==='match'?'匹配':'历史'} · ${esc(GAME_MODES[m.mode]?.short||m.mode)}${vehicleDetails(m)}${m.mode==='hardpoint'&&m.hot?'<br><small>'+esc(
              [m.hot.reason,'用时 '+Math.floor(m.hot.elapsedMs/1000)+'s','加时 '+Math.floor(m.hot.overtimeMs/1000)+'s',
               '控制 '+Math.floor(m.hot.controlMs/1000)+'s','争夺 '+Math.floor(m.hot.contestMs/1000)+'s',
               '夺取 '+m.hot.captures,'进攻/防守击杀 '+m.hot.attackKills+'/'+m.hot.defenseKills,
               '贡献 '+m.hot.points,'目标 +'+m.hot.xp+' XP',m.hot.best?'最佳目标表现':'',m.hot.clutch?'加时关键表现':''].filter(Boolean).join(' · '))+'</small>':''}${gunLines(m,WEAPONS_DB).map(x=>'<br><small>'+esc(x)+'</small>').join('')}</td><td class="${cls}">${label}</td><td>${m.kills}/${m.deaths}/${m.assists}${Number.isInteger(m.humanKills)?'<br><small>真人 '+Number(m.humanKills)+' · Bot '+Number(m.botKills)+'</small>':''}</td><td>${m.scoreBlue}:${m.scoreRed}</td><td>+${m.xpGained}XP / +${m.creditsGained}</td></tr>`;
          }).join('')
        }</tbody></table>`;
      }
    }
  };

  drawerEl.addEventListener('click',e=>{if(e.target===drawerEl)drawerEl.classList.remove('active')});
  window.addEventListener('keydown',e=>{
    if(!drawerEl.classList.contains('active'))return;
    if(e.key==='Tab'){
      const items=[...drawerEl.querySelectorAll('button,input')].filter(el=>!el.disabled&&el.getClientRects().length);
      const start=items[0],end=items.at(-1);
      if(!drawerEl.contains(document.activeElement)||document.activeElement===(e.shiftKey?start:end)){
        e.preventDefault();
        (e.shiftKey?end:start).focus();
      }
    }
    if(e.key==='Escape'){
      e.stopImmediatePropagation();
      drawerEl.classList.remove('active');
      document.getElementById('lobby-profile-badge').focus();
    }
  },true);
  window.openProfileDrawer = (tab = 'overview') => {
    request++;visitor=null;drawerTab = tab;
    drawerEl?.classList.add('active');
    renderDrawer();
    drawerEl.querySelector('.mid-tab.active')?.focus({preventScroll:true});
  };
  document.getElementById('btn-drawer-close')?.addEventListener('click', () => drawerEl?.classList.remove('active'));
  document.querySelectorAll('#profile-drawer .mid-tab').forEach(b => {
    b.onclick = () => { drawerTab = b.dataset.dtab; renderDrawer(); };
  });
  if(!TOY){
  document.getElementById('btn-drawer-auth-action')?.addEventListener('click', () => {
    drawerEl?.classList.remove('active');
    if(visitor||TOY)return;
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

  }
  window.reportMatchSettlement = async () => {
    if(isGuestSession())recoverGuestMissions();
  };

  window.addEventListener('world-time-ready',()=>{
    if(isGuestSession()&&recoverGuestMissions()&&state.currentScreen==='lobby')renderLobby();
  });
  window.addEventListener('world-period-change',()=>{
    if(!isGuestSession())void syncAccountProfileToCloud({immediate:true});
    else if(recoverGuestMissions()&&state.currentScreen==='lobby')renderLobby();
  });
  window.addEventListener('ma:rewards-synced',()=>{
    if(state.currentScreen==='lobby')renderLobby();
    if(['ranks','achievements'].includes(drawerTab)&&document.getElementById('profile-drawer')?.classList.contains('active'))renderDrawer();
  });
  window.addEventListener('ma:profile-synced', () => {
    renderLobby();
    const drawer = document.getElementById('profile-drawer');
    if (drawer && drawer.classList.contains('active')) {
      renderDrawer();
    }
  });

  renderLobby();
}