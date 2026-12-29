import {offerFor} from '../shared/offers.js';
import {owns} from '../shared/items.js';
import {countMatches} from '../shared/matchCareer.js';
import {applyVehicleRecord} from '../shared/vehicleCareer.js';
import {addGunRecord} from '../shared/weaponCareer.js';
import {achievementBook,advanceAchievements} from '../shared/achievements.js';
import {syncActivity} from '../shared/activity.js';
import {currentWorldTime as activityClock} from './worldClock.js';
import {advanceDaily} from '../shared/dailyMissions.js';
import {grant,wasPaid} from '../shared/rewards.js';
import {rewardsBetween,canUseAvatar} from '../config/ranks.js';
import {restoreGarage,garagePayload} from './vehicleGarage.js';
import {courseRecords,courseKey} from '../config/antiArmor.js';
import { NETWORK_CONFIG } from '../config/networkConfig.js';
import { state, savePresets, loadPresets } from '../state.js';
import {
  API_BASE,
  getAuthToken,
  getAuthHeaders,
  getSavedAccount,
  setSavedNickname,
  registerAccount as apiRegister,
  loginWithAccount as apiLogin,
  logoutAccount as apiLogout
} from '../net/authAdapter.js';
import { getProfile, purchaseGuest, saveProfile, restoreGuest, resetProfileToDefault, updateProfileAvatar } from './progression.js';
import { DEFAULT_PRESETS } from '../config/weapons.js';



import {ownerKey, saveLook, pendingLook} from './localLook.js';

// 每个页面独立续租。正式对局状态由房间覆盖，客户端只能报告大厅或匹配中。
let pulseTimer,connection,phase='LOBBY';
function stopPresence(){
  clearInterval(pulseTimer);
  connection=null;
  phase='LOBBY';
}
async function pulse(status=phase){
  const active=connection;
  if(!active||active.token!==getAuthToken())return;
  try{
    const res=await fetch(API_BASE+'/api/presence',{
      signal:globalThis.AbortSignal?.timeout?.(8000),
      method:'POST',headers:{...getAuthHeaders(),'Content-Type':'application/json'},
      body:JSON.stringify({connection:active.id,phase:status}),keepalive:status==='OFFLINE'
    });
    if(res.status===401&&connection===active&&getAuthToken()===active.token){
      logoutAccountClient(false);
      notice('登录已失效，请重新登录');
    }
  }catch{} // 短时网络中断由下一次心跳恢复
}
export function matching(value){
  phase=value?'MATCHMAKING':'LOBBY';
  void pulse();
}
export function roomToken(){
  if(!currentAccount||isGuestMode)return '';
  if(!session.token||session.token!==getAuthToken())throw Error('登录已变更，请重新登录');
  return session.token;
}
if(globalThis.window?.addEventListener){
  window.addEventListener('pagehide',()=>{clearInterval(pulseTimer);void pulse('OFFLINE')});
  window.addEventListener('pageshow',e=>{if(e.persisted&&connection)startPresence()});
  window.addEventListener('storage',e=>{
    if((e.key===null||e.key==='ma_auth_token_v1')&&getAuthToken()!==(session.token||'')){
      stopPresence();
      window.location.reload();
    }
  });
}
function startPresence(){
  stopPresence();
  if(!window.addEventListener||isGuestSession())return;
  connection={id:globalThis.crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint32Array(4))).join('_'),token:session.token};
  void pulse();
  pulseTimer=setInterval(()=>void pulse(),15000);
}
function characterReady() {
  startPresence();
  if (!isGuestSession() && currentAccount?.appearance && !pendingLook(ownerKey(currentAccount))) {
    saveLook(ownerKey(currentAccount), currentAccount.appearance);
  }
  window.dispatchEvent(new CustomEvent('ma:character-ready'));
}

