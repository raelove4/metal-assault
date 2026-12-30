import assert from 'node:assert/strict';
import {lineup} from '../server/services/pool.js';
import {queues} from '../js/config/queues.js';
import {checkProgress} from '../server/services/profileGuard.js';
const t=(n,map='random',bot=null,mode='tdm')=>({mode,map,bot,members:Array(n),at:0});
const choose=(rows,ms=0)=>lineup(rows[0],rows,ms);
for(const cfg of Object.values(queues)){
 assert(!cfg.fillBots&&cfg.modeMapPool.every(m=>!m.optional));
 assert.equal(cfg.successCountdownSec,5);
}
const [a,b]=queues.tdm.modeMapPool;
a.optional=b.optional=true;
assert(!choose([t(5,a.id),t(5,b.id)]));
for(const rows of [[t(5),t(5,a.id)],[t(5,a.id),t(5)]]){
 const p=choose(rows);assert.equal(p.map,a.id);assert.equal(p.entries.length,2);
}
assert(!choose([t(3),t(3),t(3),t(1)]));
const partial=choose([t(3),t(3),t(3),t(1)],60000);
assert.equal(partial.a+partial.b,7);
assert(!choose([t(1)],59999));assert(choose([t(1)],60000));
const ai=n=>t(n,'random','normal');
assert(!choose([ai(2),ai(1)],14999));
assert(choose([ai(2),ai(1)],15000));
assert(!choose([ai(1),ai(1)],4999));assert(choose([ai(1),ai(1)],5000));
assert(!choose([ai(1),t(1),t(1,'random','veteran')],7000));
const duel=t(1,'random',null,'solo');
assert(!choose([duel],29999));assert(choose([duel],30000));
const record={id:'srv_fixture',mode:'tdm',queueType:'bot',result:'win',kills:1,humanKills:1,botKills:0,deaths:0,assists:0,xpGained:0,creditsGained:0,offline:true};
const verify=r=>checkProgress({level:1,xp:0,credits:0},{records:[r]});
verify(record);
for(const bad of [{id:'client'},{xpGained:10},{creditsGained:5},{botKills:1}])assert.throws(()=>verify({...record,...bad}));
console.log('PASS 地图交集、整队分配、超时、难度隔离及离线收益边界');
const win={...record,queueType:'match',forfeit:true,offline:false,seconds:59,headshots:0};
verify(win);
verify({...win,seconds:60,humanKills:0,kills:0});
verify({...win,seconds:60,xpGained:25,creditsGained:20});
assert.throws(()=>verify({...win,seconds:60,xpGained:145,creditsGained:140}));
assert.throws(()=>verify({...win,xpGained:25,creditsGained:20}));
console.log('PASS 退出判胜时长、真人击杀和奖励上限');
