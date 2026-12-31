// 本机十账号匹配。只缩短对局时长，保留真实席位、倒计时和结算。
import {spawn} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {Client} from '../../server/node_modules/colyseus.js/build/esm/index.mjs';
import {PROTOCOL as protocol} from '../../js/shared/version.js';
const child=spawn(process.execPath,['--input-type=module','-e',`
 import {GAME_MODES} from './js/config/modes.js';
 import {HARDPOINT} from './js/config/hardpoint.js';
 Object.assign(HARDPOINT,{timeLimitSec:12,rotationSec:6,previewSec:2});
 HARDPOINT.overtime.limitSec=3;
 GAME_MODES.hardpoint.timeLimitSec=12;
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
   body:JSON.stringify({username:'hot_ten_'+i,password:'test_only',nickname:'队员'+i})});
  const {token}=await auth.json();assert(token);
  const d=await new Client(url).create('dispatch',{protocol,accountToken:token});
  rooms.push(d);
  const slot={d,token,phases:new Set(),credit:0,ends:0};slots.push(slot);
  d.onMessage('dispatch',data=>{if(data.match)slot.plan=data.match});
 }
 for(const {d} of slots)d.send('command',{action:'start',mode:'hardpoint',map:'random'});
 await until(()=>slots.every(x=>x.plan),'queue');
 assert.equal(new Set(slots.map(x=>x.plan.room)).size,1);
 await Promise.all(slots.map(async x=>{
  const r=await new Client(url).joinById(x.plan.room,{protocol,accountToken:x.token,seatKey:x.plan.key});
  rooms.push(r);x.r=r;
  r.onStateChange(s=>{
    if(s.hardpoint?.current)x.phases.add(s.hardpoint.period);
    if(s.hardpoint?.next)x.preview=s.hardpoint.next;
  });
  r.onMessage('*',(t,v)=>{
   if(t==='hot_credit'){assert.equal(v.length,10);x.credit++}
   if(t==='combat_state'&&v.kit)x.kit=v.kit;
   if(t==='weapon_points')x.points=v;
   if(t==='match_ended'){x.end=v;x.ends++}
  });
 }));
 await until(()=>slots.every(x=>x.r.state.matchState==='playing'),'playing');
 for(const x of slots){
  x.r.send('resume_fields');
  x.r.send('sync',{seq:1,epoch:1,angle:0,moveX:1});
 }
 await until(()=>slots.every(x=>x.credit&&x.r.state.players.get(x.plan.sid)?.inputAck===1),'snapshots');
 for(const x of slots){
  const players=[...x.r.state.players.values()];
  for(const team of ['blue','red'])assert.equal(players.filter(p=>!p.isBot&&p.team===team).length,5);
  assert(!x.points?.length);
 }
 await until(()=>slots.every(x=>x.end),'result',22000);
 assert.equal(new Set(slots.map(x=>x.end.matchId)).size,1);
 for(const x of slots){
  assert.deepEqual([...x.phases],[0,1]);assert(x.preview);assert(x.credit>=10);
  assert.equal(x.ends,1);assert.deepEqual(x.end,slots[0].end);
  const mine=x.end.contributions.find(r=>r.id===x.plan.sid);assert(mine);
  await until(async()=>{
   const res=await fetch(api+'matches/'+x.end.matchId,{headers:{Authorization:'Bearer '+x.token}});
   if(!res.ok)return false;
   const {entry,profile}=await res.json();
   assert.equal(entry.queueType,'match');assert.equal(entry.mode,'hardpoint');assert.equal(profile.totalMatches,1);
   assert.equal(entry.hot.points,mine.points);assert.equal(entry.hot.xp,mine.xp);
   assert.equal(entry.hot.elapsedMs,x.end.objective.elapsedMs);
   return true;
  },'receipt');
 }
 console.log('PASS 10 accounts / 5v5 / preview / rotation / 10 receipts',slots.map(x=>x.credit));
}finally{for(const r of rooms)r.connection.close();child.kill()}
