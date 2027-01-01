import {countMatches} from '../shared/matchCareer.js';
import {eligibility} from '../shared/matchEligibility.js';
import {isMelee} from '../config/melee.js';
import {migrateParts} from '../shared/items.js';
import {legalGuns} from '../shared/items.js';
import {rankNeed,normalizeRank} from '../config/rankData.js';
import {tracksGun,uncredited} from '../shared/gunCredit.js';
import {storageKey} from './profileStorage.js';
import {settlePurchase} from '../shared/purchases.js';
import {itemId,canEquip} from '../shared/items.js';
import {launchers} from '../config/antiArmor.js';
import {gunProgress,skinCatalog,skinOwned} from '../config/weaponLevels.js';
import {earned} from '../shared/forfeit.js';
import {achievementBook,advanceAchievements} from '../shared/achievements.js';
import {migrateMissions} from '../shared/missionMigration.js';
import {syncActivity,activityView} from '../shared/activity.js';
import {currentWorldTime} from './worldClock.js';
import {initialMissions,refreshDay,advanceDaily,reroll} from '../shared/dailyMissions.js';
import {grant,wasPaid} from '../shared/rewards.js';
import {rewardsBetween,canUseAvatar} from '../config/ranks.js';
import {GADGETS_DB} from '../config/perks.js';
import {throwable} from '../shared/tactical.js';
import {vehicleReport,applyVehicleRecord} from '../shared/vehicleCareer.js';
import { WEAPONS_DB, ATTACHMENT_SLOTS, getWeaponAttachments, findWeaponAttachment } from '../config/weapons.js';
import { state } from '../state.js';
import { PROGRESSION_CONFIG as RULES, DEFAULT_UNLOCKED_WEAPONS, WEAPON_RANKS, COSMETICS_DB } from '../config/progressionConfig.js';

const STORAGE_KEY = 'ma_h5_profile_v1';

// 保留原有 UI/模块导入路径。
export { DEFAULT_UNLOCKED_WEAPONS, WEAPON_RANKS, COSMETICS_DB };

// 靶场模式判断（靶场下所有武器与配件默认全解锁）
export function isPracticeMode() {
  return !!(state.isPractice || state.currentModeId === 'practice' || state.currentMapId === 'range_practice');
}

export {AVATARS_DB} from '../config/rankData.js';
function createDefaultProfile() {
  const missions=initialMissions();
  return {
    activity:null,missionDay:null,
    ...RULES.starting,
    totalKills: 0,
    totalDeaths: 0,
    totalAssists: 0,
    totalWins: 0,
    totalMatches: 0,
    unlockedWeapons: [...DEFAULT_UNLOCKED_WEAPONS],
    vehicleStats: {},
    gunSkins:{},
    weaponStats: {}, // 结构: { [weaponId]: { kills: 0, headshots: 0, wins: 0 } }
    weaponKills: {}, // 仅保留兼容旧存档，读取时自动合并
    unlockedTracers: ['default'],
    unlockedVisors: ['default'],
    equippedTracer: 'default',
    equippedVisor: 'default',
    avatarId: 'vanguard',
    avatarUrl: '',
    missions,
    matchHistory: [],
    statsByMode: {
      match: { matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, assists: 0, headshots: 0 },
      bot:   { matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, assists: 0, headshots: 0 },
      pve:   { matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, assists: 0, headshots: 0 }
    },
  };
}

function loadGuest() {
  try {
    const raw = localStorage.getItem(storageKey(STORAGE_KEY));
    if (raw) {
      const parsed = JSON.parse(raw);
      return migrateParts(normalizeRank({ ...createDefaultProfile(), ...parsed }));
    }
  } catch (e) {}
  return createDefaultProfile();
}
const profile=loadGuest();
export function restoreGuest(){
  const saved=loadGuest();
  for(const k of Object.keys(profile))delete profile[k];
  return Object.assign(profile,saved);
}

export function getProfile() {
  return profile;
}

function createEmptyBucket() {
  return { matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, assists: 0, headshots: 0 };
}

export function ensureStatsByMode(p = profile) {
  if (!p.statsByMode || typeof p.statsByMode !== 'object') {
    p.statsByMode = { match: createEmptyBucket(), bot: createEmptyBucket(), pve: createEmptyBucket() };
  }
  for (const key of ['match', 'bot', 'pve']) {
    p.statsByMode[key] = { ...createEmptyBucket(), ...(p.statsByMode[key] || {}) };
  }
  return p.statsByMode;
}

