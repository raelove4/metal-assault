// 用可控时钟验证真实 MatchRoom 消息、消耗、冷却、重连快照和重复操作。
import assert from 'node:assert/strict';
import {MatchRoom} from '../server/rooms/MatchRoom.js';
import {PROTOCOL} from '../js/shared/version.js';
import {GAMEPLAY_CONFIG as cfg} from '../js/config/gameplay.js';
import {getMapData} from '../js/config/maps.js';
import {findWeaponAttachment} from '../js/config/weapons.js';
const original=Date.now;
let now=100000;
Date.now=()=>now;
function scene(kit={},account=false){
  const r=Object.create(MatchRoom.prototype),events={},out=[],messages=[];
  Object.assign(r,{clients:[],setState(s){this.state=s},setPatchRate(){},onMessage(k,h){events[k]=h},
    clock:{setInterval(){return {clear(){}}},setTimeout(){}},setSimulationInterval(cb){this.tick=cb},
    broadcast(k,d){out.push([k,d])},broadcastPatch(){}});
  r.onCreate({modeId:'tdm',mapId:'port_s'});
  const cl={sessionId:'one',send(k,d){messages.push([k,structuredClone(d)])}};
  r.onJoin(cl,{},r.onAuth(cl,{protocol:PROTOCOL}));r.clients.push(cl);
  r.state.matchState='playing';r.state.resolvedMapId='port_s';
  r.botSim.step=()=>{};
  const p=r.state.players.get('one'),m=r.getMeta(p.id);
  const send=(type,d={})=>events[type](cl,d);
  if(account)Object.assign(m,{allowedGuns:new Set(['m4a1','lmg','deagle','knife']),levels:{m4a1:1}});
  if(kit.primaryId==='m870')m.allowedGuns=new Set(['m4a1','m870','deagle','knife']);
  send('set_loadout',kit);
  const c=m.combat;
  const tick=ms=>{now+=ms;r.tick(20)};
  let id=0;
  function fire(weaponId=p.activeWeaponId){
    send('shoot',{x:p.x,y:p.y,angle:0,weaponId,launchId:++id});return id;
  }
  return {r,p,m,c,send,tick,fire,out,messages,events};
}
try{
  {
    const {r,p,m,c,send,fire,tick,messages,events}=scene({primaryId:'rpg',primary2Id:'knife',secondaryId:'awp',
      armorId:'light',maxAp:100,blastResist:1,ghost:true,attachments:{muzzle:'suppressor'},gadgetId:'constructor'},true);
    assert(findWeaponAttachment('m4a1','muzzle','suppressor').unlock.level>1);
    assert.deepEqual(c.guns.map(x=>x.id),['m4a1','lmg','deagle','knife']);
    assert(!c.guns[0].silentRadar);assert.equal(c.g.id,'stim');assert.equal(c.mods.radarRevealMult,1);
    assert.equal(p.maxAp,25);assert.equal(m.blastResist,0);
    assert(!events.heal&&!events.barrel_boom&&!events.place_shield&&!events.door_toggle);
    send('sync',{weaponIdx:2,primaryId:'awp',activeWeaponId:'awp',hasLaser:true,visualParts:255});
    assert.equal(p.activeWeaponId,'m4a1');assert(!p.hasLaser);assert.equal(p.visualParts,0);
    fire('lmg');assert.equal(c.ammo[0],30);fire();fire();assert.equal(c.ammo[0],29);
    p.ap=5;send('set_loadout',{armorId:'heavy'});assert.equal(p.ap,5);assert.equal(c.ammo[0],29);
    for(let i=0;i<30;i++){tick(135);fire()}
    assert.equal(c.ammo[0],0);assert.equal(c.reserve[0],60);
    send('reload');tick(10);send('switch_weapon',{slot:2});tick(4000);assert.equal(c.ammo[0],0);
    send('switch_weapon',{slot:0});send('reload');tick(c.reload-now-2);assert.equal(c.ammo[0],0);
    tick(2);assert.equal(c.ammo[0],30);assert.equal(c.reserve[0],30);
    send('resume_fields');assert.equal(messages.findLast(x=>x[0]==='combat_state')[1].reserve[0],30);
    send('roll');const until=m.rollUntil;tick(30);send('roll');assert.equal(m.rollUntil,until);
    tick(260);send('roll');assert.equal(m.rollUntil,until);
    p.alive=false;fire();assert.equal(c.ammo[0],30);p.alive=true;
    r.state.matchState='ended';fire();assert.equal(c.ammo[0],30);
  }
  {
    const {c,send,fire,tick,r,p}=scene({primaryId:'m870'});
    fire();tick(850);fire();send('reload');tick(c.reload-now);
    assert.equal(c.ammo[0],5);assert(c.reload>now);tick(c.fire-now);
    // 让前两发自然飞出，再用真实弹丸命中近距离靶。
    for(let j=0;j<30;j++)tick(20);
    assert.equal(r.floor.bullets.length,0);
    c.ammo[0]=4;send('reload');tick(c.reload-now);
    assert(c.reload>now);
    r.spawnBot('red');const victim=[...r.state.players.values()].at(-1);
    Object.assign(victim,{hp:100,ap:0,team:p.team==='red'?'blue':'red',x:p.x+80,y:p.y});
    const rng=Math.random;Math.random=()=>.5;
    fire();Math.random=rng;assert.equal(c.reload,0);
    assert.equal(r.floor.bullets.length,c.guns[0].pellets);
    tick(100);tick(100);
    assert.equal(victim.hp,100-c.guns[0].pellets*c.guns[0].dmg);
  }
  {
    const {c,p,m,send,tick,fire}=scene({gadgetId:'stim',perks:{slot3:'quick_fix'}});
    p.hp=20;m.lastDamageAt=now;
    send('use_gadget');fire();assert.equal(c.ammo[0],30);
    send('switch_weapon',{slot:2});tick(1000);assert.equal(p.hp,20);
    send('use_gadget');tick(c.cast-now-1);assert.equal(p.hp,20);tick(1);
    assert.equal(p.hp,20+cfg.gadgets.stimHeal);assert.equal(c.charges,c.g.maxCharges-1);
    send('use_gadget');assert.equal(c.cast,0);
    const hp=p.hp;tick(4500);tick(200);assert.equal(p.hp,hp+2);
  }
  {
    const {r,c,send,tick,p,out,fire}=scene({gadgetId:'armor_plate'});
    const g=launchId=>send('grenade',{launchId,angle:0});
    g(1);g(2);assert.equal(c.grenades,1);tick(850);g(3);tick(850);g(4);
    assert.equal(c.grenades,0);assert.equal(out.filter(x=>x[0]==='grenade').length,2);
    p.ap=0;send('use_gadget');tick(c.cast-now);assert.equal(p.ap,Math.min(p.maxAp,cfg.gadgets.armorPlateAp));
    fire();p.hp=10;send('supply_taken',{idx:0});assert.equal(p.hp,10);
    Object.assign(p,getMapData('port_s').supplyPoint);Object.assign(r.getMeta(p.id).body,{x:p.x,y:544});send('supply_taken',{idx:1});assert.equal(p.hp,10);
    send('supply_taken',{idx:0});assert.equal(p.hp,65);assert.equal(c.grenades,1);assert.equal(p.ap,p.maxAp);
    send('supply_taken',{idx:0});assert.equal(p.hp,65);
    tick(14000);send('supply_taken',{idx:0});assert.equal(p.hp,100);
  }
  {
    const {r,p,m,send,fire,tick}=scene();
    r.state.matchState='countdown';
    m.allowedGuns.add('awp');
    send('set_loadout',{armorId:'heavy',primaryId:'awp'});
    assert.equal(p.maxAp,80);assert.equal(p.primaryId,'awp');
    fire();assert.equal(m.combat.ammo[0],5);
    r.beginPlay();send('set_loadout',{armorId:'light'});assert.equal(p.maxAp,80);
    const launchId=fire();
    r.spawnBot('red');const v=[...r.state.players.values()].at(-1);
    Object.assign(v,{hp:100,ap:0,team:p.team==='red'?'blue':'red'});
    Object.assign(v,{x:p.x+100,y:p.y});
    tick(100);tick(100);assert.equal(v.hp,20);
    tick(1500);p.motionFlags=1;
    const knife=fire('knife');fire('knife');
    assert.equal(m.lastLaunchId,knife);
  }
  for(const gadgetId of ['adrenaline','ammo_pack']){
    const {c,send,tick,fire}=scene({gadgetId});
    fire();send('use_gadget');tick(c.cast-now);tick(100);
    if(gadgetId==='ammo_pack')assert.equal(c.ammo[0],30);
    else {assert(c.boost>now);assert(Number.isFinite(c.stamina))}
  }
  console.log('PASS 配装权限、锁定、射速、弹药、换弹、霰弹、翻滚、恢复、道具、投掷、补给、生命周期与重连快照');
}finally{Date.now=original}