export async function saveAccountLook(appearance) {
  const uid=currentAccount?.uid;
  const token=getAuthToken();
  if(!uid || !token || isGuestMode) throw new Error('请重新登录');
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(), 10000);
  try {
    const response=await fetch(API_BASE+'/api/account/appearance',{
      method:'POST',headers:{'Content-Type':'application/json',...getAuthHeaders()},
      body:JSON.stringify({uid,appearance}),signal:controller.signal
    });
    if(response.status===401 || response.status===409) throw new Error('登录已变更，请刷新重登');
    if(response.status===404) {
      if(currentAccount?.uid!==uid || getAuthToken()!==token) throw new Error('账号已切换，请刷新');
      return null; // 仅接口缺失时允许本地保存
    }
    const data=await response.json();
    if(!response.ok || !data.ok || !data.appearance) throw new Error('保存失败，请重试');
    if(currentAccount?.uid!==uid || getAuthToken()!==token) throw new Error('账号已切换，请刷新');
    currentAccount.appearance=data.appearance;
    return data.appearance;
  } catch(error) {
    if(error.name==='AbortError'||error instanceof TypeError||error instanceof SyntaxError)
      throw new Error('未确认保存，请检查网络后重试');
    throw error;
  } finally { clearTimeout(timeout); }
}

let syncTimer=null,waiters=[],queue=Promise.resolve();
let session={revision:0,records:[]};
function notice(message=''){
  const box=globalThis.document?.getElementById?.('cloud-status');
  if(box){box.textContent=message;box.hidden=!message}
}
function resetSync(profile){
  clearTimeout(syncTimer);
  for(const resolve of waiters.splice(0))resolve(false);
  session={revision:profile?.revision??0,token:getAuthToken(),records:[],outdated:!!profile&&!Number.isSafeInteger(profile.revision)};
  notice();
}
let currentAccount = getSavedAccount();
let isGuestMode = false;

export function getCurrentAccount() {
  return currentAccount;
}

export function isGuestSession() {
  return isGuestMode || !getAuthToken();
}

