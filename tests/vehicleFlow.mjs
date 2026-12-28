import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {Battle,clean} from '../js/vehicles/simulation.js';
import {view} from '../js/vehicles/view.js';
import {capture} from '../js/vehicles/snapshot.js';
import {background} from '../js/vehicles/art.js';
import {DEFAULT_PRESETS} from '../js/config/weapons.js';
registerHooks({resolve(name,ctx,next){
 if(name==='three')return {shortCircuit:true,url:new URL('../server/node_modules/three/build/three.module.js',import.meta.url).href};
 return next(name,ctx);
}});
const texts=[],nodes=new Map(),noop=()=>{};
const c=new Proxy({canvas:{width:1440,height:810},measureText:()=>({width:33}),fillText:t=>texts.push(String(t)),
 createLinearGradient:()=>({addColorStop:noop}),createRadialGradient:()=>({addColorStop:noop})},
 {get:(o,k)=>o[k]??((...args)=>assert.ok(!args.some(Number.isNaN),String(k)))});
function node(){
 const set=new Set();
 return {addEventListener:noop,removeEventListener:noop,style:{},classList:{toggle(k,on=!set.has(k)){if(on)set.add(k);else set.delete(k);return on},contains:k=>set.has(k)},
  childNodes:[],getContext:()=>c,toDataURL:()=>'',querySelector:get,replaceWith:noop,remove:noop,before:noop,
  insertAdjacentHTML:noop,append(...els){for(const el of els){el.parentNode=this;this.childNodes.push(el)}},replaceChildren(...els){this.childNodes=els}};
}
function get(id){if(!nodes.has(id))nodes.set(id,node());return nodes.get(id)}
globalThis.document={createElement:node,getElementById:get,createComment:node};
globalThis.localStorage={getItem:()=>null,setItem:noop};
globalThis.window={addEventListener:noop};
const {battleUI}=await import('../js/vehicles/battleUI.js');
for(const level of ['bridge','runway','armor']){
 const s=new Battle(level),p=s.add('me','我','blue',DEFAULT_PRESETS[0]),enemy=s.add('other','对手','red');
 s.add('mate','队友','blue');background(s.map);
 s.configure(p,DEFAULT_PRESETS.map(kit=>({kit,notice:''})),0);s.deploy();
 const ui=battleUI(node(),c,false,DEFAULT_PRESETS,s.map,noop,{select:i=>s.select(p,i),release:noop});
 const cam=view(),draw=(game=s)=>ui.draw(game,game.people.me,cam,clean(),1/60,80);
 const key=(k,d=true)=>ui.key(k,d,s,p);
 draw();key('F2');assert.equal(p.preset,1);
 key('KeyM');draw();assert(texts.some(t=>t.includes('战术地图 ·')));key('KeyM');
 key('Tab');draw();assert(texts.includes('战局计分板'));key('Tab',false);
 ui.pause();assert(ui.paused);get('btn-pause-resume').onclick();assert(!ui.paused);
 for(let i=0;i<180;i++){s.inputs.set(p.id,clean({fire:true,d:true}));s.step()}
 assert.equal(s.time,0);assert.equal(s.shots.length,0);draw({...capture(s,false),map:s.map});
 if(!s.map.only){
  for(const v of s.cars.filter(v=>v.team==='blue')){s.board(p,v);draw();s.leave(p,true)}
  p.slot='beam';p.ammo.beam=4;p.atOwned={beam:true};draw();assert(texts.includes('追光'));p.slot='rifle';
 }
 const stats=p.stats;p.immune=0;s.time=1;draw();
 s.hurt(p,5000,{owner:enemy.id,team:'red',type:'shell',x:enemy.x});
 assert(!p.hp);assert.equal(p.report.killerName,'对手');ui.follow(s,p);draw();
 assert(!texts.some(t=>t.includes('死亡回放')));assert(texts.some(t=>t.includes('正在观战')));assert(get('death-report-panel').classList.contains('active'));
 key('KeyA');draw();assert(texts.some(t=>t.includes('正在观战')));
 key('F3');assert.equal(p.pending,2);assert.equal(p.preset,1);
 s.reset(p);assert.equal(p.preset,2);assert.equal(p.stats,stats);assert.equal(p.report,null);draw();
 ui.finish('red',{},true);key('Tab');key('Tab',false);assert(texts.includes('个人表现'));ui.dispose();
}
console.log('PASS 三图共享 HUD、部署、双面板、暂停、阵亡即时观战、重生配置与战报（模拟 DOM/Canvas）');
