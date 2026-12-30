// 隔离进程缩短计时和队列，回合制人机注入红方淘汰。服务器入口和客户端 SDK 使用真实 HTTP、WS。
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {Client} from '../server/node_modules/colyseus.js/build/esm/index.mjs';
import {PROTOCOL} from '../js/shared/version.js';
import {MongoClient} from '../server/node_modules/mongodb/lib/index.js';
const port=process.env.MA_TEST_MONGO_PORT;
if(port)assert(/^\d{4,5}$/.test(port));
const env={...process.env,MA_ROOM_FIXTURE:'1',PORT:'0',BIND_HOST:'127.0.0.1',DB_PROVIDER:port?'mongodb':'memory',
 MONGODB_URI:port?'mongodb://127.0.0.1:'+port:'',MONGODB_DB:'ma_room_test_'+process.pid+'_'+Date.now()};
const child=spawn(process.execPath,['--input-type=module','-e',`
 import {rules} from './js/config/vehicles.js';
 import {GAME_MODES,MATCHMAKING} from './js/config/modes.js';
 import {GAMEPLAY_CONFIG} from './js/config/gameplay.js';
 for(const mode of [GAME_MODES.elimination,GAME_MODES.solo]){mode.timeLimitSec=3;mode.targetWins=1}
 GAME_MODES.elimination.teamSize=1;rules.seconds=1; GAME_MODES.arms_race.timeLimitSec=GAME_MODES.tdm.timeLimitSec=1;
 MATCHMAKING.fillDelaySec=1;GAMEPLAY_CONFIG.match.countdownSec=0.2;
 // 双方存活时超时只会平局加赛。在测试子进程给定红队淘汰状态，再经过正式胜负和结算逻辑。
 const {MatchRoom}=await import('./server/rooms/MatchRoom.js');
 const begin=MatchRoom.prototype.beginPlay;
 MatchRoom.prototype.beginPlay=function(){
  begin.call(this);
  if(this.botMatch&&this.state.modeId==='arms_race'){
   // 在真实账号房间注入三种已判定的致命伤害，测试击杀到持久化回执链。
   const all=[...this.state.players.values()],p=all.find(x=>!x.isBot);
   const enemies=all.filter(x=>x.team!==p.team);
   ['m4a1','g18','rpg'].forEach((id,i)=>{
    this.getMeta(enemies[i].id).invulnUntil=0;
    this.applyDamage(p,enemies[i],9999,id,i===1,1,id==='rpg',null,id);
   });
  }
  if(this.botMatch&&GAME_MODES[this.state.modeId].isRoundBased){
   this.clock.setTimeout(()=>{
    this.state.players.forEach(p=>{if(p.team==='red')p.alive=false});
    this.checkRoundElimination();
   },300);
  }
 };
 await import('./server/index.js');
`],{cwd:new URL('../',import.meta.url),env,stdio:['ignore','pipe','inherit']});
let url;
child.stdout.on('data',b=>url=String(b).match(/ws:\/\/127\.0\.0\.1:\d+/)?.[0]||url);
async function wait(fn,label){
 for(let i=0;i<450;i++){const value=await fn();if(value)return value;await sleep(50)}
 throw Error('等待超时 '+label);
}
try{
 await wait(()=>url,'server');
 async function api(path,token,body){
  const res=await fetch(url.replace('ws:','http:')+'/api/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(token||'')},body:JSON.stringify(body)});
  return {status:res.status,...await res.json()};
 }
 const creds=i=>({username:'authority_'+i,password:'local_test'});
 const [a,b,c]=await Promise.all([0,1,2].map(i=>api('auth/register',null,creds(i))));
 let count=0;
 for(const mode of ['tdm','bridge','armor','solo','elimination']){
  const car=['bridge','armor'].includes(mode),round=['solo','elimination'].includes(mode);
  const join=x=>new Client(url).joinOrCreate(car?'combined':'match',{protocol:PROTOCOL,accountToken:x.token,uid:x.account.uid,
   isPrivate:false,arena:mode,modeId:mode,mapId:'port_s',fillBots:mode!=='solo',vehicleSync:1});
  let end;
  const host=await join(a);
  host.onMessage('*',(type,data)=>{
   if(type==='match_ended')end=data;
   if(type==='frame'&&data.full?.over)end=data.full;
  });
  const other=await join(b);
  other.onMessage('*',()=>{});
  assert.equal(host.roomId,other.roomId);
  if(round){
   await wait(()=>host.state?.matchState==='playing','playing');
   await other.leave();
  }
  await wait(()=>end,mode);
  assert.match(end.matchId,/^srv_/);
  await host.leave();
  if(!round)await other.leave();
  const path='matches/'+end.matchId;
  const result=await wait(async()=>{const r=await api(path,a.token);return r.ok&&r},'receipt');
  count++;
  assert.equal(result.profile.totalMatches,count);
  assert.equal(result.profile.statsByMode.match.matches,count);
  assert.equal(result.entry.mode,car?mode==='armor'?'纯载具':'联合战场':mode);
  assert.equal(result.entry.humanKills+result.entry.botKills,result.entry.kills);
  assert.equal(result.entry.result,round?'win':'draw');
  assert.equal(result.entry.creditsGained,round?0:80);
  assert.equal((await api(path,c.token)).status,404);
  assert.equal((await api(path,'')).status,401);
  if(mode==='solo'){
   const loss=await wait(async()=>{const r=await api(path,b.token);return r.ok&&r.entry},'solo loss');
   assert.equal(loss.result,'loss');assert.equal(loss.offline,true);
   assert.equal(loss.creditsGained,0);assert.equal(loss.xpGained,0);
  }else if(round)assert.equal((await api(path,b.token)).status,404);
  else await wait(async()=> (await api(path,b.token)).ok,'second');
  assert.equal((await api(path,a.token)).profile.revision,result.profile.revision);
  for(const data of [{careerSchema:1},{records:[result.entry]},{credits:1},{totalKills:1},{statsByMode:{}},{rewardBook:{}},{weaponStats:{}},{vehicleStats:{}}])
    assert.equal((await api('profile/sync',a.token,{revision:result.profile.revision,...data})).status,400);
  console.log('PASS',mode,'终局立即离房、只读本人回执、禁止累计覆盖');
 }
 const latest=await api('auth/login',null,creds(0));
 assert.equal(latest.profile.totalMatches,count);
 assert.equal(latest.profile.matchHistory.length,count);
 assert.equal(latest.profile.credits,150+80*3+100);
 for(const mode of ['tdm','runway','armor','solo','elimination','arms_race']){
  const car=['runway','armor'].includes(mode),name=car?'combined_bot':'match_bot';
  const opts={protocol:PROTOCOL,modeId:mode,mapId:'port_s',arena:mode,vehicleSync:1,difficulty:'veteran',isPrivate:true,fillBots:false};
  await assert.rejects(new Client(url).create(name,opts));
  await assert.rejects(new Client(url).create(name,{...opts,accountToken:latest.token,protocol:PROTOCOL-1}));
  const r=await new Client(url).create(name,{...opts,accountToken:latest.token});
  let end,first;
  r.onMessage('*',(type,data)=>{
   if(type==='match_ended')end=data;
   if(type==='frame'&&data.full){first??=data.full;if(data.full.over)end=data.full}
  });
  await assert.rejects(new Client(url).joinById(r.roomId,{...opts,accountToken:b.token}));
  if(mode==='armor'||mode==='tdm'){
   await wait(()=>car?first:r.state?.matchState==='playing','断线前');
   const reconnect=r.reconnectionToken;
   r.connection.close(4101);
   await sleep(1600);
   const back=await new Client(url).reconnect(reconnect);
   assert.equal(back.sessionId,r.sessionId);
   back.onMessage('*',(type,data)=>{
    if(type==='match_ended')end=data;
    if(type==='frame'&&data.full?.over)end=data.full;
   });
   back.send(car?'sync':'resume_result');
   await wait(()=>end,'断线跨终局恢复 '+mode);
   if(car)assert.equal(end.people[r.sessionId].offline,false);
   await back.leave();
  }
  await wait(()=>end,'正式人机 '+mode);
  if(car)assert.equal(Object.keys(first.people).length,10);
  else assert.equal([...r.state.players.values()].filter(p=>p.isBot&&p.difficulty==='veteran').length,['tdm','arms_race'].includes(mode)?9:1);
  if(mode!=='armor'&&mode!=='tdm')await r.leave();
  const res=await wait(async()=>{const x=await api('matches/'+end.matchId,latest.token);return x.ok&&x},mode);
  assert.equal(res.entry.queueType,'bot');
  if(mode==='arms_race'){
   assert.equal(res.entry.kills,3);assert.equal(res.entry.botKills,3);
   assert.deepEqual(res.entry.summary.uncreditedGuns.sort(),['g18','rpg']);
   assert.equal(res.entry.gunStats.g18.headshots,1);
   assert.equal(res.profile.weaponStats.m4a1.kills,1);
   assert(!res.profile.weaponStats.rpg&&!res.profile.weaponStats.g18);
   for(const field of ['careerGuns','records','weaponStats','unlockedWeapons']){
    const forged={revision:res.profile.revision,[field]:['rpg']};
    assert.equal((await api('profile/sync',latest.token,forged)).status,400);
   }
  }
  assert.equal(res.entry.humanKills,0);
  assert.equal(res.profile.statsByMode.match.matches,5);
  assert.equal(res.profile.statsByMode.bot.matches,++count-5);
  assert.equal((await api('matches/bot/sync',latest.token,{revision:res.profile.revision,records:[res.entry]})).status,410);
  console.log('PASS 正式人机',mode,'单人隔离、服务端结算、人机分桶、旧接口拒绝');
 }
 console.log('PASS',env.DB_PROVIDER,'重登、跨级奖励与战报恢复');
}finally{
 child.kill();
 if(port){
  const m=await MongoClient.connect(env.MONGODB_URI);
  await m.db(env.MONGODB_DB).dropDatabase();await m.close();
 }
}