export function compressAvatarFile(file, { size = 160, quality = 0.82 } = {}) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type?.startsWith('image/')) {
      reject(new Error('请选择图片文件'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      reject(new Error('图片不能超过 5MB'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > 320000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.6);
        }
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error('图片解析失败'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
}

function applyCloudProfileToState(profile) {
  if(currentAccount?.vehicleCourses){
    const uid=currentAccount.uid;
    const saved=courseRecords(uid);
    for(const i of [0,1,2,3,4])if(currentAccount.vehicleCourses[i])saved[i]=true;
    try{localStorage.setItem(courseKey(uid),JSON.stringify(saved))}catch{}
  }
  resetSync(profile);
  const uid=currentAccount?.uid;
  const migrate=restoreGarage(uid,profile?.vehicleGarage,courseRecords(uid),profile?.level,profile?.rewardBook);
  // 先彻底重置为全新初始状态，禁止用 localStorage 旧数据兜底
  state.account=currentAccount;
  const localProf = resetProfileToDefault({ clearStorage: true });

  if (profile && typeof profile === 'object') {
    Object.assign(localProf, {
      level: profile.level ?? localProf.level,
      xp: profile.xp ?? localProf.xp,
      credits: profile.credits ?? localProf.credits,
      purchases: structuredClone(profile.purchases||[]),
      totalKills: profile.totalKills ?? 0,
      totalDeaths: profile.totalDeaths ?? 0,
      totalAssists: profile.totalAssists ?? 0,
      totalWins: profile.totalWins ?? 0,
      totalMatches: profile.totalMatches ?? 0,
      unlockedWeapons: Array.isArray(profile.unlockedWeapons) ? profile.unlockedWeapons : localProf.unlockedWeapons,
      gunSkins:profile.gunSkins||{},
      achievements:profile.achievements,
      activity:profile.activity??null,missionDay:profile.missionDay??null,
      rewardBook: profile.rewardBook,
      vehicleStats: profile.vehicleStats||{},
      weaponStats: profile.weaponStats && typeof profile.weaponStats === 'object' ? profile.weaponStats : {},
      weaponKills: profile.weaponKills && typeof profile.weaponKills === 'object' ? profile.weaponKills : {},
      unlockedTracers: Array.isArray(profile.unlockedTracers) ? profile.unlockedTracers : ['default'],
      unlockedVisors: Array.isArray(profile.unlockedVisors) ? profile.unlockedVisors : ['default'],
      equippedTracer: profile.equippedTracer ?? 'default',
      equippedVisor: profile.equippedVisor ?? 'default',
      avatarId: profile.avatarId ?? 'vanguard',
      avatarUrl: typeof profile.avatarUrl === 'string' ? profile.avatarUrl : '',
      missions: Array.isArray(profile.missions) && profile.missions.length ? profile.missions : localProf.missions,
      matchHistory: Array.isArray(profile.matchHistory) ? profile.matchHistory : [],
      statsByMode: profile.statsByMode && typeof profile.statsByMode === 'object' ? profile.statsByMode : localProf.statsByMode
    });
  }

  achievementBook(localProf);
  saveProfile();

  if (profile && Array.isArray(profile.presets) && profile.presets.length === 5) {
    state.presets = profile.presets;
  } else {
    state.presets = structuredClone(DEFAULT_PRESETS);
  }
  savePresets();

  state.profile = localProf;
  if(migrate)void syncAccountProfileToCloud();
  window.dispatchEvent(new CustomEvent('ma:profile-synced', { detail: { account: currentAccount, profile: localProf } }));
}

export async function bootstrapAuthSession() {
  const token = getAuthToken();
  if (!token) {
    currentAccount = null;
    isGuestMode = true;
    openAuthModal('login');
    return { authenticated: false };
  }

  try {
    const res = await fetch(`${API_BASE}/api/auth/me`, { headers: getAuthHeaders() });
    if(getAuthToken()!==token)return {authenticated:false};
    if(res.status===401)apiLogout();
    if (!res.ok) throw new Error('unauthorized');
    const data = await res.json();
    if(getAuthToken()!==token)return {authenticated:false};
    if (data?.ok) {
      isGuestMode = false;
      currentAccount = data.account;
      setSavedNickname(data.account.nickname);
      applyCloudProfileToState(data.profile);
      closeAuthModal();
      characterReady();
      return { authenticated: true, account: currentAccount };
    }
  } catch {
    currentAccount = null;
    isGuestMode = true;
    openAuthModal('login');
  }
  return { authenticated: false };
}

export async function loginAccountClient(username, password) {
  const data = await apiLogin(username, password);
  if (!data?.ok) return data;
  isGuestMode = false;
  currentAccount = data.account;
  setSavedNickname(data.account.nickname);

  if (data.profile) {
    applyCloudProfileToState(data.profile);
  } else {
    const res = await fetch(`${API_BASE}/api/auth/me`, { headers: getAuthHeaders() });
    const me = await res.json();
    if (me?.ok && me.profile) {
      applyCloudProfileToState(me.profile);
    }
  }

  closeAuthModal();
  characterReady();
  return data;
}

export async function registerAccountClient(username, password, nickname) {
  const data = await apiRegister(username, password, nickname);
  if (!data?.ok) return data;
  isGuestMode = false;
  currentAccount = data.account;
  applyCloudProfileToState(data.profile);
  // 注册响应已包含初始档案，无需再次覆盖服务器数据。
  closeAuthModal();
  characterReady();
  return data;
}

export function logoutAccountClient(revoke=true) {
  stopPresence();
  if(revoke&&getAuthToken()&&getAuthToken()===session.token){
    void fetch(API_BASE+'/api/auth/logout',{method:'POST',headers:getAuthHeaders(),keepalive:true}).catch(()=>{});
  }
  apiLogout();
  resetSync();
  currentAccount = null;
  isGuestMode = true;
  state.account = null;
  state.profile=restoreGuest();
  state.presets=loadPresets();
  window.dispatchEvent(new CustomEvent('ma:profile-synced'));
  openAuthModal('login');
}

export function continueAsGuest() {
  if(getAuthToken())logoutAccountClient();
  stopPresence();
  if(state.account){
    state.account=null;
    state.profile=restoreGuest();
    state.presets=loadPresets();
  }
  currentAccount=null;
  resetSync();
  isGuestMode = true;
  closeAuthModal();
  characterReady();
  window.dispatchEvent(new CustomEvent('ma:profile-synced'));
}

export async function updateNicknameClient(nickname) {
  const clean = String(nickname || '').trim().slice(0, 12);
  if (!clean) return { ok: false, error: '昵称不能为空' };
  setSavedNickname(clean);
  if (currentAccount) currentAccount.nickname = clean;

  if (!getAuthToken()) {
    window.dispatchEvent(new CustomEvent('ma:profile-synced'));
    return { ok: true, nickname: clean };
  }

  const res = await fetch(`${API_BASE}/api/account/nickname`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ nickname: clean })
  });
  const data = await res.json();
  if (data?.ok) {
    window.dispatchEvent(new CustomEvent('ma:profile-synced'));
  }
  return data;
}

