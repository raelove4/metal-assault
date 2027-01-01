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
 MONGODB_URI:port?'mongodb://127.0.0.1:'+port:'',MONGODB_DB:'ma_pool_test_'+process.pid+'_'+Date.now()};
const child=spawn(process.execPath,['--input-type=module','-e',`import {GAME_MODES} from './js/config/modes.js';import {recoveryPolicy} from './js/shared/recovery.js';recoveryPolicy.hold.solo=2;recoveryPolicy.waiting=1.8;recoveryPolicy.hold.custom=1.8;GAME_MODES.arms_race.timeLimitSec=GAME_MODES.tdm.timeLimitSec=3;import {rules} from './js/config/vehicles.js';rules.seconds=3;import {queues} from './js/config/queues.js';for(const q of Object.values(queues)){q.maxWaitSec=2;q.successCountdownSec=1;q.botWaitSec=2;q.botGatherSec=.2;q.requiredPlayers=2}await import('./server/index.js')`],{env,stdio:['ignore','pipe','inherit']});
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
 const dispatch=async token=>{
  const r=await new Client(url).create('dispatch',{protocol:PROTOCOL,accountToken:token});clients.push(r);
  r.onMessage('dispatch',d=>{if(d.visit)r.visit=d.visit;if(d.members)r.board=d;if(d.match)r.plan=d.match;if(d.notice)r.notice=d.notice});
  r.cmd=(action,mode='tdm',bot=null)=>r.send('command',{action,mode,map:'random',bot});
  r.cmd('sync');return r;
 };
 const x=await dispatch(a),z=await dispatch(c);let y=await dispatch(b);
 const join=async (r,token)=>{
  const m=r.plan;
  const game=await new Client(url).joinById(m.room,{accountToken:token,seatKey:m.key,protocol:PROTOCOL,vehicleSync:1});
  clients.push(game);game.onMessage('*',()=>{});return game;
 };
 let {version}=await act(a,'create');
 await act(a,'invite',{version,target:B});
 version=(await act(b,'join',{version:(await act(b)).invite.id})).version;
 await wait(()=>y.board?.members.length===2,'roster');
 y.cmd('start');await wait(()=>y.notice,'follow');
 x.cmd('start');await wait(()=>y.board.search,'search');
 await act(b,'leave',{version});await wait(()=>x.notice?.includes('离队')&&!x.board.search,'cancel');
 const pair=async()=>{
  await act(a,'invite',{version:(await act(a)).version,target:B});
  const joined=await act(b,'join',{version:(await act(b)).invite.id});
  await wait(()=>y.board.partyVersion===joined.version,'version');
  return joined.version;
 };
 version=await pair();
 x.cmd('start');await wait(()=>x.board.search,'搜索开始');
 y.connection.close();x.cmd('cancel');
 await wait(()=>!x.board.search&&!x.board.members[1].online,'取消与掉线并发');
 assert.equal((await act(a)).members.length,2);
 y=await dispatch(b);await wait(()=>y.board?.members.length===2,'大厅恢复');
 x.cmd('start');await wait(()=>x.board.search,'二次搜索');
 y.connection.close();await wait(()=>!x.board.search&&!x.board.members[1].online,'成员掉线取消');
 y=await dispatch(b);await wait(()=>y.board?.members.length===2,'小队保留');
 console.log('PASS 搜索取消与掉线并发、再次组队搜索和大厅重连');
 await act(a,'transfer',{version,target:B});
 await wait(()=>y.notice==='你已变为队伍队长。','transfer');
 await act(b,'transfer',{version:(await act(b)).version,target:A});
 await act(a,'kick',{version:(await act(a)).version,target:B});
 await wait(()=>y.notice==='你已被移出队伍。','kick');
 version=await pair();
 await act(b,'leave',{version});await wait(()=>x.notice==='乙玩家离队。','leave notice');
 version=await pair();
 await act(a,'disband',{version});await wait(()=>y.notice==='队长解散队伍。'&&!y.board.members.length,'disband');
 await act(a,'create');version=await pair();
 x.cmd('start');await wait(()=>y.board.search?.map==='random','map');
 await act(a,'disband',{version});
 await wait(()=>[x,y].every(r=>r.notice==='队长解散队伍，取消匹配。'&&!r.board.search&&!r.board.members.length),'disband search');
 console.log('PASS 空闲与排队退出、解散、地图与状态同步');
 x.cmd('start','arms_race');y.cmd('start','arms_race');
 await wait(()=>x.plan&&y.plan,'match');
 assert.equal(x.plan.mode,'arms_race');
 assert.equal(x.plan.room,y.plan.room);assert.equal(x.plan.players.length,2);
 x.cmd('cancel');await wait(()=>x.notice?.includes('无法取消'),'locked');
 const first=await join(x,a);
 const snapshots=[];first.onMessage('arms_state',d=>snapshots.push(d));
 await wait(()=>first.state.matchState==='playing','start');
 assert(first.state.players.has(y.plan.sid));
 first.send('set_loadout',{});
 await wait(()=>snapshots.some(d=>d.players.length===2&&d.players.every(p=>p.assignedStage===1)),'locked arms snapshot');
 const next=await join(y,b);await wait(()=>next.state.players?.has(y.plan.sid),'recover');
 const token=next.reconnectionToken;next.connection.close();await sleep(200);
 const back=await new Client(url).reconnect(token);back.onMessage("*",()=>{});await wait(()=>back.state.players?.has(y.plan.sid),'return');
 assert.equal(back.state.players.size,2);
 await abandon(back);let history;await wait(async()=>history=(await api('auth/me',b)).profile.matchHistory?.[0],'offline history');
 assert.equal(history.result,'quit');assert.equal(history.reconnects,1);assert(history.offline);await wait(async()=>((await api('auth/me',a)).profile.matchHistory?.[0]?.xpGained||0)>0,'online rewards');
 assert.equal(history.xpGained,0);assert.equal(history.creditsGained,0);assert.equal(history.queueType,'match');console.log('PASS 离线战绩、零经验金币');
 console.log('PASS 分队、队长权限、离队取消、锁定、离线实体和恢复');
 await first.leave();await wait(()=>!x.board.locked&&!y.board.locked,'settled');
 x.plan=y.plan=null;x.cmd('start','solo');y.cmd('start','solo');
 await wait(()=>x.plan&&y.plan,'solo');
 const duel=await join(x,a),other=await join(y,b);
 let result;duel.onMessage('match_ended',r=>result=r);
 await wait(()=>duel.state.matchState==='playing','solo playing');
 const duelKey=other.reconnectionToken;other.connection.close();await sleep(200);assert(!result);
 const returned=await new Client(url).reconnect(duelKey);returned.onMessage('*',()=>{});clients.push(returned);
 await wait(()=>returned.state.matchState==='playing','solo resume');
 const leftAt=Date.now();await abandon(returned);
 await wait(()=>result,'solo ended');
 assert(Date.now()-leftAt<2500);assert.equal(result.winner,duel.state.players.get(x.plan.sid).team);
 await wait(async()=>[a,b].length===(await Promise.all([a,b].map(async(t,i)=>{
  const h=(await api('auth/me',t)).profile.matchHistory.filter(r=>r.id===result.matchId);
  return h.length===1&&h[0].result===(i?'quit':'win')&&(!i||h[0].creditsGained===0);
 }))).filter(Boolean).length,'solo settlement');
 const receipt=await api('matches/'+result.matchId,a);
 assert(receipt.entry.forfeit);assert.equal(receipt.entry.creditsGained,0);assert.equal(receipt.entry.xpGained,0);
 assert.equal(receipt.entry.summary.missionsCompletedNow,0);
 await duel.leave();console.log('PASS SOLO 主动退出判胜、双方仅结算一次');
 x.plan=y.plan=null;x.cmd('start','solo');y.cmd('start','solo');
 await wait(()=>x.plan&&y.plan,'solo timeout');
 const survivor=await join(x,a),lostPeer=await join(y,b);
 let timeout;
 survivor.onMessage('match_ended',r=>timeout=r);
 await wait(()=>survivor.state.matchState==='playing','solo timeout playing');
 const oldKey=lostPeer.reconnectionToken;
 lostPeer.connection.close();await sleep(500);assert(!timeout);
 await wait(()=>timeout,'solo timeout ended');
 assert.equal(timeout.winner,survivor.state.players.get(x.plan.sid).team);
 await assert.rejects(new Client(url).reconnect(oldKey));
 await wait(async()=> (await api('auth/me',b)).profile.matchHistory.some(r=>r.id===timeout.matchId&&r.result==='disconnect'&&!r.xpGained&&!r.creditsGained),'solo disconnect');
 assert.equal((await api('matches/'+timeout.matchId,a)).entry.creditsGained,0);
 await survivor.leave();console.log('PASS SOLO 意外断线延后判胜、超时断线、防刷和旧票拒绝');
 const pc=new Client(url),opts={protocol:PROTOCOL,isPrivate:true,modeId:'solo',mapId:'port_s'};
 const host=await pc.create('match',{...opts,accountToken:a});
 host.onMessage('*',()=>{});clients.push(host);
 const visitor=await new Client(url).joinById(host.roomId,{...opts,accountToken:b});
 visitor.onMessage('*',()=>{});clients.push(visitor);
 let privateEnd;host.onMessage('match_ended',r=>privateEnd=r);
 await wait(()=>host.state.players?.size===2,'private');
 host.send('start_private');await wait(()=>host.state.matchState==='countdown','countdown');
 await abandon(visitor);await wait(()=>privateEnd,'private end');
 assert.equal(privateEnd.winner,host.state.players.get(host.sessionId).team);
 await wait(async()=> (await api('auth/me',a)).profile.matchHistory[0].id===privateEnd.matchId,'私房回执');
 const saved=(await api('auth/me',a)).profile;
 assert.equal(saved.matchHistory[0].queueType,'custom');assert.equal(saved.matchHistory[0].xpGained,0);
 assert.equal(saved.totalMatches,receipt.profile.totalMatches+1); // 新增一场正式 SOLO，私房不增加
 await host.leave();console.log('PASS 私房 SOLO 主动退出判胜，仅留历史');
 await Promise.all([a,b,c].map(t=>beat(t)));
 // 等待房只带走原小队，旁观的独立玩家仍可留在原房。
 await act(a,'create');await pair();
 for(const car of [false,true]){
  const opts={protocol:PROTOCOL,vehicleSync:1,isPrivate:true,modeId:process.env.MA_ARMS_TEST?'arms_race':'tdm',mapId:'port_s',arena:'armor'};
  async function open(){
   y.visit=null;
   const host=await new Client(url).create(car?'combined_private':'match',{...opts,accountToken:a});
   clients.push(host);host.onMessage('*',()=>{});
   await wait(()=>y.visit?.id===host.roomId,'follow');
   const mate=await new Client(url).joinById(host.roomId,{...opts,accountToken:b,visit:y.visit.visit});
   clients.push(mate);mate.onMessage('*',()=>{});
   return [host,mate];
  }
  const [captain,peer]=await open();
  const prev=captain.reconnectionToken;
  captain.connection.close(4101);
  await wait(()=>x.board.recovery?.waiting,'队长等待留位');
  assert(peer.connection.isOpen);
  const recovered=await new Client(url).reconnect(prev);clients.push(recovered);recovered.onMessage('*',()=>{});
  assert.equal(recovered.sessionId,captain.sessionId);
  await wait(()=>!x.board.recovery,'等待队长恢复');
  peer.connection.close(4101);
  await wait(()=>y.board.recovery?.waiting,'队员等待留位');
  y.plan=null;y.send('command',{action:'return',matchId:y.board.recovery.matchId});
  await wait(()=>y.plan?.waiting,'队员大厅领票');
  const joined=await new Client(url).reconnect(y.plan.rejoin);clients.push(joined);joined.onMessage('*',()=>{});
  assert.equal(joined.sessionId,peer.sessionId);
  await recovered.leave();await wait(()=>!joined.connection.isOpen,'恢复后跟随');
  assert.equal((await act(a)).members.length,2);
  const [missing,remain]=await open();
  missing.connection.close(4101);
  await wait(()=>x.board.recovery?.waiting,'队长掉线');
  await sleep(200);assert(remain.connection.isOpen);
  await wait(()=>!remain.connection.isOpen&&!x.board.recovery,'队长超时带队回厅');
  assert.equal((await act(a)).members.length,2);
  const soloHost=await new Client(url).create(car?'combined_private':'match',{...opts,accountToken:c});
  clients.push(soloHost);soloHost.onMessage('*',()=>{});y.visit=null;
  const leaderIn=await new Client(url).joinById(soloHost.roomId,{...opts,accountToken:a});
  clients.push(leaderIn);leaderIn.onMessage('*',()=>{});
  await wait(()=>y.visit?.id===soloHost.roomId,'非房主队长集合');
  const follower=await new Client(url).joinById(soloHost.roomId,{...opts,accountToken:b,visit:y.visit.visit});
  clients.push(follower);follower.onMessage('*',()=>{});
  let lobby;
  if(car)leaderIn.onMessage('lobby',d=>lobby=d);
  await soloHost.leave();
  await wait(()=>(car?lobby?.host:leaderIn.state.hostId)===leaderIn.sessionId,'独立房主转交');
  assert(follower.connection.isOpen);
  await leaderIn.leave();await wait(()=>!follower.connection.isOpen,'队长退出');
  console.log('PASS 房主与队长分离、房主转交',car);
  const [online,late]=await open();
  late.connection.close(4101);
  await wait(()=>y.board.recovery?.waiting,'队员等待超时开始');
  if(!car)await wait(()=>online.state.waitingCount===1,'等待人数同步');
  online.send(car?'start':'start_private');await sleep(120);
  assert.equal((await item(b,A)).presence,'IN_ROOM');
  await wait(()=>!y.board.recovery&&x.board.members.length===1,'等待队员超时离队');
  assert(online.connection.isOpen);
  await online.leave();await pair();
  const [host,mate]=await open();
  const third=await new Client(url).joinById(host.roomId,{...opts,accountToken:c});
  clients.push(third);third.onMessage('*',()=>{});
  let code;mate.onLeave(n=>code=n);
  await host.leave();await wait(()=>code===4021,'follow out');
  assert.equal((await act(a)).members.length,2);
  assert(third.connection.isOpen);await third.leave();
  const [owner,member]=await open();
  x.notice=null;await member.leave();
  await wait(()=>x.notice==='乙玩家离队。'&&x.board.members.length===1,'member out');
  assert.deepEqual(await act(b),{});await owner.leave();
  await pair();
  if(car){
   const [leader,mate]=await open();
   let frame,finished;leader.onMessage('frame',d=>{frame=true;if(d.full?.over)finished=true});leader.send('start');
   await wait(()=>frame,'vehicle game');
   await abandon(mate);assert.equal((await act(a)).members.length,1);assert.deepEqual(await act(b),{});
   await wait(()=>finished&&x.board.members.length===1,'vehicle finish');
   await leader.leave();await pair();
   console.log('PASS 载具私房主动脱战立即离队');
  }
  console.log('PASS',car?'载具':'步战','跟随离房、保留第三人、主动离队通知');
 }
 for(const lost of ['rejoin','captainBack','member','leaderOffline','leader']){
  x.plan=y.plan=null;x.cmd('start');
  await wait(()=>x.plan&&y.plan,'party game');
  const left=await join(x,a);
  if(lost==='rejoin'){
   const old={...y.plan},before=await join(y,b);before.connection.close();
   await wait(()=>y.plan.key!==old.key,'开战前换票');
   await assert.rejects(join({plan:old},b));
   await act(a,'disband',{version:(await act(a)).version},409);
  }
  const right=await join(y,b);
  await wait(()=>left.state.matchState==='playing','battle');
  let back;
  if(lost==='rejoin'){
   const key=right.reconnectionToken;right.connection.close();await sleep(180);
   back=await new Client(url).reconnect(key);clients.push(back);back.onMessage('*',()=>{});
  }
  if(lost==='captainBack'){
   const key=left.reconnectionToken;left.connection.close();
   await wait(()=>x.board.recovery,'队长战斗留位');
   back=await new Client(url).reconnect(key);clients.push(back);back.onMessage('*',()=>{});
   assert.equal((await act(a)).members[0].uid,A);
  }
  if(lost==='member')right.connection.close();
  if(lost==='leaderOffline'){left.connection.close();await beat(a)}
  if(lost==='leader')await abandon(left);
  await sleep(150);
  assert.equal((await act(a)).members.length,2);
  await wait(()=>!x.board.locked&&!y.board.locked,'final');
  const size=lost.startsWith('leader')?0:lost==='member'?1:2;
  assert.equal((await act(a)).members?.length||0,size);
  assert.equal((await act(b)).members?.length||0,size===2?2:0);
  for(const r of [left,right,back])if(r?.connection.isOpen)await r.leave();
  if(lost==='member'){
   // 终局清队、席位同步释放。
   await wait(async()=>(await item(a,B)).presence==='LOBBY','resume window');
   await pair();
  }
  if(lost==='leaderOffline'){
   await act(a,'create');await pair();
  }
  console.log('PASS 终局队伍',lost);
 }
 x.plan=null;x.cmd('start','solo','normal');await wait(()=>x.plan,'bot solo');
 assert(x.plan.players.some(p=>p.isBot));
 const ai=await join(x,a);
 await wait(()=>ai.state.matchState==='playing','bot solo start');
 const aiKey=ai.reconnectionToken;ai.connection.close();await sleep(180);
 const restored=await new Client(url).reconnect(aiKey);clients.push(restored);restored.onMessage('*',()=>{});
 await wait(()=>restored.state.players?.has(x.plan.sid)&&restored.state.matchState!=='ended','bot solo rejoin');
 console.log('PASS 人机 SOLO 保留重连接管');
 z.cmd('start','armor','normal');await wait(()=>z.plan,'armor');
 assert.equal(z.plan.players.length,10);
 const tank=await join(z,c);let frame=false;tank.onMessage('frame',()=>frame=true);
 await wait(()=>frame,'vehicle');
 console.log('PASS 纯载具超时补位开战');
}finally{
 for(const r of clients)if(r.connection?.isOpen)r.leave();
 child.kill();
 if(db){await db.db(env.MONGODB_DB).dropDatabase();await db.close()}
}
