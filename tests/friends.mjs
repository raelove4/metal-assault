import {abandon} from './seatClient.mjs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {Client} from '../server/node_modules/colyseus.js/build/esm/index.mjs';
import {MongoClient} from '../server/node_modules/mongodb/lib/index.js';
import {PROTOCOL} from '../js/shared/version.js';
const port=process.env.MA_TEST_MONGO_PORT;
if(port)assert(/^\d{4,5}$/.test(port));
const env={...process.env,PORT:'0',BIND_HOST:'127.0.0.1',DB_PROVIDER:port?'mongodb':'memory',
 MONGODB_URI:port?'mongodb://127.0.0.1:'+port:'',MONGODB_DB:'ma_friend_test_'+process.pid+'_'+Date.now()};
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
 const a=reg.token,A=reg.account.uid;
 const bReg=await api('auth/register',null,{...creds,username:'friend_b',nickname:'乙'});
 const b=bReg.token,B=bReg.account.uid;
 const cReg=await api('auth/register',null,{...creds,username:'friend_c',nickname:'乙'});
 const c=cReg.token,C=cReg.account.uid;
 const list=async(t,q)=>(await api('friends'+(q?'?q='+encodeURIComponent(q):''),t)).players;
 const change=(t,target,action,version,status)=>api('friends',t,{action,target,version},status);
 const item=async(t,id)=>(await list(t)).find(r=>r.uid===id);
 const beat=(t,phase='LOBBY')=>api('presence',t,{phase,connection:'friend_test'});
 await api('friends',null,undefined,401);await api('friends',null,{target:B,action:'request'},401);
 await beat(b);
 assert.deepEqual((await list(a,'乙')).map(p=>p.uid).sort(),[B,C].sort());
 assert.deepEqual(Object.keys((await list(a,B))[0]).sort(),['avatarId','level','nickname','state','uid']);
 await api('friends?q=a&q=b',c,undefined,400);
 await api('friends',a,{uid:C,target:B,action:'request'},400);
 await change(a,A,'request',undefined,400);
 await change(a,'acc_0000000000000000','request',undefined,404);
 const ask=(t,target)=>fetch(url.replace('ws:','http:')+'/api/friends',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+t},body:JSON.stringify({target,action:'request'})}).then(r=>r.status);
 assert.deepEqual((await Promise.all([ask(a,B),ask(a,B),ask(b,A)])).sort(),[200,409,409]);
 const first=await item(a,B);
 assert(!first.presence);
 if(first.state==='incoming')await change(a,B,'reject',first.version);else await change(a,B,'cancel',first.version);
 assert.deepEqual(await list(b),[]);
 await change(a,B,'request');
 const incoming=await item(b,A);
 assert.equal(incoming.state,'incoming');
 await change(a,B,'accept',incoming.version,409);
 await change(c,A,'accept',incoming.version,409);
 await change(b,A,'accept',first.version,409);
 await change(b,A,'reject',incoming.version);
 await change(a,B,'request');
 await change(b,A,'accept',(await item(b,A)).version);
 const version=(await item(a,B)).version;
 assert.equal((await item(b,A)).version,version);
 assert.equal((await item(a,B)).presence,'LOBBY');
 assert.equal((await list(c,B))[0].presence,undefined);
 await beat(b,'MATCHMAKING');assert.equal((await item(a,B)).presence,'MATCHMAKING');
 await beat(b,'OFFLINE');assert.equal((await item(a,B)).presence,'OFFLINE');
 await beat(b);
 await change(a,B,'invite',version,409);
 await api('account/nickname',b,{nickname:'新代号'},403);
 assert.equal((await item(a,B)).nickname,'乙');
 console.log('PASS 重名、隐私、伪造身份拒绝、交叉申请、撤销拒绝、版本冲突、昵称与状态');
 for(const car of [false,true]){
  const opts={protocol:PROTOCOL,isPrivate:true,modeId:process.env.MA_ARMS_TEST?'arms_race':'tdm',mapId:'port_s',arena:'bridge',vehicleSync:1,fillBots:false,password:'locked'};
  const r=await new Client(url).create(car?'combined_private':'match',{...opts,accountToken:a});
  clients.push(r);r.onMessage('*',()=>{});
  assert.equal((await item(b,A)).presence,'IN_ROOM');
  await change(a,B,'invite',version);
  const invite=(await item(b,A)).invite;
  assert.equal(invite.id,r.roomId);assert.equal(invite.vehicle,car);assert(invite.locked);
  assert(!JSON.stringify(invite).includes('"locked":"locked"')&&!('password' in invite));
  await change(a,B,'invite',version,409);
  assert.equal((await api('friends?badge=1',b)).count,1);
  await api('friends',b,{target:A,action:'dismiss',version,ticket:'stale'},409);
  await api('friends',b,{target:A,action:'dismiss',version,ticket:invite.ticket});
  assert.equal((await api('friends?badge=1',b)).count,0);
  assert(!(await item(b,A)).invite);
  await change(a,B,'invite',version);
  await api('friends',b,{target:A,action:'dismiss',version,ticket:invite.ticket},409);
  await assert.rejects(new Client(url).joinById(r.roomId,{...opts,accountToken:b,password:'bad'}));
  const other=await new Client(url).joinById(invite.id,{...opts,accountToken:b});
  clients.push(other);other.onMessage('*',()=>{});
  r.send(car?'start':'start_private');
  await wait(async()=> (await item(b,A)).presence==='IN_BATTLE','战斗状态');
  assert(!(await item(b,A)).invite);
  const reconnect=r.reconnectionToken;
  r.connection.close(4101);
  await wait(async()=> (await item(b,A)).presence==='RECONNECTING','重连状态');
  const back=await new Client(url).reconnect(reconnect);
  clients.push(back);back.onMessage('*',()=>{});
  await wait(async()=> (await item(b,A)).presence==='IN_BATTLE','恢复状态');
  await abandon(back);
  if(car)await abandon(other);
  else {
   const denied=new Promise(resolve=>other.onMessage('abandon_result',resolve));
   other.onMessage('seat_status',data=>other.send('abandon',data));
   other.send('seat_status',{});
   assert.equal((await denied).ok,false);
   await other.leave();
  }
  await wait(async()=> (await item(a,B)).presence==='LOBBY','返回大厅');
  console.log('PASS',car?'载具':'步战','邀请、密码、开局失效、重连状态');
 }
 const next=await api('auth/login',null,creds);
 await api('friends',a,undefined,401);
 assert.equal((await item(next.token,B)).state,'friend');
 assert.equal(next.profile.revision,reg.profile.revision+2);
 assert.equal(next.profile.matchHistory.length,2);
 assert(next.profile.matchHistory.every(r=>r.queueType==='custom'&&r.reconnects===1&&!r.xpGained&&!r.creditsGained));
 assert.equal(next.profile.totalMatches,reg.profile.totalMatches);
 assert.equal(next.profile.credits,reg.profile.credits);
 if(port){
  db=await MongoClient.connect(env.MONGODB_URI);
  const collection=db.db(env.MONGODB_DB).collection('friendships');
  assert.equal(await collection.countDocuments({members:A}),1);
  const {spawnSync}=await import('node:child_process');
  const childRead=spawnSync(process.execPath,['--input-type=module','-e',`
   import {listFriends} from './server/services/friends.js';
   import {getSessionByToken} from './server/services/auth.js';
   const rows=await listFriends(await getSessionByToken(process.env.TEST_TOKEN,true));
   process.exit(rows[0]?.state==='friend'&&rows[0].uid===process.env.B?0:1);
  `],{env:{...env,B,TEST_TOKEN:next.token},cwd:new URL('../',import.meta.url),timeout:12000});
  assert.equal(childRead.status,0);
  // 仅向本次隔离库放入边界记录，不建立测试后门。
  const samples=Array.from({length:100},(_,i)=>({_id:'limit_'+i,members:[A,'seed_'+i],from:A,accepted:true,version:'fixture'}));
  await collection.insertMany(samples.slice(0,99));
  await change(next.token,C,'request',undefined,409);
  await collection.deleteMany({version:'fixture'});
  await collection.insertMany(samples.slice(0,50).map(x=>({...x,accepted:false})));
  await change(next.token,C,'request',undefined,409);
  await collection.deleteMany({version:'fixture'});
  await collection.insertMany(samples.slice(0,50).map(x=>({...x,accepted:false,from:x.members[1]})));
  await change(c,A,'request',undefined,409);
  await collection.deleteMany({version:'fixture'});
  console.log('PASS 100 好友、50 发出与 50 收到的申请上限');
 }
 await change(b,A,'remove',version);
 assert.deepEqual(await list(next.token),[]);
 await change(b,A,'request');
 await change(next.token,B,'accept',(await item(next.token,B)).version);
 await change(next.token,B,'remove',version,409);
 await change(next.token,B,'remove',(await item(next.token,B)).version);
 assert.deepEqual(await list(b),[]);
 for(let i=0;i<(port?26:27);i++)await list(c,A);
 await api('friends?q=limit',c,undefined,429);
 console.log('PASS',env.DB_PROVIDER,'重登、失效会话、存档隔离、双向删除、旧操作拒绝和限频');
}finally{
 for(const r of clients)if(r.connection?.isOpen)r.leave();
 child.kill();
 if(db){await db.db(env.MONGODB_DB).dropDatabase();await db.close()}
}

