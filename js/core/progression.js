import { WEAPONS_DB, ATTACHMENT_SLOTS, getWeaponAttachments, findWeaponAttachment } from '../config/weapons.js';
import { state } from '../state.js';

const STORAGE_KEY = 'ma_h5_profile_v1';

// 👇 玩家默认解锁的枪械（以后只需改这一个数组）
export const DEFAULT_UNLOCKED_WEAPONS = ['m4a1', 'deagle', 'knife'];

// 靶场模式判断（靶场下所有武器与配件默认全解锁）
export function isPracticeMode() {
  return !!(state.isPractice || state.currentModeId === 'practice');
}

export const WEAPON_COSTS = {
  m4a1: 0,
  deagle: 0,
  knife: 0,
  g18: 200,
  mp5: 250,
  m870: 350,
  awp: 500,
  rpg: 650
};

export const COSMETICS_DB = {
  tracers: [
    { id: 'default', name: '原厂弹道',   cost: 0,   color: null,      desc: '武器默认曳光颜色' },
    { id: 'cyber',   name: '激光赛博蓝', cost: 180, color: '#38bdf8', desc: '高能亮蓝曳光弹道' },
    { id: 'emerald', name: '翡翠脉冲绿', cost: 220, color: '#34d399', desc: '战术夜视荧光绿弹道' },
    { id: 'neon',    name: '霓虹幻紫',   cost: 260, color: '#c084fc', desc: '紫色等离子曳光轨迹' },
    { id: 'crimson', name: '烈焰猩红',   cost: 300, color: '#fb7185', desc: '炙热赤红高危曳光' },
    { id: 'gold',    name: '黄金荣耀',   cost: 450, color: '#facc15', desc: '尊享鎏金曳光特效' }
  ],
  visors: [
    { id: 'default', name: '标准护目镜', cost: 0,   color: null,      desc: '默认蓝队战术镜片' },
    { id: 'cyan',    name: '赛博青光',   cost: 150, color: '#22d3ee', desc: '高亮发光赛博目镜' },
    { id: 'crimson', name: '猩红扫描仪', cost: 200, color: '#f43f5e', desc: '红色热成像发光目镜' },
    { id: 'violet',  name: '幻紫夜视仪', cost: 250, color: '#a855f7', desc: '紫色特战发光目镜' },
    { id: 'gold',    name: '耀金指挥官', cost: 320, color: '#fbbf24', desc: '金色发光精英目镜' }
  ]
};

const MISSION_POOL = [
  { type: 'kills',     title: '火力压制', desc: '累计击杀 {target} 名敌人',       target: 6,  xp: 120, credits: 150 },
  { type: 'headshots', title: '精准点射', desc: '累计爆头击杀 {target} 名敌人',   target: 2,  xp: 160, credits: 200 },
  { type: 'wins',      title: '战术胜利', desc: '赢得 {target} 场对局胜利',       target: 1,  xp: 150, credits: 180 },
  { type: 'blast',     title: '爆破专家', desc: '用手雷/油桶/RPG 击杀 {target} 人', target: 2, xp: 150, credits: 180 },
  { type: 'melee',     title: '近身搏杀', desc: '用战术匕首击杀 {target} 名敌人', target: 1,  xp: 180, credits: 220 }
];

export const AVATARS_DB = [
  { id: 'vanguard', name: '先锋', tag: '蓝方突击', color: '#38bdf8' },
  { id: 'reaper',   name: '收割', tag: '狙击代号', color: '#f87171' },
  { id: 'ghost',    name: '幽灵', tag: '潜行侦察', color: '#a78bfa' },
  { id: 'ironclad', name: '铁壁', tag: '重装防线', color: '#fbbf24' },
  { id: 'medic',    name: '医护', tag: '战地支援', color: '#4ade80' },
  { id: 'viper',    name: '蝰蛇', tag: '爆破专家', color: '#fb923c' }
];


