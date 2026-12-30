import assert from 'node:assert/strict';
import test from 'node:test';
import {GAME_MODES,getMapPool} from '../js/config/modes.js';
import {getMapData} from '../js/config/maps.js';
import {readMapJSON,editPoint} from '../js/ui/weaponPointEditor.js';
import {createPickup} from '../js/shared/weaponPickups.js';
import {WeaponPoints} from '../server/game/weaponPoints.js';
test('八图编辑器属性控件、复制回调、JSON 复读及服务器独立点位',()=>{
 const nodes=[];
 function node(){const el={style:{},add(){},append(){}};nodes.push(el);return el}
 const get=id=>nodes.find(e=>e.id==='wp-'+id);
 const set=(id,patch)=>{const el=get(id);Object.assign(el,patch);el.onchange()};
 const old=globalThis.document,opt=globalThis.Option;
 globalThis.document={createElement:node};globalThis.Option=class {};
 try{
  for(const key of getMapPool(GAME_MODES.arms_race)){
   nodes.length=0;
   const map=structuredClone(getMapData(key)),points=map.weaponPickups;
   const [first,second]=points;
   editPoint(node(),first,patch=>Object.assign(first,patch),()=>{
    points.push({...structuredClone(first),id:createPickup(points,0,0).id,x:first.x+60});
   });
   set('weaponId',{value:'g18'});set('reserveAmmo',{valueAsNumber:9});
   set('respawnSec',{valueAsNumber:7.5});set('tdm',{checked:true});
   get('copy').onclick();set('enabled',{checked:false});
   const loaded=readMapJSON(JSON.stringify(map));
   assert.deepEqual(loaded.weaponPickups,points);
   const tdm=new WeaponPoints(loaded,'tdm'),arms=new WeaponPoints(loaded,'arms_race');
   assert.equal(tdm.points.length,1);assert.equal(arms.points.length,2);
   const [copy]=tdm.points;
   assert.notEqual(copy.id,first.id);assert.equal(copy.weaponId,'g18');
   assert.equal(copy.reserveAmmo,9);assert.equal(copy.respawnSec,7.5);
   assert.equal(second.weaponId,'rpg');assert.equal(second.respawnSec,45);
   assert.equal(getMapData(key).weaponPickups.length,2);
  }
 }finally{globalThis.document=old;globalThis.Option=opt}
});
