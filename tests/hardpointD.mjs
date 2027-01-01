// 实际 Colyseus + 内存库。正式入口，仅子进程缩时，保留正式 5v5 与 SDK 重连。
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {Client} from '../server/node_modules/colyseus.js/build/esm/index.mjs';
import {PROTOCOL} from '../js/shared/version.js';
import {readPoint} from '../js/shared/hardpoint.js';
import {GAME_MODES} from '../js/config/modes.js';
import {queues} from '../js/config/queues.js';
assert(GAME_MODES.hardpoint.enabled&&queues.hardpoint.requiredPlayers===10);
const child=spawn(process.execPath,['--input-type=module','-e',`
 import {GAME_MODES} from './js/config/modes.js';
 import {recoveryPolicy} from './js/shared/recovery.js';recoveryPolicy.hold.hardpoint=8;
 import {HARDPOINT} from './js/config/hardpoint.js';
 import {GAMEPLAY_CONFIG} from './js/config/gameplay.js';
 Object.assign(HARDPOINT,{timeLimitSec:6,rotationSec:3,previewSec:2});
 HARDPOINT.overtime.limitSec=4;
 GAMEPLAY_CONFIG.match.countdownSec=.3;
 Object.assign(GAME_MODES.hardpoint,{timeLimitSec:6});
 const {queues}=await import('./js/config/queues.js');
 Object.assign(queues.hardpoint,{successCountdownSec:.5,botWaitSec:.4});
 await import('./server/index.js');
`],{cwd:new URL('../',import.meta.url),env:{...process.env,PORT:'0',BIND_HOST:'127.0.0.1',DB_PROVIDER:'memory',MONGODB_URI:'',MA_ROOM_FIXTURE:''},stdio:['ignore','pipe','inherit']});
let url;
child.stdout.on('data',b=>url=String(b).match(/ws:\/\/127.0.0.1:\d+/)?.[0]||url);
async function wait(check,label){
 for(let i=0;i<450;i++){if(await check())return;await sleep(30)}
 throw Error('超时 '+label);
}
const rooms=[],protocol=PROTOCOL,mode='hardpoint';
const client=()=>new Client(url);
function track(r){
 rooms.push(r);r.results=[];
 r.onMessage('*',(k,v)=>{if(k==='hot_credit')r.credit=v;if(k==='match_ended')r.results.push(v)});
 return r;
}
async function api(path,token,body){
 const res=await fetch(url.replace('ws:','http:')+'/api/'+path,{
  method:body?'POST':'GET',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(token||'')},
  body:body?JSON.stringify(body):undefined});
 assert.equal(res.status,200,path);return res.json();
}
async function dispatch(accountToken){
 const r=track(await client().create('dispatch',{protocol,accountToken}));
 r.onMessage('dispatch',d=>Object.assign(r.inbox,d));
 r.inbox={};
 r.go=(bot,map='random')=>r.send('command',{action:'start',mode,map,bot});
 return r;
}
const opts={protocol,isPrivate:true,modeId:mode,mapId:'port_s',teamSize:2,password:'hp'};
const create=async extra=>track(await client().create('match',{...opts,...extra}));
const join=async (r,extra)=>track(await client().joinById(r.roomId,{protocol,...extra}));
const view=r=>readPoint(r.state);
async function restore(r){
 const key=r.reconnectionToken;
 r.connection.close(4101);await sleep(180);
 const back=track(await client().reconnect(key));
 await wait(()=>view(back),'恢复快照');
 assert.equal(back.roomId,r.roomId);
 return back;
}
try{
 await wait(()=>url,'服务');
 assert.equal((await api('mode-goals')).hardpoint,150);
 await assert.rejects(client().create('dispatch',{protocol:19}));
 for(const extra of [{teamSize:6},{teamSize:0},{teamSize:1.5},{mapId:'twin_towers'}])
  await assert.rejects(create(extra));
 const users=await Promise.all(['甲','乙'].map((nickname,i)=>api('auth/register',null,
  {username:'hotuser'+i,password:'session_test',nickname})));
 const [a,b]=users.map(v=>v.token),[A,B]=users.map(v=>v.account.uid);
 const spoof=await fetch(url.replace('ws:','http:')+'/api/profile/sync',{
   method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+a},
   body:JSON.stringify({revision:0,records:[{mode:'hardpoint',hot:{xp:999}}]})});
 assert.equal(spoof.status,400);
 const friend=async(t,id)=>(await api('friends',t)).players.find(v=>v.uid===id);
 const act=async(t,action,target,version)=>api('friends',t,{action,target,version});
 await act(a,'request',B);
 await act(b,'accept',A,(await friend(b,A)).version);
 await api('presence',b,{phase:'LOBBY',connection:'friend_test'});
 const host=await create({accountToken:a,targetScore:1,route:'forged'});
 await wait(()=>host.state.players?.size===1,'房主');
 assert.equal(host.state.teamSize,2);
 await assert.rejects(join(host,{password:'hp',protocol:19}));
 await assert.rejects(join(host,{visit:'forged'}));
 const v=(await friend(a,B)).version;
 await act(a,'invite',B,v);
 const {ticket}= (await friend(b,A)).invite;
 const {visit}=await api('friends',b,{action:'enter',target:A,version:v,ticket});
 const mate=await join(host,{accountToken:b,visit});
 await wait(()=>host.state.players.size===2,'好友');
 host.send('start_private');
 await wait(()=>view(host)&&view(mate),'开战');
 assert.equal(view(host).next,null);
 const radio=[];
 host.onMessage('radio',m=>radio.push(m));
 host.send('radio','listen');
 host.send('radio',{channel:'team',call:7,phase:'overtime',mode:'tdm'});
 await wait(()=>radio.length,'热点快捷');
 assert.equal(radio[0].text,'提前转移到下一热点！');
 const first=view(host).current;
 const late=await join(host,{password:'hp',team:'red',kills:999});
 await wait(()=>view(late),'私房补位');
 assert.equal(view(late).current,first);
 late.send('sync',{seq:1,angle:0,moveX:0,x:1200,blueScore:888,control:'blue',next:'forged',graceEndMs:1});
 await wait(()=>view(host)?.next&&view(mate)?.next,'预告');
 const preview=view(host).next;
 assert.equal(view(mate).next,preview);
 assert.equal(view(host).control,'neutral');
 assert.deepEqual(view(host).scores,{blue:0,red:0});
 assert.deepEqual(Object.keys(host.state.hardpoint.toJSON()).sort(),
  ['phase','control','period','elapsedMs','endMs','pointEndMs','graceEndMs','current','next'].sort());
 const back=await restore(mate);
 assert.equal(view(back).next,preview);
 assert.equal(back.sessionId,mate.sessionId);
 await wait(()=>[host,back,late].every(r=>view(r)?.period===1),'换点');
 assert.equal(view(host).current,preview);assert.equal(view(late).next,null);
 await wait(()=>view(host)?.phase==='overtime','加时');
 host.send('radio',{channel:'team',call:7,phase:'playing'});
 await wait(()=>radio.length===2,'最终点快捷');
 assert.equal(radio[1].text,'守住最终热点！');
 await assert.rejects(join(host,{password:'hp'}));
 const resumed=await restore(back);
 resumed.send('resume_fields');
 await wait(()=>resumed.credit?.some(r=>r.id===mate.sessionId),'原席位贡献');
 assert.deepEqual(Object.keys(resumed.credit[0]).sort(),['contestMs','controlMs','id','points']);
 assert.equal(view(resumed).current,preview);
 assert.equal(view(resumed).phase,'overtime');assert.equal(view(resumed).next,null);
 await wait(()=>[host,resumed,late].every(r=>r.results.length),'终局');
 assert.deepEqual(host.results,resumed.results);assert.deepEqual(host.results,late.results);
 assert.equal(host.results.length,1);assert.equal(host.results[0].objective.overtimeMs,4000);
 assert.equal(host.results[0].winner,'draw');
 assert(!view(host));assert.equal(host.state.hardpoint.phase,'ended');
 await wait(async()=> (await api('auth/me',a)).profile.matchHistory?.some(r=>r.id===host.results[0].matchId),'私房回执');
 const privateProfile=(await api('auth/me',a)).profile;
 const entry=privateProfile.matchHistory.find(r=>r.id===host.results[0].matchId);
 assert.equal(entry.queueType,'custom');assert.equal(entry.hot.xp,0);assert(!privateProfile.totalMatches);
 await Promise.all([host,resumed,late].map(r=>r.leave()));
 console.log('PASS 邀请、协议、预告、补位、加时及两次真实重连、唯一终局、私房无收益');
 const botHost=await create({teamSize:1});
 await wait(()=>botHost.state.players?.size===1,'Bot 房');
 botHost.send('add_bot',{team:'red'});botHost.send('start_private');
 await wait(()=>view(botHost),'Bot 开战');
 const replacement=await join(botHost,{password:'hp',kills:999});
 await wait(()=>view(replacement),'替换');
 assert.equal(replacement.state.players.size,2);
 const p=replacement.state.players.get(replacement.sessionId);
 assert(!p.isBot&&p.team==='red'&&!p.kills&&!p.deaths&&!p.assists);
 await replacement.leave();await botHost.leave();
 console.log('PASS 私房满编替换 Bot，不继承个人数据');
 await Promise.all([a,b].map(t=>api('presence',t,{phase:'LOBBY',connection:'friend_test'})));
 const x=await dispatch(a),y=await dispatch(b);
 const party=async(t,action,data)=> (await api('party',t,action?{action,...data}:undefined)).party;
 const group=await party(a,'create');
 await party(a,'invite',{version:group.version,target:B});
 await party(b,'join',{version:(await party(b)).invite.id});
 const team=await create({accountToken:a});
 await wait(()=>y.inbox.visit,'队员跟随');
 const follower=await join(team,{accountToken:b,visit:y.inbox.visit.visit});
 await wait(()=>team.state.players?.size===2,'集合');
 assert.equal(team.state.players.get(follower.sessionId).team,team.state.players.get(team.sessionId).team);
 await team.leave();await wait(()=>!follower.connection.isOpen,'队长离房');
 y.go();await wait(()=>y.inbox.notice?.includes('队长'),'队长权限');
 x.go(null,'port_s');await wait(()=>x.inbox.notice?.includes('地图'),'正式锁图');
 const others=await Promise.all(Array.from({length:8},()=>dispatch()));
 x.go();others.forEach(r=>r.go());
 const all=[x,y,...others];
 await wait(()=>all.every(r=>r.inbox.match),'真人匹配');
 const plan=x.inbox.match;
 assert(all.every(r=>r.inbox.match.room===plan.room));assert.equal(plan.players.length,10);
 assert.equal(plan.players.filter(p=>p.team==='blue').length,5);
 assert(!plan.players.some(p=>p.isBot));
 const enter=async(r,accountToken)=>join({roomId:r.inbox.match.room},{accountToken,seatKey:r.inbox.match.key});
 const one=await enter(x,a);
 await wait(()=>view(one),'正式开战');
 assert(!one.state.players.get(y.inbox.match.sid).alive);
 await assert.rejects(join(one,{seatKey:'invalid'}));
 await assert.rejects(enter(y,null));
 const peers=await Promise.all(others.map(r=>enter(r)));
 await wait(()=>peers.every(r=>view(r)?.current===view(one)?.current),'八端点位');
 const expired=peers[0].reconnectionToken,disconnected=Date.now();
 peers[0].connection.close(4101);
 const two=await enter(y,b);
 await wait(()=>view(two)&&two.state.players.get(y.inbox.match.sid)?.alive,'延迟到达');
 assert.equal(two.state.players.get(y.inbox.match.sid).team,one.state.players.get(plan.sid).team);
 const restored=await restore(two);assert.equal(restored.sessionId,y.inbox.match.sid);
 restored.connection.close(4101);await sleep(150);await assert.rejects(enter(y,b));
 await sleep(Math.max(0,disconnected+8300-Date.now()));
 assert.equal(view(one)?.phase,'overtime');
 await assert.rejects(client().reconnect(expired));
 await assert.rejects(enter(others[0]));
 await wait(()=>one.results.length,'正式终局');
 await Promise.all(peers.slice(1).map(r=>r.leave()));
 await one.leave();await wait(()=>!x.inbox.locked,'回厅');
 await wait(async()=> (await api('auth/me',b)).profile.matchHistory?.[0]?.id===one.results[0].matchId,'离线记录');
 const record=(await api('auth/me',b)).profile.matchHistory[0];
 assert.equal(record.result,'disconnect');assert.equal(record.hot.xp,0);assert.equal(record.creditsGained,0);assert.equal(record.xpGained,0);
 console.log('PASS 真人 5v5、组队、权限、延迟入场、恢复、席位重放拒绝、离线零奖励');
 x.inbox.match=null;x.go('normal');
 await wait(()=>x.inbox.match?.bot,'正式人机');
 const aiSid=x.inbox.match.sid,ai=await enter(x,a);
 await wait(()=>view(ai),'人机开战');
 assert.equal(ai.state.players.size,10);
 assert.equal(view(ai).scores.blue,0);
 ai.send('sync',{seq:1,moveX:0,aimAngle:0,hot:{points:999999,xp:9999}});
 ai.send('set_loadout',{});
 ai.send('resume_fields');
 assert.equal([...ai.state.players.values()].filter(p=>p.isBot).length,9);
 await wait(()=>ai.results.length,'人机终局');
 await wait(async()=> (await api('auth/me',a)).profile.matchHistory?.[0]?.queueType==='bot','人机结算');
 const receipt=(await api('matches/'+ai.results[0].matchId,a)).entry;
 const mine=ai.results[0].contributions.find(r=>r.id===aiSid);
 assert.equal(receipt.hot.points,mine.points);assert.equal(receipt.hot.xp,mine.xp);
 assert(mine.points<999999&&mine.xp<=40);assert.equal(receipt.hot.elapsedMs,ai.results[0].objective.elapsedMs);
 await ai.leave();
 console.log('PASS 正式人机 1+9、战绩类别与回厅');
}finally{
 for(const r of rooms)if(r.connection?.isOpen)r.leave();
 child.kill();
}
