// 本机十账号匹配。只缩短对局时长，保留真实席位、倒计时和结算。
import {spawn} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {Client} from '../../server/node_modules/colyseus.js/build/esm/index.mjs';
import {PROTOCOL as protocol} from '../../js/shared/version.js';
const child=spawn(process.execPath,['--input-type=module','-e',`
 import {GAME_MODES} from './js/config/modes.js';
 GAME_MODES.arms_race.timeLimitSec=15;
 await import('./server/index.js');
`],{cwd:new URL('../../',import.meta.url),env:{...process.env,PORT:'0',BIND_HOST:'127.0.0.1',DB_PROVIDER:'memory',MONGODB_URI:''},stdio:['ignore','pipe','inherit']});
let url;
child.stdout.on('data',b=>url=String(b).match(/ws:\/\/127\.0\.0\.1:\d+/)?.[0]||url);
async function until(fn,label,limit=10000){
 const stop=Date.now()+limit;
 do{if(await fn())return;await wait(50)}while(Date.now()<stop);
 throw Error(label);
}
const slots=[],rooms=[];
try{
 await until(()=>url,'server');
 const api=url.replace('ws:','http:')+'/api/';
 for(let i=0;i<10;i++){
  const auth=await fetch(api+'auth/register',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({username:'arms_ten_'+i,password:'test_only',nickname:'队员'+i})});
  const {token}=await auth.json();assert(token);
  const d=await new Client(url).create('dispatch',{protocol,accountToken:token});
  rooms.push(d);
  const slot={d,token,stages:new Set()};slots.push(slot);
  d.onMessage('dispatch',data=>{if(data.match)slot.plan=data.match});
 }
 for(const {d} of slots)d.send('command',{action:'start',mode:'arms_race',map:'random'});
 await until(()=>slots.every(x=>x.plan),'queue');
 assert.equal(new Set(slots.map(x=>x.plan.room)).size,1);
 await Promise.all(slots.map(async x=>{
  const r=await new Client(url).joinById(x.plan.room,{protocol,accountToken:x.token,seatKey:x.plan.key});
  rooms.push(r);x.r=r;
  r.onMessage('*',(t,v)=>{
   if(t==='arms_state'){x.stages.add(v.globalStage);x.state=v}
   if(t==='combat_state'&&v.kit)x.kit=v.kit;
   if(t==='weapon_points')x.points=v;
   if(t==='match_ended')x.end=v;
  });
 }));
 await until(()=>slots.every(x=>x.r.state.matchState==='playing'),'playing');
 for(const x of slots){
  x.r.send('resume_fields');
  x.r.send('sync',{seq:1,epoch:1,angle:0,moveX:1});
 }
 await until(()=>slots.every(x=>x.kit&&x.points?.length===2&&x.r.state.players.get(x.plan.sid)?.inputAck===1),'snapshots');
 for(const x of slots){
  const players=[...x.r.state.players.values()];
  for(const team of ['blue','red'])assert.equal(players.filter(p=>!p.isBot&&p.team===team).length,5);
  assert(['deagle','g18'].includes(x.kit.secondaryId));
 }
 await until(()=>slots.every(x=>x.end),'result',22000);
 assert.equal(new Set(slots.map(x=>x.end.matchId)).size,1);
 for(const x of slots){
  assert.deepEqual([...x.stages],[1,2,3,4,5,6]);
  assert.equal(x.end.winner,'draw');
  assert(x.state.players.length===10&&x.state.players.every(p=>p.pending&&p.assignedStage===1&&p.effective===6));
  await until(async()=>{
   const res=await fetch(api+'matches/'+x.end.matchId,{headers:{Authorization:'Bearer '+x.token}});
   if(!res.ok)return false;
   const {entry,profile}=await res.json();
   assert.equal(entry.queueType,'match');assert.equal(entry.mode,'arms_race');assert.equal(profile.totalMatches,1);
   return true;
  },'receipt');
 }
 console.log('PASS 10 accounts / 5v5 / 6 stages / no forced switches / 10 receipts');
}finally{for(const r of rooms)r.connection.close();child.kill()}
