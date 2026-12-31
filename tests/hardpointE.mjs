import assert from 'node:assert/strict';
import test from 'node:test';
import {registerHooks} from 'node:module';
import {GAME_MODES} from '../js/config/modes.js';
import {getMapData} from '../js/config/maps.js';
import {calls,roomCalls} from '../js/shared/radio.js';
import {AUDIO_CONFIG} from '../js/config/audioConfig.js';
import {VISUAL_CONFIG} from '../js/config/visualConfig.js';
registerHooks({resolve(id,c,next){
 if(id.startsWith('https:'))return {shortCircuit:true,url:'data:text/javascript,export default {}'};
 return id==='three'?{shortCircuit:true,url:new URL('../server/node_modules/three/build/three.module.js',import.meta.url).href}:next(id,c);
}});
globalThis.window={location:{hostname:'localhost',search:''}};
const {drawMatch,drawRadar,drawBoard}=await import('../js/render/combatHud.js');
const {drawTacticalMap}=await import('../js/render/tacticalMap.js');
const {drawSpectate}=await import('../js/render/pvpHud.js');
const {drawZones,drawGuidance,objective,guidance}=await import('../js/render/hardpointHud.js');
const {pointFeedback}=await import('../js/core/audio.js');
const mode=GAME_MODES.hardpoint,port=getMapData('port_s');
const make=()=>{
 const player={team:'blue',id:'self',name:'甲',alive:true,x:87,y:544,cx:100,cy:565,w:26,h:46,ap:50,hp:100,respawnTimer:2.2};
 const scores={blue:141,red:138};
 return {player,fighters:[player],isOnline:true,currentModeId:'hardpoint',currentMapId:'port_s',teamScore:scores,
  doors:[],supplies:[],camera:{x:0,y:190},matchTimeLeft:70,matchState:'playing',activePresetIdx:0,pendingPresetIdx:0,
  hardpoint:{current:'A',period:3,next:'B',control:'contested',phase:'playing',scores,remainingMs:70000,pointLeftMs:9999,graceLeftMs:null}};
};
function canvas(){
 let depth=0;
 const labels=[],dashes=[],boxes=[];
 return new Proxy({labels,dashes,boxes,save(){depth++},restore(){assert(depth-->0)},
  check(){assert.equal(depth,0);assert(!/NaN|undefined/.test(labels.map(x=>x.t).join(' ')))},
  fillText(t,x,y){assert(Number.isFinite(x+y));labels.push({t:String(t),x,y})},
  setLineDash(d){dashes.push(d)},rect(...b){assert(b.every(Number.isFinite));boxes.push(b)},
  measureText(){return {width:60}}},{get:(o,k)=>o[k]??(()=>{})});
}
for(const id of mode.mapPool)test(id+' 全点、四状态、分层几何、预告隔离',()=>{
 const map={...getMapData(id),get hardpointRoutes(){throw Error('不得读取路线')}};
 const s=make();s.currentMapId=id;
 for(const z of map.objectiveZones)for(const control of ['blue','red','neutral','contested']){
  Object.assign(s.hardpoint,{current:z.id,next:null,control});
  const o=objective(s,map);assert.equal(o.color,VISUAL_CONFIG.hud.hardpoint.colors[control]);
  assert.equal(o.now.name,z.name);
  const c=canvas();drawZones(c,s,map);drawMatch(c,s,mode,map);
  assert(c.boxes.length);assert(!c.dashes.some(a=>a.length));
  for(const other of map.objectiveZones)if(other!==z)assert(!c.labels.some(l=>l.t.includes(other.name)));
  c.check();
 }
});
test('HUD、Tab、场景、雷达、战术图共用当前及下一点，未暴露敌人不新增标记',()=>{
 const s=make(),o=objective(s,port);
 assert.equal(o.time,'10秒');
 for(const draw of [c=>drawMatch(c,s,mode,port),c=>drawBoard(c,s,mode,port,()=>{}),c=>drawTacticalMap(c,s,port,mode)]){
  const c=canvas();draw(c);c.check();
  const lines=c.labels.map(x=>x.t).join('');
  assert.match(lines,/中央货仓/);assert.match(lines,/西侧装卸台/);
  assert.doesNotMatch(lines,/东侧装卸台|中央高架/);
 }
 for(const draw of [drawRadar,drawZones,drawTacticalMap]){
  const c=canvas();draw(c,s,port);c.check();
  assert(c.dashes.some(d=>d.length>0));
  const hidden={...s.player,id:'enemy',name:'隐蔽敌人',team:'red',x:1100,cx:1113};
  const b=canvas();draw(b,{...s,fighters:[s.player,hidden]},port);
  assert.deepEqual(b.boxes,c.boxes);assert.deepEqual(b.labels,c.labels);
 }
});
test('加时取消预告、离点警报向上取整、同分、死亡观战避让',()=>{
 const s=make();Object.assign(s.hardpoint,{phase:'overtime',remainingMs:31000,graceLeftMs:1});
 const o=objective(s,port);assert(!o.next);assert.equal(o.detail,'红方离点 0.1秒');
 assert.equal(o.accent,VISUAL_CONFIG.hud.hardpoint.colors.alert);
 s.player.alive=false;s.spectateTarget={...s.player,alive:true,cx:450,name:'乙'};
 const c=canvas();drawMatch(c,s,mode,port);drawSpectate(c,s,mode);c.check();
 assert(c.labels.some(x=>x.t.includes('加时 31秒')));
 assert(c.labels.find(x=>x.t.includes('观战')).y>c.labels.find(x=>x.t.includes('离点')).y+30);
 s.hardpoint.graceLeftMs=null;s.teamScore.red=141;
 assert.match(objective(s,port).detail,/同分/);
});
test('屏外双标错位、上下方向、距离取观战队友，不取敌人',()=>{
 const s=make(),o=objective(s,port),cam=s.camera;
 const a=guidance(s,o.next,cam);assert.match(a.label,/→↑/);
 assert.equal(guidance(s,o.now,{x:800,y:190}),undefined);
 s.player.alive=false;s.spectateTarget={...s.player,alive:true,cx:700,y:54};
 assert.match(guidance(s,o.now,cam).label,/→↓/);
 s.spectateTarget.team='red';assert.equal(guidance(s,o.next,cam).label,a.label);
 const c=canvas();drawGuidance(c,s,port,cam);c.check();
 assert.equal(c.labels.length,2);assert(Math.abs(c.labels[0].y-c.labels[1].y)>=30);
});
test('其他模式、无快照、失效点、倒计时和终局无残影',()=>{
 const s=make();
 for(const change of [{currentModeId:'tdm'},{hardpoint:null},{matchState:'ended'},{matchState:'countdown'},
  {hardpoint:{...s.hardpoint,current:'invalid'}}])assert(!objective({...s,...change},port));
});
test('限频、重复、预告、轮转、加时、容错、恢复静默',()=>{
 const events=[],cue=pointFeedback(k=>events.push(k));
 let p={...make().hardpoint,next:null};const push=(elapsedMs,v,reset)=>cue(p={...p,...v,elapsedMs},reset);
 push(0);push(1000,{control:'blue'});push(1050,{control:'neutral'});push(1060);
 push(2000,{next:'C'});push(3000,{period:4,next:null});push(3040,{phase:'overtime'});
 push(3500,{graceLeftMs:2000});push(3550,{graceLeftMs:1950});
 push(4700,{graceLeftMs:null,control:'blue'},true);push(4800);
 assert.deepEqual(events,['pointControl','pointPreview','pointRotate','pointOvertime','pointAlert']);
 for(const k of events)assert(AUDIO_CONFIG.sounds[k].every(a=>a.duration>0&&a.gain>0));
});
test('公共编号与热点 1 至 8，最终点变体仅覆盖第八项',()=>{
 assert.equal(roomCalls('tdm','overtime'),calls);assert.equal(calls[7],'发现敌方载具！');
 const a=roomCalls('hardpoint','playing'),b=roomCalls('hardpoint','overtime');
 assert.equal(a.length,8);assert.deepEqual(a.slice(0,7),b.slice(0,7));
 assert.deepEqual(a.slice(3,7),calls.slice(3,7));assert.match(a[7],/提前转移/);assert.match(b[7],/最终/);
});
