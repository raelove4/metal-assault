import {isMelee} from '../../js/config/melee.js';
import {shoot} from './footSimulation.js';
import {randomUUID} from 'node:crypto';
import {ARMORS_DB,WEAPONS_DB,ATTACHMENT_SLOTS,computeWeaponStats,findWeaponAttachment} from '../../js/config/weapons.js';
import {gunProgress} from '../../js/config/gunData.js';
import {computePerksModifiers,GADGETS_DB,reloadFactor,staminaRate} from '../../js/config/perks.js';
import {GAMEPLAY_CONFIG as cfg} from '../../js/config/gameplay.js';
import {blastResistance} from '../../js/shared/damage.js';
import {throwable,shieldAt,canPlace} from '../../js/shared/tactical.js';
import {getMapData} from '../../js/config/maps.js';

const fc=cfg.fighter, gc=cfg.grenade, {supply}=cfg.interactables;
const own=(db,key)=>typeof key==='string'&&Object.hasOwn(db,key);

// 入房时冻结账号授权。联机游客按初始军衔处理，但仍校验槽位、配件兼容和行为消耗。
export function equip(p,m,input={},now=Date.now()){
  const allowed=(id,slot)=>own(WEAPONS_DB,id)&&WEAPONS_DB[id].slot===slot&&(!m.allowedGuns||m.allowedGuns.has(id));
  const first=allowed(input.primaryId,'primary')?input.primaryId:'m4a1';
  const second=allowed(input.primary2Id,'primary')&&input.primary2Id!==first?input.primary2Id:
    Object.keys(WEAPONS_DB).find(id=>id!==first&&allowed(id,'primary'))??null;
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
  const meleeId=allowed(input.meleeId,'melee')?input.meleeId:'knife';
  const kit={meleeId,primaryId:first,primary2Id:second,secondaryId:side,armorId,gadgetId,throwableId,perks};
  const guns=[first,second,side,meleeId].map((id,i)=>{
    if(!id)return null;
    const parts={},key=['attachments','attachments2','sideAttachments'][i];
    if(key&&input[['primaryId','primary2Id','secondaryId'][i]]===id){
      kit[key]=parts;
      for(const slot of ATTACHMENT_SLOTS){
        const part=input[key]?.[slot.key];
        if(!slot.active||typeof part!=='string')continue;
        const att=findWeaponAttachment(id,slot.key,part);
        if(att&&(!m.allowedGuns||m.guestAttachments||!att.unlock||m.levels?.[id]>=att.unlock.level))parts[slot.key]=part;
      }
    }
    return computeWeaponStats(id,parts,'pvp');
  });
  return startCombat(p,m,kit,guns,mods,now);
}

// 两种装备来源只共享最终战斗初始化。临时枪由房间生成，禁止从消息调用。
export function equipStage(p,m,kit,counts){
  const meleeId=isMelee(m.meleeId)&&m.allowedGuns?.has(m.meleeId)?m.meleeId:'knife';
  kit={...kit,meleeId};
  const guns=[kit.primaryId,null,kit.secondaryId,meleeId].map((id,i)=>
    id ? computeWeaponStats(id,i===2?kit.sideAttachments:i===0?kit.attachments:{},'pvp') : null);
  return startCombat(p,m,kit,guns,computePerksModifiers({}),Date.now(),counts);
}