export async function updateAvatarClient({ avatarId, avatarUrl } = {}) {
  if(!canUseAvatar(avatarId?.trim(),getProfile().level,getProfile().rewardBook))return {ok:false,error:'军衔等级不足'};
  if (!getAuthToken()) {
    updateProfileAvatar({ avatarId, avatarUrl });
    window.dispatchEvent(new CustomEvent('ma:profile-synced'));
    return { ok: true, localOnly: true };
  }

  const res = await fetch(`${API_BASE}/api/account/avatar`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ avatarId, avatarUrl })
  });
  if (!res.ok) {
    const errText = await res.text();
    console.error('[Auth] 更新头像失败:', res.status, errText);
    return { ok: false, error: `保存失败 (${res.status})` };
  }
  const data = await res.json();
  if (data?.ok && data.account) {
    currentAccount = data.account;
    state.account = currentAccount;
    window.dispatchEvent(new CustomEvent('ma:profile-synced', { detail: { account: currentAccount } }));
  }
  return data;
}

// 以服务端快照为基准，只重放请求发出后尚未确认的战报。购买不再推算本地余额差。
function applyConfirmed(saved,active){
  const prof=getProfile();
  const fresh={level:saved.level,xp:saved.xp,credits:saved.credits,
    activity:structuredClone(saved.activity),missionDay:structuredClone(saved.missionDay),missions:structuredClone(saved.missions),rewardBook:structuredClone(saved.rewardBook)};
  Object.assign(fresh,{gunSkins:saved.gunSkins??prof.gunSkins??{},weaponStats:structuredClone(saved.weaponStats||{}),
    weaponKills:structuredClone(saved.weaponKills||{})});
  if(saved.achievements)fresh.achievements=structuredClone(saved.achievements);
  for(const key of ['totalMatches','totalWins','totalKills','totalDeaths','totalAssists','statsByMode','matchHistory','vehicleStats']){
    if(saved[key]!==undefined)fresh[key]=structuredClone(saved[key]);
  }
  for(const r of active.records){
    if(grant(fresh,'match:'+r.id,{credits:r.creditsGained,xp:r.xpGained})){
      advanceDaily(fresh,r,r.period?.dailyKey);
      addGunRecord(fresh,r);
      countMatches(fresh,[r]);
      applyVehicleRecord(fresh,r);
      fresh.matchHistory=[r,...(fresh.matchHistory||[])].slice(0,25);
      if(fresh.achievements)advanceAchievements(fresh,r);
    }
  }
  if(active.records.length)syncActivity(fresh,activityClock());
  for(const key of ['unlockedWeapons','unlockedVisors','unlockedTracers','purchases']){
    if(Array.isArray(saved[key]))fresh[key]=structuredClone(saved[key]);
  }
  for(const field of ['equippedTracer','equippedVisor'])if(saved[field]!==undefined)fresh[field]=saved[field];
  Object.assign(prof,fresh);
  saveProfile();
  window.dispatchEvent(new CustomEvent('ma:rewards-synced'));
}

