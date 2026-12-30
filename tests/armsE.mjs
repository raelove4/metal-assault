import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {GAME_MODES,getMapPool,isMatchMode} from '../js/config/modes.js';
import {queues,vehicles} from '../js/config/queues.js';
import {getMapData} from '../js/config/maps.js';
import {armsInfo} from '../js/render/armsInfo.js';
registerHooks({resolve(id,c,next){
 if(id.startsWith('https:'))return {shortCircuit:true,url:'data:text/javascript,export default {}'};
 return id==='three'?{shortCircuit:true,url:new URL('../server/node_modules/three/build/three.module.js',import.meta.url).href}:next(id,c);
}});
globalThis.window={location:{hostname:'localhost',search:''}};
const {drawMatch,drawBoard,drawRadar,drawCountdown}=await import('../js/render/combatHud.js');
const {drawSpectate}=await import('../js/render/pvpHud.js');
const {drawTacticalMap}=await import('../js/render/tacticalMap.js');
const {drawReport}=await import('../js/render/afterAction.js');
const mode=GAME_MODES.arms_race,q=queues[mode.id],map=getMapData('port_s');
assert(isMatchMode(mode)&&!vehicles(mode.id)&&q.teamSize===5&&q.requiredPlayers===10);
assert.deepEqual(q.modeMapPool.map(p=>p.id),getMapPool(mode));
const p={name:'甲',id:'a',team:'blue',alive:true,x:87,y:280,w:26,h:40,cx:100,cy:300,kills:2,deaths:0,assists:0};
const me={id:'a',effective:4,progress:2,assignedStage:1,pending:true};
const s={arms:{globalStage:2,maxStage:6,players:[me]},currentModeId:mode.id,currentMapId:'port_s',player:p,
 teamScore:{red:0,blue:2},matchState:'playing',matchTimeLeft:230,fighters:[p],doors:[],supplies:[],camera:{x:0,y:0},
 isOnline:true,weaponPoints:[{...map.weaponPickups[0],until:performance.now()+45000}]};
let lines=[];
const c=new Proxy({createLinearGradient(){return {addColorStop(){}}},fillText(t,x,y){assert(Number.isFinite(x+y));lines.push(String(t))},measureText(){return {width:60}}},{get:(o,k)=>o[k]??(()=>{})});
function check(...patterns){
 const out=lines.join(' ');lines=[];
 for(const re of patterns)assert.match(out,re);
 assert.doesNotMatch(out,/配置|undefined|NaN/);
}
drawMatch(c,s,mode,map);check(/全局 2\/6 · 30s/,/配发 1 段/,/已达 4/,/再 1 杀升段/,/重生抽取第 4 段/);
drawBoard(c,s,mode,map,()=>{});check(/段4/,/重生池/,/AKM/);
drawRadar(c,s,map);check(/45s/);
drawTacticalMap(c,s);check(/45s/,/武器点/);
p.alive=false;p.respawnTimer=3.5;s.spectateTarget={team:'blue',name:'乙',hp:75,ap:0};
drawSpectate(c,s,mode);check(/3.5s/,/乙/,/重生池/);
Object.assign(me,{effective:6,progress:4,pending:false});s.arms.globalStage=6;
const max=armsInfo(s,mode);assert.match(max.progress,/4\/5/);assert.match(max.refresh,/保留/);assert.match(max.room,/末段/);
assert.equal(armsInfo(s,GAME_MODES.tdm),null);
s.countdownTimer=3;drawCountdown(c,s,map,mode);check(/出生时分配军备/);
s.matchResult={winner:'blue',reason:'目标达成'};s.matchSettlement={isCustomRoom:true};
drawReport(c,s,mode,map);check(/不发放经验/,/再次部署/,/返回大厅/);
console.log('PASS 军备入口、阶段差、最高段、计分板、双地图、观战、开场及结算绘制');
s.matchSettlement={xpGained:120,creditsGained:120,newLevel:1,newlyUnlockedAtts:[],uncreditedGuns:['rpg']};
drawReport(c,s,mode,map);check(/仅记战绩 · 火箭筒/,/暂无|无新增枪械奖励/);
