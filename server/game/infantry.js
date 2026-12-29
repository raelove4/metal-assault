import {randomUUID} from 'node:crypto';
import {ARMORS_DB,WEAPONS_DB,ATTACHMENT_SLOTS,computeWeaponStats,findWeaponAttachment} from '../../js/config/weapons.js';
import {gunProgress} from '../../js/config/gunData.js';
import {computePerksModifiers,GADGETS_DB,reloadFactor,staminaRate} from '../../js/config/perks.js';
import {GAMEPLAY_CONFIG as cfg} from '../../js/config/gameplay.js';
import {blastResistance} from '../../js/shared/damage.js';
import {throwable,shieldAt,canPlace} from '../../js/shared/tactical.js';
import {getMapData} from '../../js/config/maps.js';

const fc=cfg.fighter, gc=cfg.grenade, {supply,barrel}=cfg.interactables;
const own=(db,key)=>typeof key==='string'&&Object.hasOwn(db,key);

// 入房时冻结账号授权。游客沿用本机解锁策略，但仍校验槽位、配件兼容和行为消耗。
export function equip(p,m,input={},now=Date.now()){
  const allowed=(id,slot)=>own(WEAPONS_DB,id)&&WEAPONS_DB[id].slot===slot&&(!m.allowedGuns||m.allowedGuns.has(id));
  const first=allowed(input.primaryId,'primary')?input.primaryId:'m4a1';
  const second=allowed(input.primary2Id,'primary')&&input.primary2Id!==first?input.primary2Id:
    Object.keys(WEAPONS_DB).find(id=>id!==first&&allowed(id,'primary'));
  const side=allowed(input.secondaryId,'secondary')?input.secondaryId:'deagle';
  const perks={};
  for(const key of ['slot1','slot2','slot3']){
    const id=input.perks?.[key];
    if(typeof id==='string'&&id.length<=40)perks[key]=id==='dead_silence'?'ghost':id;
  }
  const mods=computePerksModifiers(perks);
  const armorId=own(ARMORS_DB,input.armorId)?input.armorId:'standard';
  const gadgetId=own(GADGETS_DB,input.gadgetId)?input.gadgetId:'stim';
  const throwableId=typeof input.throwableId==='string'?throwable(input.throwableId).id:'frag';
  const kit={primaryId:first,primary2Id:second,secondaryId:side,armorId,gadgetId,throwableId,perks};
  const guns=[first,second,side,'knife'].map((id,i)=>{
    if(!id)return null;
    const parts={},key=['attachments','attachments2','sideAttachments'][i];
    if(key){
      kit[key]=parts;
      for(const slot of ATTACHMENT_SLOTS){
        const part=input[key]?.[slot.key];
        if(!slot.active||typeof part!=='string')continue;
        const att=findWeaponAttachment(id,slot.key,part);
        if(att&&(!m.allowedGuns||!att.unlock||m.levels?.[id]>=att.unlock.level))parts[slot.key]=part;
      }
    }
    return computeWeaponStats(id,parts,'pvp');
  });
  const g=GADGETS_DB[gadgetId],armor=ARMORS_DB[armorId];
  m.maxAp=p.ap=p.maxAp=armor.ap+mods.bonusAp;
  m.blastResist=blastResistance(armor,mods);
  m.throwableId=throwableId;
  const c=m.combat={kit,guns,mods,g,slot:0,ammo:guns.map(w=>w?.mag||0),
    reserve:guns.map(w=>w&&!w.isMelee?Math.max(0,Math.round(w.maxReserve*(mods.reserveMult??1)+(mods.reserveAdd??0))):0),
    charges:g.maxCharges+mods.extraCharges,grenades:gc.startCount+mods.bonusGrenade,
    shots:new Map(),last:now,stamina:fc.stamina.max,regen:0,fire:0,reload:0,cast:0,ready:0,boost:0,throwAt:0,ack:0};
  c.maxReserve=c.reserve.slice();
  p.primaryId=first;
  select(p,m,0);
  return c;
}
export function reset(m){
  m.previousKit=m.combat?.kit??m.previousKit;
  m.combat=null;
  m.equipUntil=m.invulnUntil;
}
export function weaponLevels(profile){
  return Object.fromEntries(Object.keys(WEAPONS_DB).map(id=>[id,gunProgress(profile,id).level]));
}
function select(p,m,i){
  const c=m.combat,w=c.guns[i];
  p.weaponIdx=c.slot=i;p.activeWeaponId=w.id;p.visualParts=w.visualParts||0;
  p.hasLaser=!!w.hasLaser;p.gunSkin=m.gunPaints?.[w.id]||'stock';
}
function refill(c){
  c.ammo=c.guns.map(w=>w?.mag||0);c.reserve=c.maxReserve.slice();
  c.grenades=Math.min(gc.maxCount+c.mods.bonusGrenade,c.grenades+1);c.reload=0;
}
export function snapshot(client,c,kit=false){
  const now=Date.now(),left=t=>Math.max(0,t-now)/1000;
  client.send?.('combat_state',{ack:c.ack,kit:kit?c.kit:undefined,slot:c.slot,ammo:c.ammo,reserve:c.reserve,
    grenades:c.grenades,charges:c.charges,grenadeCd:left(c.throwAt),gadgetCd:left(c.ready),
    stamina:c.stamina,boost:left(c.boost),reload:left(c.reload),cast:left(c.cast)});
}
export function onKill(room,p,m){
  const c=m.combat;
  if(!c||!p.alive)return;
  if(c.mods.quickFix)m.lastDamageAt=0;
  const i=c.slot===2?0:c.slot,mag=c.guns[i].mag;
  if(c.mods.ammoOnKill){
    c.ammo[i]=Math.min(mag,c.ammo[i]+Math.max(1,Math.round(mag*c.mods.ammoOnKill)));
    const client=room.clients.find(x=>x.sessionId===p.id);
    if(client)snapshot(client,c);
  }
}
function complete(room,p,c,now){
  const g=c.g;
  c.cast=0;
  if(g.id==='shield'){
    const z=shieldAt(p.x+13,p.y+fc.height[p.stance],c.facing,g.hp,p.id);
    if(p.motionFlags&2||!canPlace(z,[...room.botSim.solids,...room.fields.filter(x=>x.kind==='shield')]))return;
    z.uid=randomUUID();room.fields.push(z);room.broadcast('tactical_field',z);
  }else if(g.id==='ammo_pack')refill(c);
  else if(g.id==='armor_plate')p.ap=Math.min(p.maxAp,p.ap+cfg.gadgets.armorPlateAp);
  else if(g.id==='stim'){
    p.hp=Math.min(fc.maxHp,p.hp+cfg.gadgets.stimHeal);c.stamina=fc.stamina.max;
  }else if(g.id==='adrenaline'){
    c.boost=now+g.duration*1000;c.stamina=fc.stamina.max;
  }
  c.charges--;c.ready=now+g.cooldown*c.mods.gadgetCdMult*1000;
}
export function advance(room,client,p,m,now){
  const c=m.combat;
  if(!c||!p?.alive||room.state.matchState!=='playing')return;
  const dt=Math.max(0,Math.min(250,now-c.last))/1000;
  c.last=now;
  if(now>=m.rollUntil)c.stamina=Math.min(fc.stamina.max,c.stamina+dt*fc.stamina.regenPerSec*
    staminaRate(c.mods,p.hp,fc.maxHp)*(c.boost>now?GADGETS_DB.adrenaline.regen:1));
  if(c.mods.quickFix&&p.hp<fc.maxHp&&now-m.lastDamageAt>=fc.combatExitTime*1000){
    c.regen+=6*dt;
    if(c.regen>=2){p.hp=Math.min(fc.maxHp,p.hp+Math.floor(c.regen));c.regen%=1}
  }else c.regen=0;
  let changed=false;
  if(c.g.id==='shield'&&c.cast&&(p.motionFlags&2)){c.cast=0;changed=true}
  if(c.cast&&now>=c.cast){complete(room,p,c,now);changed=true}
  if(c.reload&&now>=c.reload){
    const i=c.slot,w=c.guns[i],shell=w.reloadType==='shell';
    const take=Math.min(w.mag-c.ammo[i],c.reserve[i],shell?1:Infinity);
    c.ammo[i]+=take;c.reserve[i]-=take;
    c.reload=shell&&c.ammo[i]<w.mag&&c.reserve[i]?now+(w.shellReload||.42)*c.mods.reloadMult*1000:0;
    changed=true;
  }
  if(changed)snapshot(client,c);
}
// 每次发射限定弹丸数。穿透弹对每个目标只结算一次，切枪不改变在途弹的属性。
export function impact(m,data,target){
  const shot=m.combat?.shots.get(data?.launchId);
  if(!shot||shot.until<Date.now()||shot.w.id!==data.weaponId)return;
  if(shot.w.pierce&&shot.seen.has(target))return;
  shot.seen.add(target);
  if(!shot.w.pierce&&!--shot.left)m.combat.shots.delete(data.launchId);
  return shot.w;
}
export function install(room){
  room.onMessage('set_loadout',(client,data)=>{
    const p=room.state.players.get(client.sessionId);
    if(!p?.alive||!data||!['countdown','playing'].includes(room.state.matchState))return;
    const m=room.getMeta(p.id);
    if(room.state.matchState==='countdown'||(!m.combat&&(!m.equipUntil||Date.now()<=m.equipUntil)))equip(p,m,data);
    if(m.combat)snapshot(client,m.combat,true);
  });
  function action(type,fn){
    room.onMessage(type,(client,data={})=>{
      const p=room.state.players.get(client.sessionId);
      if(!p?.alive||room.state.matchState!=='playing'||!data)return;
      const m=room.getMeta(p.id),c=m.combat,now=Date.now();
      if(!c)return;
      advance(room,client,p,m,now);
      if(Number.isSafeInteger(data.seq)){
        if(data.seq<=c.ack)return;
        c.ack=data.seq;
      }
      fn(p,m,c,data,now,client);
      snapshot(client,c);
    });
  }
  action('switch_weapon',(p,m,c,{slot},now)=>{
    if(!Number.isInteger(slot)||!c.guns[slot]||slot===3||slot===c.slot)return;
    // 切枪保留各枪的剩余射击间隔，不让慢速武器阻塞副武器。
    c.fireTimes??=[];
    c.fireTimes[c.slot]=c.fire;c.fire=c.fireTimes[slot]||0;
    c.reload=c.cast=0;c.swap=now+(slot===2?120:180)*c.mods.swapMult;
    select(p,m,slot);
  });
  action('reload',(p,m,c,d,now)=>{
    const i=c.slot,w=c.guns[i];
    if(c.cast||c.reload||c.ammo[i]>=w.mag||!c.reserve[i])return;
    const time=w.reloadType==='shell'?(w.shellReload||.42):w.reload;
    c.reload=now+time*c.mods.reloadMult*reloadFactor(c.mods,w,c.ammo[i])*1000;
  });
  action('roll',(p,m,c,d,now)=>{
    if(m.bound>now||m.rollUntil>now||p.motionFlags&2||c.stamina<c.mods.rollCost)return;
    c.cast=0;c.stamina-=c.mods.rollCost;m.rollUntil=now+fc.roll.duration*1000;
  });
  action('use_gadget',(p,m,c,d,now)=>{
    const id=c.g.id;
    if(c.cast||c.ready>now||!c.charges||m.rollUntil>now||id==='repair'||
      id==='shield'&&(p.motionFlags&2)||id==='stim'&&p.hp>=fc.maxHp&&c.stamina>=fc.stamina.max-1||
      id==='armor_plate'&&p.ap>=p.maxAp)return;
    c.reload=0;c.cast=now+(c.g.castTime||.4)*1000;c.facing=d.facing<0?-1:1;
  });
  action('shoot',(p,m,c,d,now,client)=>{
    const melee=d.weaponId==='knife',w=c.guns[melee?3:c.slot];
    if(!Number.isSafeInteger(d.launchId)||d.launchId<=m.lastLaunchId||w.id!==d.weaponId||
      c.cast||m.rollUntil>now||c.melee>now||![d.x,d.y,d.angle].every(Number.isFinite))return;
    if(melee){
      if(p.motionFlags&6)return;
      c.melee=now+w.fireRate*1000;
    }else{
      if(c.swap>now||c.fire>now+35||!c.ammo[c.slot]||c.reload&&w.reloadType!=='shell')return;
      if(w.explosive&&!room.rememberLaunch(p.id,d.launchId,'rpg'))return;
      c.ammo[c.slot]--;
    }
    c.reload=0;
    if(!melee)c.fire=Math.max(now,c.fire)+w.fireRate*1000;
    m.lastLaunchId=d.launchId;
    for(const [key,s] of c.shots)if(s.until<now)c.shots.delete(key);
    c.shots.set(d.launchId,{w,left:w.pellets||1,seen:new Set(),until:now+(melee?400:(w.bulletLife||1.1)*1000+450)});
    if(!melee)room.broadcast('shoot',{x:d.x,y:d.y,angle:d.angle,weaponId:w.id,suppressed:!!w.silentRadar,
      revealSec:w.silentRadar?0:cfg.radar.firingRevealSec*c.mods.radarRevealMult,senderId:p.id},{except:client});
  });
  action('supply_taken',(p,m,c,{idx},now)=>{
    const map=getMapData(room.state.resolvedMapId),s=(map.supplyPoints?.length?map.supplyPoints:[map.supplyPoint])[idx];
    if(!Number.isInteger(idx)||!s||room.supplies.get(idx)>now||p.x+fc.width<=s.x||p.x>=s.x+s.w||
      p.y+fc.height[p.stance]<=s.y||p.y>=s.y+s.h)return;
    room.supplies.set(idx,now+supply.respawnTime*1000);
    refill(c);c.charges=Math.min(c.g.maxCharges+c.mods.extraCharges,c.charges+1);
    p.hp=Math.min(fc.maxHp,p.hp+supply.healHp);p.ap=p.maxAp;
    room.broadcast('supply_taken',{idx,player:p.id});
  });
  room.onMessage('barrel_hit',(client,d)=>{
    const p=room.state.players.get(client.sessionId),idx=d?.idx,now=Date.now();
    if(!p||room.state.matchState!=='playing'||!Number.isInteger(idx)||room.barrelCooldowns.get(idx)>now)return;
    const br=getMapData(room.state.resolvedMapId).barrels?.[idx];
    if(!br||d.weaponId==='knife')return;
    const w=impact(room.getMeta(p.id),d,'barrel:'+idx);
    if(!w)return;
    if(w.explosive)room.getMeta(p.id).launches.delete(d.launchId);
    const hp=(room.barrelHp.get(idx)??barrel.hp)-w.dmg;
    if(hp>0){room.barrelHp.set(idx,hp);return}
    room.barrelHp.delete(idx);room.barrelCooldowns.set(idx,now+barrel.respawnTime*1000);
    const x=br.x+br.w/2,y=br.y+br.h/2;
    room.broadcast('barrel_boom',{idx,x,y});
    room.applyBlast(p,x,y,barrel.explosionRadius,barrel.explosionDmg,'油桶','barrel');
  });
}
