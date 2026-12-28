import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {spec,countermeasures as cfg} from '../js/config/vehicleMods.js';
import {arenas} from '../js/config/vehicles.js';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
assert.deepEqual([...html.split('class="lobby-menu"')[1].split('</nav>')[0].matchAll(/<button id="([^"]+)/g)].map(m=>m[1]),['btn-open-modes','btn-course','btn-practice-range','btn-open-loadout','btn-open-closet']);
assert.notEqual(cfg.smoke.duration,cfg.flare.duration);
assert.notEqual(cfg.smoke.cooldownMult,cfg.flare.cooldownMult);
for(const type of ['apache','tank'])for(const i of [0,1,2]){
 const a=spec({type,fit:'0000'+i});
 assert.equal(a.duration,[2.2,3,1.55][i]);
 assert.equal(a.defense,(type==='tank'?18:15)*[1,1.25,.8][i]);
}
registerHooks({resolve(name,ctx,next){
 if(name==='three'||name.startsWith('https://esm.sh/colyseus.js'))return {shortCircuit:true,url:new URL('../server/node_modules/'+(name==='three'?'three/build/three.module.js':'colyseus.js/build/esm/index.mjs'),import.meta.url).href};
 return next(name,ctx);
}});
const noop=()=>{},nodes=new Map();
const ctx=new Proxy({createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop}),measureText:()=>({width:80})},{get:(o,k)=>o[k]??noop});
function get(id){
 if(!nodes.has(id))nodes.set(id,{style:{},dataset:{},setAttribute:noop,replaceChildren:noop,add:noop,get firstChild(){return get("child")},getContext:()=>ctx,toDataURL:()=> 'data:image/webp,test',classList:{toggle:noop,remove:noop,add:noop,contains:()=>false},appendChild:noop,replaceWith:noop,remove:noop,append:noop,addEventListener:noop,querySelector:get,focus:noop,querySelectorAll:q=>q==='[data-school]'?[get('foot'),get('vehicle')]:q==='[data-lesson]'?Array.from({length:5},(_,i)=>get('lesson'+i)):[]});
 return nodes.get(id);
}
globalThis.cancelAnimationFrame=noop;globalThis.requestAnimationFrame=noop;
globalThis.document={createElement:()=>get(Symbol()),getElementById:get,querySelector:get,querySelectorAll:()=>[],body:get('body'),addEventListener:noop};
globalThis.window={location:{hostname:'localhost',protocol:'http:',search:''},addEventListener:noop,dispatchEvent:noop};
globalThis.localStorage={getItem:()=>null,setItem:noop};
const {inventory,trainingPage,vehiclePool}=await import('../js/ui/deployment.js');
assert.deepEqual(vehiclePool,['runway','bridge','armor']);
assert.equal(inventory(arenas.armor).get('tank'),4);
assert.equal(inventory(arenas.runway).get('tank'),2);
const box=get('play-tab-content');
let lesson;
trainingPage(box,i=>lesson=i);
assert.match(box.innerHTML,/近战命中/);
get('vehicle').onclick();get('lesson4').onclick();get('[data-train]').onclick();assert.equal(lesson,4);
const {setScreen}=await import('../js/ui/gunsmith.js');
setScreen('training');assert.equal(get('play-nav-tabs').hidden,true);
setScreen('mode');assert.equal(get('play-nav-tabs').hidden,false);
assert.match(box.innerHTML,/团队死斗/);
get('[data-combined]').onclick();
assert.match(box.innerHTML,/钢铁盆地/);assert.match(box.innerHTML,/主战坦克 × 4/);
assert.doesNotMatch(box.innerHTML,/vh-fleet|载具涂装|data-exit/);
await import('../js/vehicles/client.js');
console.log('PASS 独立干扰参数、五入口、教学选科、部署切换、载具数量及模块加载');
globalThis.Option=class {};
const {garage}=await import('../js/vehicles/garage.js');
const {vehicles}=await import('../js/config/vehicles.js');
for(const type of Object.keys(vehicles)){
 const root=get('garage');
 let screen;
 garage(root,type,'test','stock',[],()=>true,{select:noop,exit:k=>screen=k});
 get('[data-weapons]').onclick();assert.equal(screen,'loadout');
 get('[data-leave]').onclick();assert.equal(screen,'lobby');
}
document.createComment=()=>get('wait-placeholder');
const {vehicleWaiting}=await import('../js/ui/gunsmith.js');
const waiting=vehicleWaiting(get('hub'),{sessionId:'me',roomId:'example'},noop);
const info={arena:'runway',players:[{id:'me',name:'甲',team:'blue',look:{preset:'ridge'}}],fill:true,host:'me'};
waiting.update(info,new Map());
assert.match(get('wait-brief').innerHTML,/西风机场/);
assert.equal(get('wait-title').textContent,'正在匹配');
assert.equal(get('strong').textContent,'1 / 10');
waiting.update({...info,custom:true,locked:true,players:[...info.players,{id:'bot',team:'red',name:'乙',isBot:true}]},new Map());
assert.match(get('wait-title').textContent,/已加密/);
assert.equal(get('btn-wait-start').disabled,false);
waiting.dispose();

const {renderDailyTasks}=await import('../js/ui/gunsmith.js');
const {resetProfileToDefault}=await import('../js/core/progression.js');
const {state:gameState}=await import('../js/state.js');
const {refreshDay}=await import('../js/shared/dailyMissions.js');
const profile=resetProfileToDefault();
gameState.currentScreen='lobby';
refreshDay(profile,{dailyKey:'2026-12-28',nextDailyReset:123});
const rows=[],list=get('lobby-missions-list');
list.replaceChildren=()=>rows.splice(0);
list.appendChild=node=>rows.push(node);
document.createElement=()=>{
 const map=new Map();
 return {querySelector(k){
  if(k==='button'&&!this.innerHTML.includes('<button'))return null;
  if(!map.has(k))map.set(k,{});
  return map.get(k);
 }};
};
const redraw=()=>renderDailyTasks(profile,redraw);
profile.missions[0].progress=profile.missions[0].target;
profile.missions[4].progress=profile.missions[4].target;
redraw();
assert.equal(rows.length,3);
assert.match(get('daily-all').textContent,/2/);
get('daily-page').onclick();
assert.match(get('daily-page').textContent,/2 \/ 2/);
globalThis.confirm=()=>true;
const originalTask=profile.missions[3].id;
await rows[0].querySelector('button').onclick();
assert.notEqual(profile.missions[3].id,originalTask);
assert.equal(rows[0].querySelector('button'),null);
await get('daily-all').onclick();
assert.equal(profile.missions.filter(m=>m.claimed).length,2);
assert.match(rows[1].innerHTML,/已领取/);
assert(get('daily-all').disabled);
console.log('PASS 大厅每日任务翻页、替换、跨页领取与已领状态');
