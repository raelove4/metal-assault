import {GAMEPLAY_CONFIG as cfg} from '../config/gameplay.js';
import {rectOverlap,stepLadder,accelerate,jump,applyGravity,moveBody} from './movement.js';

const fc=cfg.fighter;
export function bodyOf(p){
  return {x:p.x,y:p.y,vx:p.vx,vy:p.vy,w:fc.width,h:fc.height[p.stance],stance:p.stance,
    onGround:!(p.motionFlags&4),onLadder:!!(p.motionFlags&2),dropThroughTimer:0,
    setStance(stance,solids){
      const h=fc.height[stance],y=this.y+this.h-h;
      if(h>this.h&&solids.some(s=>rectOverlap(this.x,y,this.w,h,s.x,s.y,s.w,s.h)))return;
      this.stance=stance;this.h=h;this.y=y;
    }};
}
export function drive(b,input,dt,map,solids,gear){
  b.dropThroughTimer=Math.max(0,b.dropThroughTimer-dt);
  if(gear.bound){b.vx=b.vy=0;b.onLadder=false;return}
  if(!stepLadder(b,input,map,solids)){
    if(gear.roll){
      b.setStance('stand',solids);b.vx=gear.roll*fc.roll.speed;
    }else{
      if(b.onGround&&input.prone!==undefined&&input.prone!==(b.stance==='prone'))
        b.setStance(input.prone?'prone':'stand',solids);
      if(input.down&&b.onGround&&b.stance!=='prone')b.setStance('crouch',solids);
      if(!input.down&&b.stance==='crouch')b.setStance('stand',solids);
      const speed=fc.speed[b.stance]*(b.stance==='stand'?1:gear.mods.stealthMoveMult)*
        (gear.scope?fc.scopedMoveMult:1)*(gear.cast?fc.castingMoveMult:1)*
        (gear.weapon.moveMult||1)*(gear.armor.moveMult||1)*gear.mods.moveMult;
      accelerate(b,input.moveX*speed,dt);
      if(input.jump&&b.onGround)jump(b,input.down,map,solids);
    }
    applyGravity(b,dt);
  }
  moveBody(b,dt,map,solids);
}

// 回执对应服务器已模拟的输入时长。仅重放其后的本机帧，不重发射击、消耗或音效。
export function reconcile(f,p,map,solids){
  if(!p.inputAck||!f.history?.length||!p.alive)return;
  const i=f.history.findIndex(row=>row.seq===p.inputAck);
  if(i<0)return;
  f.history.splice(0,i);
  const b=bodyOf(p);
  b.dropThroughTimer=p.dropLeft||0;
  let skip=p.inputTime||0;
  for(const row of f.history){
    const dt=row.dt-Math.min(skip,row.dt);
    skip=Math.max(0,skip-row.dt);
    if(dt>0)drive(b,row.input,dt,map,solids,row.gear);
  }
  const dx=b.x-f.x,dy=b.y-f.y,dist=Math.hypot(dx,dy);
  const k=dist>36||b.stance!==f.stance||b.onLadder!==f.onLadder?1:.35;
  if(dist>.35){f.x+=dx*k;f.y+=dy*k}
  if(k===1||dist>3){
    for(const key of ['vx','vy','onLadder','onGround','stance','h','dropThroughTimer'])f[key]=b[key];
  }
}

export function bounce(g,dt,map,solids){
  const gc=cfg.grenade;
  g.fuse -= dt; g.vy += cfg.fighter.gravity * gc.gravityMult * dt; g.x += g.vx * dt; g.y += g.vy * dt;
  for (const p of solids) {
    if (g.x > p.x && g.x < p.x + p.w && g.y > p.y && g.y < p.y + p.h) {
      if (g.y - g.vy * dt <= p.y) { g.y = p.y; g.vy *= gc.bounceY; g.vx *= gc.bounceFloorX; }
      else if (g.y - g.vy * dt >= p.y + p.h) { g.y = p.y + p.h; g.vy *= gc.bounceY; }
      else g.vx *= gc.bounceWallX;
    }
  }
  for (const p of map.platforms) {
    if (p.type === 'oneWay' && g.vy > 0 && g.x > p.x && g.x < p.x + p.w && g.y > p.y && g.y - g.vy * dt <= p.y + 4) {
      g.y = p.y; g.vy *= gc.bounceY; g.vx *= gc.bounceFloorX;
    }
  }
  return g.fuse<=0;
}
