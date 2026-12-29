import assert from 'node:assert/strict';
process.env.DB_PROVIDER='memory';process.env.MONGODB_URI='';
const store=new Map();
globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
globalThis.window={location:{hostname:'localhost',search:''},dispatchEvent(){}};
globalThis.document={getElementById:()=>null};
const server=await import('../server/services/auth.js');
const {loadProfile,saveProfile}=await import('../server/services/db.js');
const client=await import('../js/core/authClient.js');
const game=await import('../js/core/progression.js');
const {state}=await import('../js/state.js');
const {initialMissions}=await import('../server/services/rewards.js');
let uid,attempts=0,requestId;
globalThis.fetch=async(url,opts)=>{
 if(url.includes('/api/matches/')){
  const profile=await loadProfile(uid);
  return {ok:true,json:async()=>({profile,entry:profile.matchHistory.find(r=>url.endsWith(r.id))})};
 }
 const body=JSON.parse(opts.body);
 let data;
 if(url.endsWith('/register')){
  data=await server.registerAccount(body);uid=data.account.uid;
  while(!data.profile.missions.some(m=>m.type==='wins'))data.profile.missions=initialMissions();
  await saveProfile(uid,data.profile,0);
 }else{
  assert(url.endsWith('/sync'));
  const profile=await server.syncAccountProfile(uid,body);
  if(body.claimId){
   if(++attempts===1){requestId=body.requestId;throw Error('模拟响应丢失')}
   assert.equal(requestId,body.requestId);
  }
  data={ok:true,profile};
 }
 return {ok:true,json:async()=>structuredClone(data)};
};
await client.registerAccountClient('reward-sync','test-local','玩家');
const profile=game.getProfile();
state.currentModeId='tdm';state.isOnline=false;
const {startGame,finalGame,settleGame}=await import('../server/services/matchResults.js');
async function win(){
 const room={botMatch:true,clients:[{sessionId:'a',auth:{identity:{uid}}}],getMeta:()=>({}),
  state:{modeId:'tdm',resolvedMapId:'port_s',blueScore:25,redScore:0,players:new Map([['a',{team:'blue',kills:0}]])}};
 startGame(room);
 await settleGame(finalGame(room,'blue'));
 return new Promise(resolve=>client.readSettlement(room.matchId,result=>resolve(!result.pending)));
}
assert.equal(await client.syncAccountProfileToCloud({immediate:true,record:{queueType:'bot'}}),false);
assert(await win());
const m=profile.missions.find(m=>m.type==='wins');
assert.equal(m.progress,1);
assert(await client.syncAccountProfileToCloud({immediate:true,claimId:'mission:'+m.id}));
assert.equal(attempts,2);
assert.equal(profile.credits,550);
assert.equal(profile.level,2);
assert(profile.missions.some(item=>item.id===m.id&&item.claimed));
assert.deepEqual(profile.rewardBook,(await loadProfile(uid)).rewardBook);
assert.equal((await loadProfile(uid)).revision,2);
console.log('PASS 云端发奖后响应丢失，重试不重复加币、不重复升级');
assert(await client.syncAccountProfileToCloud({immediate:true,claimActivity:'daily'}));
assert.equal(profile.credits,630);
assert.equal(profile.xp,200);
assert.deepEqual(profile.activity,(await loadProfile(uid)).activity);
assert(await client.syncAccountProfileToCloud({immediate:true,claimActivity:'daily'}));
assert.equal(profile.credits,630);
// 服务器已提交，但连续两次未收到响应。恢复后必须先用原编号确认，再写新战报。
const normalFetch=globalThis.fetch;
const lost=[];
globalThis.fetch=async(url,opts)=>{
  lost.push(opts.body);
  const result=await normalFetch(url,opts);
  if(lost.length<=2)throw Error('中断');
  return result;
};
assert.equal(await client.syncAccountProfileToCloud({immediate:true,claimAll:true}),false);
const savedAfterClaim=await loadProfile(uid);
assert.equal(savedAfterClaim.credits,690);
assert(await client.syncAccountProfileToCloud({immediate:true}));
globalThis.fetch=normalFetch;
assert(await win());
assert.equal(lost.length,4);
assert.equal(lost[0],lost[1]);
assert.equal(lost[1],lost[2]);
assert.notEqual(lost[2],lost[3]);
assert.equal(profile.credits,910); // 690 + 120 对局金币 + 100 升级奖励
assert.equal(profile.level,3);
assert.deepEqual(profile.rewardBook,(await loadProfile(uid)).rewardBook);
assert.equal((await loadProfile(uid)).matchHistory.length,2);
console.log('PASS 连续两次响应丢失后确认原请求，再读取服务端战报');
assert.equal(profile.achievements.stats.matches,2);
assert(await client.syncAccountProfileToCloud({immediate:true,equipTitle:'deploy'}));
assert.equal(profile.achievements.title,'deploy');
assert.deepEqual(profile.achievements,(await loadProfile(uid)).achievements);
assert(await client.syncAccountProfileToCloud({immediate:true,equipTitle:''}));
assert.equal(profile.achievements.title,'');
console.log('PASS 断线后成就累计及佩戴、卸下云端确认');
game.resetProfileToDefault();
const first=profile.missions[0];
first.progress=first.target;
profile.missionDay=null;
assert(game.recoverGuestMissions({dailyKey:'A',serverTime:1,nextDailyReset:2}));
assert(game.recoverGuestMissions({dailyKey:'B',serverTime:2,nextDailyReset:3}));
assert(!game.recoverGuestMissions({dailyKey:'B',serverTime:2,nextDailyReset:3}));
assert.equal(profile.rewardBook.recent[0].method,'auto');
console.log('PASS 游客按已校准的换日时间仅补发一次');
const {worldTime}=await import('../server/services/worldTime.js');
const {syncWorldTime}=await import('../js/core/worldClock.js');
globalThis.fetch=async()=>({ok:true,json:async()=>({ok:true,...worldTime()})});
const clock=await syncWorldTime();
game.resetProfileToDefault();
game.recoverGuestMissions(clock);
profile.missions.forEach(m=>m.progress=m.target);
game.recoverGuestMissions(clock);
assert(game.claimGuestActivity('daily','daily:'+clock.dailyKey+':20'));
assert(game.claimGuestActivity('daily'));
assert(!game.claimGuestActivity('daily'));
game.recoverGuestMissions(worldTime(clock.nextWeeklyReset));
assert(profile.rewardBook.recent.some(r=>r.id.startsWith('weekly:')&&r.method==='auto'));
console.log('PASS 游客活跃度单领、批量领取和周奖励补发');
