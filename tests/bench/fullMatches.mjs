// 独立进程、虚拟时钟、固定随机种子。采用正式房间和配额，替代网络传输，不改胜负规则。
import assert from 'node:assert/strict';
import {setImmediate as yieldTurn} from 'node:timers/promises';
import {PROTOCOL} from '../../js/shared/version.js';
Object.assign(process.env,{MA_ROOM_FIXTURE:'1',BIND_HOST:'127.0.0.1',PORT:'0'});
process.env.DB_PROVIDER='memory';process.env.MONGODB_URI='';
const {registerAccount}=await import('../../server/services/auth.js');
const {loadProfile}=await import('../../server/services/db.js');
const {MatchRoom}=await import('../../server/rooms/MatchRoom.js');
const {VehicleRoom}=await import('../../server/rooms/VehicleRoom.js');
const {token,account}=await registerAccount({username:'full_matches',password:'test_local'});
const real=Date.now,random=Math.random;
let now=real(),seed=1280,count=0;
Date.now=()=>now;
Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32);
try{
 for(const mode of ['tdm','solo','elimination','armor','bridge','runway']){
  const car=['armor','bridge','runway'].includes(mode);
  const r=Object.create(car?VehicleRoom.prototype:MatchRoom.prototype);
  const jobs=new Set(),events={},client={sessionId:'local',send(){}};
  function schedule(fn,dt,repeat){
   const job={fn,at:now+dt,dt:repeat?dt:0,clear(){jobs.delete(job)}};
   jobs.add(job);return job;
  }
  let simulate,step;
  Object.defineProperty(r,'roomName',{value:car?'combined_bot':'match_bot'});
  Object.assign(r,{botMatch:true,clients:[client],lock(){},setPrivate(){},setState(s){this.state=s},setPatchRate(){},
   onMessage(k,h){events[k]=h},broadcast(){},broadcastPatch(){},clock:{setInterval:(f,t)=>schedule(f,t,true),setTimeout:(f,t)=>schedule(f,t,false)},
   setSimulationInterval(f,t){simulate=f;step=t}});
  const opts={protocol:PROTOCOL,accountToken:token,vehicleSync:1,modeId:mode,mapId:'port_s',arena:mode,difficulty:'veteran'};
  r.onCreate(opts);
  const auth=await r.onAuth(client,opts);
  assert(auth);r.onJoin(client,opts,auth);
  const start=now;
  let seq=0;
  while(!(car?r.game.over:r.finalResult)&&now-start<1200000){
   now+=step;
   for(const job of jobs)if(job.at<=now){
    if(job.dt)job.at+=job.dt;else jobs.delete(job);
    job.fn();
   }
   seq++;
   if(car)events.drive(client,{seq,fire:true,x:1200,y:650,d:seq%180<90,a:seq%180>=90});
   else events.sync(client,{seq,moveX:1,angle:0});
   simulate(step);
  }
  assert(car?r.game.over:r.finalResult,mode+' 未结束');
  await yieldTurn();
  const profile=await loadProfile(account.uid),entry=profile.matchHistory[0];
  assert.equal(entry?.id,r.matchId);assert.equal(entry.queueType,'bot');
  assert.equal(entry.humanKills,0);assert.equal(profile.totalMatches,++count);
  console.log(mode,entry.seconds,entry.scoreBlue,entry.scoreRed,entry.result,entry.creditsGained);
  await r.onLeave(client,true);
 }
}finally{Date.now=real;Math.random=random}
