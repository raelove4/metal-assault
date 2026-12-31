import test from 'node:test';
import assert from 'node:assert/strict';
import {RANKS,rankLabel,rankNeed,RANK_XP,normalizeRank} from '../js/config/rankData.js';
import {rankPanel} from '../js/ui/rankPanel.js';
import {grant} from '../js/shared/rewards.js';
import {checkProgress} from '../server/services/profileGuard.js';
test('90 个阶段逐阶边界、名称及需求',()=>{
 assert.equal(new Set(RANKS.map(r=>r.name)).size,90);
 for(let i=1;i<90;i++){
  const p={level:i,xp:rankNeed(i)-1};
  grant(p,'edge:1',{xp:1});
  assert.deepEqual([p.level,p.xp],[i+1,0]);
 }
 assert.equal(rankLabel(90),'上将Ⅴ');
 assert.equal(rankNeed(90),0);
 assert.doesNotMatch(rankPanel({level:90}),/Lv\.|NaN|Infinity/);
});
test('一次跨满 89 阶，重试与封顶',()=>{
 const p={level:1,xp:0,credits:0,weaponStats:{akm:{kills:7}}};
 const r=grant(p,'match:one',{xp:10000000});
 assert.equal(r.levelCredits,14150);
 assert.deepEqual(r.unlocked.vehicleSkin,['dune','reef']);
 assert.deepEqual(r.unlocked.avatar,['falcon','polar','bolt']);
 assert.equal(grant(p,'match:one',{xp:10000000}),null);
 grant(p,'match:two',{xp:200,credits:1});
 assert.deepEqual([p.level,p.xp,p.credits,p.weaponStats.akm.kills],[90,0,14151,7]);
});
test('覆盖阶级经验与云端校验一致',()=>{
 RANK_XP[1]=100;
 try{
  const p={level:1,xp:0};
  grant(p,'match:a',{xp:120});
  assert.deepEqual([p.level,p.xp],[2,20]);
  checkProgress({level:1,xp:0},{level:2,xp:20,records:[{id:'a',queueType:'match',result:'win',kills:0,deaths:0,assists:0,xpGained:120,creditsGained:120}]});
 }finally{delete RANK_XP[1]}
});
test('拒绝越界、冒升与满阶残余经验',()=>{
 for(const d of [{level:91},{level:1.2},{level:2},{xp:200},{xp:-1}])assert.throws(()=>checkProgress({level:1,xp:0},d));
 assert.throws(()=>checkProgress({level:90,xp:0},{xp:1}));
});
test('旧档封顶、反复读取与公开军衔',async()=>{
 process.env.DB_PROVIDER='memory';process.env.MONGODB_URI='';
 const {saveProfile,loadProfile,publicRanks}=await import('../server/services/db.js');
 const old={level:105,xp:345,credits:8765,totalWins:20,rewardBook:{paid:{'match:a':1}}};
 await saveProfile('old',old);
 const p=await loadProfile('old');
 assert.deepEqual(normalizeRank(p),p);
 assert.equal((await publicRanks(['old'])).get('old'),90);
 assert.deepEqual([p.level,p.xp,p.credits,p.totalWins],[90,0,8765,20]);
 assert.equal(grant(p,'match:a',{xp:500}),null);
});
test('云端晋升后在队成员即时更新，重复同步无二次发奖',async()=>{
 process.env.DB_PROVIDER='memory';process.env.MONGODB_URI='';
 const {registerAccount,syncAccountProfile,getSessionByToken}=await import('../server/services/auth.js');
 const {heartbeat}=await import('../server/services/sessions.js');
 const {party}=await import('../server/services/party.js');
 await import('../server/services/queue.js');
 const {token,account:{uid}}=await registerAccount({username:'opt_rank_test',password:'local_test_user1',nickname:'军衔'});
 const session=await getSessionByToken(token,true);
 heartbeat(uid,'rank_test','LOBBY');
 assert.equal((await party(session,{action:'create'})).members[0].level,1);
 const request={revision:0,requestId:'stage_sync_1',records:[{id:'rank1',mode:'tdm',mapId:'port_s',queueType:'bot',kills:60,deaths:1,assists:0,result:'win',xpGained:1620,creditsGained:1320}]};
 const p=await syncAccountProfile(uid,request);
 assert.equal(p.level,5);
 assert.equal((await party(session)).members[0].level,5);
 assert.equal((await syncAccountProfile(uid,request)).credits,p.credits);
});
