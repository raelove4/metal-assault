import {computeWeaponStats,ARMORS_DB} from '../config/weapons.js';
import {GADGETS_DB,computePerksModifiers,staminaRate,reloadFactor} from '../config/perks.js';
import {GAMEPLAY_CONFIG as cfg} from '../config/gameplay.js';
import {blastResistance} from '../shared/damage.js';

export const slots=[
  ['primaryId','attachments','主武器 I'],
  ['primary2Id','attachments2','主武器 II'],
  ['secondaryId','sideAttachments','副武器']
];
export function weaponFor(p,i){
  const [id,parts]=slots[i];
  return p[id]?computeWeaponStats(p[id],p[parts],'pvp'):null;
}
export function evaluateKit(p,i){
  const w=weaponFor(p,i),m=computePerksModifiers(p.perks);
  const a=ARMORS_DB[p.armorId]||ARMORS_DB.standard,g=GADGETS_DB[p.gadgetId]||GADGETS_DB.stim;
  const mob=w.moveMult*a.moveMult*m.moveMult;
  const shell=w.reloadType==='shell';
  return {
    vehicleDmgMult:w.vehicleDmgMult??1,damage:w.dmg*w.pellets,rpm:60/w.fireRate,
    spread:Math.min(w.maxSpread*1.4,w.baseSpread*m.spreadMult)*180/Math.PI,
    bloom:Math.min(w.maxSpread,w.bloomPerShot*m.bloomMult)*180/Math.PI,
    recoil:w.recoil,mag:w.mag,reserve:w.maxReserve,
    charges:g.maxCharges+m.extraCharges,
    criticalRegen:cfg.fighter.stamina.regenPerSec*staminaRate(m,40),
    emptyReload:(shell?w.shellReload:w.reload)*m.reloadMult*reloadFactor(m,w,0),
    reload:(shell?w.shellReload:w.reload)*m.reloadMult,
    mobility:mob*100,apDamage:w.apDmgMult,range:Math.min(w.maxRange,w.speed*w.bulletLife),
    radar:w.silentRadar?0:cfg.radar.firingRevealSec*m.radarRevealMult,
    swap:(i===2 ? .12 : .18)*m.swapMult,ap:a.ap+m.bonusAp,blast:100*blastResistance(a,m),
    cooldown:g.cooldown*m.gadgetCdMult,roll:m.rollCost,regen:cfg.fighter.stamina.regenPerSec*m.staminaRegenMult,
    stealth:100*mob*m.stealthMoveMult,grenades:cfg.grenade.startCount+m.bonusGrenade,
    loot:m.ammoOnKill*100,heal:m.quickFix?6:0,laser:Number(w.hasLaser)
  };
}
// 条形图是物理量在显示范围中的占比，正负效果由数值方向单独判断。
export const metrics={
  vehicleDmgMult:['载具伤害系数',12,'×'],damage:['单次伤害',100,''],rpm:['理论射速',850,'/分'],mag:['弹匣容量',85,'发'],
  charges:['道具携带量',3,'次'],criticalRegen:['低血耐力恢复',40,'/s'],emptyReload:['空仓首发装填',4,'s',true],
  reload:['换弹用时',4,'s',true],spread:['站立散布',9,'°',true],bloom:['连射扩散',4,'°',true],
  recoil:['后坐偏移',16,'px',true],mobility:['移动倍率',130,'%'],apDamage:['破甲倍率',3,'×'],
  radar:['开火暴露',2.2,'s',true],range:['有效距离',1600,'px'],reserve:['备弹',150,'发'],
  swap:['切入用时',.2,'s',true],ap:['初始护甲',90,''],blast:['爆炸减伤',50,'%'],
  cooldown:['道具冷却',20,'s',true],roll:['翻滚消耗',60,'',true],regen:['耐力恢复',22,'/s'],
  stealth:['蹲卧移速倍率',160,'%'],grenades:['初始手雷',3,'枚'],loot:['击杀补弹',30,'%'],
  heal:['脱战回血',6,'/s'],laser:['激光指示',1,'']
};
// 投掷物面板可直接复用枪械性能条的数据格式。
export function throwableVehicleRow(item=cfg.grenade,baseline=item){
  const key='vehicleDmgMult',[label,max,unit]=metrics[key];
  const value=item[key]??1,before=baseline[key]??1,delta=+(value-before).toFixed(4);
  return {key,label,unit,max,before,value,delta,benefit:delta>0};
}
export function compareKits(base,draft,i){
  const before=evaluateKit(base,i),after=evaluateKit(draft,i);
  return Object.entries(metrics).map(([key,[label,max,unit,lower]])=>{
    const delta=+(after[key]-before[key]).toFixed(4);
    return {key,label,unit,max,before:before[key],value:after[key],delta,benefit:delta*(lower?-1:1)>0};
  });
}
