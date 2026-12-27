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
 async function wait(check){for(let i=0;i<140;i++){if(check())return;await sleep(25)}throw Error('超时')}
 await wait(()=>url);
 for(let i=0;i<2;i++){
  const r=await new Client(url).joinOrCreate('combined',{arena:'runway',kit:{launcher:{type:'seeker',mod:'pack'}},skins:{tank:'tundra'},protocol:PROTOCOL,name:'试车'+i});
  rooms.push(r);r.onMessage('frame',s=>frames[i]=s);
 }
 assert.equal(rooms[0].roomId,rooms[1].roomId);
 const id=rooms[0].sessionId;
 await wait(()=>frames[1]?.people[id]);
 assert.equal(frames[1].people[id].ammo.seeker,4);
 assert.equal(frames[1].people[id].launcher.mod,'pack');
 assert.notEqual(frames[1].people[id].team,frames[1].people[rooms[1].sessionId].team);
 rooms[0].send('drive',{use:true,d:true,x:700,y:670});
 await wait(()=>frames[1].people[id].car>=0&&frames[1].people[id].x>187);
 assert.equal(frames[1].cars[frames[1].people[id].car].crew[0],id);
 assert.equal(frames[1].cars[frames[1].people[id].car].skin,'tundra');
 assert.equal(frames[1].people[id].skins,undefined);
 rooms[0].send('drive',{brake:true,d:true,x:700,y:670});
 await wait(()=>frames[1].cars[frames[1].people[id].car].brake&&frames[1].cars[frames[1].people[id].car].vx===0);
 rooms[0].send('drive',{fire:true,x:700,y:677});
 await wait(()=>frames[1].events.some(e=>e.kind==='fire'&&e.id===id&&e.model==='tank'&&Number.isFinite(e.a)));
 console.log('PASS 双客户端登乘、移动、涂装与炮口事件同步');
}finally{for(const r of rooms)r.leave();child.kill()}
