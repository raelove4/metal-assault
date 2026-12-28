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
console.log('PASS 房间 16 项外观、字段过滤、缓存、旧版缺失字段、Bot 隔离');
const {packAvatar,unpackAvatar,roomVisual}=await import('../js/shared/roomLook.js');
const packed=packAvatar('vanguard',custom,'gold');
assert(packed.length<=32);
assert.deepEqual(unpackAvatar(packed).look,custom);
const old={avatarId:packed};
assert.equal(roomVisual(old).avatar,'vanguard');
assert.equal(roomVisual(old).tint,'#fbbf24');
assert.deepEqual(roomLook(old),custom);
old.avatarId=packAvatar('medic',{preset:'ridge'},'cyan');
assert.equal(roomLook(old).hat,'beret');
assert.equal(roomVisual(old).avatar,'medic');
assert.equal(roomVisual(old).tint,'#22d3ee');
old.appearance=encodeRoomLook({preset:'field'},'violet');
assert.equal(roomLook(old).hat,'none');
assert.equal(roomVisual(old).tint,'#a855f7');
assert.equal(unpackAvatar('medic~1'+'9'.repeat(17)),null);
assert.equal(roomVisual({avatarId:'medic'}).source,'missing');
console.log('PASS 旧服外观、头像与镜片、换装、正式字段优先')
const {presets,tryKit}=await import('../js/render/assets/wardrobe.js');
const {names,kitNames}=await import('../js/render/assets/wardrobeLabels.js');
assert.equal(Object.keys(options).length,16);
for(const [, ...values] of Object.values(options))for(const v of values)assert(names[v]);
for(const preset of Object.keys(presets)){
 assert(kitNames[preset]);
 for(const mask of options.mask.slice(1)){
  const next=normalizeLook({preset,mask,mark:'paint'});
  const a=packAvatar('abcdefghijklm',next,'gold');
  assert.equal(a.length,32);
  assert.deepEqual(unpackAvatar(a).look,next);
  assert.deepEqual(decodeRoomLook(encodeRoomLook(next)),next);
 }
}
assert(packAvatar('vanguard',{preset:'ridge'}).includes('~1'));
assert(packAvatar('vanguard',{preset:'polar'}).includes('~2'));
const dressed=tryKit('polar',{preset:'dune'},true);
assert.equal(dressed.hair,'fade');
assert.equal(dressed.mark,'paint');
assert.equal(dressed.pack,'medic');
assert.deepEqual(tryKit('polar',dressed,false),normalizeLook({preset:'polar'}));