function currentSession(active){
  return active===session&&active.token&&active.token===getAuthToken()&&!isGuestMode;
}
const changed=()=>({ok:false,error:'登录已变化，请重新登录核对交易'});
async function sendPurchase(active){
  const pending=active.pendingPurchase;
  for(let attempt=0;attempt<2;attempt++){
    if(!currentSession(active))return changed();
    try{
      const res=await fetch(API_BASE+'/api/purchases',{
        method:'POST',signal:AbortSignal.timeout(8000),
        headers:{'Content-Type':'application/json',...getAuthHeaders()},body:JSON.stringify(pending)
      });
      const data=await res.json();
      if(!currentSession(active))return changed();
      if([400,401,409].includes(res.status)){
        delete active.pendingPurchase;
        return {ok:false,code:data.code,error:data.error||'购买未完成，请重新登录核对'};
      }
      const {profile,receipt}=data;
      if(!res.ok||!data.ok||receipt?.requestId!==pending.requestId||receipt.sku!==pending.sku||
        receipt.price!==pending.expectedPrice||!owns(profile,pending.sku))throw Error('UNCONFIRMED');
      if(profile.revision!==active.revision+1||receipt.revision!==profile.revision){
        delete active.pendingPurchase;
        return {ok:false,error:'交易已入账，云端另有更新，请重新登录'};
      }
      applyConfirmed(profile,active);
      active.revision=profile.revision;
      delete active.pendingPurchase;
      notice();
      return {ok:true,receipt};
    }catch{
      if(!currentSession(active))return changed();
    }
  }
  return {ok:false,error:'交易结果待确认，请重试或重新登录核对'};
}

// 所有账号写入共用同一队列。先结算已有战报，未确认的购买沿用原编号。
export async function purchaseItem(sku,expectedPrice,offerKey=null){
  const active=session;
  const offer=offerFor(sku,getProfile(),activityClock());
  if(!offer||offer.remaining===0||expectedPrice!==offer.price||offerKey!==offer.key)return {ok:false,error:'物品或价格已变化，请刷新'};
  if(isGuestSession()&&!state.account)return purchaseGuest(sku,expectedPrice,offerKey);
  if(!currentSession(active)||active.outdated)return changed();
  const flush=!active.pendingPurchase&&(active.records.length||active.unconfirmed)
    ?syncAccountProfileToCloud({immediate:true}):null;
  const run=async()=>{
    if(flush&&!await flush)return {ok:false,error:'请先确认云存档同步'};
    if(!currentSession(active))return changed();
    if(active.pendingPurchase){
      const prior=active.pendingPurchase;
      const outcome=await sendPurchase(active);
      if(!outcome.ok||prior.sku===sku)return outcome;
      return {ok:false,error:'上笔交易已确认，请重新核对余额后购买'};
    }
    if(owns(getProfile(),sku))return {ok:false,error:'已持有该物品'};
    active.pendingPurchase={sku,expectedPrice,offerKey,revision:active.revision,
      requestId:crypto.randomUUID?.()??Array.from(crypto.getRandomValues(new Uint32Array(4))).join('_')};
    return sendPurchase(active);
  };
  queue=queue.then(run).catch(()=>({ok:false,error:'购买未确认，请重试'}));
  return queue;
}

