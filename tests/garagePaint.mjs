import assert from 'node:assert/strict';
import {garage} from '../js/vehicles/garage.js';
import {vehicles} from '../js/config/vehicles.js';
import {ownedSkins} from '../js/config/vehicleSkins.js';
import {restoreGarage,readPaint,skinStorage,garagePayload} from '../js/core/vehicleGarage.js';
const store=new Map(),nodes=new Map(),noop=()=>{};
globalThis.localStorage={getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)};
globalThis.Option=class{};
const ctx=new Proxy({},{get:(o,k)=>o[k]??noop});
function node(){
 return {children:[],add:noop,focus:noop,getContext:()=>ctx,setAttribute(k,v){this[k]=v},
  get firstChild(){return {getContext:()=>ctx}},append(x){this.children.push(x)},replaceChildren(){this.children=[]}};
}
function q(k){if(!nodes.has(k))nodes.set(k,node());return nodes.get(k)}
globalThis.document={createElement:node};
const uid='test',sk=skinStorage(uid);
function open(type,level=1){
 nodes.clear();
 const skins=readPaint(sk,{},level);
 garage({querySelector:q},type,'mods',skins[type],ownedSkins({},level),paint=>{
  skins[type]=paint;localStorage.setItem(sk,JSON.stringify(skins));return true;
 },{select:noop,exit:noop});
}
const buttons=()=>q('.vm-paints').children;
for(const type of Object.keys(vehicles)){
 open(type);
 assert.equal(buttons().length,4);
 buttons().find(b=>b['data-paint']==='tundra').onclick();
 assert.match(q('nav').children.at(-1).innerHTML,/雪原/);
 q('[data-undo]').onclick();
 assert.equal(q('[data-confirm]').disabled,true);
 q('nav').children.at(-1).onclick();
 const cards=q('.vm-options').children;
 assert.equal(cards.find(b=>b['data-skin']==='dune').disabled,true);
 cards.find(b=>b['data-skin']==='midnight').onclick();
 q('[data-confirm]').onclick();
 open(type);
 assert.equal(buttons().find(b=>b['aria-pressed'])['data-paint'],'midnight');
}
open('jeep',5);
buttons().find(b=>b['data-paint']==='dune').onclick();
q('[data-confirm]').onclick();
const cloud=garagePayload(uid,{},5);
restoreGarage(uid,cloud,{},5);
assert.equal(readPaint(sk,{},5).jeep,'dune');
assert.equal(readPaint(sk,{},5).tank,'midnight');
console.log('PASS 七车型涂装选择、撤销、权限、应用、重进、云档恢复和车型隔离');
