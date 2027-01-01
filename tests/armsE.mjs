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
const {drawLoadout,drawMatch,drawBoard,drawRadar,drawCountdown}=await import('../js/render/combatHud.js');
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
let lines=[],positions=[],frames=[];
const c=new Proxy({strokeRect(...args){frames.push(args)},createLinearGradient(){return {addColorStop(){}}},fillText(t,x,y){assert(Number.isFinite(x+y));positions.push([String(t),x,y]);lines.push(String(t))},measureText(){return {width:60}}},{get:(o,k)=>o[k]??(()=>{})});
function check(...patterns){
 const out=lines.join(' ');lines=[];
 for(const re of patterns)assert.match(out,re);
 assert.doesNotMatch(out,/配置|undefined|NaN|重生池|下段池|刷新池|AKM|Vector/);
}
drawMatch(c,s,mode,map);check(/目标 50 杀/,/全局 2\/6 · 30s/,/配发 1 段/,/已达 4/,/再 1 杀升段/,/重生抽取第 4 段/);
const gun=positions.find(([t])=>t.startsWith('配发'));
assert(gun[2]>68&&gun[2]<100&&gun[1]>380&&gun[1]<420);
assert(positions.some(([t,,y])=>t.includes('2/3 杀')&&y===gun[2]));
drawBoard(c,s,mode,map,()=>{});check(/段4/,/重生抽取第 4 段/);
drawRadar(c,s,map);check(/45s/);
drawTacticalMap(c,s);check(/45s/,/武器点/);
p.alive=false;p.respawnTimer=3.5;s.spectateTarget={team:'blue',name:'乙',hp:75,ap:0};
drawSpectate(c,s,mode);check(/3.5s/,/乙/,/配发 1 段/,/再 1 杀升段/);
Object.assign(me,{effective:6,progress:4,pending:false});s.arms.globalStage=6;
const max=armsInfo(s,mode);assert.match(max.progress,/4\/5/);assert.match(max.refresh,/保留/);assert.match(max.room,/末段/);
assert.equal(armsInfo(s,GAME_MODES.tdm),null);
s.countdownTimer=3;drawCountdown(c,s,map,mode);check(/出生时分配军备/);
s.matchResult={winner:'blue',reason:'目标达成'};s.matchSettlement={isCustomRoom:true};
drawReport(c,s,mode,map);check(/不发放经验/,/再次部署/,/返回大厅/);
console.log('PASS 军备入口、阶段差、最高段、计分板、双地图、观战、开场及结算绘制');
s.matchSettlement={xpGained:120,creditsGained:120,newLevel:1,newlyUnlockedAtts:[],uncreditedGuns:['rpg']};
drawReport(c,s,mode,map);check(/仅记战绩 · 火箭筒/,/暂无|无新增枪械奖励/);

frames=[];positions=[];lines=[];
const knife=(await import('../js/config/weapons.js')).WEAPONS_DB.knife;
globalThis.document={createElement(){const canvas={getContext(){return new Proxy({canvas},{get:(o,k)=>o[k]||(()=>{})})}};return canvas}};
let icons=0;c.drawImage=()=>icons++;
drawLoadout(c,{stageKit:true,weapons:[null,null,null,knife],weaponIdx:3,weapon:knife,ammo:[],reserveAmmo:[],
 throwableId:'frag',grenades:1,gadget:{id:'stim',name:'急救'},gadgetCharges:1,
 hp:100,maxHp:100,ap:50,maxAp:50,stamina:100,perkMods:{activeNames:[],rollCost:10}});
for(const key of ['1','2','3']){
 const [,x,y]=positions.find(([t])=>t===key);
 assert(frames.some(([a,b,w,h])=>a<x&&x<a+w&&b<y&&y<b+h&&h===55));
 assert.equal(positions.filter(([,u,v])=>u>=x-5&&u<x+75&&v>y+10).length,0);
}
assert.equal(icons,0);assert(!lines.includes('6')&&!lines.includes(knife.name)&&!lines.includes('近战'));
assert(!lines.includes('空'));
const {drawFields}=await import('../js/render/tacticalFx.js');
const alpha=[];
c.createRadialGradient=()=>({addColorStop(){}});
c.fill=()=>alpha.push(c.globalAlpha);
const zone={kind:'smoke',x:0,y:0,r:100,age:1,left:3};
for(const [x,left,mult] of [[0,3,.32],[101,3,1],[0,.1,.096]]){
 alpha.length=0;
 drawFields(c,[{...zone,left}],{x,y:0});
 assert(alpha.length===12&&alpha.every(v=>Math.abs(v-mult)<1e-6));
}
console.log('PASS 顶部进度、空槽边框键位、无枪池文字、烟内外倍率及淡出');

const {reportHit}=await import('../js/render/afterAction.js');
drawReport(c,s,GAME_MODES.tdm,map);
assert.equal(lines.filter(l=>l.includes('返回大厅')).length,1);
assert(lines.includes('ESC   返回大厅'));
assert(!lines.some(l=>l.includes('ENTER')));
assert(reportHit(s,918,571));
assert(!reportHit(s,790,571));
assert(!reportHit(s,918,550));
s.highlights={endAge:0,reportDelay:.4,ribbon:{age:.1}};
assert(!reportHit(s,918,571));
s.highlights.endAge=.4;
assert(!reportHit(s,918,555));
assert(reportHit(s,918,593));
console.log('PASS 单一 ESC 回厅按钮、进场动画与边界命中');

const {refreshGoals}=await import('../js/ui/modeGoals.js');
globalThis.document={querySelectorAll:()=>[]};
globalThis.fetch=async()=>({ok:true,json:async()=>({arms_race:63,tdm:59,solo:8,elimination:7,combined:32,armor:33})});
await refreshGoals();
s.matchState='playing';p.alive=true;s.activePresetIdx=0;
for(const [id,n] of Object.entries({arms_race:63,tdm:59,solo:8,elimination:7,combined:32,armor:33})){
 const rule=GAME_MODES[id]||{id,short:id,targetKills:20};
 const goal=rule.isRoundBased?'先得 '+n+' 分':'目标 '+n+' 杀';
 drawMatch(c,s,rule,map);assert(lines.some(l=>l.includes(goal)));lines=[];
 drawBoard(c,s,rule,map,()=>{});assert(lines.some(l=>l.includes(goal)));lines=[];
}
console.log('PASS 六模式 HUD 和 Tab 计分板读取非默认目标');

// M-02D 沿用同一套部署、HUD、Tab 与战报目标单位。
const {goalTag}=await import('../js/ui/modeGoals.js');
globalThis.fetch=async()=>({ok:true,json:async()=>({hardpoint:161})});
await refreshGoals();
const hp=GAME_MODES.hardpoint;
assert(goalTag(hp.id).includes('目标 161 分'));
for(const draw of [drawMatch,drawBoard]){
 lines=[];draw(c,s,hp,map,()=>{});
 assert(lines.some(l=>l.includes('目标 161 分')));
}
lines=[];drawReport(c,s,hp,map);
assert(lines.includes(s.teamScore.blue+' 分')&&lines.includes(s.teamScore.red+' 分'));
assert(lines.includes('ENTER   再次部署')&&lines.includes('ESC   返回大厅'));
console.log('PASS 热点部署目标、HUD、Tab 与战报分数及导航');
