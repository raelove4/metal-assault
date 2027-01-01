import {isMelee,meleeId} from '../config/melee.js';
import {SONAR_ENABLED} from '../config/perks.js';
import {throwable} from '../shared/tactical.js';
import {WEAPONS_DB,ARMORS_DB,computeWeaponStats,findWeaponAttachment} from '../config/weapons.js';
import {computePerksModifiers,GADGETS_DB,staminaRate,reloadFactor} from '../config/perks.js';
import {GAMEPLAY_CONFIG as cfg} from '../config/gameplay.js';
import {blastResistance} from '../shared/damage.js';
const dt=1/60;
export const atTypes=['beam','seeker'];
export const slots=['rifle','backup','side','rpg',...atTypes,'melee'];
export function carried(p){
 return [...p.loadout,...atTypes.map(k=>(p.atOwned?.[k]||p.ammo[k]>0)?k:null),'melee'];
}
export const firearm=k=>['rifle','backup','side'].includes(k);
function weapon(id,parts,slot,fallback){
 if(typeof id!=='string'||!Object.hasOwn(WEAPONS_DB,id)||WEAPONS_DB[id].slot!==slot)id=fallback;
 if(id==='rpg')return null;
 const safe={};
 for(const key of ['ammo','muzzle','magazine','underbarrel']){
  const val=parts?.[key];
  if(typeof val==='string'&&findWeaponAttachment(id,key,val))safe[key]=val;
 }
 return computeWeaponStats(id,safe);
}
export function equip(p,kit){
 p.meleeId=meleeId(kit.meleeId);
 Object.defineProperty(p,'swing',{configurable:true,writable:true,value:null});
 const mods=computePerksModifiers(kit.perks||{});
 const armor=Object.hasOwn(ARMORS_DB,kit.armorId)?ARMORS_DB[kit.armorId]:ARMORS_DB.standard;
 const first=weapon(kit.primaryId,kit.attachments,'primary','m4a1');
 const second=kit.primary2Id===null?null:weapon(kit.primary2Id,kit.attachments2,'primary','mp5');
 const guns={rifle:first||second||computeWeaponStats('m4a1'),backup:first&&second&&second.id!==first.id?second:null,side:weapon(kit.secondaryId,kit.sideAttachments,'secondary','deagle')};
 for(const w of Object.values(guns))if(w){
  w.reload*=mods.reloadMult;if(w.shellReload)w.shellReload*=mods.reloadMult;w.baseSpread*=mods.spreadMult;w.bloomPerShot*=mods.bloomMult;
 }
 Object.defineProperties(p,{guns:{value:guns,configurable:true},mods:{value:mods,configurable:true},armor:{value:armor,configurable:true},stats:{value:p.stats||{kills:0,headshots:0,blastKills:0,meleeKills:0,weaponStats:{},humanKills:0,botKills:0}}});
 p.bonuses=mods.activeNames.map(({name,color})=>({name,color}));p.rollCost=mods.rollCost;
 p.throwableId=throwable(kit.throwableId).id;
 p.gadget=Object.hasOwn(GADGETS_DB,kit.gadgetId)?kit.gadgetId:'stim';
 p.maxAp=armor.ap+mods.bonusAp;p.resist=blastResistance(armor,mods);
 p.loadout=kit.primaryId==='rpg'?['rpg','rifle','side']:['rifle',kit.primary2Id==='rpg'?'rpg':guns.backup?'backup':null,'side'];
 p.primary=guns.rifle.id;p.backup=guns.backup?.id||'';p.side=guns.side.id;
}
export function resupply(p){
 for(const [k,w] of Object.entries(p.guns))if(w)p.stock[k]={mag:w.mag,reserve:w.maxReserve};
 p.mag=p.w.mag;p.reserve=p.w.maxReserve;p.loading=0;
}
function select(p,slot){
 p.w=p.guns[slot];p.key=p.w.id;p.parts=p.w.visualParts;p.laser=!!p.w.hasLaser;p.quiet=!!p.w.silentRadar;
 Object.assign(p,p.stock[slot]);
}
export function resetSoldier(p){
 Object.assign(p,{stock:{},ap:p.maxAp,grenades:cfg.grenade.startCount+p.mods.bonusGrenade,
  swing:null,meleeDraw:0,meleeCooldown:0,stamina:100,recoilOffset:0,rollTimer:0,meleeSlashTimer:0,cast:0,gcd:0,loadingTotal:0,boost:0,charges:GADGETS_DB[p.gadget].maxCharges+p.mods.extraCharges,
  trapped:0,repairTarget:-1,recovery:0,sonar:0,reveal:0,bloom:0,crouch:false,onLadder:false,throwing:false});
 p.w=p.guns.rifle;resupply(p);select(p,'rifle');p.slot=p.loadout[0];
}
export function switchSlot(p,k){
 if(!k||!slots.includes(k)||p.meleeSlashTimer>0||k===p.slot||firearm(k)&&!p.guns[k])return;
 if(firearm(p.slot))p.stock[p.slot]={mag:p.mag,reserve:p.reserve};
 if(firearm(k))select(p,k);
 p.meleeDraw=k==='melee'?WEAPONS_DB[p.meleeId].swap*p.mods.swapMult:0;
 if(firearm(k))p.cd=Math.max(p.cd,(k==='side'?.12:.18)*p.mods.swapMult);
 p.slot=k;p.loading=p.cast=p.bloom=0;
}
export function tickSoldier(p,u,action){
 p.recoilOffset=Math.max(0,p.recoilOffset-55*dt);
 const m=p.mods,g=GADGETS_DB[p.gadget];
 for(const k of ['rollTimer','meleeDraw','meleeCooldown','meleeSlashTimer','gcd','boost','recovery','sonar','reveal'])p[k]=Math.max(0,p[k]-dt);
 if(m.quickFix&&!p.recovery)p.hp=Math.min(100,p.hp+6*dt);
 if(p.car>=0){p.swing=null;p.cast=0;p.throwing=false;return}
 if(u.roll&&p.grounded&&p.stamina>=m.rollCost&&!p.rollTimer){
  p.cast=0;p.stamina-=m.rollCost;p.rollTimer=cfg.fighter.roll.duration;p.rollDir=(+u.d-+u.a)||Math.sign(u.x-p.x)||1;
 }
 if(!p.rollTimer)p.stamina=Math.min(100,p.stamina+dt*cfg.fighter.stamina.regenPerSec*staminaRate(m,p.hp)*(p.boost?GADGETS_DB.adrenaline.regen:1));
 if(u.gadget&&p.charges&&!p.gcd&&!p.cast&&!p.rollTimer&&!p.meleeSlashTimer){
  if(action&&!action('start'))return;
  p.loading=0;p.throwing=false;p.cast=g.castTime;
 }
 if(p.cast&&action&&!action('check')){p.cast=0;return}
 if(p.cast&&(p.cast=Math.max(0,p.cast-dt))===0){
  if(action&&!action('finish'))return;
  p.charges--;p.gcd=g.cooldown*m.gadgetCdMult;
  if(g.id==='adrenaline'){p.boost=g.duration;p.stamina=100}
  if(g.id==='stim'){p.hp=Math.min(100,p.hp+40);p.stamina=100}
  if(g.id==='armor_plate')p.ap=Math.min(p.maxAp,p.ap+35);
  if(g.id==='ammo_pack'){resupply(p);p.grenades=Math.min(cfg.grenade.maxCount+m.bonusGrenade,p.grenades+1)}
  if(SONAR_ENABLED&&g.id==='sonar_pulse')p.sonar=4.5;
 }
}
export function reload(p,u){
 if(!firearm(p.slot))return;
 p.bloom=Math.max(0,p.bloom-dt*.1);
 if(p.loading>0&&(p.loading=Math.max(0,p.loading-dt))===0){
  const n=Math.min(p.reserve,p.w.mag-p.mag,p.w.shellReload?1:Infinity);p.mag+=n;p.reserve-=n;
  if(p.w.shellReload&&p.reserve&&p.mag<p.w.mag)p.loading=p.loadingTotal=p.w.shellReload;
 }
 if((u.reload||!p.mag)&&p.reserve&&p.mag<p.w.mag&&!p.loading)p.loading=p.loadingTotal=(p.w.shellReload||p.w.reload)*reloadFactor(p.mods,p.w,p.mag);
 if(p.w.shellReload&&u.fire&&p.mag)p.loading=0;
}
export function credit(killer,victim,b,blast,head){
 const s=killer.stats;s.kills++;s[victim.bot?'botKills':'humanKills']++;
 if(blast)s.blastKills++;if(head)s.headshots++;
 if(killer.mods.quickFix)killer.recovery=0;
 if(killer.mods.ammoOnKill)killer.reserve=Math.min(killer.w.maxReserve,killer.reserve+Math.ceil(killer.w.maxReserve*killer.mods.ammoOnKill));
 const id=b.type==='rifle'||(b.type==='wreck'&&atTypes.includes(b.gun))?b.gun:b.type;
 if(isMelee(id))s.meleeKills++;
 if(['frag','grenade','fire','claymore','antiTank'].includes(id))s.throwKills=(s.throwKills||0)+1;
 if(atTypes.includes(id)||Object.hasOwn(WEAPONS_DB,id)){
  const w=s.weaponStats[id]??={kills:0,headshots:0};w.kills++;if(head)w.headshots++;
 }
}
