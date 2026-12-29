import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {MongoClient} from '../server/node_modules/mongodb/lib/index.js';
const port=process.env.MA_TEST_MONGO_PORT;
if(port)assert(/^\d{4,5}$/.test(port));
process.env.DB_PROVIDER=port?'mongodb':'memory';
process.env.MONGODB_URI=port?'mongodb://127.0.0.1:'+port:'';
process.env.MONGODB_DB='authority_'+crypto.randomUUID().replaceAll('-','');
const {registerAccount,loginAccount,purchaseForAccount,syncAccountProfile}=await import('../server/services/auth.js');
const {loadProfile,saveProfile,rememberGame,pendingGames}=await import('../server/services/db.js');
const {settleGame,startGame,finalGame,creditSource,recoverGames,botRecord}=await import('../server/services/matchResults.js');
const {matchPeriod,worldTime}=await import('../server/services/worldTime.js');
const creds={username:'auth_a',password:'test_only'};
const a=await registerAccount(creds),b=await registerAccount({...creds,username:'auth_b'});
const uid=a.account.uid,second=b.account.uid;
const meta={botKills:1};
creditSource(meta,'m4a1',true,false);
creditSource(meta,'grenade',false,true);
const state={modeId:'elimination',resolvedMapId:'port_s',blueScore:4,redScore:1,
 players:new Map([['a',{team:'blue',kills:2,deaths:1,assists:1}],['b',{team:'red',kills:0,deaths:1,assists:0}]])};
const room={clients:[{sessionId:'a',auth:{identity:{uid}}},{sessionId:'b',auth:{identity:{uid:second}}},{sessionId:'c',auth:{identity:{guest:true}}}],state,getMeta:sid=>sid==='a'?meta:{}};
state.isPrivate=true;startGame(room);assert.equal(finalGame(room,'blue'),undefined);
state.isPrivate=false;
function game(){
 startGame(room);
 return finalGame(room,'blue');
}
const one=game();
assert.equal(one.players.length,2);
await Promise.all(Array.from({length:16},()=>settleGame(one)));
await settleGame(one);
let p=await loadProfile(uid);
assert.equal(p.credits,318);
assert.equal(p.xp,195);
assert.equal(p.totalMatches,1);
assert.equal(p.statsByMode.match.headshots,1);
assert.equal(p.matchHistory[0].botKills,1);
assert.equal(p.matchHistory[0].throwKills,1);
assert.equal(p.achievements.stats.onlineWins,1);
assert.equal(p.weaponStats.m4a1.kills,1);
assert.equal(p.missions.find(m=>m.type==='matches').progress,1);
assert.equal((await loadProfile(second)).credits,200);
assert.equal((await pendingGames()).length,0);
const two=game();
const order={sku:'weapon:mp5',expectedPrice:250,revision:p.revision,requestId:'authority_buy'};
const [purchase,settled]=await Promise.allSettled([purchaseForAccount(uid,order),settleGame(two)]);
assert.equal(settled.status,'fulfilled');
if(purchase.status==='rejected'){
 assert.equal(purchase.reason.status,409);
 await purchaseForAccount(uid,{...order,revision:(await loadProfile(uid)).revision});
}
p=await loadProfile(uid);
assert.equal(p.credits,336);assert.equal(p.level,2);assert.equal(p.xp,190);
assert(p.unlockedWeapons.includes('mp5'));assert.equal(p.purchases.length,1);
const oldDay=game();
for(const item of oldDay.players)item.record.period=matchPeriod(oldDay._id,Date.now()-86400000);
const matches=p.missions.find(m=>m.type==='matches').progress;
await settleGame(oldDay);
assert.equal((await loadProfile(uid)).missions.find(m=>m.type==='matches').progress,matches);
assert.notEqual((await loadProfile(uid)).matchHistory[0].period.dailyKey,worldTime().dailyKey);
const bot={...one.players[0].record,id:'bot_00000001',queueType:'bot',humanKills:0,botKills:2,xpGained:1,creditsGained:1};
assert.equal(botRecord(bot).creditsGained,168);
for(const change of [{id:one._id},{queueType:'match'},{custom:true},{training:true},{mode:'practice'},{mapId:'drill'},{humanKills:1}]){
 assert.throws(()=>botRecord({...bot,...change}));
}
const pending=game();
let mongo;
if(port){
 mongo=await MongoClient.connect(process.env.MONGODB_URI);
 const db=mongo.db(process.env.MONGODB_DB);
 await db.command({collMod:'profiles',validator:{uid:{$ne:uid}}});
 const before=await loadProfile(uid);
 await assert.rejects(settleGame(pending));
 assert.deepEqual(await loadProfile(uid),before);
 assert.deepEqual((await pendingGames())[0].pending,[uid]);
 assert.equal((await loadProfile(second)).totalMatches,4);
 await db.command({collMod:'profiles',validator:{}});
 const replay=spawnSync(process.execPath,['--input-type=module','-e',
  "import {recoverGames} from './server/services/matchResults.js';await recoverGames();process.exit(0)"],
  {cwd:new URL('../',import.meta.url),encoding:'utf8',timeout:20000});
 assert.equal(replay.status,0,replay.stderr);
 console.log('PASS MongoDB 一方拒写另一方成功，独立进程恢复');
}else{
 await rememberGame(pending);
 await recoverGames();
}
assert.equal((await pendingGames()).length,0);
assert.equal((await loadProfile(uid)).totalMatches,4);
assert.equal((await loadProfile(second)).totalMatches,4);
for(let i=0;i<23;i++)await settleGame(game());
p=(await loginAccount(creds)).profile;
assert.equal(p.totalMatches,27);
assert.equal(p.matchHistory.length,25);
assert(!p.matchHistory.some(r=>r.id===one._id));
if(port){
 // 已写账号后、标记完成前中断。即使原战报已滚出最近 25 场，重试仍然只确认。
 const coll=mongo.db(process.env.MONGODB_DB).collection('matchResults');
 await coll.updateOne({_id:one._id},{$set:{pending:[uid],open:true},$unset:{expiresAt:1}});
 await recoverGames();
 assert.equal((await coll.findOne({_id:one._id})).open,false);
}
await settleGame({...one,pending:[uid]});
assert.equal((await loadProfile(uid)).credits,p.credits);
assert.equal((await loadProfile(uid)).totalMatches,27);
const legacy={...p,totalMatches:70,totalKills:400};
await saveProfile(uid,legacy,p.revision);
await settleGame(game());
assert.equal((await loadProfile(uid)).totalMatches,71);
assert.equal((await loadProfile(uid)).totalKills,402);
console.log('PASS',process.env.DB_PROVIDER,'16 并发、购买竞争、账本、跨日、旧档、模式与历史窗口');
if(port){await mongo.db(process.env.MONGODB_DB).dropDatabase();await mongo.close();process.exit(0)}
