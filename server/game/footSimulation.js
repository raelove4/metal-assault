import {duration} from '../../js/config/melee.js';
import {sweep,swing,advanceSwing} from '../../js/shared/melee.js';
import {GAMEPLAY_CONFIG as cfg} from '../../js/config/gameplay.js';
import {ARMORS_DB} from '../../js/config/weapons.js';
import {getMapData} from '../../js/config/maps.js';
import {bodyOf,drive,bounce} from '../../js/shared/footMotion.js';
import {muzzlePoint,traceShot,entry} from '../../js/shared/hitbox.js';
import {advanceFire} from '../../js/shared/tactical.js';
import {castCode} from '../../js/shared/gadgetPose.js';
const fc=cfg.fighter,gc=cfg.grenade;
const idle={moveX:0},height=p=>fc.height[p.stance]||fc.height.stand;
const center=p=>({cx:p.x+fc.width/2,cy:p.y+(p.stance==='prone'?10:height(p)*.42),aimAngle:p.aimAngle});
export function terrain(r){
  if(!r.floor){
    const map=getMapData(r.state.resolvedMapId);
    r.floor={map,base:map.platforms.filter(s=>s.type==='solid'),doors:map.doors.map(d=>({...d,open:0,hold:0})),
      barrels:map.barrels.map(b=>({...b,alive:true})),bullets:[],grenades:[]};
  }
  return r.floor;
}
function solids(r,dt=0){
  const t=terrain(r),list=t.base.slice(),d=cfg.interactables.door;
  for(const door of t.doors){
    if(dt){
      const near=[...r.state.players.values()].some(p=>p.alive&&Math.abs(p.x+13-door.x-door.w/2)<d.triggerDist&&
        p.y+height(p)>door.y&&p.y<door.y+door.h);
      door.hold=near?d.holdTime:Math.max(0,door.hold-dt);
      door.open=Math.min(1,Math.max(0,door.open+dt*(door.hold?d.openSpeed:-d.closeSpeed)));
    }
    const h=door.h*(1-door.open);
    if(h>8)list.push({...door,h,isDoor:true});
  }
  return list.concat(r.fields.filter(z=>z.kind==='shield'&&z.hp>0));
}
export function input(r,client,d){
  const p=r.state.players.get(client.sessionId);
  if(r.state.matchState!=='playing'||!p?.alive||!Number.isSafeInteger(d?.seq)||d.seq<=0||
    !Number.isFinite(d.angle)||![-1,0,1].includes(d.moveX))return;
  const m=r.getMeta(p.id);
  if(r.arms&&d.epoch!==m.combat?.epoch)return;
  if(d.seq<=(m.input?.seq||p.inputAck||0))return;
  // 只保存最新输入。短按跳跃保留到下一次模拟，输入包数量不影响物理时间。
  p.aimAngle=d.angle;
  m.input={seq:d.seq,moveX:d.moveX,down:d.down===true,up:d.up===true,scope:d.scope===true,
    heldJump:d.jump===true,jump:d.jump===true||!!m.jumpPending,prone:d.prone===true,at:Date.now()};
  m.jumpPending ||= d.jump===true;
}
export function respawn(p,m){
  m.body=m.input=null;m.jumpPending=false;
  p.inputAck=p.inputTime=p.dropLeft=0;p.stance='stand';p.vx=p.vy=0;
}
function walk(r,p,m,dt,walls,now){
  const c=m.combat,b=m.body??=bodyOf(p),i=m.input;
  const cmd=i&&now-i.at<280?i:idle;
  if(i&&i.seq!==p.inputAck){p.inputAck=i.seq;p.inputTime=0}
  p.inputTime=Math.min(.5,p.inputTime+dt);
  const w=c.guns[c.slot],roll=m.rollUntil>now?m.rollDir:0;
  const scope=!!(cmd.scope&&w.hasScope&&!c.reload&&!c.cast&&!roll);
  drive(b,cmd,dt,r.floor.map,walls,{weapon:w,armor:ARMORS_DB[c.kit.armorId],mods:c.mods,cast:c.cast,scope,roll,bound:m.bound>now});
  if(m.jumpPending){m.jumpPending=false;if(i)i.jump=i.heldJump}
  if(b.onLadder)m.rollUntil=0;
  for(const k of ['x','y','vx','vy','stance'])p[k]=b[k];
  p.dropLeft=b.dropThroughTimer;
  p.motionFlags=1|(b.onLadder?2:0)|(b.onGround?0:4)|(roll?(roll<0?24:8):0)|
    (c.reload?32:0)|(w.silentRadar?64:0)|(c.slashUntil>now?128:0);
  p.castPose=castCode({gadget:c.g,cast:Math.max(0,(c.cast-now)/1000)});
}
export function beginSwing(r,p,c,w,angle,now,walls){
  p.meleeId=w.id;p.swingSeq=(p.swingSeq||0)+1;
  c.slashUntil=now+duration(w)*1000;c.bloom=0;
  c.swing=swing(w,angle);c.swing.at=now;
  tickSwing(r,p,c,now,walls);
}
function tickSwing(r,p,c,now,walls){
  const s=c?.swing;
  if(!s)return;
  if(!p.alive||p.motionFlags&10){c.swing=null;return}
  advanceSwing(s,Math.max(0,now-s.at)/1000,(w,inside)=>{
    const {cx,cy}=center(p);
    return sweep(cx,cy,walls,inside,[...r.state.players.values()].filter(v=>v.alive&&v.team!==p.team),center,
      v=>r.applyDamage(p,v,w.dmg,w.short,false,cfg.combat.meleeApDmgMult,false,null,w.id),z=>r.hitShield(z,w.dmg));
  });
  s.at=now;
  if(s.done)c.swing=null;
}
export function shoot(r,p,m,c,w,d,now,client){
  p.aimAngle=d.angle;
  const walls=solids(r);
  if(w.isMelee){beginSwing(r,p,c,w,d.angle,now,walls);return}
  const {x,y}=muzzlePoint(center(p),w.len+6,walls);
  const b=m.body??bodyOf(p);
  const mult=b.onLadder?2.8:!b.onGround?4.2:Math.abs(p.vx)>40?2:p.stance==='crouch'?.5:p.stance==='prone'?.25:1;
  const bloom=Math.max(0,(c.bloom||0)-(now-(c.bloomAt||now))*.00022);
  const scope=w.hasScope&&m.input?.scope&&now-m.input.at<280;
  const spread=scope?(b.onGround ? .0005 : .08):Math.min(w.maxSpread*1.4,w.baseSpread*mult*c.mods.spreadMult+bloom);
  c.bloom=Math.min(w.maxSpread,bloom+w.bloomPerShot*c.mods.bloomMult);c.bloomAt=now;
  const angles=[];
  for(let i=0;i<(w.pellets||1);i++){
    const a=d.angle+(Math.random()-.5)*spread*2;
    angles.push(a);
    r.floor.bullets.push({p,w,x,y,dx:Math.cos(a),dy:Math.sin(a),seen:new Set(),
      left:Math.min(w.maxRange||950,w.speed*(w.bulletLife||1.1))});
  }
  r.broadcast('shoot',{x,y,angles,angle:d.angle,weaponId:w.id,suppressed:!!w.silentRadar,
    revealSec:w.silentRadar?0:cfg.radar.firingRevealSec*c.mods.radarRevealMult,senderId:p.id},{except:client});
  client.send?.('trajectory',{launchId:d.launchId,x,y,angles,speed:w.speed});
}
function barrelHit(r,p,w,index,now){
  const br=r.floor.barrels[index],cfgB=cfg.interactables.barrel;
  const hp=(r.barrelHp.get(index)??cfgB.hp)-w.dmg;
  if(hp>0){r.barrelHp.set(index,hp);return}
  r.barrelHp.delete(index);r.barrelCooldowns.set(index,now+cfgB.respawnTime*1000);br.alive=false;
  const x=br.x+br.w/2,y=br.y+br.h/2;
  r.broadcast('barrel_boom',{idx:index,x,y});
  r.applyBlast(p,x,y,cfgB.explosionRadius,cfgB.explosionDmg,'油桶','barrel');
}
function fly(r,b,dt,walls,people,now){
  const {w,p,x,y}=b,t=r.floor;
  if(r.state.players.get(p.id)!==p)return false;
  const step=Math.min(b.left,dt*w.speed),dx=b.dx*step,dy=b.dy*step;
  for(const hit of traceShot(x,y,dx,dy,p,people,walls,t.barrels,b.seen)){
    if(hit.kind==='barrel')barrelHit(r,p,w,hit.index,now);
    else if(w.explosive){
      const bx=x+dx*hit.t,by=y+dy*hit.t;
      r.broadcast('detonate',{x:bx,y:by,radius:w.splashRadius});
      r.applyBlast(p,bx,by,w.splashRadius,w.dmg,w.short,w.id);
    }else if(hit.kind==='wall'){
      if(hit.shield)r.hitShield(hit.shield,w.dmg);
    }else{
      b.seen.add(hit.target.id);
      r.applyDamage(p,hit.target,w.dmg,w.short,hit.head,w.apDmgMult||1,false,w.headshotMult,w.id);
      if(w.pierce&&r.state.matchState==='playing')continue;
    }
    return false;
  }
  b.x+=dx;b.y+=dy;b.left-=step;
  return b.left>0&&b.x>=0&&b.x<=t.map.width&&b.y>=0&&b.y<=t.map.height;
}
export function toss(r,p,kind,d,client){
  const {cx:x,cy:y}=center(p),a=d.angle;
  const vx=Math.cos(a)*gc.throwSpeed+p.vx*gc.inheritVx,vy=Math.sin(a)*gc.throwSpeed+gc.liftVy;
  const g={x,y,vx,vy,kind,launchId:d.launchId,senderId:p.id};
  terrain(r).grenades.push({...g,owner:p,fuse:gc.fuse});
  r.broadcast('grenade',g,{except:client});
}
export function simulate(r,dt,now){
  const t=terrain(r),people=[...r.state.players.values()];
  for(const [idx,time] of r.barrelCooldowns)if(time<=now){t.barrels[idx].alive=true;r.barrelCooldowns.delete(idx)}
  const n=Math.ceil(dt*60);
  for(let i=0;i<n&&r.state.matchState==='playing';i++){
    const h=dt/n,walls=solids(r,h);
    r.botSim.solids=walls;
    for(const p of people)if(p.alive&&!p.isBot){
      const m=r.getMeta(p.id);
      if(m.combat)walk(r,p,m,h,walls,now);
    }
    if(!i)for(const p of people){
      const c=p.isBot&&!r.arms?r.botSim.bots?.get(p.id):r.getMeta(p.id).combat;
      if(c?.swing)tickSwing(r,p,c,now,walls);
    }
    t.bullets=t.bullets.filter(b=>r.state.matchState==='playing'&&fly(r,b,h,walls,people,now));
    t.grenades=t.grenades.filter(g=>{
      if(r.state.matchState!=='playing'||r.state.players.get(g.senderId)!==g.owner)return false;
      if(g.kind==='fire'){
        const bodies=people.filter(p=>p.alive).map(p=>({id:p.id,x:p.x,y:p.y,w:fc.width,h:height(p)}));
        if(!advanceFire(g,h,t.map.platforms,bodies.concat(walls.filter(s=>s.isDoor||s.kind==='shield'))))
          return g.flight<=4.5&&g.y<=t.map.height+80;
      }else if(!bounce(g,h,t.map,walls))return true;
      r.detonate(g);return false;
    });
  }
}