export function getModeStats(bucket = 'match') {
  const all = ensureStatsByMode(profile);
  const s = all[bucket] || createEmptyBucket();
  const matches = Math.max(0, Number(s.matches || 0));
  const wins = Math.min(matches, Math.max(0, Number(s.wins || 0)));
  const losses = Math.max(0, Number(s.losses || 0));
  const draws = Math.max(0, Number(s.draws || 0));
  const kills = Math.max(0, Number(s.kills || 0));
  const deaths = Math.max(0, Number(s.deaths || 0));
  const assists = Math.max(0, Number(s.assists || 0));
  const headshots = Math.max(0, Number(s.headshots || 0));
  const kda = ((kills + assists) / Math.max(1, deaths)).toFixed(2);
  const rated=s.rateMatches??matches;
  const winRate = rated > 0 ? `${Math.min(100, Math.round(((s.rateWins??wins) / rated) * 100))}%` : '0%';
  return { matches, wins, losses, draws, kills, deaths, assists, headshots, kda, winRate };
}

export function saveProfile() {
  try {
    localStorage.setItem(storageKey(STORAGE_KEY,state.account), JSON.stringify(profile));
  } catch (e) {}
}

export function resetProfileToDefault({ clearStorage = true } = {}) {
  const fresh = createDefaultProfile();
  for (const k of Object.keys(profile)) delete profile[k];
  Object.assign(profile, fresh);
  if (clearStorage) {
    try { localStorage.removeItem(storageKey(STORAGE_KEY,state.account)); } catch (e) {}
  } else {
    saveProfile();
  }
  return profile;
}

export function getXpForNextLevel(lvl = profile.level) {
  return rankNeed(lvl);
}

export function isWeaponUnlocked(weaponId) {
  return canEquip(profile,itemId('weapon',weaponId),{practice:isPracticeMode(),slot:'infantry'});
}

export function getWeaponKills(weaponId) {
  return getWeaponStats(weaponId).kills;
}

export function getWeaponStats(weaponId) {
  if (!profile.weaponStats || typeof profile.weaponStats !== 'object') {
    profile.weaponStats = {};
  }
  const s = profile.weaponStats[weaponId] || {};
  const legacyKills = profile.weaponKills?.[weaponId] || 0;
  const kills = Math.max(Number(s.kills || 0), legacyKills);
  const headshots = Math.min(kills, Math.max(0, Number(s.headshots || 0)));
  const wins = Math.max(0, Number(s.wins || 0));
  const matches = Math.max(wins, Number(s.matches || 0));

  const headshotRate = kills > 0 ? `${Math.round((headshots / kills) * 100)}%` : '0%';
  const winRate = matches > 0 ? `${Math.round((wins / matches) * 100)}%` : '0%';

  return { kills, headshots, headshotRate, matches, wins, winRate };
}

// 核心：按单武器等级检查配件
export function isAttachmentUnlocked(weaponId, attId, slotKey = null) {
  if (isPracticeMode() || !attId || attId === 'none') return true;

  let att = null;
  if (slotKey) {
    att = findWeaponAttachment(weaponId, slotKey, attId);
  } else {
    const pool = getWeaponAttachments(weaponId);
    for (const list of Object.values(pool)) {
      const hit = list.find(a => a.id === attId);
      if (hit) { att = hit; break; }
    }
  }
  if (!att) return false;
  if (!att.unlock) return true;

  return gunProgress(profile,weaponId).level>=att.unlock.level;
}

export function getAttachmentUnlockText(weaponId,slotKey,attId){
  if(isPracticeMode())return '靶场全解锁';
  const req=findWeaponAttachment(weaponId,slotKey,attId)?.unlock;
  return req?'枪械 Lv.'+req.level+' 解锁':'';
}

