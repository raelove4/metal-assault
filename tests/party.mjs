import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {Client} from '../server/node_modules/colyseus.js/build/esm/index.mjs';
import {MongoClient} from '../server/node_modules/mongodb/lib/index.js';
import {PROTOCOL} from '../js/shared/version.js';
const port=process.env.MA_TEST_MONGO_PORT;
if(port)assert(/^\d{4,5}$/.test(port));
const env={...process.env,MA_ROOM_FIXTURE:'1',PORT:'0',BIND_HOST:'127.0.0.1',DB_PROVIDER:port?'mongodb':'memory',
 MONGODB_URI:port?'mongodb://127.0.0.1:'+port:'',MONGODB_DB:'ma_friend_test_'+process.pid+'_'+Date.now()};
const child=spawn(process.execPath,['--input-type=module','-e',`import {GAME_MODES} from './js/config/modes.js';GAME_MODES.tdm.timeLimitSec=1;await import('./server/index.js')`],{env,stdio:['ignore','pipe','inherit']});
let url,db;
child.stdout.on('data',b=>url=String(b).match(/ws:\/\/127.0.0.1:\d+/)?.[0]||url);
async function wait(fn,label){
 for(let i=0;i<200;i++){if(await fn())return;await sleep(35)}
 throw Error('等待超时 '+label);
}
const clients=[];
try{
 await wait(()=>url,'server');
 if(port){db=new MongoClient(env.MONGODB_URI);await db.connect()}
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
 const act=async(t,action,data={},status)=> (await api('party',t,action?{action,...data}:undefined,status)).party;
 await api('party',null,undefined,401);
 await Promise.all([a,b,c].map(t=>beat(t)));
 await change(a,B,'request');
 await change(b,A,'accept',(await item(b,A)).version);
 let {version}=await act(a,'create');
 await act(a,'invite',{version,target:C},409);
 await act(a,'invite',{version,target:B});
 const invitation=(await act(b)).invite;
 await act(c,'join',{version:invitation.id},409);
 version=(await act(b,'join',{version:invitation.id})).version;
 await act(b,'join',{version:invitation.id},409);
 await act(b,'kick',{version,target:A},409);
 await act(a,'mode',{version,mode:'solo'},409);
 await act(a,'start',{version},409);
 for(const mode of ['tdm','elimination','arms_race','bridge','runway','armor']){
  const car=!['tdm','elimination','arms_race'].includes(mode);
  version=(await act(a,'mode',{version,mode})).version;
  await act(b,'ready',{version,ready:true});
  const {launch}=await act(a,'start',{version});
  assert(launch?.id);
  assert.deepEqual((await act(b)).launch,launch);
  assert(!(await act(c)).launch);
  const join=(t,key=launch.key)=>new Client(url).joinById(launch.id,{protocol:PROTOCOL,vehicleSync:1,accountToken:t,partyKey:key});
  await assert.rejects(join(c));
  const left=await join(a);clients.push(left);
  let lobby;
  left.onMessage('*',(type,data)=>{if(type==='lobby')lobby=data});
  await assert.rejects(join(b,'stale'));
  const right=await join(b);clients.push(right);right.onMessage('*',()=>{});
  const red=await new Client(url).joinOrCreate(car?'combined':'match',{protocol:PROTOCOL,accountToken:c,vehicleSync:1,fillBots:true,...(car?{arena:mode}:{isPrivate:false,modeId:mode,mapId:'random'})});assert.equal(red.roomId,launch.id);clients.push(red);red.onMessage('*',()=>{});
  const team=id=>car?lobby?.players.find(p=>p.id===id)?.team:left.state.players?.get(id)?.team;
  await wait(()=>team(red.sessionId),'sync');
  assert.equal(team(left.sessionId),'blue');assert.equal(team(right.sessionId),'blue');assert.equal(team(red.sessionId),'red');
  await red.leave();await sleep(300);
  assert.equal(team(right.sessionId),'blue');
  await right.leave();
  await wait(()=>!left.connection.isOpen,'cancel');
  await Promise.all([a,b,c].map(t=>beat(t)));
  const group=await act(a);
  assert(!group.matching&&!group.members[1].ready);version=group.version;
  console.log('PASS',mode,'同阵营、散人匹配、取消');
 }
 const dReg=await api('auth/register',null,{...creds,username:'friend_d',nickname:'丁'});
 const d=dReg.token,D=dReg.account.uid;
 await beat(d);
 await change(c,D,'request');
 await change(d,C,'accept',(await item(d,C)).version);
 const third=await act(c,'create');
 await act(c,'invite',{target:D,version:third.version});
 const second=await act(d,'join',{version:(await act(d)).invite.id});
 await act(d,'ready',{version:second.version,ready:true});
 version=(await act(a,'mode',{version,mode:'tdm'})).version;
 await act(b,'ready',{version,ready:true});
 const blue=(await act(a,'start',{version})).launch;
 const red=(await act(c,'start',{version:second.version})).launch;
 assert.equal(blue.id,red.id);
 for(const [token,side] of [[a,blue],[c,red],[b,blue],[d,red]]){
  const r=await new Client(url).joinById(side.id,{protocol:PROTOCOL,accountToken:token,partyKey:side.key});
  clients.push(r);r.onMessage('*',()=>{});
 }
 const four=clients.slice(-4),first=four[0];
 await wait(()=>first.state.players?.size===4,'four');
 assert.deepEqual(four.map(r=>first.state.players.get(r.sessionId).team),['blue','red','blue','red']);
 await first.leave();
 await wait(()=>four.every(r=>!r.connection.isOpen),'cancel both');
 version=(await act(a)).version;
 console.log('PASS 双队对阵与开战前撤销');
 await act(b,'ready',{version,ready:true});
 const timed=(await act(a,'start',{version})).launch;
 const one=await new Client(url).joinById(timed.id,{protocol:PROTOCOL,accountToken:a,partyKey:timed.key});
 clients.push(one);one.onMessage('*',()=>{});
 await sleep(15500);
 assert(!one.connection.isOpen);
 await Promise.all([a,b,c].map(t=>beat(t)));
 version=(await act(a)).version;
 await act(b,'ready',{version,ready:true});
 const go=(await act(a,'start',{version})).launch;
 for(const token of [a,b,c]){
  const r=await new Client(url).joinById(go.id,{protocol:PROTOCOL,accountToken:token,partyKey:token===c?undefined:go.key});
  clients.push(r);r.onMessage('*',()=>{});
 }
 await sleep(8700);
 const play=clients.slice(-3);
 assert.notEqual(play[0].state.matchState,'waiting');
 assert.equal(play[0].state.players.size,10);
 assert.equal(play[0].state.players.get(play[1].sessionId).team,'blue');
 assert(!(await act(a)).matching);
 await wait(()=>play.every(r=>r.state.matchState==='ended'),'队伍在线终局');
 for(const r of play)await r.leave();
 await Promise.all([a,b,c].map(t=>beat(t)));
 version=(await act(a)).version;
 console.log('PASS 15 秒超时、重组、补位开战、队伍保留');
 version=(await act(a,'transfer',{version,target:B})).version;
 await act(a,'disband',{version},409);
 version=(await act(b,'leave',{version})).version;
 await act(a,'disband',{version:(await act(a)).version});
 assert.deepEqual(await act(a),{});
}finally{
 for(const r of clients)if(r.connection?.isOpen)r.leave();
 child.kill();
 if(db){await db.db(env.MONGODB_DB).dropDatabase();await db.close()}
}
