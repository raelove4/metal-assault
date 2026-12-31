// 仅在隔离子进程临时启用，复用现有比分及终局结构，不增加客户端入口或测试消息。
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
import {Client} from '../server/node_modules/colyseus.js/build/esm/index.mjs';
import {PROTOCOL} from '../js/shared/version.js';
const server=spawn(process.execPath,['--input-type=module','-e',`
 import {GAME_MODES} from './js/config/modes.js';
 import {HARDPOINT} from './js/config/hardpoint.js';
 import {MAPS_DB} from './js/config/maps.js';
 import {GAMEPLAY_CONFIG} from './js/config/gameplay.js';
 const m=MAPS_DB.port_s;
 m.hardpointRoutes=m.hardpointRoutes.slice(0,1);
 m.spawns={blue:[{x:1090,y:544}],red:[{x:2170,y:544}]};
 HARDPOINT.targetScore=2;
 Object.assign(GAME_MODES.hardpoint,{enabled:true,targetScore:2});
 GAMEPLAY_CONFIG.match.countdownSec=.2;
 await import('./server/index.js');
`],{cwd:new URL('../',import.meta.url),env:{...process.env,PORT:'0',BIND_HOST:'127.0.0.1',DB_PROVIDER:'memory',MONGODB_URI:'',MA_ROOM_FIXTURE:'1'},stdio:['ignore','pipe','inherit']});
let url;
server.stdout.on('data',buf=>url=String(buf).match(/ws:\/\/127.0.0.1:\d+/)?.[0]||url);
async function until(check){
 for(let i=0;i<300;i++){if(check())return;await wait(30)}
 throw Error('等待热点测试房间超时');
}
const rooms=[],results=[[],[]],scores=[[],[]];
try{
 await until(()=>url);
 const options={modeId:'hardpoint',mapId:'port_s',isPrivate:true,protocol:PROTOCOL};
 for(let i=0;i<2;i++){
  const client=new Client(url);
  const r=i?await client.joinById(rooms[0].roomId,options):await client.create('match',options);
  rooms.push(r);
  r.onMessage('*',(event,data)=>{if(event==='match_ended')results[i].push(data)});
  r.onStateChange(s=>scores[i].push(s.blueScore));
 }
 await until(()=>rooms.every(r=>r.state.players?.size===2));
 rooms[0].send('start_private');
 await until(()=>rooms.every(r=>r.state.matchState==='playing'));
 for(const r of rooms)r.send('sync',{seq:1,moveX:0,aimAngle:0,blueScore:999,redScore:999,control:'red',route:'invalid'});
 await until(()=>results.every(a=>a.length)&&rooms.every(r=>r.state.matchState==='ended'));
 await wait(120);
 assert.deepEqual(results[0],results[1]);assert.equal(results[0].length,1);
 const row=results[0][0].contributions.find(r=>r.id===rooms[0].sessionId);
 assert.equal(row.controlMs,2000);assert.equal(row.points,14);assert.equal(row.captures,1);
 assert.equal(results[0][0].winner,'blue');
 assert.deepEqual(results[0][0].teamScore,{blue:2,red:0});
 for(const [i,r] of rooms.entries()){
   assert(scores[i].includes(1));assert.equal(r.state.blueScore,2);assert.equal(r.state.redScore,0);
   assert(!('route' in r.state));assert(!('route' in results[i][0]));
 }
 console.log('PASS 隔离热点私房，双端 0→1→2，输入附带分数与路线无效，唯一终局一致');
}finally{
 for(const r of rooms)if(r.connection?.isOpen)r.leave();
 server.kill();
}