// 独立内存夹具推进时钟，避免用真实一分钟等待过期。
process.env.DB_PROVIDER='memory';process.env.MONGODB_URI='';
const auth=await import('../server/services/auth.js');
const {changeFriend,listFriends,friendBadge}=await import('../server/services/friends.js');
const {bind,release,heartbeat,identity}=await import('../server/services/sessions.js');
async function local(username){
 const reg=await auth.registerAccount({username,password:'local_test'});
 return auth.getSessionByToken(reg.token,true);
}
const left=await local('clock_left'),right=await local('clock_right');
const from=left.account.uid,to=right.account.uid;
const room={state:{isPrivate:true,matchState:'waiting'},roomId:'clock'},client={};
const real=Date.now;
try{
 let now=real();Date.now=()=>now;
 await changeFriend(left,{target:to,action:'request'});
 await changeFriend(right,{target:from,action:'accept',version:(await listFriends(right))[0].version});
 bind(room,client,{identity:identity(left)});
 heartbeat(to,'friend_clock','LOBBY');
 const version=(await listFriends(left))[0].version;
 await changeFriend(left,{target:to,action:'invite',version});
 const {ticket}=(await listFriends(right))[0].invite;
 now+=59999;assert.equal(await friendBadge(right),1);
 now++;assert.equal(await friendBadge(right),0);
 await assert.rejects(changeFriend(right,{target:from,action:'dismiss',ticket,version}),{status:409});
 heartbeat(to,'friend_clock','LOBBY');
 await changeFriend(left,{target:to,action:'invite',version});
 release(room,client);assert.equal(await friendBadge(right),0);
 console.log('PASS 60 秒边界、过期操作与离房失效');
}finally{Date.now=real;release(room,client)}
