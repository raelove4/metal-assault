import {GADGETS_DB} from '../config/perks.js';
const ids=['stim','armor_plate','ammo_pack','sonar_pulse'];
// 每种动作 63 帧，0 表示收起。按实际读条同步，打断后立即复位。
export function castCode(f){
 const id=typeof f.gadget==='string'?f.gadget:f.gadget?.id;
 const left=f.cast??f.gadgetCastTimer,i=ids.indexOf(id==="adrenaline"?"stim":id==="shield"?"armor_plate":id==="repair"?"ammo_pack":id);
 if(i<0||!(left>0))return 0;
 return i*63+1+Math.round(62*Math.max(0,1-left/(f.gadgetCastTotal||GADGETS_DB[id].castTime)));
}
export function gadgetPose(f){
 const code=f.isRemote?f.castPose:castCode(f);
 if(code>189&&!GADGETS_DB.sonar_pulse)return null;
 if(!code||code>252||f.car>=0||f.rollTimer>0||f.meleeSlashTimer>0)return null;
 const i=Math.floor((code-1)/63),t=(code-1)%63/62;
 const w=Math.min(1,t*6,(1-t)*6),k=Math.min(1,Math.max(0,(t-.2)*2));
 const press=Math.sin(Math.PI*k);
 const [x,y,rotation]=[
  [.24-.13*press,.04+.05*press,.7],
  [.14,.16-.23*k,.32*(1-k)],
  [.16+.14*k,-.22+.17*press,-.4*k],
  [.27,.18+.04*press,.3-.35*press]
 ][i];
 return {id:ids[i],w,x,y,rotation};
}
export function castHand(hand,gun,c,s,reach,use,torso){
 const x=use.x+torso.position.x-gun.position.x,y=use.y+torso.position.y-gun.position.y;
 hand.position.x+=((c*x+s*y)/reach-hand.position.x)*use.w;
 hand.position.y+=((c*y-s*x)/reach-hand.position.y)*use.w;
}

// 无 WebGL 时沿用相同的手部轨迹与读条。
export function drawCast(c,f){
 const use=gadgetPose(f);
 if(!use?.w)return false;
 c.save();
 c.scale(Math.cos(f.aimAngle??f.aim)<0?-1:1,1);
 const x=use.x*50,y=-use.y*50;
 c.strokeStyle='#162638';c.lineWidth=6;c.beginPath();
 c.moveTo(-5,-4);c.lineTo(1,7);c.lineTo(x,y);c.stroke();
 c.translate(x,y);c.rotate(-use.rotation);c.scale(use.w,use.w);
 const stim=use.id==='stim';
 c.fillStyle='#142030';c.fillRect(-6,-8,12,stim?5:11);
 c.fillStyle=GADGETS_DB[use.id].color;c.fillRect(-5,-7,10,stim?3:8);
 c.fillStyle='#e6f7ff';
 if(stim)c.fillRect(-10,-6,5,1);
 else if(use.id==='ammo_pack')for(const i of [-3,0,3])c.fillRect(i,-6,1,5);
 else if(use.id==='sonar_pulse')c.fillRect(2,-1,2,2);
 else c.fillRect(-3,-6,6,1);
 c.restore();return true;
}
