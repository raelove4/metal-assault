import assert from 'node:assert/strict';
import test from 'node:test';
import {MAPS_DB,getMapData} from '../js/config/maps.js';
import {GAME_MODES,getMapPool,resolveMapFromPool} from '../js/config/modes.js';
import {hardpointMaps} from '../js/config/objectiveZones.js';
import {readMapJSON} from '../js/ui/weaponPointEditor.js';
import {validateObjectives} from '../js/shared/hardpoint.js';
import {renameZone,removeZone,preview,accessWarnings} from '../js/ui/objectiveEditor.js';
const fresh=()=>structuredClone(MAPS_DB.port_s);

test('仅三图注册，正式入口可选，临时配置校验失败即排除',()=>{
 const mode=GAME_MODES.hardpoint;
 assert.deepEqual(hardpointMaps,['port_s','maginot_s','memory_forest']);
 assert.deepEqual(getMapPool(mode),hardpointMaps);
 assert.equal(resolveMapFromPool('hardpoint','port_s'),'port_s');
 assert.throws(()=>resolveMapFromPool('hardpoint','twin_towers'));
 const testMode={...mode,enabled:true};
 assert.deepEqual(getMapPool(testMode),hardpointMaps);
 const m=MAPS_DB.port_s;
 try{MAPS_DB.port_s={...m,hardpointRoutes:[]};assert.deepEqual(getMapPool(testMode),hardpointMaps.slice(1))}
 finally{MAPS_DB.port_s=m}
});
for(const id of hardpointMaps)test(id+' · 预览五轮、两侧镜像、旧格式与完整 JSON 往返',()=>{
 const m=getMapData(id),res=validateObjectives(m);
 assert.equal(res.zones.size,4);assert.equal(res.routes.length,4);
 assert.deepEqual([...res.warnings,...accessWarnings(m,res)],[]);
 assert.deepEqual(res.routes.map(r=>preview(m,r).map(s=>s.id).join('')),
   ['ABCDA','ADCBA',...(id==='memory_forest'?['ABDCA','ADBCA']:['CBADC','CDABC'])]);
 for(const r of res.routes){
   const path=preview(m,r);assert.equal(path[0].pos.x,m.width/2);
   assert.equal(path.at(-1).pos.x,m.width/2);
 }
 for(const str of [JSON.stringify(m),id+': '+JSON.stringify(m)])
   assert.deepEqual(readMapJSON(str),JSON.parse(JSON.stringify(m)));
});
test('旧地图保留原字段，禁用点、缺失路线与非法引用拒绝导入',()=>{
 for(const m of Object.values(MAPS_DB))if(!hardpointMaps.includes(m.id)){
   assert(!Object.hasOwn(m,'objectiveZones'));assert.equal(validateObjectives(m),null);
 }
 for(const fn of [m=>m.objectiveZones=null,m=>m.hardpointRoutes={},m=>m.objectiveZones[1].enabled=false,
   m=>m.hardpointRoutes[0].sequence[1]='bad',m=>m.spawns.red=[],m=>m.objectiveZones[2].parts[0].w=-2]){
   const m=fresh();fn(m);assert.throws(()=>readMapJSON(JSON.stringify(m)));
 }
});
test('改名联动、冲突不写入、删除清引用与循环衔接',()=>{
 const m=fresh(),z=m.objectiveZones[0],before=JSON.stringify(m);
 assert.throws(()=>renameZone(m,z,'B'));assert.equal(JSON.stringify(m),before);
 renameZone(m,z,'center');assert(m.hardpointRoutes.every(r=>r.sequence.includes('center')));
 validateObjectives(m);
 removeZone(m,z);assert(m.hardpointRoutes.every(r=>!r.sequence.includes('center')));
 assert.throws(()=>validateObjectives(m),/首点/);
});
test('实体封闭区发出可达性提示',()=>{
 const m=fresh();
 m.platforms.push({type:'solid',x:500,y:0,w:50,h:590});
 assert(accessWarnings(m,validateObjectives(m)).some(t=>t.includes('蓝方')));
});