// 本机购买仅供游客使用。先保存完整副本，存储失败时不改变内存余额。
export function purchaseGuest(sku,expectedPrice,offerKey=null){
  if(state.account)return {ok:false,error:'账号购买需要服务器确认'};
  try{
    const revision=profile.purchases?.length??0;
    const clock=currentWorldTime();
    const next=settlePurchase({...profile,revision},{sku,expectedPrice,offerKey,revision,
      requestId:'guest_'+Date.now()+'_'+(profile.purchases?.length??0)},clock?.serverTime??Date.now(),clock);
    // 游客流水序号与账号 revision 分开。
    delete next.profile.revision;
    localStorage.setItem(storageKey(STORAGE_KEY),JSON.stringify(next.profile));
    Object.assign(profile,next.profile);
    return {ok:true,receipt:next.receipt};
  }catch(error){
    return {ok:false,error:error.purchaseError?error.message:'游客存档写入失败'};
  }
}
// 旧调用只返回失败，不能通过金币获得武器。
export function buyWeapon(){return false}

export function sanitizePreset(preset) {
  const safe = {
    ...preset,
    gadgetId:Object.hasOwn(GADGETS_DB,preset.gadgetId)?preset.gadgetId:"stim",
    throwableId:throwable(preset.throwableId).id,
    attachments: { ...(preset.attachments || {}) },
    attachments2: { ...(preset.attachments2 || {}) },
    sideAttachments: { ...(preset.sideAttachments || {}) },
    perks: { ...(preset.perks || {}) }
  };
  if(safe.perks.slot1==='dead_silence')safe.perks.slot1='ghost';
  const practice=isPracticeMode();
  Object.assign(safe,legalGuns(safe,profile,practice));
  if(practice)return safe;

  for (const slot of ATTACHMENT_SLOTS) {
    if (!slot.active) continue;
    const side=safe.sideAttachments[slot.key] || 'none';
    if(!isAttachmentUnlocked(safe.secondaryId,side,slot.key))safe.sideAttachments[slot.key]='none';
    const attId = safe.attachments[slot.key] || 'none';
    if (!isAttachmentUnlocked(safe.primaryId, attId, slot.key)) {
      safe.attachments[slot.key] = 'none';
    }
    if (safe.primary2Id) {
      const attId2 = safe.attachments2[slot.key] || 'none';
      if (!isAttachmentUnlocked(safe.primary2Id, attId2, slot.key)) {
        safe.attachments2[slot.key] = 'none';
      }
    }
  }
  return safe;
}

let settled=null;
let matchStats = {
  kills: 0,
  headshots: 0,
  blastKills: 0,
  meleeKills: 0,
  weaponStats: {} // { [weaponId]: { kills: 0, headshots: 0 } }
};

export function resetMatchStats() {
  settled=null;
  matchStats = { kills: 0, headshots: 0, blastKills: 0, meleeKills: 0, weaponStats: {} };
  if(['arms_race','hardpoint'].includes(state.currentModeId))
    matchStats.careerGuns=Object.keys(WEAPONS_DB).filter(id=>canEquip(profile,itemId('weapon',id)));
}

export function recordPlayerKill(usedWeaponId, isHeadshot, isBlast) {
  if (isPracticeMode()) return;
  matchStats.kills++;
  if (isHeadshot) matchStats.headshots++;
  if (isBlast) matchStats.blastKills++;
  if (isMelee(usedWeaponId)) matchStats.meleeKills++;
  if(['grenade','claymore','antiTank','fire'].includes(usedWeaponId))matchStats.throwKills=(matchStats.throwKills||0)+1;

  // 手雷、油桶和未知来源仅计入总击杀和对应任务，不借用其他武器的熟练度。
  const trackId = usedWeaponId;
  if (typeof trackId === 'string' && Object.hasOwn(WEAPONS_DB, trackId)) {
    if (!matchStats.weaponStats[trackId]) {
      matchStats.weaponStats[trackId] = { kills: 0, headshots: 0 };
    }
    matchStats.weaponStats[trackId].kills += 1;
    if (isHeadshot) matchStats.weaponStats[trackId].headshots += 1;
  }
}

