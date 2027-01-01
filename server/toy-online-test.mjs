// Called from toy-test.mjs. Test identities are issued by the isolated local signing fixture.
import {setTimeout as sleep} from 'node:timers/promises';
import {abandon} from '../tests/seatClient.mjs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import WebSocket from 'ws';
import {Client} from '../tools/node_modules/colyseus.js/build/esm/index.mjs';
import {PROTOCOL as protocol} from '../js/shared/version.js';
export async function test({sign,post,db,origin,loginPort}){
 const child=spawn(process.execPath,['index.js'],{cwd:new URL('.',import.meta.url),env:{...process.env,BIND_HOST:'127.0.0.1',PORT:'0'},stdio:['ignore','pipe','inherit']});
 try{
  const base=await new Promise((resolve,reject)=>{
   child.stdout.on('data',data=>{const found=String(data).match(/ws:\/\/127.0.0.1:\d+/);if(found)resolve(found[0])});
   child.on('exit',()=>reject(Error('local server stopped')));
  });
  const login=async sub=>post('login',{token:await sign({sub})});
  const api=async(a,path,body,status=200,source=origin,method=body?'POST':'GET')=>{
   const res=await fetch(base.replace('ws:','http:')+path,{method,headers:{origin:source,
     'Content-Type':'application/json',Authorization:'Bearer '+a.token},body:body&&JSON.stringify(body)});
   const text=await res.text();
   assert.equal(res.status,status,path+' '+res.status+' '+(res.ok?'':text.slice(0,100)));
   if(status===204)assert.equal(res.headers.get('access-control-allow-origin'),origin);
   return res.ok&&text?JSON.parse(text):null;
  };
  const a=await login('alice'),b=await login('bob'),uid=a.account.uid,target=b.account.uid;
  await api(a,'/api/friends',null,403,'null');
  await api(a,'/api/friends',null,204,origin,'OPTIONS');
  await api(a,'/matchmake/create/dispatch',{},403,'https://else.test');
  await api(a,'/matchmake/create/dispatch',null,204,origin,'OPTIONS');
  await api(a,'/matchmake/match',null,405);
  const wrong=new WebSocket(base+'/foo/bar',{origin:'https://else.test'});
  const [,response]=await once(wrong,'unexpected-response');
  assert.equal(response.statusCode,403);response.destroy();
  for(const route of ['auth/login','auth/register','account/nickname','account/avatar','chat'])
   await api(a,'/api/'+route,{},403);
  await api({token:'bad'},'/api/party',null,401);
  await api(a,'/api/friends?q=foo',null,400);
  assert.equal((await api(a,'/api/friends?q='+target)).players[0].uid,target);
  for(const account of [a,b])await api(account,'/api/presence',{connection:'test_page',phase:'LOBBY'});
  await api(a,'/api/friends',{action:'request',target});
  const ver=(await api(b,'/api/friends')).players[0].version;
  await api(b,'/api/friends',{action:'accept',target:uid,version:ver});
  const party=async(who,body)=>(await api(who,'/api/party',body)).party;
  const g=await party(a,{action:'create'});
  await party(a,{action:'invite',version:g.version,target});
  const joined=await party(b,{action:'join',version:(await party(b)).invite.id});
  assert.equal(joined.members.length,2);
  await party(a,{action:'disband',version:joined.version});
  const rev=a.profile.revision;
  await api(a,'/api/profile/sync',{revision:rev,credits:6000},400);
  await api(a,'/api/profile/sync',{revision:rev,uid:target},400);
  const saved=await api(a,'/api/profile/sync',{revision:rev,equippedTracer:'default'});
  await api(a,'/api/profile/sync',{revision:rev},409);
  await db.collection('profiles').updateOne({uid},{$set:{credits:1000}});
  const order={sku:'visors:violet',expectedPrice:250,requestId:'toy_purchase_1',revision:saved.profile.revision};
  const bought=await api(a,'/api/purchases',order);
  assert.equal(bought.profile.credits,750);
  assert((await api(a,'/api/purchases',order)).replayed);
  const back=await login('alice');
  assert.equal(back.profile.credits,750);assert.equal(back.profile.purchases.length,1);
  assert.equal((await api(back,'/api/friends')).players[0].state,'friend');
  await api(a,'/api/purchases',null,401);
  assert.equal((await login('bob')).profile.credits,b.profile.credits);
  await api({token:'bad'},'/matchmake/create/dispatch',{},401);
  const client=token=>new Client(base,{headers:{Origin:origin,Authorization:'Bearer '+token}});
  const dispatch=token=>client(token).create('dispatch',{protocol,accountToken:token});
  await assert.rejects(dispatch(''));await assert.rejects(dispatch(a.token));
  await assert.rejects(client(back.token).create('dispatch',{protocol,accountToken:''}));
  const link=await dispatch(back.token);
  const sync=new Promise(resolve=>link.onMessage('dispatch',resolve));
  link.send('command',{action:'sync'});await sync;
  const leave=new Promise(resolve=>link.onLeave(resolve));
  await api(back,'/api/toy/logout',{});
  await leave;
  console.log('PASS Origin, preflight, exclusive Toy policy, friends, party, revision conflict, idempotent purchase, re-login, dispatch and revocation');
  const wait=async(fn,label)=>{
   for(let i=0;i<620;i++){if(await fn())return;await sleep(50)}
   throw Error('Timed out: '+label);
  };
  const users=await Promise.all(['duel_a','duel_b'].map(login));
  const links=await Promise.all(users.map(u=>dispatch(u.token)));
  for(const room of links){
   room.onMessage('dispatch',msg=>{if(msg.match)room.plan=msg.match});
   room.send('command',{action:'start',mode:'solo',map:'random'});
  }
  await wait(()=>links.every(l=>l.plan),'SOLO');
  assert.equal(links[0].plan.room,links[1].plan.room);
  const [first,second]=await Promise.all(links.map((l,i)=>client(users[i].token).joinById(l.plan.room,
    {protocol,seatKey:l.plan.key,accountToken:users[i].token})));
  for(const room of [first,second])room.onMessage('*',()=>{});
  let result;
  first.onMessage('match_ended',r=>result=r);
  await wait(()=>first.state.matchState==='playing','start');
  const radio=[];
  first.onMessage('radio',msg=>radio.push(msg));
  first.send('radio','listen');
  first.send('radio',{channel:'team',text:'not allowed'});
  await wait(()=>radio.some(m=>m.error),'reject text');
  first.send('radio',{channel:'team',call:0});
  await wait(()=>radio.some(m=>m.quick),'preset');
  const resume=second.reconnectionToken;
  second.connection.close();await sleep(350);
  const restored=await client(users[1].token).reconnect(resume);
  restored.onMessage('*',()=>{});
  await wait(()=>restored.state.matchState==='playing','rejoin');
  assert.equal(restored.sessionId,links[1].plan.sid);
  await abandon(restored);await wait(()=>result,'forfeit');
  await wait(async()=>await db.collection('profiles').countDocuments({'matchHistory.id':result.matchId})===2,'settlement');
  for(const u of users){
   const receipt=await api(u,'/api/matches/'+result.matchId);
   assert.equal(receipt.profile.matchHistory.filter(x=>x.id===result.matchId).length,1);
   assert.equal(receipt.entry.creditsGained,0);
  }
  await api(a,'/api/matches/'+result.matchId,null,401);
  const spectator=await login('observer');
  await api(spectator,'/api/matches/'+result.matchId,null,404);
  await first.leave();await Promise.all(links.map(l=>l.leave()));
  console.log('PASS authenticated SOLO, preset-only radio, seat recovery, single forfeit settlement and private receipts');
  await Promise.all(['combined','armor','arms_race','hardpoint'].map(async mode=>{
   const u=await login('mode_'+mode);
   const hall=await dispatch(u.token);
   let plan,frame=false;
   hall.onMessage('dispatch',d=>{if(d.match)plan=d.match});
   hall.send('command',{action:'start',mode,map:'random',bot:'normal'});
   await wait(()=>plan,mode+' dispatch');
   assert.equal(plan.mode,mode);assert(plan.players.some(p=>p.isBot));
   const room=await client(u.token).joinById(plan.room,{vehicleSync:1,protocol,accountToken:u.token,seatKey:plan.key});
   room.onMessage('*',(type,data)=>{
    if(type==='frame'&&(data.full?.time??data.time)>=0)frame=true;
   });
   await wait(()=>['armor','combined'].includes(mode)?frame:room.state.matchState==='playing',mode+' live');
   await abandon(room);await hall.leave();
   console.log('PASS Toy bot queue + battle start',mode);
  }));
  if(process.argv[3])await import('../tools/online-browser.mjs').then(m=>m.test({base,loginPort,sign}));
 }finally{child.kill()}
}
