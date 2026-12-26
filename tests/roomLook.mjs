import assert from 'node:assert/strict';
import {roomLook,encodeRoomLook,decodeRoomLook} from '../js/shared/roomLook.js';
import {normalizeLook,options} from '../js/render/assets/wardrobe.js';
const custom={preset:'ridge',...Object.fromEntries(Object.entries(options).map(([k,v])=>[k,v.at(-1)]))};
const raw=encodeRoomLook({...custom,uid:'x',token:'secret',model:'bot',hp:1000,pending:true,team:'red'});
assert.ok(raw.length<=512);
assert.deepEqual(JSON.parse(raw),custom);
assert.deepEqual(decodeRoomLook(raw),custom);
for(const bad of [null,'',undefined,'{','[]',' '.repeat(513)+raw,'{"preset":"constructor","mark":1}']){
  assert.deepEqual(decodeRoomLook(bad),normalizeLook());
}
const p={appearance:raw};
const look=roomLook(p);
assert.ok(Object.isFrozen(look));
assert.equal(roomLook(p),look);
p.appearance=encodeRoomLook({});
assert.notEqual(roomLook(p),look);
assert.equal(roomLook({...p,isBot:true}),undefined);
console.log('PASS 房间 15 项外观、字段过滤、缓存、旧版缺失字段、Bot 隔离');