export function settleMatch(result, player, context=null) {
  const vehicle=!!context;
  const summary=vehicle?context.stats:matchStats;
  const scene=vehicle?context:{isPrivateRoom:state.isPrivateRoom,isPractice:isPracticeMode(),tutorial:state.tutorial,mode:state.currentModeId};
  const policy=eligibility({...scene,result:result?.exit});
  if (!policy.history||policy.custom||policy.exit) {
    // 账号走服务端回执。游客仅在本地保存自定义与离场详情。
    const id=result?.matchId;
    if(policy.history&&id&&!profile.matchHistory.some(r=>r.id===id)){
      const score=vehicle?context.score:state.teamScore;
      const hot=!vehicle&&result.contributions?.find(r=>r.id===player.id);
      const detail={id,playedAt:Date.now(),queueType:policy.custom?'custom':'match',mode:vehicle?context.mode:state.currentModeId,
        mapId:vehicle?context.mapId:state.currentMapId,result:policy.exit||(result.winner==='draw'?'draw':result.winner===player.team?'win':'loss'),
        kills:player.kills||0,deaths:player.deaths||0,assists:player.assists||0,scoreBlue:score?.blue||0,scoreRed:score?.red||0,
        gunStats:structuredClone(summary.weaponStats||{}),...(vehicle?{vehicles:vehicleReport(summary)}:{}),
        ...(hot?{hot:{...hot,...result.objective,reason:result.reason,xp:0}}:{}),xpGained:0,creditsGained:0};
      profile.matchHistory.unshift(detail);
      if(policy.exit)countMatches(profile,[detail]);
      profile.matchHistory.length=Math.min(profile.matchHistory.length,RULES.matchHistoryLimit);
      saveProfile();
    }
    return {
      isCustomRoom: policy.custom,
      xpGained: 0,
      creditsGained: 0,
      levelsGained: 0,
      newLevel: profile.level,
      newlyUnlockedAtts: [],
      missionsCompletedNow: 0
    };
  }

  if(vehicle&&context.reward)return context.reward;
  if(!vehicle&&settled)return settled;
  const matchId=result?.matchId||('bot_'+Date.now()+'_'+Math.random().toString(36).slice(2,10));
  if(wasPaid(profile,'match:'+matchId)||profile.matchHistory?.some(r=>r.id===matchId))
    return {duplicate:true,xpGained:0,creditsGained:0,newLevel:profile.level,levelsGained:0,newlyUnlockedAtts:[],missionsCompletedNow:0};
  const isWin = result && result.winner === player.team;
  const isDraw = result && result.winner === 'draw';
  const matchResult = isWin ? 'win' : (isDraw ? 'draw' : 'loss');
  const hotRow=!vehicle&&state.currentModeId==='hardpoint'&&result?.contributions?.find(r=>r.id===player.id);
  const hot=hotRow?{...hotRow,...result.objective,reason:result.reason}:null;
  const queueType = hot?.queueType==='bot'?'bot':(vehicle?context.online:state.isOnline) ? 'match' : 'bot';

  const kills = Number(player?.kills || 0);
  const deaths = Number(player?.deaths || 0);
  const assists = Number(player?.assists || 0);

  const { xp, credits } = RULES.settlement;
  const forfeit=!!result?.forfeit&&isWin;
  const award=forfeit?earned({seconds:result.playSeconds||0,humanKills:result.split?.[player.id]?.humanKills||0,
    kills,assists,headshots:summary.headshots}):null;
  const xpGained = award?award.xpGained:xp[matchResult] + kills * xp.kill + assists * xp.assist + summary.headshots * xp.headshot + (hot?.xp||0);
  const creditsGained = award?award.creditsGained:credits[matchResult] + kills * credits.kill + assists * credits.assist;

  const newlyUnlockedAtts = [],gunRewards=[];
  if (!profile.weaponStats || typeof profile.weaponStats !== 'object') {
    profile.weaponStats = {};
  }

  const credit={mode:vehicle?context.mode:state.currentModeId,careerGuns:summary.careerGuns,gunStats:summary.weaponStats};
  const exclusions=uncredited(profile,credit);
  // 规则：单局内至少击杀过 1 人的武器，才记录该武器的击杀、爆头、使用场次与胜场
  for (const [wid, delta] of Object.entries(forfeit?{}:summary.weaponStats)) {
    if (!delta || delta.kills < 1 || !tracksGun(profile,credit,wid)) continue;

    const prev = getWeaponStats(wid);
    const before=gunProgress(profile,wid);
    const lockedSkins=Object.keys(skinCatalog(wid)).filter(k=>!skinOwned(profile,wid,k));
    const winDelta = isWin ? 1 : 0;

    // 结算前记录当前仍未解锁的配件
    const beforeLocked = new Set();
    const pool = getWeaponAttachments(wid);
    for (const slot of ATTACHMENT_SLOTS) {
      if (!slot.active) continue;
      for (const att of (pool[slot.key] || [])) {
        if (!isAttachmentUnlocked(wid, att.id, slot.key)) {
          beforeLocked.add(`${slot.key}:${att.id}`);
        }
      }
    }

    // 写入账号档案（随 syncAccountProfileToCloud 自动同步云端）
    profile.weaponStats[wid] = {
      kills: prev.kills + delta.kills,
      headshots: prev.headshots + delta.headshots,
      matches: prev.matches + 1,
      wins: prev.wins + winDelta
    };
    profile.weaponKills[wid] = profile.weaponStats[wid].kills;

    if(!isMelee(wid)){
      const name=WEAPONS_DB[wid]?.name||({beam:'追光',seeker:'猎空'})[wid]||wid;
      const now=gunProgress(profile,wid);
      for(const part of Object.values(launchers[wid]?.mods||{})){
        if(before.level<part.level&&now.level>=part.level)newlyUnlockedAtts.push(name+' · '+part.name);
      }
      if(now.level>before.level)gunRewards.push(name+' Lv.'+now.level);
      for(const key of lockedSkins)if(skinOwned(profile,wid,key))gunRewards.push(name+' · '+skinCatalog(wid)[key].name);
    }
    // 对比本次新解锁的专属配件
    for (const slot of ATTACHMENT_SLOTS) {
      if (!slot.active) continue;
      for (const att of (pool[slot.key] || [])) {
        if (beforeLocked.has(`${slot.key}:${att.id}`) && isAttachmentUnlocked(wid, att.id, slot.key)) {
          newlyUnlockedAtts.push(`${WEAPONS_DB[wid]?.short || wid}·${att.name}`);
        }
      }
    }
  }



  // 分模式累计数据（match / bot）
  achievementBook(profile);
  const receipt=grant(profile,'match:'+matchId,{credits:creditsGained,xp:xpGained});
  const levelsGained=receipt.level-receipt.from;
  const entry = {
    id:matchId,...(hot?{hot}:{}),...exclusions,...(forfeit?{forfeit:true}:{}),gunStats:structuredClone(summary.weaponStats),throwKills:summary.throwKills||0,
    ...(vehicle?{enemyVehicles:summary.enemyVehicles??0,seconds:context.seconds}:
      {seconds:hot?Math.floor(hot.elapsedMs/1000):Math.max(0,Math.floor((performance.now()-(state.missionStart??performance.now()))/1000))}),
    headshots:summary.headshots,blastKills:summary.blastKills||0,meleeKills:summary.meleeKills||0,
    queueType,
    ...(result?.period?{period:result.period}:{}),
    ...(queueType==='bot'?{humanKills:0,botKills:kills}:result?.split?.[player.id]||{}),
    ...(vehicle?{vehicles:vehicleReport(summary)}:{}),
    mode: vehicle?context.mode:state.currentModeId || 'tdm',
    mapId: vehicle?context.mapId:state.currentMapId || 'unknown',
    result: matchResult,
    kills,
    deaths,
    assists,
    scoreBlue: Number((vehicle?context.score:state.teamScore)?.blue || 0),
    scoreRed: Number((vehicle?context.score:state.teamScore)?.red || 0),
    xpGained,
    creditsGained,
    playedAt: Date.now()
  };

  countMatches(profile,[entry]);
  const missionsCompletedNow=forfeit?0:advanceDaily(profile,entry,profile.missionDay?entry.period?.dailyKey:null);
  syncActivity(profile,currentWorldTime());
  if (!Array.isArray(profile.matchHistory)) profile.matchHistory = [];
  applyVehicleRecord(profile,entry);
  if(!forfeit)advanceAchievements(profile,entry);
  profile.matchHistory.unshift(entry);
  if (profile.matchHistory.length > RULES.matchHistoryLimit) profile.matchHistory.length = RULES.matchHistoryLimit;

  saveProfile();

  if (typeof window !== 'undefined' && typeof window.reportMatchSettlement === 'function') {
    window.reportMatchSettlement({
      ...entry,
      _skipLocalDoubleCount: true
    }).catch(() => {});
  }

  const reward={
    ...(hot?{hot}:{}),...exclusions,humanKills:entry.humanKills,botKills:entry.botKills,
    isCustomRoom: false,
    xpGained,
    creditsGained,
    levelsGained,
    levelRewards: rewardsBetween(profile.level-levelsGained,profile.level),
    newLevel: profile.level,
    newlyUnlockedAtts,gunRewards,
    previousDay:!!entry.period?.dailyKey&&entry.period.dailyKey!==(currentWorldTime()?.dailyKey||profile.missionDay?.key||entry.period.dailyKey),
    missionsCompletedNow
  };
  if(vehicle)context.reward=reward;else settled=reward;
  return reward;
}
// 游客没有云端奖励队列。只按已校准的服务器换日时间补领。
export function recoverGuestMissions(clock=currentWorldTime()){
  if(!clock)return 0;
  const before=JSON.stringify(profile.activity);
  const migrated=migrateMissions(profile,clock);
  const day=profile.missionDay;
  const outgoing=day?.previous&&day.key<clock.dailyKey?day.previous:null;
  const rows=outgoing?syncActivity(profile,{...clock,dailyKey:day.key}):[];
  const changed=refreshDay(profile,clock);
  rows.push(...syncActivity(profile,clock));
  let count=0;
  for(const prev of [outgoing,profile.missionDay.previous])if(prev)for(const m of prev.missions){
    if(!m.claimed&&m.progress>=m.target&&grant(profile,'mission:'+m.id,{xp:m.xp,credits:m.credits},'auto')){
      m.claimed=true;count++;
    }
  }
  for(const row of rows)if(row.dueAt<=clock.serverTime&&grant(profile,row.id,row.items,'auto',clock.serverTime))count++;
  if(migrated||count||changed||before!==JSON.stringify(profile.activity))saveProfile();
  return migrated||changed||count>0;
}
export function claimGuestActivity(kind,id){
  const clock=currentWorldTime();
  if(!clock)return false;
  recoverGuestMissions(clock);
  let paid=false;
  for(const row of activityView(profile,kind).rows){
    if(row.earned&&!row.paid&&(!id||id===row.id)&&grant(profile,row.id,row.items,'manual',clock.serverTime))paid=true;
  }
  if(paid)saveProfile();
  return paid;
}
export function replaceGuestMission(id){
  recoverGuestMissions();
  if(!reroll(profile,id))return false;
  saveProfile();return true;
}
export function claimMission(missionId,method='manual') {
  const idx = profile.missions.findIndex(m => m.id === missionId);
  if (idx === -1) return false;
  const m = profile.missions[idx];
  if (m.claimed || m.progress < m.target) return false;

  if(!grant(profile,'mission:'+m.id,{xp:m.xp,credits:m.credits},method))return false;

  m.claimed=true;
  saveProfile();
  return true;
}

