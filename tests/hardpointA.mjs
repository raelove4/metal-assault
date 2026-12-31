import test from 'node:test';
import assert from 'node:assert/strict';
import {HARDPOINT,validateHardpoint} from '../js/config/hardpoint.js';
import {GAME_MODES as modes,matchResult,isMatchMode,scoreType,goalField,modeGoal,getMapPool} from '../js/config/modes.js';
import {queues} from '../js/config/queues.js';
import {MAPS_DB} from '../js/config/maps.js';
import {compileZones,insideZone} from '../js/shared/objectiveZones.js';
import {compileHardpoint,canOccupy,routePoint} from '../js/shared/hardpoint.js';
const rect=(x,floor,w,h=120)=>({x,y:floor-h,w,h});
const zone=(id,...parts)=>({id,name:id,label:id,modes:['hardpoint'],enabled:true,firstAllowed:true,parts});
const route=(id,...sequence)=>({id,name:id,enabled:true,loop:true,sequence});
const fixture=()=>({...MAPS_DB.port_s,objectiveZones:[
  zone('A',rect(1080,590,240)),zone('B',rect(1080,405,240)),zone('C',rect(1080,220,240))],
  hardpointRoutes:[route('r1','A','B','C'),route('r2','C','B','A')]});
const actor=(x=1100,y=590,stance='stand')=>({x:x-13,y:y-({stand:46,crouch:32,prone:18})[stance],
  team:'blue',hp:100,alive:true,stance,isBot:false});
const ctx={now:2000,participant:true,connected:true,spectator:false,playing:true,invincible:false,invulnUntil:0,rollUntil:0};
const a=compileHardpoint(fixture()).zones.get('A');

