import assert from 'node:assert/strict';
process.env.DB_PROVIDER='memory';
const {registerAccount,syncAccountProfile,getSessionByToken}=await import('../server/services/auth.js');
const {account:{uid},token}=await registerAccount({username:'stability',password:'memory-test'});
const {saveProfile,loadProfile}=await import('../server/services/db.js');
const {MatchRoom}=await import('../server/rooms/MatchRoom.js');
const record={id:'m_first',mode:'tdm',mapId:'port_s',result:'win',queueType:'match',
  kills:2,assists:1,deaths:0,botKills:1,humanKills:1,xpGained:180,creditsGained:168};
const payload={revision:0,credits:318,xp:180,totalMatches:1,totalKills:2,records:[record]};
const results=await Promise.allSettled([syncAccountProfile(uid,payload),syncAccountProfile(uid,payload)]);
assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
assert.equal(results.find(r=>r.status==='rejected').reason.status,409);
const current=(await getSessionByToken(token)).profile;
assert.equal(current.revision,1);
assert.equal(current.matchHistory.length,1);
assert.equal(current.matchHistory[0].humanKills,1);
assert.equal(current.matchHistory[0].queueType,'match');
await assert.rejects(syncAccountProfile(uid,{...payload,revision:1}),{status:400});
await assert.rejects(syncAccountProfile(uid,{revision:1,credits:-1}),{status:400});
await assert.rejects(syncAccountProfile(uid,{revision:1,credits:999999}),{status:400});
await assert.rejects(syncAccountProfile(uid,{revision:1,records:[{...record,id:'m_bad',xpGained:500}]}),{status:400});
assert.equal((await loadProfile(uid)).credits,318);
await saveProfile('legacy',{level:1,xp:0,credits:42});
assert.equal((await syncAccountProfile('legacy',{revision:0,credits:42})).revision,1);
const handlers={};
const room=Object.assign(Object.create(MatchRoom.prototype),{
  clients:[],setState(s){this.state=s},setPatchRate(){},setSimulationInterval(){},broadcast(){},
  onMessage(k,f){handlers[k]=f},clock:{setTimeout(){}},broadcastPatch(){}
});
room.onCreate({modeId:'tdm'});
assert.throws(()=>room.onAuth({},{protocol:2}),/版本/);
room.spawnBot('blue');room.spawnBot('red');
room.state.matchState='playing';
const [a,b]=room.state.players.values();
a.isBot=false;
b.hp=100;b.ap=0;
const client={sessionId:a.id};
const {bind,identity}=await import('../server/services/sessions.js');
bind(room,client,{identity:identity(null)});
for(const dmg of [NaN,Infinity,-10])handlers.hit(client,{weaponId:'m4a1',targetId:b.id,dmg});
assert.equal(b.hp,100);
handlers.hit(client,{weaponId:'m4a1',targetId:b.id,dmg:150});
assert.equal(b.hp,89);
b.hp=1;handlers.hit(client,{weaponId:'m4a1',targetId:b.id,dmg:11});
room.endMatch('blue','test');
assert.deepEqual(room.finalResult.split[a.id],{humanKills:0,botKills:1});
console.log('PASS 旧档升级、并发冲突、重复战绩、异常奖励、版本、伤害上限与真人/Bot 分流');
