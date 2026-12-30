import test from 'node:test';
import assert from 'node:assert/strict';
import {MAPS_DB} from '../js/config/maps.js';
import {GAME_MODES} from '../js/config/modes.js';
import {PICKUP_DEFAULTS,createPickup,validatePoints,overlapsPoint} from '../js/shared/weaponPickups.js';
import {WeaponPoints} from '../server/game/weaponPoints.js';
import {ArmsRace} from '../server/game/armsRace.js';
import {ARMS_RACE} from '../js/config/armsRace.js';
import {install,advance,reset} from '../server/game/infantry.js';
import {readMapJSON} from '../js/ui/weaponPointEditor.js';
import {bodyOf,drive} from '../js/shared/footMotion.js';
import {ARMORS_DB,computeWeaponStats} from '../js/config/weapons.js';
import {computePerksModifiers} from '../js/config/perks.js';
import {nearbyWeapon} from '../js/render/weaponPoints.js';
const point=(id,weaponId='rpg',opts={})=>({...PICKUP_DEFAULTS,id,weaponId,x:200,y:554,...opts});
function scene(points,gun='g18'){
  const map={...MAPS_DB.port_s,weaponPickups:points};
  const r=new ArmsRace(300,{...ARMS_RACE,gadgetPool:['ammo_pack'],stages:[{...ARMS_RACE.stages[0],weaponPool:[gun]}]});
  const p={id:'p',x:204,y:544,stance:'stand',alive:true,deaths:0}, m={allowedGuns:new Set(['rpg']),lastLaunchId:0};
  r.deploy(p,m,0,300);const c=m.combat;
  const events={},messages=[],cl={sessionId:'p',send:(k,d)=>messages.push([k,structuredClone(d)])};
  const room={state:{matchState:'playing',resolvedMapId:map.id,modeId:'arms_race',players:new Map([[p.id,p]])},
    broadcast:cl.send,getMeta:()=>m,onMessage:(k,h)=>events[k]=h,weaponPoints:new WeaponPoints(map,'arms_race'),supplies:new Map()};
  install(room);
  const send=(k,d={})=>events[k](cl,{epoch:1,seq:c.ack+1,...d});
  const take=(id,extra={})=>send('take_weapon',{id,generation:1,life:0,...extra});
  return {p,m,c,room,r,send,take,cl,messages,rows:room.weaponPoints.points};
}
test('八图十六处镜像、落脚、无阻挡、无出生或补给重叠，旧模式默认关闭',()=>{
  const maps=GAME_MODES.arms_race.mapPool;assert.equal(maps.length,8);
  for(const id of maps){
    const m=MAPS_DB[id],points=new WeaponPoints(m,'arms_race').points;
    assert.equal(points.length,2);assert.equal(points[0].x+points[0].w+points[1].x,m.width);
    for(const mode of ['tdm','elimination','solo','armor','combined'])assert.equal(new WeaponPoints(m,mode).points.length,0);
    const solids=m.platforms.filter(s=>s.type==='solid');
    for(const q of points){
      assert.deepEqual([q.weaponId,q.loadedAmmo,q.reserveAmmo,q.respawnSec,q.allowRefill],['rpg',1,1,45,false]);
      assert(![...m.platforms,...m.barrels,...m.doors,...m.ladders,...(m.supplyPoints??[m.supplyPoint])].some(b=>
        b&&b.x<q.x+q.w&&b.x+b.w>q.x&&b.y<q.y+q.h&&b.y+b.h>q.y));
      for(const s of [...m.spawns.blue,...m.spawns.red])assert(!overlapsPoint({...s,stance:'stand'},q));
      const b=bodyOf({x:q.x+10,y:q.y+q.h-46,stance:'stand',vx:0,vy:0,motionFlags:4});
      for(let i=0;i<60;i++)drive(b,{moveX:0},1/60,m,solids,{weapon:computeWeaponStats('g18'),mods:computePerksModifiers({}),armor:ARMORS_DB.standard});
      assert(b.onGround&&overlapsPoint(b,q),id+' '+q.id);
    }
  }
});
test('旧地图空集合、地图往返、禁用和跨模式复用，错误配置拒绝',()=>{
  const m=structuredClone(MAPS_DB.port_s);delete m.weaponPickups;
  assert.deepEqual(validatePoints(readMapJSON(JSON.stringify(m))),[]);
  for(const map of Object.values(MAPS_DB))assert.deepEqual(readMapJSON(map.id+': '+JSON.stringify(map)),JSON.parse(JSON.stringify(map)));
  m.weaponPickups=[point('wp_1','mp5',{modes:['tdm']}),point('x','g18',{enabled:false})];
  assert.equal(createPickup(m.weaponPickups,0,0).id,'wp_2');
  assert.equal(new WeaponPoints(m,'tdm').points.length,1);assert.equal(new WeaponPoints(m,'arms_race').points.length,0);
  for(const patch of [{id:'wp_1'},{weaponId:'knife'},{weaponId:'beam'},{reserveAmmo:-1},{loadedAmmo:99},{respawnSec:0},{x:-1},{w:0},{modes:[]}]){
    const bad=structuredClone(m);Object.assign(bad.weaponPickups[1],patch);
    assert.throws(()=>readMapJSON(JSON.stringify(bad)));
  }
});
test('拾取无关授权，枪位顺序、重复和满槽失败不冷却、不补弹、不切枪',()=>{
  const {p,m,c,take,rows,r}=scene([point('a'),point('b'),point('c','akm'),point('d','mp5'),point('e','deagle')]);
  const before=structuredClone(r.players.get('p')),kit=structuredClone(c.kit);
  take('a',{weaponId:'awp',reserveAmmo:500,slot:2});assert.equal(c.guns[0].id,'rpg');
  c.ammo[0]=0;c.reserve[0]=0;take('b');assert.equal(rows[1].readyAt,0);assert.equal(c.ammo[0]+c.reserve[0],0);
  take('c');take('d');take('e');assert.deepEqual(c.guns.map(w=>w.id),['rpg','akm','g18','knife']);
  assert.equal(rows[3].readyAt+rows[4].readyAt,0);assert.equal(p.weaponIdx,2);
  assert.deepEqual(c.kit,kit);assert.deepEqual(r.players.get('p'),before);assert.deepEqual([...m.allowedGuns],['rpg']);
});
test('主武器占位时 RPG 进入第二主槽，副武器进入副槽，临时枪可以切换',()=>{
  const {c,take,send,p}=scene([point('a'),point('b','deagle')],'akm');
  take('a');take('b');assert.equal(c.slot,0);
  assert.deepEqual(c.guns.map(w=>w.id),['akm','rpg','deagle','knife']);
  send('switch_weapon',{slot:1});assert.equal(p.activeWeaponId,'rpg');
  send('switch_weapon',{slot:2});assert.equal(p.activeWeaponId,'deagle');
});
test('校验实际位置、生命序号、局面、冷却与跨刷新旧消息，独立计时',()=>{
  const {p,rows,take,c,room,messages}=scene([point('a'),point('b','mp5',{respawnSec:2})]);
  p.x=0;take('a',{x:204});p.x=204;p.alive=false;take('a');p.alive=true;
  room.state.matchState='countdown';take('a');room.state.matchState='playing';
  take('a',{life:1});take('a',{generation:77});take('unknown');assert(!rows[0].readyAt);
  take('a');take('b');assert.equal(c.temporary.length,2);
  room.weaponPoints.tick(room,rows[1].readyAt);assert(rows[0].readyAt);assert.equal(rows[1].generation,2);
  room.weaponPoints.tick(room,rows[0].readyAt);assert.equal(rows[0].generation,2);
  assert.equal(messages.at(-1)[1][0].left,0);
  c.guns[0]=null;take('a');assert.equal(c.guns[0],null);
});
test('补给箱、弹药包、装填、空弹和延迟拾取状态',()=>{
  const {p,c,m,room,take,send,cl}=scene([point('a')]);
  take('a');send('switch_weapon',{slot:0});c.ammo[0]=0;
  send('reload');assert(c.reload>0);advance(room,cl,p,m,c.reload);assert.equal(c.ammo[0],1);assert.equal(c.reserve[0],0);
  c.ammo[0]=c.ammo[2]=0;send('use_gadget');advance(room,cl,p,m,c.cast);
  assert.equal(c.charges,1);assert(c.ammo[2]>0);assert.equal(c.ammo[0]+c.reserve[0],0);
  c.ammo[2]=0;Object.assign(p,MAPS_DB.port_s.supplyPoint);send('supply_taken',{idx:0});
  assert(c.ammo[2]>0);assert.equal(c.ammo[0]+c.reserve[0],0);assert.equal(c.guns[0].id,'rpg');
});
test('有无待刷新机会均清除临时武器和弹药，回放不能重取',()=>{
  for(const pending of [false,true]){
    const {p,m,r,take}=scene([point('a')]);
    if(pending)for(let i=0;i<5;i++)r.credit(p.id,285);
    take('a');assert.equal(r.players.get(p.id).pending,pending);
    const life=r.die(p.id);p.deaths++;reset(m);assert(r.deploy(p,m,life,270));
    assert(!m.combat.temporary);assert(!m.combat.guns[0]);assert.equal(m.combat.ammo[0]+m.combat.reserve[0],0);
    assert(!r.players.get(p.id).pending);assert.equal(m.combat.guns[2].id,'g18');
  }
});
test('交互选择可用点、失败提示与空位限制',()=>{
  const {p,c,rows}=scene([point('a','g18'),point('b')]);
  p.weapons=c.guns;
  const s={isOnline:true,matchState:'playing',weaponPoints:rows,player:p};
  assert.equal(nearbyWeapon(s).point.id,'b');
  rows[1].until=1;assert.equal(nearbyWeapon(s).reason,'已携带该武器');
  p.x=10;assert(!nearbyWeapon(s));
});
