// 运行真实编辑器事件和历史栈，DOM、Canvas、浏览器存储与对话框用替身。
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {MAPS_DB} from '../js/config/maps.js';
registerHooks({resolve(name,ctx,next){
  if(name==='three')return {shortCircuit:true,url:new URL('../server/node_modules/three/build/three.module.js',import.meta.url).href};
  return next(name,ctx);
}});
const ctx=new Proxy({},{get:(o,k)=>o[k]??(()=>{})});
const byId=new Map(),saved=new Map(),notices=[];
class Element {
  constructor(tag){Object.assign(this,{tag,style:{},dataset:{},children:[],classList:{toggle(){}},
    clientWidth:1240,clientHeight:712,scrollTop:0})}
  set innerHTML(v){this.children=[]}
  append(...nodes){this.children.push(...nodes)}
  appendChild(n){this.append(n)}
  add(n){this.append(n)}
  replaceChildren(){this.children=[]}
  setAttribute(k,v){this[k]=v}
  querySelector(k){return new Element(k)}
  addEventListener(k,fn){this[k]=fn}
  getContext(){return ctx}
  getBoundingClientRect(){return {left:0,top:0}}
  click(){assert(!this.disabled);this.onclick()}
}
function get(id){
  if(!byId.has(id))byId.set(id,new Element(id));
  return byId.get(id);
}
globalThis.document={body:get('body'),getElementById:get,createElement:t=>new Element(t),querySelectorAll:()=>[]};
globalThis.window=get('window');
globalThis.localStorage={getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)};
globalThis.alert=m=>notices.push(m);
globalThis.confirm=()=>true;
globalThis.Option=class{constructor(text,value){Object.assign(this,{text,value})}};
const editor=await import('../js/ui/mapEditor.js');
editor.EDITOR_CONFIG.requirePassword=false;
editor.openMapEditor();
get('ed-tools').children.find(b=>b.dataset.tool==='objective').click();
function all(){return get('ed-objectives').children.flatMap(n=>[n,...n.children.flatMap(x=>[x,...(x.children||[])])])}
const field=label=>all().find(n=>n['aria-label']===label);
const click=(label,i=0)=>all().filter(n=>n.tag==='button'&&n.textContent===label)[i].click();
function set(label,v){const f=field(label);f.value=v;f.valueAsNumber=+v;f.onchange()}
const order=()=>all().find(n=>n.tag==='strong')?.textContent;
const valid=()=>assert.match(all().find(n=>n.tag==='output').textContent,/校验通过/);
for(const id of ['memory_forest','maginot_s','port_s']){
  get('ed-load-select').onchange({target:{value:id}});valid();
  assert.equal(order(),'A → B → F → E → C');
}
set('预览路线','1');assert.equal(order(),'A → D → E → F → C');
click('复制路线');click('↑',2);assert.equal(order(),'A → E → D → F → C');
click('删除路线');valid();
click('复制区域');assert.equal(field('区域 ID').value,'Z1');
get('ed-btn-undo').click();get('ed-btn-redo').click();
click('删除区域');valid();
click('E');globalThis.confirm=()=>false;click('删除区域');assert(order().includes('E'));
globalThis.confirm=()=>true;click('删除区域');assert(!order().includes('E'));
get('ed-btn-undo').click();valid();
click('A');set('区域 ID','Center');get('ed-btn-save').click();
assert.match(notices.at(-1),/已保存/);
const original=structuredClone(MAPS_DB.port_s);
assert(original.hardpointRoutes.every(r=>r.sequence.includes('Center')));
editor.closeMapEditor();delete MAPS_DB.port_s;editor.loadSavedCustomMaps();
assert.deepEqual(MAPS_DB.port_s,original);
editor.openMapEditor();valid();
const file=get('ed-file');
const bad=structuredClone(original);bad.hardpointRoutes[0].sequence[0]='missing';
file.files=[{text:async()=>JSON.stringify(bad)}];await file.onchange();
assert.match(notices.at(-1),/导入失败/);valid();
get('ed-btn-new').click();
function drag(x,y,x2=x,y2=y){
  const e=(u,v)=>({clientX:20+u*.5,clientY:176+v*.5,button:0});
  get('ed-canvas').mousedown(e(x,y));window.mousemove(e(x2,y2));window.mouseup();
}
drag(650,530);drag(1750,530);click('新建路线');valid();
drag(1750,530,1550,530);valid();assert.equal(field('左 X').value,1400);
drag(1700,470,1780,450);valid();assert.equal(field('宽').value,380);assert.equal(field('高').value,140);
get('ed-btn-undo').click();click('Z2');assert.equal(field('宽').value,300);
get('ed-btn-redo').click();assert.equal(field('宽').value,380);
click('添加分段');click('移除分段');valid();
file.files=[{text:async()=>JSON.stringify(original)}];await file.onchange();valid();
assert.equal(field('区域 ID').value,'Center');
get('ed-btn-save').click();assert.deepEqual(MAPS_DB.port_s,original);
editor.closeMapEditor();
console.log('PASS 三图切换、区域和路线操作、引用、确认取消、撤回重做、保存重载、错误导入及重新导入');