function startCombat(p,m,kit,guns,mods,now,counts={}){
  const {gadgetId,armorId,throwableId}=kit;
  const g=GADGETS_DB[gadgetId],armor=ARMORS_DB[armorId];
  m.maxAp=p.ap=p.maxAp=armor.ap+mods.bonusAp;
  m.blastResist=blastResistance(armor,mods);
  m.throwableId=throwableId;
  const c=m.combat={kit,guns,mods,g,slot:0,ammo:guns.map(w=>w?.mag||0),
    reserve:guns.map(w=>w&&!w.isMelee?Math.max(0,Math.round(w.maxReserve*(mods.reserveMult??1)+(mods.reserveAdd??0))):0),
    charges:counts.gadgetCharges??(g.maxCharges+mods.extraCharges),grenades:counts.grenadeCount??(gc.startCount+mods.bonusGrenade),
    last:now,stamina:fc.stamina.max,regen:0,fire:0,reload:0,cast:0,ready:0,boost:0,throwAt:0,ack:0};
  c.maxReserve=c.reserve.slice();
  p.meleeId=guns[3].id;
  p.primaryId=kit.primaryId||'';
  select(p,m,guns[0]?0:2);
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
  c.guns.forEach((w,i)=>{
    if(!w||c.temporary?.some(t=>t.slot===i&&!t.allowRefill))return;
    c.ammo[i]=w.mag;
    c.reserve[i]=c.maxReserve[i];
  });
  c.grenades=Math.min(gc.maxCount+c.mods.bonusGrenade,c.grenades+1);c.reload=0;
}
export function snapshot(client,c,kit=false){
  const now=Date.now(),left=(t=0)=>Math.max(0,t-now)/1000;
  if(c.epoch)c.version=(c.version||0)+1;
  client.send?.('combat_state',{...(kit&&client.receiptId?{matchId:client.receiptId}:{}),epoch:c.epoch,version:c.version,fire:left(c.fire),swap:left(c.swap),melee:left(c.melee),ack:c.ack,kit:kit?c.kit:undefined,temporary:c.temporary,slot:c.slot,ammo:c.ammo,reserve:c.reserve,
    grenades:c.grenades,charges:c.charges,grenadeCd:left(c.throwAt),gadgetCd:left(c.ready),
    stamina:c.stamina,boost:left(c.boost),reload:left(c.reload),cast:left(c.cast)});
}
export function onKill(room,p,m){
  const c=m.combat;
  if(!c||!p.alive)return;
  if(c.mods.quickFix)m.lastDamageAt=0;
  if(c.mods.ammoOnKill){
    const i=c.slot===2&&c.guns[0]?0:c.slot,mag=c.guns[i].mag;
    if(c.temporary?.some(t=>t.slot===i&&!t.allowRefill))return;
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
  if(changed&&client)snapshot(client,c);
}
export function install(room){
  room.onMessage('set_loadout',(client,data)=>{
    const p=room.state.players.get(client.sessionId);
    if(!p?.alive||!data||!['countdown','playing'].includes(room.state.matchState))return;
    const m=room.getMeta(p.id);
    room.weaponPoints?.sync(room,client);
    if(room.state.modeId==='arms_race'){
      room.arms?.sync(room,client);
      if(m.combat)snapshot(client,m.combat,true);
      return;
    }
    if(room.state.matchState==='countdown'||(!m.combat&&(!m.equipUntil||Date.now()<=m.equipUntil)))equip(p,m,data);
    if(m.combat)snapshot(client,m.combat,true);
  });
  function action(type,fn){
    const act=(client,data={})=>{
      const p=room.state.players.get(client.sessionId);
      if(!p?.alive||room.state.matchState!=='playing'||!data)return;
      const m=room.getMeta(p.id),c=m.combat,now=Date.now();
      if(!c||c.epoch&&(data.epoch!==c.epoch||!Number.isSafeInteger(data.seq)||data.seq<=c.ack))return;
      advance(room,client,p,m,now);
      if(Number.isSafeInteger(data.seq)){
        if(data.seq<=c.ack)return;
        c.ack=data.seq;
      }
      fn(p,m,c,data,now,client);
      snapshot(client,c);
    };
    room.onMessage(type,act);
    (room.botActions??={})[type]=act;
  }
  action('take_weapon',(p,m,c,data,now,client)=>{
    const result=room.weaponPoints?.take(room,p,c,data,now);
    if(result)client.send('weapon_result',result);
  });
  action('switch_weapon',(p,m,c,{slot},now)=>{
    if(!Number.isInteger(slot)||!c.guns[slot]||c.slashUntil>now||slot===c.slot)return;
    // 切枪保留各枪的剩余射击间隔，不让慢速武器阻塞副武器。
    c.fireTimes??=[];
    c.fireTimes[c.slot]=c.fire;c.fire=c.fireTimes[slot]||0;
    c.reload=c.cast=0;c.swap=now+(slot===3?c.guns[3].swap*1000:slot===2?120:180)*c.mods.swapMult;
    c.bloom=0;select(p,m,slot);
  });
  action('reload',(p,m,c,d,now)=>{
    const i=c.slot,w=c.guns[i];
    if(c.cast||c.reload||c.ammo[i]>=w.mag||!c.reserve[i])return;
    const time=w.reloadType==='shell'?(w.shellReload||.42):w.reload;
    c.reload=now+time*c.mods.reloadMult*reloadFactor(c.mods,w,c.ammo[i])*1000;
  });
  action('roll',(p,m,c,d,now)=>{
    if(m.bound>now||m.rollUntil>now||p.motionFlags&2||c.stamina<c.mods.rollCost)return;
    m.rollDir=d.dir===-1?-1:d.dir===1?1:Math.cos(p.aimAngle)>=0?1:-1;
    p.vy=Math.min(p.vy,0);if(m.body)m.body.vy=p.vy;
    c.cast=0;c.stamina-=c.mods.rollCost;m.rollUntil=now+fc.roll.duration*1000;
    room.hardpoint?.refresh();
  });
  action('use_gadget',(p,m,c,d,now)=>{
    const id=c.g.id;
    if(c.cast||c.ready>now||!c.charges||m.rollUntil>now||id==='repair'||
      id==='shield'&&(p.motionFlags&2)||id==='stim'&&p.hp>=fc.maxHp&&c.stamina>=fc.stamina.max-1||
      id==='armor_plate'&&p.ap>=p.maxAp)return;
    c.reload=0;c.cast=now+(c.g.castTime||.4)*1000;c.facing=d.facing<0?-1:1;
  });
  action('shoot',(p,m,c,d,now,client)=>{
    const melee=isMelee(d.weaponId),w=c.guns[melee?3:c.slot];
    if(!Number.isSafeInteger(d.launchId)||d.launchId<=m.lastLaunchId||w.id!==d.weaponId||
      c.cast||m.rollUntil>now||c.melee>now||!Number.isFinite(d.angle))return;
    if(melee){
      if(p.motionFlags&6||c.slot===3&&c.swap>now)return;
      c.melee=now+w.fireRate*1000;
    }else{
      if(c.swap>now||c.fire>now+35||!c.ammo[c.slot]||c.reload&&w.reloadType!=='shell')return;
      c.ammo[c.slot]--;
    }
    c.reload=0;
    if(!melee)c.fire=Math.max(now,c.fire)+w.fireRate*1000;
    m.lastLaunchId=d.launchId;
    shoot(room,p,m,c,w,d,now,client);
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
}
