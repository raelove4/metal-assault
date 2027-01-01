import {toyOnline,digest} from './toyPolicy.js';
import {eligibility} from '../../js/shared/matchEligibility.js';
import {presets,renameEnabled} from '../../js/config/outfits.js';
import {legalGuns} from '../../js/shared/items.js';
import {MAX_RANK,rankNeed} from '../../js/config/rankData.js';
import {migrateCareer,CAREER_SCHEMA} from './careerMigration.js';
import {countMatches,unlockSummary} from '../../js/shared/matchCareer.js';
import {advanceSession,current,playing,rotateLogin} from './sessions.js';
import {wishable} from '../../js/shared/offers.js';
import {settlePurchase} from '../../js/shared/purchases.js';

import {canEquip,itemId,item} from '../../js/shared/items.js';
import {addGunRecord,setGunSkin} from '../../js/shared/weaponCareer.js';
import {achievementBook,advanceAchievements,wearTitle} from '../../js/shared/achievements.js';

import {syncActivity} from '../../js/shared/activity.js';
import {deliver,initialMissions,settleRewards,prepare} from './rewards.js';
import {advancePeriods,verifiedPeriod,worldTime} from './worldTime.js';
import {canUseAvatar} from '../../js/config/ranks.js';
import {applyVehicleRecord,validateReport} from '../../js/shared/vehicleCareer.js';
import {loadouts} from '../../js/config/vehicleMods.js';
import {skinLoadout,ownedSkins} from '../../js/config/vehicleSkins.js';
import { allowedLook, normalizeLook, options } from '../../js/render/assets/wardrobe.js';
import crypto from 'crypto';
import {checkProgress} from './profileGuard.js';
import { MongoClient } from 'mongodb';
import { loadProfile, saveProfile } from './db.js';
import { PROGRESSION_CONFIG as RULES, DEFAULT_UNLOCKED_WEAPONS } from '../../js/config/progressionConfig.js';

const DB_PROVIDER = process.env.DB_PROVIDER || 'memory';
const MONGODB_URI = process.env.MONGODB_URI || '';
const MONGODB_DB = process.env.MONGODB_DB || 'metal_assault';

const memoryAccounts = new Map();
const memoryTokens = new Map();

let clientPromise = null;
let accountsCol = null;

async function getAccountsCollection() {
  if (accountsCol) return accountsCol;
  if (!MONGODB_URI) throw new Error('未配置环境变量 MONGODB_URI');
  if (!clientPromise) {
    clientPromise = new MongoClient(MONGODB_URI, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 5000
    }).connect().catch(e=>{clientPromise=null;throw e});
  }
  const client = await clientPromise;
  const db = client.db(MONGODB_DB);
  accountsCol = db.collection('accounts');
  await accountsCol.createIndex({ username: 1 }, { unique: true });
  await accountsCol.createIndex({ nickname: 1 });
  await accountsCol.createIndex({ uid: 1 }, { unique: true });
  await accountsCol.createIndex({ token: 1 }, { sparse: true });
  return accountsCol;
}

let relations;
export async function accountDatabase(){
  if(DB_PROVIDER!=='mongodb'||!MONGODB_URI)throw Error('Persistent accounts required');
  await getAccountsCollection();
  return (await clientPromise).db(MONGODB_DB);
}

export async function friendCollection(){
  if(DB_PROVIDER!=='mongodb')return null;
  if(!relations){
    await getAccountsCollection();
    const col=(await clientPromise).db(MONGODB_DB).collection('friendships');
    await col.createIndex({members:1});
    relations=col;
  }
  return relations;
}