function createMission(excludeTypes = []) {
  const candidates = MISSION_POOL.filter(m => !excludeTypes.includes(m.type));
  const tpl = candidates[Math.floor(Math.random() * candidates.length)] || MISSION_POOL[0];
  return {
    id: `${tpl.type}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type: tpl.type,
    title: tpl.title,
    desc: tpl.desc.replace('{target}', tpl.target),
    target: tpl.target,
    progress: 0,
    xp: tpl.xp,
    credits: tpl.credits
  };
}

function createDefaultProfile() {
  const m1 = createMission([]);
  const m2 = createMission([m1.type]);
  const m3 = createMission([m1.type, m2.type]);
  return {
    level: 1,
    xp: 0,
    credits: 150,
    totalKills: 0,
    totalDeaths: 0,
    totalAssists: 0,
    totalWins: 0,
    totalMatches: 0,
    unlockedWeapons: [...DEFAULT_UNLOCKED_WEAPONS],
    weaponStats: {}, // 结构: { [weaponId]: { kills: 0, headshots: 0, wins: 0 } }
    weaponKills: {}, // 仅保留兼容旧存档，读取时自动合并
    unlockedTracers: ['default'],
    unlockedVisors: ['default'],
    equippedTracer: 'default',
    equippedVisor: 'default',
    avatarId: 'vanguard',
    avatarUrl: '',
    missions: [m1, m2, m3],
    matchHistory: [],
    statsByMode: {
      match: { matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, assists: 0, headshots: 0 },
      bot:   { matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, assists: 0, headshots: 0 },
      pve:   { matches: 0, wins: 0, losses: 0, draws: 0, kills: 0, deaths: 0, assists: 0, headshots: 0 }
    },
  };
}

const UID_KEY = 'ma_h5_uid_v1';
const API_BASE = 'https://api.metalassault.online';

export function getPlayerUid() {
  let uid = '';
  try {
    uid = localStorage.getItem(UID_KEY) || '';
    if (!uid) {
      uid = 'u_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
      localStorage.setItem(UID_KEY, uid);
    }
  } catch (e) {
    uid = 'u_guest_' + Math.random().toString(36).slice(2, 8);
  }
  return uid;
}

const playerUid = getPlayerUid();

let profile = (() => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { ...createDefaultProfile(), ...parsed };
    }
  } catch (e) {}
  return createDefaultProfile();
})();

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
  const winRate = matches > 0 ? `${Math.min(100, Math.round((wins / matches) * 100))}%` : '0%';
  return { matches, wins, losses, draws, kills, deaths, assists, headshots, kda, winRate };
}

export function saveProfile({ skipCloudSync = false } = {}) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch (e) {}
}

export function resetProfileToDefault({ clearStorage = true } = {}) {
  const fresh = createDefaultProfile();
  for (const k of Object.keys(profile)) delete profile[k];
  Object.assign(profile, fresh);
  if (clearStorage) {
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) {}
  } else {
    saveProfile({ skipCloudSync: true });
  }
  return profile;
}

// 页面启动时自动从云端拉取存档（云端无记录时自动上传本地存档）
async function syncProfileFromCloud() {
  try {
    const res = await fetch(`${API_BASE}/api/profile/${encodeURIComponent(playerUid)}`);
    if (!res.ok) return;
    const json = await res.json();
    if (json?.ok && json.data) {
      Object.assign(profile, createDefaultProfile(), json.data);
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(profile)); } catch (e) {}
      window.dispatchEvent(new Event('ma:profile-synced'));
    } else if (json?.ok && !json.data) {
      saveProfile();
    }
  } catch (err) {
    console.warn('[CloudLoad] 拉取失败，继续使用本地存档:', err.message);
  }
}

//syncProfileFromCloud();

export function getXpForNextLevel(lvl = profile.level) {
  return 200 + (lvl - 1) * 120;
}

export function isWeaponUnlocked(weaponId) {
  if (isPracticeMode()) return true;
  return (
    DEFAULT_UNLOCKED_WEAPONS.includes(weaponId) ||
    (WEAPON_COSTS[weaponId] || 0) === 0 ||
    profile.unlockedWeapons.includes(weaponId)
  );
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

// 核心：按单武器独立配件池检查是否解锁（支持 kills / headshots / wins）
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

  const stats = getWeaponStats(weaponId);
  const req = att.unlock;
  if (req.kills && stats.kills < req.kills) return false;
  if (req.headshots && stats.headshots < req.headshots) return false;
  if (req.wins && stats.wins < req.wins) return false;
  return true;
}

// 给军械库 UI 显示解锁进度用（例如："击杀 2/5 · 胜场 1/2"）
export function getAttachmentUnlockText(weaponId, slotKey, attId) {
  if (isPracticeMode()) return '靶场全解锁';
  const att = findWeaponAttachment(weaponId, slotKey, attId);
  if (!att?.unlock) return '';
  const stats = getWeaponStats(weaponId);
  const parts = [];
  if (att.unlock.kills)     parts.push(`击杀 ${Math.min(stats.kills, att.unlock.kills)}/${att.unlock.kills}`);
  if (att.unlock.headshots) parts.push(`爆头 ${Math.min(stats.headshots, att.unlock.headshots)}/${att.unlock.headshots}`);
  if (att.unlock.wins)      parts.push(`胜场 ${Math.min(stats.wins, att.unlock.wins)}/${att.unlock.wins}`);
  return parts.join(' · ');
}

export function buyWeapon(weaponId) {
  if (isWeaponUnlocked(weaponId)) return true;
  const cost = WEAPON_COSTS[weaponId] || 0;
  if (profile.credits < cost) return false;
  profile.credits -= cost;
  profile.unlockedWeapons.push(weaponId);
  saveProfile();
  return true;
}

export function sanitizePreset(preset) {
  const safe = {
    ...preset,
    attachments: { ...(preset.attachments || {}) },
    attachments2: { ...(preset.attachments2 || {}) },
    perks: { ...(preset.perks || {}) }
  };
  if (isPracticeMode()) return safe; // 👈 靶场不拦截任何武器和配件
  if (!isWeaponUnlocked(safe.primaryId)) safe.primaryId = 'm4a1';
  if (!isWeaponUnlocked(safe.secondaryId)) safe.secondaryId = 'deagle';

  // 校验主武器 2：必须已解锁，且不能与主武器 1 相同
  if (!safe.primary2Id || !isWeaponUnlocked(safe.primary2Id) || safe.primary2Id === safe.primaryId) {
    const alt = Object.values(WEAPONS_DB).find(
      w => w.slot === 'primary' && w.id !== safe.primaryId && isWeaponUnlocked(w.id)
    );
    safe.primary2Id = alt ? alt.id : null;
  }

  for (const slot of ATTACHMENT_SLOTS) {
    if (!slot.active) continue;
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

let matchStats = {
  kills: 0,
  headshots: 0,
  blastKills: 0,
  meleeKills: 0,
  weaponStats: {} // { [weaponId]: { kills: 0, headshots: 0 } }
};

export function resetMatchStats() {
  matchStats = { kills: 0, headshots: 0, blastKills: 0, meleeKills: 0, weaponStats: {} };
}

export function recordPlayerKill(primaryWeaponId, usedWeaponId, isHeadshot, isBlast) {
  if (state.isPrivateRoom || isPracticeMode()) return;
  matchStats.kills++;
  if (isHeadshot) matchStats.headshots++;
  if (isBlast) matchStats.blastKills++;
  if (usedWeaponId === 'knife') matchStats.meleeKills++;

  // 精确记录实际击杀武器（如果是手雷/爆炸等非枪械击杀，回退计入主武器）
  const trackId = WEAPONS_DB[usedWeaponId] ? usedWeaponId : primaryWeaponId;
  if (trackId) {
    if (!matchStats.weaponStats[trackId]) {
      matchStats.weaponStats[trackId] = { kills: 0, headshots: 0 };
    }
    matchStats.weaponStats[trackId].kills += 1;
    if (isHeadshot) matchStats.weaponStats[trackId].headshots += 1;
  }
}

function addXp(amount) {
  const startLevel = profile.level;
  profile.xp += amount;
  while (profile.xp >= getXpForNextLevel(profile.level)) {
    profile.xp -= getXpForNextLevel(profile.level);
    profile.level++;
    profile.credits += 100;
  }
  return profile.level - startLevel;
}

export function settleMatch(result, player) {
  // 自定义房间：不计入任何战绩，也不获得经验、金币、熟练度与任务进度
  if (state.isPrivateRoom) {
    return {
      isCustomRoom: true,
      xpGained: 0,
      creditsGained: 0,
      levelsGained: 0,
      newLevel: profile.level,
      newlyUnlockedAtts: [],
      missionsCompletedNow: 0
    };
  }

  const isWin = result && result.winner === player.team;
  const isDraw = result && result.winner === 'draw';
  const matchResult = isWin ? 'win' : (isDraw ? 'draw' : 'loss');
  const queueType = state.isOnline ? 'match' : 'bot';

  const kills = Number(player?.kills || 0);
  const deaths = Number(player?.deaths || 0);
  const assists = Number(player?.assists || 0);

  const baseXp = isWin ? 120 : (isDraw ? 80 : 60);
  const xpGained = baseXp + kills * 25 + assists * 10 + matchStats.headshots * 15;
  const baseCredits = isWin ? 120 : (isDraw ? 80 : 50);
  const creditsGained = baseCredits + kills * 20 + assists * 8;

  // 收集本局涉及的武器（击杀过的武器 + 本局携带的武器，无论胜负均计入使用场次）
  const touchedWeapons = new Set(Object.keys(matchStats.weaponStats));
  const carriedIds = new Set();
  if (Array.isArray(player?.weapons)) {
    for (const w of player.weapons) {
      if (w?.id && !w.isMelee) {
        carriedIds.add(w.id);
        touchedWeapons.add(w.id);
      }
    }
  }

  const newlyUnlockedAtts = [];
  if (!profile.weaponStats || typeof profile.weaponStats !== 'object') {
    profile.weaponStats = {};
  }

  for (const wid of touchedWeapons) {
    const prev = getWeaponStats(wid);
    const delta = matchStats.weaponStats[wid] || { kills: 0, headshots: 0 };
    const matchDelta = (carriedIds.has(wid) || delta.kills > 0) ? 1 : 0;
    const winDelta = (isWin && matchDelta > 0) ? 1 : 0;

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
      matches: prev.matches + matchDelta,
      wins: prev.wins + winDelta
    };
    profile.weaponKills[wid] = profile.weaponStats[wid].kills;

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

  let missionsCompletedNow = 0;
  for (const m of profile.missions) {
    const before = m.progress;
    if (m.type === 'kills') m.progress = Math.min(m.target, m.progress + matchStats.kills);
    else if (m.type === 'headshots') m.progress = Math.min(m.target, m.progress + matchStats.headshots);
    else if (m.type === 'blast') m.progress = Math.min(m.target, m.progress + matchStats.blastKills);
    else if (m.type === 'melee') m.progress = Math.min(m.target, m.progress + matchStats.meleeKills);
    else if (m.type === 'wins' && isWin) m.progress = Math.min(m.target, m.progress + 1);
    if (before < m.target && m.progress >= m.target) missionsCompletedNow++;
  }

  // 分模式累计数据（match / bot）
  const buckets = ensureStatsByMode(profile);
  const b = buckets[queueType];
  b.matches += 1;
  if (isWin) b.wins += 1;
  else if (isDraw) b.draws += 1;
  else b.losses += 1;
  b.kills += kills;
  b.deaths += deaths;
  b.assists += assists;
  b.headshots += matchStats.headshots;

  // 总览字段保持与分模式汇总一致，避免胜场大于场次
  profile.totalMatches = buckets.match.matches + buckets.bot.matches;
  profile.totalWins = Math.min(profile.totalMatches, buckets.match.wins + buckets.bot.wins);
  profile.totalKills = buckets.match.kills + buckets.bot.kills;
  profile.totalDeaths = buckets.match.deaths + buckets.bot.deaths;
  profile.totalAssists = buckets.match.assists + buckets.bot.assists;
  profile.credits = (profile.credits || 0) + creditsGained;

  const levelsGained = addXp(xpGained);

  const entry = {
    id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    queueType,
    mode: state.currentModeId || 'tdm',
    mapId: state.currentMapId || 'unknown',
    result: matchResult,
    kills,
    deaths,
    assists,
    scoreBlue: Number(state.teamScore?.blue || 0),
    scoreRed: Number(state.teamScore?.red || 0),
    xpGained,
    creditsGained,
    playedAt: Date.now()
  };

  if (!Array.isArray(profile.matchHistory)) profile.matchHistory = [];
  profile.matchHistory.unshift(entry);
  if (profile.matchHistory.length > 25) profile.matchHistory.length = 25;

  saveProfile();

  if (typeof window !== 'undefined' && typeof window.reportMatchSettlement === 'function') {
    window.reportMatchSettlement({
      ...entry,
      _skipLocalDoubleCount: true
    }).catch(() => {});
  }

  return {
    isCustomRoom: false,
    xpGained,
    creditsGained,
    levelsGained,
    newLevel: profile.level,
    newlyUnlockedAtts,
    missionsCompletedNow
  };
}
export function claimMission(missionId) {
  const idx = profile.missions.findIndex(m => m.id === missionId);
  if (idx === -1) return false;
  const m = profile.missions[idx];
  if (m.progress < m.target) return false;

  profile.credits += m.credits;
  addXp(m.xp);

  const otherTypes = profile.missions.filter((_, i) => i !== idx).map(x => x.type);
  profile.missions[idx] = createMission(otherTypes);
  saveProfile();
  return true;
}

export function isCosmeticUnlocked(category, id) {
  const key = category === 'tracers' ? 'unlockedTracers' : 'unlockedVisors';
  const list = profile[key] || ['default'];
  return id === 'default' || list.includes(id);
}

export function buyOrEquipCosmetic(category, id) {
  const item = (COSMETICS_DB[category] || []).find(x => x.id === id);
  if (!item) return false;
  const listKey = category === 'tracers' ? 'unlockedTracers' : 'unlockedVisors';
  const eqKey = category === 'tracers' ? 'equippedTracer' : 'equippedVisor';
  if (!profile[listKey]) profile[listKey] = ['default'];

  if (!isCosmeticUnlocked(category, id)) {
    if (profile.credits < item.cost) return false;
    profile.credits -= item.cost;
    profile[listKey].push(id);
  }
  profile[eqKey] = id;
  saveProfile();
  return true;
}

export function getEquippedCosmetics() {
  const t = COSMETICS_DB.tracers.find(x => x.id === profile.equippedTracer) || COSMETICS_DB.tracers[0];
  const v = COSMETICS_DB.visors.find(x => x.id === profile.equippedVisor) || COSMETICS_DB.visors[0];
  return { tracerColor: t.color, visorColor: v.color };
}

export function updateProfileAvatar({ avatarId, avatarUrl } = {}) {
  if (typeof avatarId === 'string' && avatarId.trim()) {
    profile.avatarId = avatarId.trim();
  }
  if (typeof avatarUrl === 'string') {
    profile.avatarUrl = avatarUrl.trim();
  }
  saveProfile();
  return profile;
}