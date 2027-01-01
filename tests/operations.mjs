import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {GAME_MODES,getMapPool,isMatchMode} from '../js/config/modes.js';
const read=path=>readFileSync(new URL('../'+path,import.meta.url));
const maps=new Set(Object.values(GAME_MODES).filter(isMatchMode).flatMap(getMapPool));
for(const id of maps){
  const image=read('assets/maps/'+id+'.webp');
  assert.equal(image.toString('ascii',8,12),'WEBP',id);
  assert.equal(image.readUInt32LE(4)+8,image.length,id);
}
const html=read('index.html').toString();
for(const id of ['map-view','wait-brief','file-id','play-tab-content','drawer-tab-content','btn-wait-leave']){
  assert.equal(html.split('id="'+id+'"').length,2,id);
}
assert.deepEqual([...html.matchAll(/data-dtab="([^"]+)"/g)].map(m=>m[1]),['overview','ranks','achievements','stats','vehicles','loadouts','history']);
const armory=read('js/ui/armory.js').toString();
assert.doesNotMatch(armory,/data-shop|purchaseGuest|外观商店/);
assert.match(armory,/!isCosmeticUnlocked\(d.effect,d.value\)\)return;[^]*isGuestSession\(\)\?buyOrEquipCosmetic/);
console.log('PASS',maps.size,'张战场快照、个人档案与军械库入口');