export function isCosmeticUnlocked(category, id) {
  return ['visors','tracers'].includes(category)&&canEquip(profile,itemId(category,id));
}

export function buyOrEquipCosmetic(category, id) {
  if (!['tracers','visors'].includes(category)) return false;
  const item = (COSMETICS_DB[category] || []).find(x => x.id === id);
  if (!item) return false;
  const eqKey = category === 'tracers' ? 'equippedTracer' : 'equippedVisor';
  if(!isCosmeticUnlocked(category,id)&&!purchaseGuest(itemId(category,id),item.cost).ok)return false;
  profile[eqKey] = id;
  saveProfile();
  return true;
}

export function getEquippedCosmetics() {
  const t = COSMETICS_DB.tracers.find(x => x.id === profile.equippedTracer && isCosmeticUnlocked('tracers',x.id)) || COSMETICS_DB.tracers[0];
  const v = COSMETICS_DB.visors.find(x => x.id === profile.equippedVisor && isCosmeticUnlocked('visors',x.id)) || COSMETICS_DB.visors[0];
  return { tracerColor: t.color, visorColor: v.color };
}

export function updateProfileAvatar({ avatarId, avatarUrl } = {}) {
  if (typeof avatarId === 'string' && avatarId.trim()) {
    if(!canUseAvatar(avatarId.trim(),profile.level,profile.rewardBook))return profile;
    profile.avatarId = avatarId.trim();
  }
  if (typeof avatarUrl === 'string') {
    profile.avatarUrl = avatarUrl.trim();
  }
  saveProfile();
  return profile;
}