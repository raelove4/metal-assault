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
 MONGODB_URI:port?'mongodb://127.0.0.1:'+port:'',MONGODB_DB:'ma_chat_test_'+process.pid+'_'+Date.now()};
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
 const read=(t,channel='lobby',status)=>api('chat?channel='+channel,t,undefined,status);
 const post=(t,channel,scope,text,status=200)=>api('chat',t,{channel,scope,text,uid:C,name:'伪造'},status);
 await api('chat',null,undefined,401);
 await api('players/'+B,null,undefined,401);
 const card=(await api('players/'+B,a)).player;
 assert(card.friend);assert(!(await api('players/'+C,a)).player.friend);
 assert.deepEqual(Object.keys(card).sort(),['uid','nickname','avatarId','friend','level','totalMatches','totalWins','totalKills','totalDeaths','totalAssists','match','bot'].sort());
 await api('chat',c,{channel:'lobby',scope:'lobby',call:1},400);
 await post(c,'lobby','lobby','\n\u202e',400);
 await post(c,'lobby','lobby','汉'.repeat(81),400);
 await post(c,'lobby','lobby','大厅\u202e消息');
 const hall=(await read(a)).rows.at(-1);
 assert.equal(hall.uid,C);assert.equal(hall.name,'乙');assert.equal(hall.text,'大厅 消息');
 await post(c,'lobby','lobby','大厅 消息',429);
 const dm=(await read(a,B)).scope;
 await post(a,B,dm,'<img>你好');
 assert.equal((await read(b,A)).rows[0].text,'<img>你好');
 assert.equal((await read(c,A)).channel,'lobby');
 await post(c,A,dm,'旁观',409);
 const team=(await read(b,'party')).scope;
 await post(b,'party',team,'队伍');
 assert.equal((await read(a,'party')).rows[0].uid,B);
 await post(c,'party',team,'旁观',409);
 await act(b,'leave',{version});
 assert.equal((await read(b,'party')).channel,'lobby');
 assert.equal((await read(a,'party')).rows.length,0);
 await post(a,'party',team,'旧队伍',409);
 await change(a,B,'remove',dm);
 assert.equal((await read(b,A)).channel,'lobby');
 await change(a,B,'request');await change(b,A,'accept',(await item(b,A)).version);
 assert.equal((await read(b,A)).rows.length,0);
 await post(a,B,dm,'旧关系',409);
 console.log('PASS 大厅、好友、小队身份与记录隔离、限频与文本');
 function listen(r){
  clients.push(r);r.inbox=[];
  r.onMessage('*',()=>{});r.onMessage('radio',m=>r.inbox.push(m));r.send('radio','listen');
  return r;
 }
 for(const car of [false,true]){
  const opts={protocol:PROTOCOL,isPrivate:true,modeId:process.env.MA_ARMS_TEST?'arms_race':'tdm',mapId:'port_s',arena:'bridge',vehicleSync:1,fillBots:false};
  const left=listen(await new Client(url).create(car?'combined_private':'match',{...opts,accountToken:a}));
  const join=async token=>listen(await new Client(url).joinById(left.roomId,{...opts,accountToken:token}));
  const right=await join(b),ally=await join(c),guest=await join('');
  await read(a,'lobby',409);
  await sleep(800);
  guest.send('radio',{channel:'room',text:'冒充'});
  await wait(()=>guest.inbox[0]?.error,'guest');
  guest.send('radio',{channel:'room',call:car?3:2});
  await wait(()=>guest.inbox.length===2,'waiting quick denied');
  assert(guest.inbox[1].error&&!left.inbox.length);
  left.send('radio',{channel:'room',text:'房间'+car,uid:B,team:'red'});
  await wait(()=>right.inbox.some(m=>m.text==='房间'+car&&m.uid===A),'room');
  left.send(car?'start':'start_private');
  await wait(async()=> (await item(b,A)).presence==='IN_BATTLE','battle');
  left.send('radio',{channel:'room',call:1});
  await wait(()=>left.inbox.at(-1)?.error,'reject room');
  ally.send('radio',{channel:'team',call:car?5:4,team:'red'});
  await wait(()=>left.inbox.at(-1)?.channel==='team'||ally.inbox.at(-1)?.error,'ally');assert.equal(ally.inbox.at(-1)?.error,undefined);
  const key=left.reconnectionToken;
  left.connection.close(4101);
  await wait(async()=> (await item(b,A)).presence==='RECONNECTING','disconnect');
  const back=listen(await new Client(url).reconnect(key));
  await sleep(850);
  back.send('radio',{channel:'team',text:'恢复'+car});
  await wait(()=>ally.inbox.at(-1)?.text==='恢复'+car,'back');
  await sleep(120);
  assert(![...right.inbox,...guest.inbox].some(x=>x.channel==='team'));
  back.send('radio',{type:'listen',enemy:true});
  ally.send('radio',{type:'listen',off:true});
  await sleep(850);
  right.send('radio',{channel:'all',text:'全场'+car,team:'blue'});
  await wait(()=>guest.inbox.some(m=>m.text==='全场'+car&&m.side==='ally'),'all channel');
  assert(![...back.inbox,...ally.inbox].some(m=>m.text==='全场'+car));
  ally.send('radio',{channel:'all',text:'禁止发言'});
  back.send('radio',{type:'listen'});
  guest.send('radio',{type:'listen',ally:true});
  await sleep(810);
  right.send('radio',{channel:'all',call:1});
  await wait(()=>back.inbox.some(m=>m.channel==='all'&&m.side==='enemy'&&m.quick),'enemy visible');
  assert(!guest.inbox.some(m=>m.channel==='all'&&m.quick));
  assert(!right.inbox.some(m=>m.text==='禁止发言'));
  await abandon(back);await abandon(right);await abandon(ally);
  if(car)await abandon(guest);else await guest.leave();
  await wait(async()=> (await item(a,B)).presence==='LOBBY','exit');
  console.log('PASS',car?'载具':'步战','游客限制、房间全体、战斗同阵营、重连');
 }
 const login=await api('auth/login',null,creds);
 await read(a,'lobby',401);
 assert(login.token);
}finally{
 for(const r of clients)if(r.connection?.isOpen)r.leave();
 child.kill();
 if(db){await db.db(env.MONGODB_DB).dropDatabase();await db.close()}
}
