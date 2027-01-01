import {abandon} from './seatClient.mjs';
import {offerFor} from '../js/shared/offers.js';
import {packAvatar} from '../js/shared/roomLook.js';
import {normalizeLook,allowedLook} from '../js/render/assets/wardrobe.js';
import {decode} from '../js/vehicles/snapshot.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import {Client} from '../server/node_modules/colyseus.js/build/esm/index.mjs';
import {PROTOCOL} from '../js/shared/version.js';
function seed(uid,data){
 return new Promise(resolve=>{child.once('message',resolve);child.send({uid,data})});
}
const child=spawn(process.execPath,[fileURLToPath(new URL('./fixtures/seedServer.mjs',import.meta.url))],
 {env:{...process.env,MA_ROOM_FIXTURE:'1',PORT:'0',BIND_HOST:'127.0.0.1',DB_PROVIDER:'memory',MONGODB_URI:''},stdio:['ignore','pipe','inherit','ipc']});
const rooms=[],frames=[];
try{
 let url;
 child.stdout.on('data',data=>{url=String(data).match(/ws:\/\/127\.0\.0\.1:\d+/)?.[0]||url});
 async function wait(check){for(let i=0;i<440;i++){if(check())return;await sleep(25)}throw Error('超时')}
 await wait(()=>url);
  const base=url.replace('ws:', 'http:');
  async function request(path, body, token, status = 200) {
    const headers = {'Content-Type':'application/json'};
    if (token) headers.Authorization = 'Bearer ' + token;
    const res = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers, body:JSON.stringify(body), signal:AbortSignal.timeout(5000)
    });
    const data = await res.json();
    assert.equal(res.status,status,path);
    assert.equal(data.ok,status===200,path);
    return data;
  }
  const account = {username:'local_test',password:'local_test_only',nickname:'本机测试'};
  const {token, account:{uid}} = await request('/api/auth/register',account);
  const records=[
    {id:'gun1',mode:'tdm',queueType:'match',result:'win',kills:2,assists:0,deaths:0,xpGained:170,creditsGained:160,gunStats:{m4a1:{kills:2,headshots:0}}},
    {id:'gun2',mode:'tdm',queueType:'bot',result:'loss',kills:1,assists:0,deaths:1,xpGained:100,creditsGained:70,gunStats:{m4a1:{kills:1,headshots:1}}}
  ];
 records.push({...records[0],id:'gun3'},{...records[1],id:'gun4'});
 function bots(list){
  return list.map(r=>({...r,id:'bot_seed'+r.id,queueType:'bot',mapId:'port_s',seconds:60,
    headshots:r.gunStats.m4a1.headshots,humanKills:0,botKills:r.kills,scoreBlue:1,scoreRed:0}));
 }
 const initial=await seed(uid,{revision:0,records:bots(records),equipGunSkin:{id:'m4a1',key:'m4a1_anime'}});
 for(const vehicle of [false,true]){
  const outfit=normalizeLook({preset:vehicle?'polar':'tide',mask:'filter',mark:'paint',hat:'helmet'});
  const opts={protocol:PROTOCOL,isPrivate:true,modeId:'tdm',mapId:'port_s',arena:'bridge',vehicleSync:1,fillBots:false};
  const host=await new Client(url).create(vehicle?'combined_private':'match',{...opts,appearance:outfit,look:outfit,uid,accountToken:token,name:'甲'});
  rooms.push(host);
  host.onMessage('*',()=>{});
  const guest=await new Client(url).joinById(host.roomId,{...opts,name:'乙'});
  rooms.push(guest);
  guest.onMessage('*',()=>{});
  if(vehicle){
   guest.onMessage('frame',s=>frames[0]=decode(s,frames[0]));
   host.send('start');
   await wait(()=>frames[0]?.people[host.sessionId]);
   assert.deepEqual(frames[0].people[host.sessionId].appearance,allowedLook(outfit,{}));
   assert.equal(frames[0].people[host.sessionId].gunSkins.m4a1,'m4a1_anime');
  }else{
   const remote=()=>guest.state?.players?.get(host.sessionId);
   await wait(()=>remote());
   assert.deepEqual(JSON.parse(remote().appearance),allowedLook(outfit,{}));
   host.send('start_private');await wait(()=>host.state.matchState==='playing');
   host.send('set_loadout',{primaryId:'m4a1'});
   await wait(()=>remote()?.gunSkin==='m4a1_anime');
   host.send('switch_weapon',{slot:2});
   await wait(()=>remote()?.gunSkin==='stock');
  }
  await abandon(host);if(vehicle)await abandon(guest);else await guest.leave();
  console.log('PASS',vehicle?'载具房间枪械涂装':'步战房间枪械涂装与切枪');
 }
 // 使用隔离内存服务的正式购买接口，测试两个房间的付费装扮与未授权回退。
 const outfit=normalizeLook({preset:'shade',hat:'scoutcap'});
 await request('/api/account/appearance',{uid,appearance:outfit},token,400);
 const earned=Array.from({length:23},(_,i)=>({...records[0],id:'collection_'+i,kills:12,
   gunStats:{m4a1:{kills:12,headshots:0}},xpGained:420,creditsGained:360}));
 let {profile}=await seed(uid,{revision:(await request('/api/auth/me',undefined,token)).profile.revision,legacyTracer:true,records:bots(earned)});
 for(const sku of ['outfit:shade','part:hat:scoutcap','weaponSkin:m4a1:depot','visors:phantom','vehicleSkin:scarlet']){
  const clock=await request('/api/world-time');
  const {price,key}=offerFor(sku,profile,clock);
  const order={sku,requestId:'buy_look_'+profile.revision,expectedPrice:price,offerKey:key,revision:profile.revision};
  profile=(await request('/api/purchases',order,token)).profile;
 }
 await request('/api/account/appearance',{uid,appearance:outfit},token);
 await request('/api/profile/sync',{revision:profile.revision,equipGunSkin:{id:'m4a1',key:'depot'},equippedVisor:'phantom',equippedTracer:'aurora'},token);
 for(const vehicle of [false,true]){
  const opts={protocol:PROTOCOL,isPrivate:true,modeId:'tdm',mapId:'port_s',arena:'bridge',vehicleSync:1,fillBots:false,
    look:outfit,appearance:outfit,avatarId:packAvatar('vanguard',outfit,'phantom'),skins:{tank:'scarlet'}};
  const host=await new Client(url).create(vehicle?'combined_private':'match',{...opts,uid,accountToken:token,name:'甲'});
  rooms.push(host);host.onMessage('*',()=>{});
  const guest=await new Client(url).joinById(host.roomId,{...opts,name:'乙'});
  rooms.push(guest);guest.onMessage('*',()=>{});
  if(vehicle){
   let frame;
   guest.onMessage('frame',s=>frame=decode(s,frame));host.send('start');
   await wait(()=>frame?.people[host.sessionId]&&frame?.people[guest.sessionId]);
   const remote=frame.people[host.sessionId];
   assert.deepEqual(remote.appearance,outfit);
   assert.equal(remote.gunSkins.m4a1,'depot');
   assert.equal(remote.visor,'phantom');assert.equal(remote.tracer,'aurora');
   assert.deepEqual(frame.people[guest.sessionId].appearance,allowedLook(outfit,{}));
  }else{
   const remote=()=>guest.state?.players?.get(host.sessionId);
   await wait(()=>remote()&&guest.state.players.get(guest.sessionId));
   assert.deepEqual(JSON.parse(remote().appearance),{...outfit,visor:'phantom',tracer:'aurora'});
   assert.deepEqual(JSON.parse(guest.state.players.get(guest.sessionId).appearance),allowedLook(outfit,{}));
   host.send('start_private');await wait(()=>host.state.matchState==='playing');
   host.send('set_loadout',{primaryId:'m4a1'});await wait(()=>remote()?.gunSkin==='depot');
  }
  await abandon(host);if(vehicle)await abandon(guest);else await guest.leave();
  console.log('PASS 商店混搭、枪皮、曳光、镜片及游客未授权过滤',vehicle?'载具':'步战');
 }
}finally{
 for(const r of rooms)if(r.connection?.isOpen)r.leave();
 child.kill();
}
