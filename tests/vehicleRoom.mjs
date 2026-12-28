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
 for(let i=0;i<2;i++){
  const r=await new Client(url).joinOrCreate('combined',{arena:'runway',kit:{launcher:{type:'seeker',mod:'pack'}},mods:{tank:'12121',medic:'zzzzz'},skins:{tank:'tundra'},vehicleSync:1,protocol:PROTOCOL,name:'试车'+i});
  rooms.push(r);r.onMessage('lobby',()=>{});r.onMessage('frame',s=>frames[i]=decode(s,frames[i]));
 }
 assert.equal(rooms[0].roomId,rooms[1].roomId);
 const id=rooms[0].sessionId;
 await wait(()=>frames[1]?.people[id]);
 assert.equal(frames[1].people[id].ammo.seeker,0);
 assert.equal(frames[1].people[id].launcher.mod,'stock');
 assert.notEqual(frames[1].people[id].team,frames[1].people[rooms[1].sessionId].team);
 assert.ok(frames[1].time<0);
 rooms[0].send('preset',2);
 await wait(()=>frames[1].people[id].preset===2&&frames[1].time>=0);
 rooms[0].send('drive',{seq:1,use:true,seated:-1,vehicle:0,d:true,x:700,y:670});
 await wait(()=>frames[1].people[id].car>=0&&frames[1].people[id].x>187);
 assert.equal(frames[1].cars[frames[1].people[id].car].crew[0],id);
 assert.equal(frames[1].cars[frames[1].people[id].car].skin,'tundra');
 assert.equal(frames[1].people[id].skins,undefined);
 assert.equal(frames[1].cars[0].fit,'12121');assert.equal(frames[1].people[id].modsByCar,undefined);
 rooms[0].send('drive',{seq:2,brake:true,d:true,x:700,y:670});
 await wait(()=>frames[1].cars[frames[1].people[id].car].brake&&frames[1].cars[frames[1].people[id].car].vx===0);
 rooms[0].send('drive',{seq:3,fire:true,x:700,y:677});
 await wait(()=>frames[1].events.some(e=>e.kind==='fire'&&e.id===id&&e.model==='tank'&&Number.isFinite(e.a)));
 const token=rooms[0].reconnectionToken;
 rooms[0].connection.close(4101);
 await wait(()=>frames[1]?.people[id]?.offline);
 const back=await new Client(url).reconnect(token);
 rooms[0]=back;frames[0]=null;
 back.onMessage('frame',data=>frames[0]=decode(data,frames[0]));
 back.send('sync');await wait(()=>frames[0]?.people[id]&&!frames[0].people[id].offline);
 assert.equal(back.sessionId,id);assert.equal(frames[0].people[id].car,0);
 assert.equal(frames[0].cars[0].skin,'tundra');
 assert.equal(frames[0].cars[0].fit,'12121');
 console.log('PASS 断线恢复驾驶与校验游客配装');
 const opts={arena:'bridge',password:'abc',vehicleSync:1,protocol:PROTOCOL,fillBots:false};
 const host=await new Client(url).create('combined_private',opts);
 rooms.push(host);
 let lobby;
 host.onMessage('lobby',s=>lobby=s);host.onMessage('frame',s=>frames[2]=decode(s,frames[2]));
 await assert.rejects(new Client(url).joinById(host.roomId,{...opts,password:'wrong'}));
 const guest=await new Client(url).joinById(host.roomId,opts);
 rooms.push(guest);guest.onMessage('lobby',()=>{});guest.onMessage('frame',s=>frames[3]=decode(s,frames[3]));
 await wait(()=>lobby?.players.length===2);
 assert.equal(lobby.custom,true);assert.equal(lobby.host,host.sessionId);
 host.send('start');await wait(()=>frames[3]);
 assert.equal(Object.keys(frames[3].people).length,2);assert.equal(frames[3].custom,true);
 console.log('PASS 私人房密码与双人无 Bot 开局');
 console.log('PASS 双客户端登乘、移动、涂装与炮口事件同步');
}finally{for(const r of rooms)r.leave();child.kill()}
