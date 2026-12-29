import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MongoClient} from '../server/node_modules/mongodb/lib/index.js';
import {migrateCareer} from '../server/services/careerMigration.js';
const port=process.env.MA_TEST_MONGO_PORT;
if(port)assert(/^\d{4,5}$/.test(port));
Object.assign(process.env,{DB_PROVIDER:port?'mongodb':'memory',MONGODB_URI:port?'mongodb://127.0.0.1:'+port:'',
 MONGODB_DB:'career_'+crypto.randomUUID().replaceAll('-','')});
const {registerAccount,getSessionByToken,recoverRewards,syncAccountProfile}=await import('../server/services/auth.js');
const {loadProfile,saveProfile}=await import('../server/services/db.js');
const {startGame,finalGame,settleGame}=await import('../server/services/matchResults.js');
const mongo=port?await MongoClient.connect(process.env.MONGODB_URI):null;
const db=mongo?.db(process.env.MONGODB_DB);
const fixture=JSON.parse(readFileSync(new URL('fixtures/task10-profile.json',import.meta.url)));
const seed=async(uid,data)=>{
 if(db)await db.collection('profiles').replaceOne({uid},{...data,uid});
 else await saveProfile(uid,data);
};
try{
 const a=await registerAccount({username:'legacy_f',password:'isolated_test'});
 const uid=a.account.uid;
 const old={...fixture,totalMatches:70,totalKills:500,statsByMode:{match:{matches:2,kills:8},bot:{matches:4,kills:11},pve:{matches:100}},
  matchHistory:[{id:'old',kills:5}],rewardBook:{inventory:{badge:['star']},paid:{'match:old':1}},
  purchases:[{requestId:'legacy_purchase',sku:'weapon:mp5'}],vehicleGarage:{mods:{tank:'11111'}},vehicleStats:{match:{tank:{matches:2}}},customLegacy:{keep:true}};
 delete old.totalAssists;
 old.statsByMode.bot.assists=3;
 await seed(uid,old);
 const sessions=await Promise.all(Array.from({length:12},()=>getSessionByToken(a.token)));
 assert(sessions.every(x=>x.profile.revision===1&&x.profile.careerSchema===1));
 const p=await loadProfile(uid);
 for(const k of ['level','xp','credits','purchases','unlockedWeapons','weaponKills','weaponStats','vehicleGarage','vehicleStats','customLegacy','matchHistory'])
  assert.deepEqual(p[k],old[k],k);
 assert.equal(p.totalAssists,3);assert.equal(p.totalMatches,70);assert.equal(p.totalKills,500);
 assert.equal(p.statsByMode.match.matches,2);assert.equal(p.statsByMode.bot.matches,4);
 assert.equal(p.rewardBook.paid['match:old'],1);assert.deepEqual(p.rewardBook.inventory.badge,['star']);
 assert.equal((await recoverRewards(uid)).revision,1);
 await assert.rejects(syncAccountProfile(uid,{revision:0}),{status:409});
 const room={botMatch:true,clients:[{sessionId:'a',auth:{identity:{uid}}}],getMeta:()=>({}),
  state:{modeId:'tdm',resolvedMapId:'port_s',blueScore:0,redScore:0,players:new Map([['a',{team:'blue',kills:0}]])}};
 startGame(room);
 const result=finalGame(room,'draw');
 await settleGame(result);await settleGame(result);
 const paid=await loadProfile(uid);
 assert.equal(paid.totalMatches,71);assert.equal(paid.statsByMode.bot.matches,5);
 assert.equal(paid.revision,2);assert.equal(paid.level,3);assert.equal(paid.credits,80+100); // 平局与首次跨级奖励
 assert.equal(paid.matchHistory[1].id,'old');
 const onlyTotal=migrateCareer({uid,totalMatches:9,totalKills:17});
 assert.equal(onlyTotal.statsByMode.match.matches+onlyTotal.statsByMode.bot.matches,0);
 assert.equal(onlyTotal.totalMatches,9);
 const partial=migrateCareer({uid,totalKills:1,statsByMode:{match:{kills:8},bot:{kills:11}}});
 assert.equal(partial.totalKills,19);
 for(const invalid of [{careerSchema:2},{revision:-1},{totalKills:-3},{statsByMode:{match:{kills:'8'}}},{statsByMode:[]}]){
  await seed(uid,{...old,...invalid});
  const before=structuredClone(await loadProfile(uid));
  await assert.rejects(recoverRewards(uid),{status:422});
  assert.deepEqual(await loadProfile(uid),before);
 }
 console.log('PASS',process.env.DB_PROVIDER,'无版本旧档、12 路竞争、分桶、零余额、权益、回执防重及异常档保护');
}finally{
 if(db){await db.dropDatabase();await mongo.close()}
}
if(port)process.exit(0);
