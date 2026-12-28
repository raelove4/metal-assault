import {normalizeLook} from '../js/render/assets/wardrobe.js';
import {decode} from '../js/vehicles/snapshot.js';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import {Client} from '../server/node_modules/colyseus.js/build/esm/index.mjs';
import {PROTOCOL} from '../js/shared/version.js';
const child=spawn(process.execPath,[fileURLToPath(new URL('../server/index.js',import.meta.url))],
 {env:{...process.env,PORT:'0',BIND_HOST:'127.0.0.1',DB_PROVIDER:'memory',MONGODB_URI:''},stdio:['ignore','pipe','inherit']});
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
 await request('/api/profile/sync',{revision:0,records,equipGunSkin:{id:'m4a1',key:'m4a1_anime'}},token);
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
   assert.deepEqual(frames[0].people[host.sessionId].appearance,outfit);
   assert.equal(frames[0].people[host.sessionId].gunSkins.m4a1,'m4a1_anime');
  }else{
   const remote=()=>guest.state?.players?.get(host.sessionId);
   await wait(()=>remote());
   assert.deepEqual(JSON.parse(remote().appearance),outfit);
   host.send('sync',{activeWeaponId:'m4a1'});
   await wait(()=>remote()?.gunSkin==='m4a1_anime');
   host.send('sync',{activeWeaponId:'deagle'});
   await wait(()=>remote()?.gunSkin==='stock');
  }
  console.log('PASS',vehicle?'载具房间枪械涂装':'步战房间枪械涂装与切枪');
 }
}finally{
 for(const r of rooms)r.leave();
 child.kill();
}
