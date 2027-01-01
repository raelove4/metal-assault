import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {ArmsRace} from '../server/game/armsRace.js';
import {ARMS_RACE as rules} from '../js/config/armsRace.js';
import {WEAPONS_DB,ARMORS_DB,ATTACHMENT_SLOTS,getWeaponAttachments,computeWeaponStats} from '../js/config/weapons.js';
import {computePerksModifiers} from '../js/config/perks.js';
import {GAME_MODES} from '../js/config/modes.js';
import {PROTOCOL} from '../js/shared/version.js';
import {MatchRoom} from '../server/rooms/MatchRoom.js';
import {equip,onKill} from '../server/game/infantry.js';
const low=()=>0, high=()=>0.99999;
function single(id='akm',n=1,extra={}){
  return new ArmsRace(300,{...rules,...extra,stages:[{...rules.stages[0],weaponPool:[id],randomAttachments:true,attachmentCount:n}]});
}
function actors(){
  return [{id:'a',alive:true},{allowedGuns:new Set(['m4a1']),levels:{m4a1:1},gunPaints:{}}];
}
test('全阶段无配件、槽位与标准护甲，忽略个人授权而不改授权',()=>{
  const [a,m]=actors(),r=new ArmsRace(300);
  for(let i=0;i<6;i++){
    if(i)r.die(a.id);
    assert(r.deploy(a,m,i,300-i*50,low));
    const c=m.combat,id=rules.stages[i].weaponPool[0];
    assert.equal(a.activeWeaponId,id);assert.equal(c.slot,i?0:2);
    assert.deepEqual(c.guns.map(w=>w?.id??null),i?[id,null,null,'knife']:[null,null,id,'knife']);
    assert.deepEqual(c.guns[c.slot],computeWeaponStats(id,{},'pvp'));
    assert.deepEqual(c.mods,computePerksModifiers({}));assert.equal(a.ap,ARMORS_DB.standard.ap);
    assert.equal(c.charges,2);assert.equal(c.grenades,2);
    onKill({},a,m);assert.equal(c.ammo[c.slot],WEAPONS_DB[id].mag);
  }
  assert.deepEqual([...m.allowedGuns],['m4a1']);assert.deepEqual(m.levels,{m4a1:1});
  assert.equal(equip(a,m,{primaryId:'akm'}).kit.primaryId,'m4a1');
});
test('逐枪检查兼容配件、槽数截断、模型和属性',()=>{
  for(const id of new Set(rules.stages.flatMap(x=>x.weaponPool))){
    const slots=ATTACHMENT_SLOTS.filter(s=>s.active&&getWeaponAttachments(id,s.key).some(a=>a.id!=='none'));
    for(const n of [0,1,2,50])for(const random of [low,high]){
      const r=single(id,n),[a,m]=actors();r.deploy(a,m,0,300,random);
      const {parts}=r.players.get(a.id).weapon;
      assert.equal(Object.keys(parts).length,Math.min(n,slots.length));
      for(const [key,v] of Object.entries(parts)){
        assert.notEqual(v,'none');assert(getWeaponAttachments(id,key).some(a=>a.id===v));
      }
      const w=computeWeaponStats(id,parts,'pvp');
      assert.deepEqual(m.combat.guns[a.weaponIdx],w);
      assert.equal(a.visualParts,w.visualParts);assert.equal(a.hasLaser,!!w.hasLaser);
      if(Object.keys(parts).length)assert(w.visualParts||w.hasLaser||w.silentRadar);
    }
  }
});
test('无机会保留原配件和击杀，每生命重抽消耗品并恢复标准弹药，满段同枪重抽',()=>{
  const r=single(),[a,m]=actors();r.deploy(a,m,0,300,low);
  const p=r.players.get(a.id),old=structuredClone(p.weapon);
  const c=m.combat;c.ammo[0]=0;c.reserve[0]=0;c.cast=c.ready=c.throwAt=c.reload=100;c.grenades=c.charges=0;
  r.credit(a.id,290);r.die(a.id);assert(r.deploy(a,m,1,280,high));
  assert.deepEqual(p.weapon,old);assert.equal(p.progress,1);
  const next=m.combat;
  assert.notEqual(next.kit.gadgetId,c.kit.gadgetId);assert.notEqual(next.kit.throwableId,c.kit.throwableId);
  assert.equal(next.ammo[0],next.guns[0].mag);assert.equal(next.reserve[0],next.guns[0].maxReserve);
  assert.deepEqual([next.grenades,next.charges,next.cast,next.ready,next.throwAt,next.reload],[2,2,0,0,0,0]);
  for(let i=0;i<4;i++)r.credit(a.id,260);
  assert(p.pending);assert.deepEqual(p.weapon,old);
  assert(!r.deploy(a,m,1,256,low));assert.equal(m.combat,next);
  r.die(a.id);assert(r.deploy(a,m,2,250,high));assert(!p.pending);
  assert.equal(p.weapon.id,old.id);assert.notDeepEqual(p.weapon.parts,old.parts);
});
test('首次和后续抽取失败保留资格，只有下次合法出生重试',()=>{
  const r=single(),[a,m]=actors(),fail=()=>NaN;
  r.deploy(a,m,0,300,fail);const p=r.players.get(a.id);
  assert.equal(a.activeWeaponId,'deagle');assert(p.pending);assert.equal(p.assignedStage,null);
  assert(!r.deploy(a,m,0,299,low));assert(p.pending);
  r.die(a.id);r.deploy(a,m,1,280,low);assert(!p.pending);assert.equal(a.activeWeaponId,'akm');
  for(let i=0;i<5;i++)r.credit(a.id,260);
  const old=m.combat.kit.attachments;
  r.die(a.id);r.deploy(a,m,2,240,fail);assert(p.pending);assert.deepEqual(m.combat.kit.attachments,old);
});
test('禁止载具专用品、越界数量、非法道具及天赋开关，数量可独立调整',()=>{
  for(const extra of [{throwablePool:['antiTank']},{gadgetPool:['repair']},{gadgetPool:[]},
    {armorId:'x'},{fallbackGun:'knife'},{perksEnabled:true},{grenadeCount:-1},{gadgetCharges:3}])
    assert.throws(()=>single('mp5',1,extra));
  const r=single('g18',0,{grenadeCount:1,gadgetCharges:0}),[a,m]=actors();
  r.deploy(a,m,0,300);assert.equal(m.combat.grenades,1);assert.equal(m.combat.charges,0);
});
test('真实房间禁用玩家配装，空槽不可切换，旧枪不可发射，重发只读，Bot 出生一致',()=>{
  const r=Object.create(MatchRoom.prototype),events={},out=[];
  const clock={setInterval(fn){return {fn,clear(){}}},setTimeout(fn){r.next=fn}};
  Object.assign(r,{clients:[],clock,setState(s){this.state=s},setPatchRate(){},onMessage(k,h){events[k]=h},
    lock(){},broadcast(){},broadcastPatch(){},setSimulationInterval(){}});
  assert(GAME_MODES.arms_race.enabled);
  r.onCreate({modeId:'arms_race',mapId:'port_s',isPrivate:true});
  const cl={sessionId:'a',send(k,d){if(k==='combat_state')out.push(structuredClone(d))}};
  r.onJoin(cl,{},r.onAuth(cl,{protocol:PROTOCOL}));r.clients.push(cl);
  events.add_bot(cl,{team:'red'});events.start_private(cl);
  const a=r.state.players.get('a'),m=r.getMeta('a');
  const fake={primaryId:'rpg',armorId:'heavy',perks:{slot1:'ghost'},gadgetId:'repair',throwableId:'antiTank'};
  events.set_loadout(cl,fake);assert(!m.combat);
  while(r.state.matchState==='countdown')r.gameTickTimer.fn();
  const c=m.combat,b=[...r.botSim.bots.values()][0];
  assert.equal(b.weaponIdx,2);assert.equal(b.maxAp,ARMORS_DB.standard.ap);
  assert.equal(out.at(-1).kit.primaryId,null);assert.equal(c.slot,2);
  for(const slot of [0,1,-1,99])events.switch_weapon(cl,{slot,epoch:1,seq:c.ack+1});
  assert.equal(c.slot,2);const ammo=c.ammo[2];
  events.shoot(cl,{epoch:1,seq:c.ack+1,launchId:1,weaponId:'rpg',angle:0});assert.equal(c.ammo[2],ammo);
  events.shoot(cl,{epoch:1,seq:c.ack+1,launchId:2,weaponId:a.activeWeaponId,angle:0});assert.equal(c.ammo[2],ammo-1);
  events.set_loadout(cl,fake);events.resume_fields(cl,{});
  assert.equal(c,m.combat);assert.deepEqual(out.at(-1).kit,c.kit);assert.equal(out.at(-1).ammo[2],ammo-1);
  assert.deepEqual(c.kit.perks,{});assert.equal(c.kit.armorId,'standard');
  events.shoot(cl,{epoch:1,seq:c.ack+1,launchId:3,weaponId:'knife',angle:0});assert(c.melee>0);
  assert.equal(c.ammo[2],ammo-1);assert.equal(c.slot,2);
  c.slashUntil=0;c.melee=0;
  events.switch_weapon(cl,{slot:3,epoch:1,seq:c.ack+1});
  assert.equal(c.slot,3);assert.equal(a.activeWeaponId,'knife');
  events.switch_weapon(cl,{slot:2,epoch:1,seq:c.ack+1});
  assert.equal(c.slot,2);assert.equal(c.ammo[2],ammo-1);
});
test('客户端临时组合与普通授权隔离，空槽跳过，退出恢复原配置',async()=>{
  registerHooks({resolve(name,c,next){return name.startsWith('https:')?{url:'data:text/javascript,export default {}',shortCircuit:true}:next(name,c)}});
  globalThis.window={location:{hostname:'localhost',search:''}};
  globalThis.localStorage={getItem(){return null},setItem(){}};
  const {Fighter}=await import('../js/core/fighter.js'),{state}=await import('../js/state.js');
  const before=structuredClone(state.presets);
  Object.assign(state,{currentModeId:'arms_race',isOnline:true,currentMapId:'port_s',soundEnabled:false});
  const f=new Fighter('a','a','blue'),[a,m]=actors();
  assert(f.awaitingKit);assert(!f.quickMelee());
  for(const id of ['g18','akm','deagle']){
    single(id,4).deploy(a,m,0,300,high);
    f.applyLoadout(m.combat.kit,true);
    assert.equal(f.weaponIdx,m.combat.slot);assert.equal(f.weapon.id,id);
    assert.equal(f.weapon.visualParts,a.visualParts);assert.deepEqual(f.perkMods,m.combat.mods);
    for(const slot of [0,1,2,3])f.switchWeapon(slot);
    assert.equal(f.weapon.id,'knife');f.switchWeapon(m.combat.slot);
    assert.equal(f.weapon.id,id);assert.equal(f.weapons.filter(Boolean).length,2);
  }
  Object.assign(state,{isOnline:false,currentModeId:'tdm'});f.respawn();
  assert(!f.stageKit);assert.deepEqual(state.presets,before);assert(f.weapons[0]);
});
