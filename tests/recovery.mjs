import test from 'node:test';
import assert from 'node:assert/strict';
import {scenario,holdSeconds,recoveryPolicy,reclaim,requestExit,wireExit} from '../js/shared/recovery.js';
import {bind,identity,guardMessages,release,rotateLogin} from '../server/services/sessions.js';
import {Battle} from '../js/vehicles/simulation.js';
import {finalGame} from '../server/services/matchResults.js';
test('时限分流及私房、正式人机优先级',()=>{
 assert.equal(recoveryPolicy.auto,10);
 for(const modeId of ['tdm','elimination','solo','arms_race','hardpoint']){
  const r={state:{modeId}};
  assert.equal(scenario(r),modeId);assert.equal(holdSeconds(r),modeId==='solo'?20:60);
  r.batch={ai:true};assert.equal(holdSeconds(r),60);assert.equal(scenario(r),'bot');
  r.batch=null;r.state.isPrivate=true;assert.equal(scenario(r),'custom');assert.equal(holdSeconds(r),60);
 }
 for(const only of [false,true])assert.equal(scenario({game:{map:{only}}}),only?'armor':'combined');
});
test('取消无发送、仅确认本场、终局直返、回局身份不符即关闭',async()=>{
 let count=0,ack,closed=false;
 const r={receiptId:'m',onMessage:(t,h)=>ack=h,send:(t,d)=>{count++;ack({...d,ok:true})},leave(){closed=true}};
 wireExit(r);globalThis.confirm=()=>false;assert(!await requestExit(r));assert.equal(count,0);
 globalThis.confirm=()=>true;assert(await requestExit(r));assert.equal(count,1);
 assert(await requestExit({receivedResult:true}));delete globalThis.confirm;
 await assert.rejects(reclaim({reconnect:async()=>r},{sid:'p',room:'r'}));assert(closed);
});
test('凭证切换期间阻止旧会话绑定，错误场次不能触发放弃',async()=>{
 const c={send(t,d){this.reply=d}},a={identity:identity(null)},handlers={};
 const r={state:{matchState:'playing'},matchId:'m',onMessage(t,h){handlers[t]=h}};
 guardMessages(r);
 await rotateLogin(a.identity.uid,()=>assert.throws(()=>bind(r,c,a)));
 bind(r,c,a);handlers.abandon(c,{matchId:'old'});assert.equal(c.reply.ok,false);assert(!c.abandoned);release(r,c);
});
test('掉线翻滚按时结束，可受伤，离线延迟击杀不增加个人战绩',()=>{
 const g=new Battle('runway'),a=g.add('a','甲','blue'),b=g.add('b','乙','red');
 a.offline=true;a.rollTimer=.05;a.immune=0;b.immune=0;
 for(let i=0;i<10;i++)g.step();
 assert(!a.rollTimer);g.hurt(a,30,{owner:'b',team:'red',type:'rifle',x:b.x});assert(a.hp<100||a.ap<50);
 g.hurt(b,9999,{owner:'a',team:'blue',type:'rifle',x:a.x});assert(!b.hp);assert.equal(a.score,0);
});
test('仅在倒计时出现的离线席位不发终局奖励',()=>{
 const r={matchId:'srv_t',period:{startedAt:Date.now()},state:{modeId:'tdm',players:new Map([['a',{team:'red',kills:0}]])},getMeta:()=>({}),participants:new Map([['a','u']]),holds:new Map([['a',{played:false}]])};
 assert.equal(finalGame(r,'red'),undefined);
});
