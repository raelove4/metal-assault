import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {worldTime,matchPeriod} from '../server/services/worldTime.js';
import {DAILY_POOL} from '../js/config/dailyMissions.js';
import {activityView} from '../js/shared/activity.js';
import {vehicleReport} from '../js/shared/vehicleCareer.js';
import {wasPaid} from '../js/shared/rewards.js';
import {settleRewards} from '../server/services/rewards.js';
process.env.DB_PROVIDER='memory';process.env.MONGODB_URI='';
const {registerAccount,loginAccount,recoverRewards,syncAccountProfile:sync,getSessionByToken}=await import('../server/services/auth.js');
const {loadProfile,saveProfile}=await import('../server/services/db.js');
const monday=Date.parse('2027-01-04T05:00:00+08:00'),day=86400000;
const fixture=JSON.parse(readFileSync(new URL('fixtures/task10-profile.json',import.meta.url)));
const task=(type,id,progress=0)=>({...DAILY_POOL.find(t=>t.type===type),id,progress,activity:20});
const board=now=>({key:worldTime(now).dailyKey,until:worldTime(now).nextDailyReset,used:1,botMatches:2});
const account={username:'migration07f',password:'local-pass-123'};
const original=Date.now;
try{
 Date.now=()=>monday-10;
 const {account:{uid},token}=await registerAccount(account);
 const legacy=structuredClone(fixture);
 legacy.vehicleGarage={mods:{tank:'00000'},skins:{tank:'reef'}};
 legacy.vehicleStats={match:{tank:{matches:9}}};
 legacy.rewardBook={inventory:{badge:['star']},recent:[{id:'mission:old-2',at:11}]};
 legacy.missions[0].credits=100000;
 legacy.missions[1].progress=1;
 legacy.missions.push(null,{...legacy.missions[0],id:'dupe'},{...legacy.missions[2],id:'old-1'});
 await saveProfile(uid,legacy);
 const a=await recoverRewards(uid);
 assert.equal(a.missions.length,6);
 assert.equal(a.missions[0].credits,150);
 assert.equal(a.missions[0].progress,5);
 assert.equal(a.missions[1].claimed,true);
 assert.equal(activityView(a,'daily').points,20);
 assert.equal(a.revision,1);
 for(const k of ['credits','xp','level','totalKills','unlockedWeapons','vehicleGarage','vehicleStats','weaponStats','statsByMode'])
  assert.deepEqual(a[k],legacy[k]);
 assert.deepEqual(a.rewardBook.inventory.badge,['star']);
 assert.equal((await recoverRewards(uid)).revision,1);
 assert.equal((await loginAccount(account)).profile.revision,1);
 assert.equal(await getSessionByToken(token),null);
 const claim={revision:1,claimActivity:'all',claimAll:true};
 const attempts=await Promise.allSettled(['client_A','client_B'].map(requestId=>sync(uid,{...claim,requestId})));
 assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
 assert.equal(attempts.find(x=>x.status==='rejected').reason.status,409);
 const paid=await loadProfile(uid);
 assert.equal(paid.credits,30+100); // 300 + 50 XP 跨级
 assert.equal(paid.level,3);
 assert.equal((await sync(uid,{...claim,requestId:paid.lastRewardSync})).revision,2);
 assert.equal((await loginAccount(account)).profile.credits,paid.credits);
 console.log('PASS 旧悬赏、缺失账本字段、库存和永久数据、重登、多端冲突和幂等重试');

 const sun=board(monday-1);
 const saturday={...board(monday-day-1),missions:[task('first','sat',1)]};
 const old={...fixture,missions:[task('first','sun',1),task('vehicleDamage','armor',1499)],
  missionDay:{...sun,previous:saturday}};
 old.missions[1].xp=127;
 const current=settleRewards(old,{},monday-1);
 assert.equal(current.missions.length,6);
 assert.equal(current.missions[1].xp,127);
 assert.equal(current.missionDay.used,1);
 assert.equal(current.missionDay.botMatches,2);
 assert.equal(activityView(current,'weekly').points,40);
 assert(wasPaid(current,'mission:sat'));
 assert.deepEqual(settleRewards(current,{},monday-1),current);
 // 从未登录 07D/E 的旧档首次登录就跨周，不能先丢弃周六的已完成任务。
 const oldCross=settleRewards(old,{},monday);
 assert(wasPaid(oldCross,'mission:sat'));
 assert(wasPaid(oldCross,'daily:'+saturday.key+':20'));
 assert.equal(activityView(oldCross,'weekly').points,0);
 await saveProfile(uid,{...current,revision:2},2);
 const r={id:'armor_late',mode:'联合战场',queueType:'match',result:'win',kills:0,deaths:0,assists:0,
  creditsGained:120,xpGained:120,period:matchPeriod('armor_late',monday-1),vehicles:vehicleReport({vehicles:{tank:{armorDamage:1}}})};
 Date.now=()=>monday;
 const crossed=await sync(uid,{revision:2,records:[r]});
 assert(wasPaid(crossed,'mission:armor'));
 assert(wasPaid(crossed,'daily:'+sun.key+':40'));
 assert.equal(activityView(crossed,'weekly').points,0);
 assert.equal(crossed.vehicleStats.match.tank.armorDamage,1);
 assert.equal(crossed.missionDay.previous.missions[1].progress,1500);
 assert.equal(crossed.missionDay.used,0);
 assert.equal((await loginAccount(account)).profile.revision,3);
 await assert.rejects(sync(uid,{revision:3,records:[r]}),{status:400});
 const fake={...crossed.missions[0],progress:1};
 await assert.rejects(sync(uid,{revision:3,missions:[fake],activity:{points:700},claimId:'mission:'+fake.id}),{status:400});
 for(const flags of [{custom:true},{training:true},{tutorial:true},{isPrivateRoom:true},{isPractice:true},{mapId:'drill'}]){
  await assert.rejects(sync(uid,{revision:3,records:[{...r,id:'excluded',period:null,...flags}]}),{status:400});
  const skip=settleRewards(crossed,{records:[{...r,id:'excluded',period:null,...flags}]},monday);
  assert.deepEqual(skip.missions,crossed.missions);
  assert.deepEqual(skip.activity,crossed.activity);
 }
 assert.equal((await loadProfile(uid)).revision,3);
 console.log('PASS 跨周前两期补发、载具迟到战报、任务隔离与服务端权威');
}finally{Date.now=original}
