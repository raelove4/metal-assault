import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {Client} from '../server/node_modules/colyseus.js/build/esm/index.mjs';
import {MongoClient} from '../server/node_modules/mongodb/lib/index.js';
import {PROTOCOL} from '../js/shared/version.js';
import {presence,heartbeat,identity} from '../server/services/sessions.js';
assert.notEqual(identity(null).uid,identity(null).uid);
assert(heartbeat('u','page_abc','LOBBY',100));
assert.equal(presence('u',45100),'OFFLINE');
heartbeat('u','page_def','LOBBY',150);
heartbeat('u','page_abc','OFFLINE',160);
assert.equal(presence('u',170),'LOBBY');
const port=process.env.MA_TEST_MONGO_PORT;
if(port)assert(/^\d{4,5}$/.test(port));
const env={...process.env,MA_ROOM_FIXTURE:'1',PORT:'0',BIND_HOST:'127.0.0.1',DB_PROVIDER:port?'mongodb':'memory',
 MONGODB_URI:port?'mongodb://127.0.0.1:'+port:'',MONGODB_DB:'ma_session_test_'+process.pid+'_'+Date.now()};
const child=spawn(process.execPath,[new URL('../server/index.js',import.meta.url).pathname],{env,stdio:['ignore','pipe','inherit']});
let url,db;
child.stdout.on('data',b=>url=String(b).match(/ws:\/\/127.0.0.1:\d+/)?.[0]||url);
async function wait(fn,label){
 for(let i=0;i<200;i++){if(await fn())return;await sleep(35)}
 throw Error('等待超时 '+label);
}
const clients=[];
try{
 await wait(()=>url,'server');
 const creds={username:'ma_test',password:'session_test',nickname:'甲'};
 async function api(path,token,body,status=200){
  const res=await fetch(url.replace('ws:','http:')+'/api/'+path,{
   method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(token||'')},
   body:JSON.stringify(body),signal:AbortSignal.timeout(6000)});
  assert.equal(res.status,status,path);return res.json();
 }
 const reg=await api('auth/register',null,creds);
 const {uid}=reg.account;
 let token=reg.token;
 if(port){
  db=await MongoClient.connect(env.MONGODB_URI);
  await db.db(env.MONGODB_DB).collection('accounts').updateOne({uid},{$unset:{sessionVersion:1}});
  assert.equal((await api('auth/me',token)).account.uid,uid);
 }
 const beat=async(phase='LOBBY',connection='tab_12345')=>(await api('presence',token,{phase,connection})).state;
 assert.equal(await beat('MATCHMAKING'),'MATCHMAKING');
 assert.equal(await beat('OFFLINE','tab_56789'),'MATCHMAKING');
 assert.equal(await beat('OFFLINE'),'OFFLINE');
 await api('presence',token,{phase:'IN_BATTLE',connection:'tab_12345'},400);
 for(const car of [false,true]){
  const opts={protocol:PROTOCOL,isPrivate:true,modeId:'tdm',mapId:'port_s',arena:'bridge',vehicleSync:1,fillBots:false};
  const create=extra=>new Client(url).create(car?'combined_private':'match',{...opts,...extra});
  const track=r=>{clients.push(r);r.onMessage('*',()=>{});return r};
  await assert.rejects(create({provider:'account',uid}));
  await assert.rejects(create({accountToken:token,uid:'wrong'}));
  for(const protocol of [undefined,PROTOCOL-1,PROTOCOL+1,String(PROTOCOL)])
    await assert.rejects(create({accountToken:token,uid,protocol}));
  if(car)await assert.rejects(create({accountToken:token,uid,vehicleSync:0}));
  const host=track(await create({accountToken:token,uid,level:90,name:'伪昵称'}));
  assert.equal(await beat(),'IN_ROOM');
  await assert.rejects(new Client(url).create(car?'match':'combined_private',{...opts,accountToken:token,uid}));
  const other=track(await new Client(url).joinById(host.roomId,{...opts,uid,name:'乙'}));
  if(!car)await wait(()=>other.state?.players?.get(host.sessionId)?.name==='甲','authoritative nickname');
  if(car){
   let roster;
   other.onMessage('lobby',s=>roster=s.players);
   await wait(()=>roster?.some(p=>p.id===host.sessionId&&p.level===1),'vehicle rank');
   assert.equal(roster.find(p=>p.id===other.sessionId).level,0);
  }else{
   assert.equal(other.state.players.get(host.sessionId).level,1);
   assert.equal(other.state.players.get(other.sessionId).level,0);
  }
  host.send(car?'start':'start_private');
  await wait(async()=>await beat()==='IN_BATTLE','start');
  const key=host.reconnectionToken;
  host.connection.close(4101);
  await wait(async()=>await beat()==='RECONNECTING','disconnect');
  const back=track(await new Client(url).reconnect(key));
  assert.equal(back.sessionId,host.sessionId);
  assert.equal(await beat(),'IN_BATTLE');
  const old=token;
  let closed;
  back.onLeave(code=>closed=code);
  token=(await api('auth/login',null,creds)).token;
  await wait(()=>closed===4000,'replaced');
  await api('auth/me',old,undefined,401);
  await api('profile/sync',old,{revision:0},401);
  await api('purchases',old,{},401);
  await assert.rejects(create({uid,accountToken:old}));
  assert.equal(await beat(),'LOBBY');
  await other.leave();
  const repeat=track(await create({uid,accountToken:token}));
  const guest=track(await new Client(url).joinById(repeat.roomId,opts));
  repeat.send(car?'start':'start_private');
  await wait(async()=>await beat()==='IN_BATTLE','start 2');
  const pending=repeat.reconnectionToken;
  repeat.connection.close(4101);
  await wait(async()=>await beat()==='RECONNECTING','pending');
  token=(await api('auth/login',null,creds)).token;
  await assert.rejects(new Client(url).reconnect(pending));
  await guest.leave();
  const dropped=track(await create({uid,accountToken:token}));
  const witness=track(await new Client(url).joinById(dropped.roomId,opts));
  dropped.send(car?'start':'start_private');
  await wait(async()=>await beat()==='IN_BATTLE','timeout start');
  const expired=dropped.reconnectionToken;
  dropped.connection.close(4101);
  await wait(async()=>await beat()==='RECONNECTING','timeout pending');
  await sleep(8300);
  assert.equal(await beat(),'LOBBY');
  await assert.rejects(new Client(url).reconnect(expired));
  await witness.leave();
  const clean=track(await create({uid,accountToken:token}));
  await clean.leave();
  await wait(async()=>await beat()==='LOBBY','leave');
  console.log('PASS',car?'载具':'步战','身份、跨房排重、断线恢复、在线顶号、离线撤销、8 秒超时、主动退出');
 }
 const profile=(await api('auth/me',token)).profile;
 assert.equal(profile.credits,reg.profile.credits);
 assert.deepEqual(profile.unlockedWeapons,reg.profile.unlockedWeapons);
 await api('auth/logout',token,{});
 await api('auth/me',token,undefined,401);
 const logins=await Promise.all([1,2,3].map(()=>api('auth/login',null,creds)));
 const statuses=await Promise.all(logins.map(x=>fetch(url.replace('ws:','http:')+'/api/auth/me',{headers:{Authorization:'Bearer '+x.token}}).then(r=>r.status)));
 assert.deepEqual(statuses.sort(),[200,401,401]);
 console.log('PASS',env.DB_PROVIDER,'登录竞争、注销与存档隔离');
}finally{
 for(const r of clients)if(r.connection?.isOpen)r.leave();
 child.kill();
 if(db){await db.db(env.MONGODB_DB).dropDatabase();await db.close()}
}
