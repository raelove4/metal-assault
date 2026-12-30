// 根目录 node tests/bench/authority.mjs。仅本机内存库，默认规则，测量暂停前的稳定窗口。
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {Client} from '../../server/node_modules/colyseus.js/build/esm/index.mjs';
import {PROTOCOL} from '../../js/shared/version.js';
import {decode} from '../../js/vehicles/snapshot.js';
const child=spawn(process.execPath,['--input-type=module','-e',`
 import {monitorEventLoopDelay} from 'node:perf_hooks';
 const hist=monitorEventLoopDelay({resolution:10});
 let cpu,t;
 process.on('message',m=>{
  if(m==='start'){hist.enable();hist.reset();cpu=process.cpuUsage();t=performance.now();process.send('ready')}
  else{
   hist.disable();const dt=performance.now()-t,used=process.cpuUsage(cpu);
   process.send({ms:Math.round(dt),cpuOneCorePct:Math.round((used.user+used.system)/dt/10),
    rssMiB:Math.round(process.memoryUsage().rss/1048576),loopP95ms:hist.percentile(95)/1e6,loopP99ms:hist.percentile(99)/1e6});
  }
 });
 await import('./server/index.js');
`],{cwd:new URL('../../',import.meta.url),env:{...process.env,MA_ROOM_FIXTURE:'1',PORT:'0',BIND_HOST:'127.0.0.1',DB_PROVIDER:'memory',MONGODB_URI:''},stdio:['ignore','pipe','inherit','ipc']});
const rooms=[],arena=['tdm','armor','runway'],frames=[0,0,0],data=[],ack=[0,0,0];
let timer,url;
child.stdout.on('data',b=>url=String(b).match(/ws:\/\/127\.0\.0\.1:\d+/)?.[0]||url);
async function until(fn){
 for(let i=0;i<300;i++){if(fn())return;await wait(50)}
 throw Error('启动或入房超时');
}
async function measure(msg){
 const response=once(child,'message',{signal:AbortSignal.timeout(5000)});
 child.send(msg);return (await response)[0];
}
try{
 await until(()=>url);
 for(const [i,mode] of arena.entries()){
  const res=await fetch(url.replace('ws:','http:')+'/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({username:'bench_'+i,password:'isolated_test'})});
  const {token}=await res.json();assert(token);
  const r=await new Client(url).create(i?'combined_bot':'match_bot',{protocol:PROTOCOL,accountToken:token,difficulty:'veteran',
   modeId:'tdm',mapId:'port_s',arena:mode,vehicleSync:1});
  rooms.push(r);
  r.onMessage('*',(type,value)=>{
   if(type!=='frame')return;
   data[i]=decode(value,data[i]);assert(data[i]);
   frames[i]++;ack[i]=Math.max(ack[i],data[i].people[r.sessionId].ack||0);
  });
  if(!i)r.onStateChange(s=>{frames[0]++;ack[0]=Math.max(ack[0],s.players.get(r.sessionId)?.inputAck||0)});
 }
 await until(()=>rooms[0].state?.matchState==='playing'&&data[1]?.time>0&&data[2]?.time>0);
 assert.equal(rooms[0].state.players.size,10);
 for(const i of [1,2])assert.equal(Object.keys(data[i].people).length,10);
 let seq=0;
 timer=setInterval(()=>{
  const right=++seq%72<36;
  rooms[0].send('sync',{seq,moveX:right?1:-1,angle:0});
  for(const r of rooms.slice(1))r.send('drive',{seq,d:right,a:!right,fire:true,x:1000,y:650});
 },40);
 await wait(1500);await measure('start');frames.fill(0);ack.fill(0);
 await wait(12000);
 const sample=await measure('end');
 for(let i=0;i<3;i++){assert(ack[i]>0&&frames[i]>0);assert(rooms[i].connection.isOpen)}
 console.log(JSON.stringify({arena,frames,ack,...sample}));
}finally{clearInterval(timer);for(const r of rooms)r.leave();child.kill()}