// 同一会话串行写入，延迟合并的调用者共享结果。切换账号时撤销尚未发送的旧请求。
export async function syncAccountProfileToCloud({ immediate=false, record, claimId, rerollId, claimAll, claimActivity, equipTitle, equipGunSkin, effect }={}) {
  const token=getAuthToken(),active=session;
  if(!token||isGuestMode)return false;
  if(active.outdated){notice('云存档服务版本过旧，已暂停上传，请先更新后端。');return false}
  if(active.token!==undefined&&active.token!==token){
    notice('登录已变更，已停止同步。请重新登录。');return false;
  }
  if(record&&record.queueType!=='bot')return false;
  if(record&&!active.records.some(r=>r.id===record.id))active.records.push(record);
  const valid=()=>active===session&&token===getAuthToken()&&!isGuestMode;
  // 两次响应都丢失时保留原始请求，在同一账号会话下先确认旧写入，再发送新战报。
  const run=async()=>{
    if(!valid())return false;
    if(active.pendingPurchase){
      const outcome=await sendPurchase(active);
      if(!outcome.ok||!valid()){notice(outcome.error);return false}
    }
    if(active.unconfirmed){
      const prior=JSON.parse(active.unconfirmed);
      if(!await send(active.unconfirmed)||!valid())return false;
      if(rerollId&&prior.rerollId===rerollId)return true;
    }
    const records=active.records.slice(0,25);
    const prof = getProfile();
    const payload = {
      requestId:globalThis.crypto.randomUUID?.()??Array.from(crypto.getRandomValues(new Uint32Array(4))).join('_'),claimId,rerollId,claimAll,claimActivity,equipTitle,equipGunSkin,
      vehicleGarage: garagePayload(currentAccount?.uid,courseRecords(currentAccount?.uid),prof.level,prof.rewardBook),
      equippedTracer: effect?.type==='tracers'?effect.key:prof.equippedTracer,
      equippedVisor: effect?.type==='visors'?effect.key:prof.equippedVisor,
      presets: state.presets,
      revision:active.revision,...(records.length?{records}:{}),
    };
    return send(JSON.stringify(payload));
  };
  async function send(body){
    const payload=JSON.parse(body),{records=[],claimId}=payload;
    active.unconfirmed=body;
    try{
      let res,data;
      for(let attempt=0;attempt<2;attempt++){
       try{
        res=await fetch(API_BASE+(records.length?'/api/matches/bot/sync':'/api/profile/sync'),{
         method:'POST',signal:AbortSignal.timeout(8000),
         headers:{'Content-Type':'application/json',...getAuthHeaders()},body
        });
        data=await res.json();
        break;
       }catch(e){if(attempt||!valid())throw e}
      }
      if(!valid())return false;
      if([400,401,409].includes(res.status))delete active.unconfirmed;
      if(res.status===409){notice('云端已有新存档。本次修改未上传，请重新登录读取云端进度。');return false}
      if(res.status===401){notice('登录已失效，请重新登录后核对云端进度。');return false}
      if(res.status===400){notice('服务器未通过存档校验，本次修改未上传。');return false}
      if(!res.ok||!data?.ok)throw new Error('SAVE_FAILED');
      if(!Number.isSafeInteger(data.profile?.revision)||data.profile.revision!==active.revision+1){
        notice('服务器未确认存档版本，请检查前后端版本。');return false;
      }
      delete active.unconfirmed;
      active.revision=data.profile.revision;
      if(records.length){
        const sent=new Set(records.map(r=>r.id));
        active.records=active.records.filter(r=>!sent.has(r.id));
      }
      const saved=data.profile;
      if(saved.missionDay||saved.rewardBook)applyConfirmed(saved,active);
      if(effect&&saved[effect.type==='tracers'?'equippedTracer':'equippedVisor']!==effect.key)return false;
      if(payload.equipGunSkin&&saved.gunSkins?.[payload.equipGunSkin.id]!==payload.equipGunSkin.key)return false;
      if(payload.equipTitle!==undefined&&saved.achievements?.title!==payload.equipTitle){
        notice('服务器未确认称号，请检查前后端版本。');return false;
      }
      if(claimId&&!wasPaid(saved,claimId)){
        notice('服务器未确认奖励，请更新后端或重新登录。');return false;
      }
      if(payload.vehicleGarage&&!data.profile.vehicleGarage){
        notice('当前服务器未确认载具配装，请更新后端。');return false;
      }
      if(payload.vehicleGarage&&Object.keys(payload.vehicleGarage.skins).some(type=>
         data.profile.vehicleGarage.skins?.[type]!==payload.vehicleGarage.skins[type]||
         data.profile.vehicleGarage.mods?.[type]!==payload.vehicleGarage.mods[type])){
        notice('云端已按账号权限修正载具配装，请确认训练通关状态。');return false;
      }
      notice();return true;
    }catch{
      if(valid())notice('云端保存未确认，请检查网络。下次保存时会再次尝试。');
      return false;
    }
  };
  clearTimeout(syncTimer);
  const result=new Promise(resolve=>waiters.push(resolve));
  function flush(){
    const waiting=waiters.splice(0);
    queue=queue.then(run).catch(()=>false);
    queue.then(ok=>waiting.forEach(resolve=>resolve(ok)));
  }
  if(immediate)flush();
  else syncTimer=setTimeout(flush,NETWORK_CONFIG.accountSync.debounceMs);
  return result;
}

