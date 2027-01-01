import {advance} from './infantry.js';
import {overlapsPoint} from '../../js/shared/weaponPickups.js';
import {castCode} from '../../js/shared/gadgetPose.js';

export const TACTICS={
  rocketMin:220,throwMin:210,throwMax:480,thinkMs:1200,
  closeRange:160,scopeRange:520,healHp:70
};

export function prepare(room,bot,p){
  const m=room.getMeta(p.id),c=m.combat;
  advance(room,{sessionId:p.id},p,m,Date.now());
  const w=c.guns[c.slot];
  Object.assign(bot,{stageAI:true,weapon:w,ammo:c.ammo[c.slot],weaponIdx:c.slot,
    reloadTimer:Math.max(0,c.reload-Date.now())/1000,wantsReload:false,
    closeCombat:!c.guns.some((g,i)=>g&&!g.isMelee&&!g.explosive&&(c.ammo[i]||c.reserve[i])),
    engageRange:w.hasScope?TACTICS.scopeRange:w.pellets>1||w.slot==='secondary'?TACTICS.closeRange:0});
}

// 同步调用房间动作，不构造联机席位，也不绕过弹药、施法和射速检查。
export function fight(room,bot,p,input,cast){
  if(room.state.matchState!=='playing')return;
  const now=Date.now(),m=room.getMeta(p.id),c=m.combat;
  const distance=input.targetDistance??Infinity,angle=bot.aimAngle;
  const act=(type,data={})=>room.botActions[type]({sessionId:p.id,send(){}},
    {...data,angle,launchId:m.lastLaunchId+1,epoch:c.epoch,seq:c.ack+1});
  for(const q of room.weaponPoints?.points||[]){
    if(!q.readyAt&&overlapsPoint(p,q))
      room.weaponPoints.take(room,p,c,{life:p.deaths,id:q.id,generation:q.generation},now);
  }
  p.motionFlags=1|(bot.onLadder?2:0)|(bot.onGround?0:4)|(bot.weapon.silentRadar?64:0);
  if(!c.cast&&!(c.thinkAt>now)){
    c.thinkAt=now+TACTICS.thinkMs;
    const id=c.g.id;
    const needs=id==='stim'?p.hp<=TACTICS.healHp:id==='armor_plate'?p.ap<p.maxAp:
      id==='ammo_pack'?c.guns.some((w,i)=>w&&c.maxReserve[i]&&!c.reserve[i]&&!c.temporary?.some(t=>t.slot===i&&!t.allowRefill)):
      distance<Infinity&&bot.onGround;
    if(needs&&c.charges&&c.ready<=now)act('use_gadget',{facing:bot.facing});
    const contact=['trap','claymore'].includes(m.throwableId);
    if(!input.smokeProbe&&!c.cast&&c.grenades&&c.throwAt<=now&&distance<=TACTICS.throwMax&&
       (contact?bot.onGround:distance>=TACTICS.throwMin&&cast(bot.cx,bot.cy,angle,TACTICS.throwMin).dist>=TACTICS.throwMin))
      act('grenade');
  }
  if(!c.cast&&!(bot.trapped>0)){
    // 近墙、空中、贴脸或前方有近身敌人时拒绝发射火箭。
    const safe=!input.smokeProbe&&distance>=TACTICS.rocketMin&&distance<Infinity&&bot.onGround&&
      cast(bot.cx,bot.cy,angle,TACTICS.rocketMin).dist>=TACTICS.rocketMin&&
      ![...room.state.players.values()].some(t=>t.alive&&t.team!==p.team&&Math.hypot(t.x-p.x,t.y-p.y)<TACTICS.rocketMin);
    const choices=c.guns.map((w,i)=>({w,i})).filter(({w,i})=>w&&!w.isMelee&&
      (!w.explosive||safe&&distance<=w.maxRange)&&(c.ammo[i]||c.reserve[i]));
    const rank=({w,i})=>(w.explosive?8:0)+(c.ammo[i]?4:0)+(w.maxRange>=distance?2:0)+(i===c.slot?1:0);
    const best=choices.sort((a,b)=>rank(b)-rank(a))[0];
    if(!input.smokeProbe&&input.shoot&&distance<=c.guns[3].meleeRange)act('shoot',{weaponId:c.guns[3].id});
    else if(best){
      const {w,i}=best;
      if(i!==c.slot)act('switch_weapon',{slot:i});
      else if(!c.reload&&(!c.ammo[i]||bot.wantsReload))act('reload');
      else if(input.shoot&&distance<=w.maxRange&&c.ammo[i]&&c.fire<=now){
        m.body=bot;m.input={scope:input.scope,at:now};
        act('shoot',{weaponId:w.id});
      }
    }
  }
  bot.weapon=c.guns[c.slot];bot.weaponIdx=c.slot;bot.primaryId=p.primaryId;bot.ammo=c.ammo[c.slot];
  p.castPose=castCode({gadget:c.g,cast:(c.cast-now)/1000});
  if(c.reload)p.motionFlags|=32;
  if(c.slashUntil>now)p.motionFlags|=128;
}