test('正式入口、目标单位与旧胜负隔离',()=>{
 const m=modes.hardpoint;
 assert(isMatchMode(m)&&queues.hardpoint.requiredPlayers===10);
 assert.equal(queues.hardpoint.teamSize,5);
 assert.deepEqual(queues.hardpoint.modeMapPool,getMapPool(m).map(id=>({id,optional:false})));
 assert(!isMatchMode({...m,enabled:false}));assert.deepEqual(getMapPool({...m,enabled:false}),[]);
 assert.equal(modeGoal(m),'目标 150 分');assert.equal(goalField(m),'targetScore');
 assert.deepEqual([m.teamSize,m.timeLimitSec,m.isRoundBased],[5,300,false]);
 for(const n of [0,50,150])assert.equal(matchResult(m,n,0,0),null);
 assert.deepEqual(['tdm','arms_race','elimination','solo','practice','hardpoint'].map(k=>scoreType(modes[k])),
 ['kills','kills','rounds','rounds','practice','objective']);
});
test('替换参数、部分周期、保护边界',()=>{
 const c={...HARDPOINT,teamSize:3,timeLimitSec:250,targetScore:120};
 assert.equal(compileHardpoint(fixture(),c).steps,5);
 for(const change of [{teamSize:0},{timeLimitSec:NaN},{rotationSec:0},{previewSec:60},{previewSec:-1},
 {targetScore:2.5},{pointIntervalMs:0},{overtime:{limitSec:2,graceMs:2000}},{pickupRpg:1}])
 assert.throws(()=>validateHardpoint({...c,...change}));
});
test('旧图均为空且不能误入热点池',()=>{
 for(const source of Object.values(MAPS_DB)){
   const m=structuredClone(source);delete m.objectiveZones;delete m.hardpointRoutes;
   assert.equal(compileZones(m).size,0);assert.throws(()=>compileHardpoint(m));
 }
});
test('港口同 X 三层与站蹲趴',()=>{
 const {zones}=compileHardpoint(fixture());
 for(const [id,y] of [['A',590],['B',405],['C',220]])for(const stance of ['stand','crouch','prone'])
 for(const z of zones.values())assert.equal(insideZone(z,actor(1100,y,stance)),z.id===id);
});
test('左右边界、跳落、击退、非法坐标',()=>{
 const clear=compileZones({...MAPS_DB.port_s,objectiveZones:[zone('edge',rect(1100,590,200))]}).get('edge');
 for(const [x,y,ok] of [[1100,590,true],[1099.99,590,false],[1299.99,590,true],[1300,590,false],
 [1100,470,true],[1100,469,false],[1100,591,false],[NaN,590,false],[1100,Infinity,false]])
 assert.equal(insideZone(clear,actor(x,y)),ok);
 assert(!insideZone(a,actor(1080,590)));assert(!insideZone(a,actor(1319.99,590)));
 assert(!insideZone(a,{...actor(),stance:'unknown'}));
});
test('炼厂相隔 92px 单向板、下穿及梯子',()=>{
 const z=compileZones({...MAPS_DB.iron_works,objectiveZones:[zone('D',rect(1281,590,198)),zone('U',rect(1281,498,198))]});
 for(const y of [470,490,498,499,520,590]){
   const p={...actor(1380,y),onLadder:true};
   assert.equal(insideZone(z.get('D'),p),y>498);assert.equal(insideZone(z.get('U'),p),y<=498);
 }
});
test('加高范围不能穿过实体楼板，部分实体和复合掩体',()=>{
 const map={...MAPS_DB.port_s,objectiveZones:[zone('T',rect(1000,590,320,260),rect(1030,546,48))]};
 const z=compileZones(map).get('T');
 assert(!insideZone(z,actor(1100,405)));assert(!insideZone(z,actor(1100,450)));
 assert(insideZone(z,actor(1050,546)));assert(!insideZone(z,actor(1050,590)));
 assert(!insideZone(z,actor(1081,590)));
});
test('真人、Bot、保护、观战、离线与重判',()=>{
 assert(canOccupy(a,actor(),ctx));
 assert(canOccupy(a,{...actor(),team:'red',isBot:true},{...ctx,connected:false}));
 for(const delta of [{connected:false},{playing:false},{participant:false},{spectator:true},{invincible:true},
 {invulnUntil:2001},{rollUntil:2001},{now:NaN}])assert(!canOccupy(a,actor(),{...ctx,...delta}));
 for(const delta of [{alive:false},{hp:0},{hp:NaN},{team:'neutral'},{isBot:undefined}])
 assert(!canOccupy(a,{...actor(),...delta},ctx));
 assert(canOccupy(a,actor(),{...ctx,rollUntil:2000,invulnUntil:2000}));
 assert(!canOccupy(a,actor(),{}));
});
test('多路线循环、单路线不循环及原数据隔离',()=>{
 const m=fixture(), {routes}=compileHardpoint(m);
 m.hardpointRoutes[0].sequence[0]='C';
 assert.deepEqual(routes.map(r=>Array.from({length:5},(_,i)=>routePoint(r,i)).join('')),['ABCAB','CBACB']);
 m.hardpointRoutes=[{...route('long','A','B','A','C','A'),loop:false}];
 assert.equal(routePoint(compileHardpoint(m).routes[0],5),undefined);
});
test('配置拒绝错误引用、无效首点、相邻重复、非法地形及不相连区域',()=>{
 for(const modify of [
 m=>m.hardpointRoutes.push(route('r1','A','C')),m=>m.hardpointRoutes=[],m=>m.hardpointRoutes.forEach(r=>r.enabled=false),
 m=>m.hardpointRoutes[0].loop=false,m=>m.hardpointRoutes[0].sequence=['A','B','A'],
 m=>m.hardpointRoutes[0].sequence=['A','A','C'],m=>m.hardpointRoutes[0].sequence=['A','Z'],
 m=>m.objectiveZones[0].id='C',m=>m.objectiveZones[0].enabled=false,m=>m.objectiveZones[0].firstAllowed=false,
 m=>m.objectiveZones[0].modes=['tdm'],m=>m.objectiveZones[0].parts.push(rect(700,590,100)),
 ...[rect(1100,590,0),rect(1100,590,100,0),rect(-1,590,100),rect(1100,560,100),rect(1030,590,48),rect(1100,405,220)]
 .map(b=>m=>m.objectiveZones[0].parts=[b])]){
 const m=fixture();modify(m);assert.throws(()=>compileHardpoint(m));
 }
});
test('部分重叠告警与禁用路线过滤',()=>{
 const m=fixture();m.objectiveZones.push(zone('D',rect(1250,590,220)));m.hardpointRoutes[1].enabled=false;
 const result=compileHardpoint(m);assert.equal(result.warnings.length,1);assert.equal(result.routes.length,1);
});

import {WeaponPoints} from '../server/game/weaponPoints.js';
test('显式添加热点模式也不会自动继承军备 RPG',()=>{
 const map=structuredClone(MAPS_DB.port_s);
 for(const point of map.weaponPickups)point.modes.push('hardpoint');
 assert.equal(new WeaponPoints(map,'hardpoint').points.length,0);
 assert.equal(new WeaponPoints(map,'arms_race').points.length,2);
});
test('拒绝只有脚底中心能进入的狭缝',()=>{
 const map=fixture();
 map.platforms=[...map.platforms,...[1080,1205].map(x=>({type:'solid',x,y:540,w:115,h:50}))];
 assert.throws(()=>compileZones(map),/容身/);
});