// 联机终局只读本人回执。与购买、领奖共用队列，迟到响应不能覆盖新登录或更新的档案。
export function readSettlement(id,update,retry=true){
  const active=session;
  const run=async()=>{
    if(!currentSession(active)||!/^srv_[a-f0-9-]{36}$/.test(id))return null;
    for(const ms of [0,150,350,800,1500,3000]){
      if(ms)await new Promise(done=>setTimeout(done,ms));
      if(!currentSession(active))return null;
      try{
        const res=await fetch(API_BASE+'/api/matches/'+id,{headers:getAuthHeaders(),signal:AbortSignal.timeout(2500)});
        if(res.status===401)return null;
        if(!res.ok)continue;
        const {entry,profile}=await res.json();
        if(!currentSession(active)||profile?.uid!==currentAccount.uid||entry?.id!==id||
           !wasPaid(profile,'match:'+id)||!entry.summary||!Number.isSafeInteger(profile.revision))return null;
        if(profile.revision>=active.revision){
          active.revision=profile.revision;
          applyConfirmed(profile,active);
          notice();
        }
        const {from,newLevel}=entry.summary;
        return {...entry,...entry.summary,levelsGained:newLevel-from,levelRewards:rewardsBetween(from,newLevel),
          previousDay:!!entry.period&&entry.period.dailyKey!==profile.missionDay?.key};
      }catch{}
    }
    return null;
  };
  queue=queue.then(run).catch(()=>null);
  queue.then(result=>{
    if(!currentSession(active))return;
    if(!result){
      notice('结算待确认，请稍后重新登录核对战报。');
      if(retry)setTimeout(()=>{
        if(currentSession(active))readSettlement(id,update,false);
      },15000);
    }
    update(result||{pending:true,delayed:true});
  });
  return {pending:true};
}

export function openAuthModal(mode = 'login') {
  const modal = document.getElementById('auth-modal');
  if (!modal) return;
  modal.classList.add('active');
  modal.dataset.mode = mode;
  const nickRow = document.getElementById('auth-nickname-row');
  const title = document.getElementById('auth-modal-title');
  const submit = document.getElementById('btn-auth-submit');
  const tabLogin = document.getElementById('auth-tab-login');
  const tabReg = document.getElementById('auth-tab-register');
  const err = document.getElementById('auth-error');
  if (err) err.textContent = '';

  const isReg = mode === 'register';
  if (nickRow) nickRow.style.display = isReg ? 'flex' : 'none';
  if (title) title.textContent = isReg ? '注册战术账户' : '登录战术账户';
  if (submit) submit.textContent = isReg ? '注册并同步存档' : '登录并同步存档';
  tabLogin?.classList.toggle('active', !isReg);
  tabReg?.classList.toggle('active', isReg);
}

export function closeAuthModal() {
  document.getElementById('auth-modal')?.classList.remove('active');
}