// 对外仅提供显示名、公开编号和内置头像标识。昵称允许重名，精确查询最多返回 20 项。
export async function friendCards(query){
  const ids=Array.isArray(query);
  if(ids&&!query.length)return [];
  if(DB_PROVIDER==='mongodb'){
    const col=await getAccountsCollection();
    const filter=ids?{uid:{$in:query}}:{nickname:query};
    if(toyOnline)filter.toyScope=process.env.TOY_ID;
    return col.find(filter,
      {projection:{_id:0,uid:1,nickname:1,avatarId:1}}).limit(ids?query.length:20).toArray();
  }
  const wanted=ids?new Set(query):null;
  return [...memoryAccounts.values()].filter(a=>ids?wanted.has(a.uid):a.nickname===query)
    .slice(0,ids?query.length:20).map(({uid,nickname,avatarId})=>({uid,nickname,avatarId}));
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function createToken() {
  return crypto.randomBytes(32).toString('hex');
}

export async function ensureAuthIndexes() {
  if (DB_PROVIDER === 'mongodb' && MONGODB_URI) {
    await getAccountsCollection();
    await friendCollection();
  }
}

function sanitizeAvatarUrl(rawUrl, fallback = '') {
  if (typeof rawUrl !== 'string') return fallback;
  const v = rawUrl.trim();
  if (!v) return '';
  if (/^https:\/\//i.test(v) && v.length <= 2048) return v;
  if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(v) && v.length <= 350000) return v;
  return fallback;
}

function sanitizeAccount(acc,profile) {
  return {
    uid: acc.uid,
    vehicleCourses: acc.vehicleCourses || {},
    username: acc.username,
    appearance: acc.appearance ? allowedLook(acc.appearance,profile) : null,
    nickname: acc.nickname,
    avatarId: acc.avatarId || 'vanguard',
    avatarUrl: acc.avatarUrl || '',
    externalProviders: acc.externalProviders || { bilibili: { openId: null, boundAt: null } }
  };
}

export async function recoverRewards(uid){
  for(let attempt=0;attempt<3;attempt++){
    const old=await loadProfile(uid);
    const career=migrateCareer(old);
    const next=structuredClone(career);
    const now=Date.now();
    achievementBook(next);
    const refreshed=prepare(next,worldTime(now));
    if(!deliver(next,undefined,now).length&&career===old&&!refreshed&&old.achievements&&old.missions?.length&&
      next.rewardBook?.pending.length===old.rewardBook?.pending.length)
      return {revision:0,...old,achievements:next.achievements,periods:advancePeriods(old.periods)};
    try{return await commit(uid,old,next)}catch(e){if(e.status!==409)throw e}
  }
  reject(409,'存档已更新，请重试');
}
async function accountProfile(uid){
  const doc=await loadProfile(uid);
  if(!doc)throw new Error('PROFILE_NOT_FOUND');
  if(doc.careerSchema!==CAREER_SCHEMA||doc.revision===undefined)return recoverRewards(uid);
  return {revision:0,...doc,periods:advancePeriods(doc.periods)};
}

export function initialProfile(uid,now){
  const day=worldTime(now);
  const defaultProfile = {
    uid,
    revision:0,careerSchema:CAREER_SCHEMA,
    periods:advancePeriods(),
    ...RULES.starting,
    totalKills: 0,
    totalDeaths: 0,
    totalAssists: 0,
    totalWins: 0,
    totalMatches: 0,
    unlockedWeapons: [...DEFAULT_UNLOCKED_WEAPONS],
    weaponKills: {},
    weaponStats: {},
    unlockedTracers: ['default'],
    unlockedVisors: ['default'],
    equippedTracer: 'default',
    equippedVisor: 'default',
    missionDay:{schema:1,key:day.dailyKey,until:day.nextDailyReset,used:0,previous:null},
    missions: initialMissions(),
    presets: null,
    matchHistory: []
  };
  syncActivity(defaultProfile,day);
  achievementBook(defaultProfile);

  return defaultProfile;
}

export async function registerAccount({ username, password, nickname }) {
  const cleanUser = String(username || '').trim().toLowerCase();
  const cleanNick = String(nickname || '').trim().slice(0, 12) || cleanUser;
  if (cleanUser.length < 3 || String(password || '').length < 6) {
    return { ok: false, error: '账号至少 3 位，密码至少 6 位' };
  }

  const uid = `acc_${crypto.randomBytes(8).toString('hex')}`;
  const token = createToken();
  const now = Date.now();

  const defaultProfile=initialProfile(uid,now);

  if (DB_PROVIDER === 'mongodb' && MONGODB_URI) {
    const col = await getAccountsCollection();
    const exists = await col.findOne({ username: cleanUser });
    if (exists) return { ok: false, error: '该账号已被注册' };

    const accountDoc = {
      uid,
      username: cleanUser,
      passwordHash: hashPassword(password),
      nickname: cleanNick,
      avatarId: 'vanguard',
      avatarUrl: '',
      token,
      sessionVersion: 1, externalProviders: { bilibili: { openId: null, boundAt: null } },
      createdAt: now,
      lastLoginAt: now
    };
    await col.insertOne(accountDoc);
    if(!await saveProfile(uid, defaultProfile))throw new Error('PROFILE_WRITE_FAILED');
    return { ok: true, token, account: sanitizeAccount(accountDoc), profile: defaultProfile };
  }

  if (memoryAccounts.has(cleanUser)) return { ok: false, error: '该账号已被注册' };
  const accountDoc = {
    uid,
    username: cleanUser,
    passwordHash: hashPassword(password),
    nickname: cleanNick,
    avatarId: 'vanguard',
    avatarUrl: '',
    token,
    sessionVersion: 1, externalProviders: { bilibili: { openId: null, boundAt: null } },
    createdAt: now,
    lastLoginAt: now
  };
  memoryAccounts.set(cleanUser, accountDoc);
  memoryTokens.set(token, uid);
  if(!await saveProfile(uid, defaultProfile))throw new Error('PROFILE_WRITE_FAILED');
  return { ok: true, token, account: sanitizeAccount(accountDoc), profile: defaultProfile };
}

export async function loginAccount({ username, password }) {
  const cleanUser = String(username || '').trim().toLowerCase();
  const token = createToken();

  if (DB_PROVIDER === 'mongodb' && MONGODB_URI) {
    const col = await getAccountsCollection();
    const acc = await col.findOne({ username: cleanUser });
    if (!acc || acc.toyKey || !verifyPassword(password, acc.passwordHash)) {
      return { ok: false, error: '账号或密码错误' };
    }
    if(playing(acc.uid))return {ok:false,error:'账号正在对局，请先在原设备离开或等待连接断开'};
    const changed=await rotateLogin(acc.uid,async()=>{
      const updated=await col.findOneAndUpdate({uid:acc.uid},
        {$set:{token,lastLoginAt:Date.now()},$inc:{sessionVersion:1}},
        {returnDocument:'after',projection:{sessionVersion:1}});
      advanceSession(acc.uid,updated.sessionVersion);
      return true;
    });
    if(!changed)return {ok:false,error:'账号正在对局或登录中，请稍后重试'};
    acc.token = token;
    const profile = await recoverRewards(acc.uid);
    return { ok: true, token, account: sanitizeAccount(acc,profile), profile };
  }

  const acc = memoryAccounts.get(cleanUser);
  if (!acc || acc.toyKey || !verifyPassword(password, acc.passwordHash)) {
    return { ok: false, error: '账号或密码错误' };
  }
  if(playing(acc.uid))return {ok:false,error:'账号正在对局，请先在原设备离开或等待连接断开'};
  if (acc.token) memoryTokens.delete(acc.token);
  advanceSession(acc.uid,acc.sessionVersion=(acc.sessionVersion??0)+1);
  acc.token = token;
  memoryTokens.set(token, acc.uid);
  const profile = await recoverRewards(acc.uid);
  return { ok: true, token, account: sanitizeAccount(acc,profile), profile };
}

export async function revokeSession(uid,token){
  if(DB_PROVIDER==='mongodb'){
    const col=await getAccountsCollection();
    const row=await col.findOneAndUpdate({uid,token},{$unset:{token:1},$inc:{sessionVersion:1}},
      {returnDocument:'after',projection:{sessionVersion:1}});
    if(row)advanceSession(uid,row.sessionVersion);
    return;
  }
  const acc=[...memoryAccounts.values()].find(a=>a.uid===uid&&a.token===token);
  if(!acc)return;
  memoryTokens.delete(token);
  delete acc.token;
  advanceSession(uid,acc.sessionVersion=(acc.sessionVersion??0)+1);
}

// A live socket must not outlast the same credential accepted by HTTP.
const deadlines=new Map();
function rememberDeadline(acc){
  const uid=acc.uid,version=acc.sessionVersion;
  const previous=deadlines.get(uid);
  if(previous?.version>=version)return;
  clearTimeout(previous?.timer);
  const timer=setTimeout(()=>{
    deadlines.delete(uid);
    advanceSession(uid,version+1);
  },Math.max(0,+acc.toyUntil-Date.now()));
  timer.unref();
  deadlines.set(uid,{timer,version});
}
export async function getSessionByToken(token,light=false) {
  if (typeof token!=='string'||!token) return null;
  if (DB_PROVIDER === 'mongodb' && MONGODB_URI) {
    const col = await getAccountsCollection();
    if(toyOnline&&!/^[a-f0-9]{64}$/.test(token))return null;
    const filter=toyOnline?{toySession:digest(token),toyPlay:true,toyScope:process.env.TOY_ID,toyUntil:{$gt:new Date()}}:{token};
    const acc = await col.findOne(filter,{projection:light?{uid:1,sessionVersion:1,nickname:1,toyUntil:1}:{passwordHash:0}});
    if (!acc) return null;
    const version=acc.sessionVersion??0;
    const profile=light?null:await accountProfile(acc.uid);
    if(toyOnline&&(!light&&!profile||!(acc.toyUntil>Date.now())))return null;
    if(toyOnline)rememberDeadline(acc);
    return current(acc.uid,version)?{account:sanitizeAccount(acc,profile),profile,version,...(toyOnline?{until:+acc.toyUntil}:{})}:null;
  }
  const uid = memoryTokens.get(token);
  if (!uid) return null;
  const acc = [...memoryAccounts.values()].find(a => a.uid === uid);
  if (!acc) return null;
  const version=acc.sessionVersion??0;
  const profile=light?null:await accountProfile(uid);
  return current(uid,version)?{account:sanitizeAccount(acc,profile),profile,version}:null;
}

// 独立于战绩同步，避免旧客户端及结算请求覆盖衣柜。
export async function markVehicleCourse(uid,i){
  if(![0,1,2,3,4].includes(i))return false;
  if(DB_PROVIDER==='mongodb'&&MONGODB_URI){
    const col=await getAccountsCollection();
    const result=await col.updateOne({uid},{$set:{['vehicleCourses.'+i]:true}});
    return !!result.matchedCount;
  }
  const acc=[...memoryAccounts.values()].find(a=>a.uid===uid);
  if(!acc)return false;
  (acc.vehicleCourses??={})[i]=true;return true;
}

export function checkAppearance(owner,input){
  if (!input || !owner || (input.preset!==undefined&&(typeof input.preset!=='string'||!Object.hasOwn(presets,input.preset))) ||
      Object.keys(options).some(slot => !(slot==='mask'&&input.mask===undefined)&&!canEquip(owner,itemId('part',slot,input[slot])))) {
    return { ok: false, error: '外观数据不完整或部件无效' };
  }
  const appearance = normalizeLook({...input,mask:input.mask??'none'});
  return {ok:true,appearance};
}

export async function updateAccountAppearance(uid, input) {
  const owner=await loadProfile(uid);
  const checked=checkAppearance(owner,input);
  if(!checked.ok)return checked;
  const {appearance}=checked;
  if (DB_PROVIDER === 'mongodb' && MONGODB_URI) {
    const col = await getAccountsCollection();
    const result = await col.updateOne({ uid }, { $set: { appearance } });
    if (!result.matchedCount) return { ok: false, error: '账号不存在' };
  } else {
    const acc = [...memoryAccounts.values()].find(a => a.uid === uid);
    if (!acc) return { ok: false, error: '账号不存在' };
    acc.appearance = appearance;
  }
  return { ok: true, appearance };
}

export async function updateAccountNickname(uid, nickname) {
  if(!renameEnabled)return null;
  const cleanNick = String(nickname || '').trim().slice(0, 12);
  if (!cleanNick) return null;
  if (DB_PROVIDER === 'mongodb' && MONGODB_URI) {
    const col = await getAccountsCollection();
    await col.updateOne({ uid }, { $set: { nickname: cleanNick } });
  } else {
    const acc = [...memoryAccounts.values()].find(a => a.uid === uid);
    if (acc) acc.nickname = cleanNick;
  }
  return cleanNick;
}

export async function updateAccountAvatar(uid, { avatarId, avatarUrl } = {}) {
  const profile=await accountProfile(uid);
  const update = {};
  if (typeof avatarId === 'string' && avatarId.trim()) {
    update.avatarId = avatarId.trim().slice(0, 32);
    if(!canUseAvatar(update.avatarId,profile.level,profile.rewardBook))return {ok:false,error:'军衔等级不足'};
  }
  if (typeof avatarUrl === 'string') {
    const cleaned = sanitizeAvatarUrl(avatarUrl, null);
    if (cleaned === null) return { ok: false, error: '头像格式或大小不符合要求' };
    update.avatarUrl = cleaned;
  }

  if (DB_PROVIDER === 'mongodb' && MONGODB_URI) {
    const col = await getAccountsCollection();
    await col.updateOne({ uid }, { $set: update });
    const acc = await col.findOne({ uid }, { projection: { passwordHash: 0 } });
    return acc ? { ok: true, account: sanitizeAccount(acc,profile) } : { ok: false, error: '账号不存在' };
  }

  const acc = [...memoryAccounts.values()].find(a => a.uid === uid);
  if (!acc) return { ok: false, error: '账号不存在' };
  Object.assign(acc, update);
  return { ok: true, account: sanitizeAccount(acc,profile) };
}

// 分模式计数原本只留在浏览器。合并已知桶/字段，旧客户端未提交时不覆盖云端。
function mergeModeStats(previous, incoming) {
  const result = {};
  for (const mode of ['match', 'bot', 'pve']) {
    const bucket = { ...(previous?.[mode] || {}) };
    for (const key of ['matches', 'wins', 'losses', 'draws', 'kills', 'deaths', 'assists', 'headshots']) {
      const n = incoming?.[mode]?.[key];
      if (Number.isSafeInteger(n) && n >= 0) bucket[key] = n;
    }
    result[mode] = bucket;
  }
  return result;
}

function reject(status,message){throw Object.assign(new Error(message),{status})}
function count(value,max=2147483647){
  if(value===undefined)return 0;
  if(!Number.isSafeInteger(value)||value<0||value>max)reject(400,'计数超出有效范围');
  return value;
}
function historyEntry(r){
  if(r&&(!eligibility(r).history||eligibility(r).custom&&r.queueType!=='custom'))reject(400,'靶场、教学、训练或未标明自定义队列的战报无效');
  if(!r||typeof r!=='object'||Array.isArray(r))reject(400,'战绩格式无效');
  const id=r.id??('m_'+crypto.randomUUID());
  if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,96}$/.test(id))reject(400,'战绩编号无效');
  const period=verifiedPeriod(id,r.period);
  return {id,...(r.reconnects?{reconnects:r.reconnects}:{}),...(r.forfeit?{forfeit:true}:{}),...(r.offline?{offline:true}:{}),...(period?{period}:{}),mode:String(r.mode||'tdm').slice(0,32),mapId:String(r.mapId||'unknown').slice(0,64),
    queueType:['match','bot','custom'].includes(r.queueType)?r.queueType:'unknown',
    result:['win','loss','draw','quit','disconnect'].includes(r.result)?r.result:'draw',
    kills:count(r.kills,10000),deaths:count(r.deaths,10000),assists:count(r.assists,10000),
    ...(r.humanKills===undefined&&r.botKills===undefined?{}:
      {humanKills:count(r.humanKills,10000),botKills:count(r.botKills,10000)}),
    scoreBlue:count(r.scoreBlue,10000),scoreRed:count(r.scoreRed,10000),
    xpGained:count(r.xpGained,1000000),creditsGained:count(r.creditsGained,1000000),
    ...(r.mode==='hardpoint'&&r.hot&&period?{hot:structuredClone(r.hot)}:{}),
    ...(r.vehicles===undefined?{}:{vehicles:validateReport(r)}),
    headshots:r.headshots??0,gunStats:structuredClone(r.gunStats??{}),
    throwKills:r.throwKills??0,blastKills:r.blastKills??0,meleeKills:r.meleeKills??0,
    seconds:r.seconds??0,enemyVehicles:r.enemyVehicles??0,team:r.team??null,
    playedAt:r.playedAt??Date.now()};
}
function addRecords(existing,records){
  const history=[...(existing.matchHistory||[])];
  for(const r of records){
    const entry=historyEntry(r);
    if(entry.botKills+entry.humanKills>entry.kills)reject(400,'战绩分类不符');
    if(!history.some(item=>item.id===entry.id))history.unshift(entry);
  }
  return history.slice(0,RULES.matchHistoryLimit);
}
export const rankEvents={};
async function commit(uid,old,next){
  if(old.uid)migrateCareer(old); // 拒绝未来格式或非法版本，避免回写覆盖
  const rev=old.revision??0;
  if(!Number.isSafeInteger(rev+1))reject(422,'存档版本超出范围');
  next.periods=advancePeriods(old.periods);
  next.revision=rev+1;
  if(!await saveProfile(uid,next,rev))reject(409,'云存档已更新，请重新登录读取最新进度');
  if(next.level!==old.level){
    try{rankEvents.promoted?.(uid,next.level)}catch(e){console.warn('军衔通知失败',e.message)}
  }
  return next;
}
// 同一个 uid 的余额、授权及消费流水共用一份带版本的存档。
export async function accountWishes(uid,change){
  if(change!==undefined&&(!wishable(change?.sku)||typeof change.saved!=='boolean'))reject(400,'无效心愿单操作');
  let account;
  if(DB_PROVIDER==='mongodb'&&MONGODB_URI){
    const col=await getAccountsCollection();
    if(change)await col.updateOne({uid},{[change.saved?'$addToSet':'$pull']:{shopWishes:change.sku}});
    account=await col.findOne({uid},{projection:{shopWishes:1}});
  }else{
    account=[...memoryAccounts.values()].find(a=>a.uid===uid);
    if(account&&change){
      const ids=new Set(account.shopWishes);
      if(change.saved)ids.add(change.sku);else ids.delete(change.sku);
      account.shopWishes=[...ids];
    }
  }
  if(!account)reject(404,'账号不存在');
  return (account.shopWishes||[]).filter(wishable);
}
export async function purchaseForAccount(uid,request){
  const old=await loadProfile(uid);
  if(!old)reject(409,'账号存档不存在');
  const now=Date.now();
  const result=settlePurchase(old,request,now,worldTime(now));
  if(result.replayed)return result;
  result.profile.lastRewardSync=null;
  try{
    await commit(uid,old,result.profile);
    return result;
  }catch(error){
    if(error.status!==409)throw error;
    // 两个同号请求同时读到旧版时，后到者恢复胜出请求的凭证。
    const latest=await loadProfile(uid);
    if(latest?.purchases?.some(x=>x.requestId===request.requestId))return settlePurchase(latest,request);
    throw error;
  }
}
export async function syncAccountProfile(uid, payload = {}, courses={}) {
  const stored=await loadProfile(uid);
  const existing=stored?migrateCareer(stored):{};
  if(payload.revision===undefined&&existing.purchases?.length)reject(409,'消费后必须携带存档版本');
  if(payload.purchases!==undefined)reject(400,'消费流水只读');
  if(payload.requestId!==undefined){
    if(typeof payload.requestId!=='string'||!/^[a-zA-Z0-9_-]{8,96}$/.test(payload.requestId))reject(400,'同步编号无效');
    if(existing.lastRewardSync===payload.requestId&&payload.revision===existing.revision-1)return existing;
  }
  if(payload.revision!==undefined&&count(payload.revision)!==(existing.revision??0))
    reject(409,'云存档已更新，请重新登录读取最新进度');
  if(payload.revision!==undefined&&existing.uid)checkProgress(existing,payload);
  for(const key of ['level','xp','credits','totalKills','totalDeaths','totalAssists','totalWins','totalMatches'])
    count(payload[key]);
  if(payload.level===0||payload.level>MAX_RANK)reject(400,'军衔无效');
  if((payload.xp??existing.xp??0)>=(rankNeed(payload.level??existing.level??1)||1))reject(400,'军衔经验无效');
  if(payload.presets!==undefined&&(!Array.isArray(payload.presets)||payload.presets.length!==5))reject(400,'配装数量无效');
  if(payload.records!==undefined&&(!Array.isArray(payload.records)||payload.records.length>RULES.matchHistoryLimit))
    reject(400,'战绩数量无效');
  for(const n of Object.values(payload.weaponKills||{}))count(n);
  for(const bucket of Object.values(payload.weaponStats||{}))
    for(const k of ['kills','headshots','matches','wins'])count(bucket?.[k]);
  const merged = {
    ...existing,
    level: payload.level ?? existing.level ?? RULES.starting.level,
    xp: payload.xp ?? existing.xp ?? RULES.starting.xp,
    credits: payload.credits ?? existing.credits ?? RULES.starting.credits,
    totalKills: payload.totalKills ?? existing.totalKills ?? 0,
    totalDeaths: payload.totalDeaths ?? existing.totalDeaths ?? 0,
    totalAssists: payload.totalAssists ?? existing.totalAssists ?? 0,
    totalWins: payload.totalWins ?? existing.totalWins ?? 0,
    totalMatches: payload.totalMatches ?? existing.totalMatches ?? 0,
    ...(payload.statsByMode && typeof payload.statsByMode === 'object' && !Array.isArray(payload.statsByMode)
      ? { statsByMode: mergeModeStats(existing.statsByMode, payload.statsByMode) } : {}),
    weaponStats: payload.weaponStats && typeof payload.weaponStats === 'object' && !Array.isArray(payload.weaponStats)
      ? payload.weaponStats
      : (existing.weaponStats || {}),
    weaponKills: payload.weaponKills && typeof payload.weaponKills === 'object'
      ? payload.weaponKills
      : (existing.weaponKills || {}),
    missions: Array.isArray(payload.missions) ? payload.missions : (existing.missions || []),
    presets: Array.isArray(payload.presets) ? payload.presets : (existing.presets || null),
    matchHistory:addRecords(existing,payload.records||[])
  };
  if(payload.revision!==undefined&&existing.uid){
    Object.assign(merged,settleRewards(existing,payload));
    const career={statsByMode:existing.statsByMode,vehicleStats:existing.vehicleStats,
      achievements:structuredClone(existing.achievements)};
    achievementBook(career);
    for(const record of payload.records||[])if(eligibility(record).achievements)advanceAchievements(career,record);
    if(payload.equipTitle!==undefined&&!wearTitle(career,payload.equipTitle))reject(400,'称号尚未解锁');
    merged.achievements=career.achievements;
    merged.weaponStats=structuredClone(existing.weaponStats||{});
    merged.weaponKills=structuredClone(existing.weaponKills||{});
    merged.gunSkins={...existing.gunSkins};
    for(const r of payload.records||[])if(eligibility(r).weapons)addGunRecord(merged,r);
    if(payload.equipGunSkin!==undefined)setGunSkin(merged,payload.equipGunSkin?.id,payload.equipGunSkin?.key);
    if(payload.records?.length){
      for(const key of ['totalMatches','totalKills','totalDeaths','totalWins','totalAssists','statsByMode'])
        merged[key]=existing[key]??(key==='statsByMode'?{}:0);
      countMatches(merged,payload.records);
      for(const record of payload.records){
        if(!record.id.startsWith('srv_'))continue;
        const row=merged.matchHistory.find(e=>e.id===record.id);
        const receipt=merged.rewardBook.recent.find(x=>x.id==='match:'+record.id);
        const done=m=>m.progress>=m.target;
        const missionsCompletedNow=merged.missions.filter(m=>done(m)&&existing.missions?.some(o=>o.id===m.id&&!done(o))).length;
        row.summary={...unlockSummary(existing,merged,record),missionsCompletedNow,
          from:receipt?.from??existing.level,newLevel:receipt?.level??merged.level};
      }
    }
    merged.lastRewardSync=payload.requestId??existing.lastRewardSync??null;
  }
  // 仅内部旧档导入可无 revision。HTTP 同步在入口即拒绝无版本请求。
  if(payload.revision===undefined){
    for(const [field,type] of [['unlockedTracers','tracers'],['unlockedVisors','visors']]){
      if(Array.isArray(payload[field]))merged[field]=[...new Set([...(existing[field]||[]),
        ...payload[field].filter(key=>item(itemId(type,key)))])];
    }
  }
  for(const [field,type] of [['equippedTracer','tracers'],['equippedVisor','visors']]){
    if(payload[field]!==undefined)merged[field]=canEquip(merged,itemId(type,payload[field]))?payload[field]:'default';
  }
  if(Array.isArray(merged.presets))merged.presets=merged.presets.map(raw=>legalGuns(raw,merged));
  if(payload.vehicleGarage!==undefined){
    const g=payload.vehicleGarage;
    if(!g?.mods||!g.skins||!Number.isSafeInteger(payload.revision))reject(400,'载具配装无效');
    merged.vehicleGarage={mods:loadouts(g.mods),skins:skinLoadout(g.skins,ownedSkins(courses,merged.level,merged.rewardBook))};
  }
  // 不接收客户端自报的累计值。沿用战报 ID 去重及修订号保护。
  if(payload.revision!==undefined&&payload.records?.length){
    merged.vehicleStats=structuredClone(existing.vehicleStats||{});
    const ids=new Set((existing.matchHistory||[]).map(r=>r.id));
    for(const record of payload.records)if(eligibility(record).vehicles&&record.vehicles&&!ids.has(record.id)){
      applyVehicleRecord(merged,historyEntry(record));ids.add(record.id);
    }
  }
  return commit(uid,existing,merged);
}

// 仅供旧档导入及迁移测试使用，HTTP 单条写入已关闭。
export async function appendMatchRecord(uid, record = {}) {
  const existing=(await loadProfile(uid))||{};
  const entry=historyEntry(record);
  const prev=existing.matchHistory?.find(r=>r.id===entry.id);
  if(prev)return {entry:prev,profile:existing};
  const matchHistory=addRecords(existing,[{...record,id:entry.id}]);
  return {entry:matchHistory[0],profile:await commit(uid,existing,{...existing,matchHistory})};
}
