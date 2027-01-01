import {meleeWeapons,duration} from '../config/melee.js';
// 表现按起手、有效段与收势分段插值，判定独立于渲染帧率。
export const SLASH_SECONDS=.29;
const rest={angle:0,x:0,y:0,weight:0};
function ease(t){
  t=Math.max(0,Math.min(1,t));
  return t*t*(3-2*t);
}
export function slashPose(seconds,id){
  if(!(seconds>0))return rest;
  const w=meleeWeapons[id]||meleeWeapons.knife,t=duration(w)-seconds;
  if(t<1e-8)return rest;
  const up=w.windup?ease(t/w.windup):ease(t/(.19*SLASH_SECONDS));
  const cut=w.windup?ease((t-w.windup)/w.active):ease((t/SLASH_SECONDS-.19)/.43);
  const back=w.windup?ease((t-w.windup-w.active)/w.recovery):ease((t/SLASH_SECONDS-.62)/.38);
  const amplitude=({hammer:1.23,saber:.87,axe:1.12,baton:.74})[id]||1;
  const weight=up-back;
  return {weight,angle:amplitude*(1.08*weight-2.23*(cut-back)),
    x:(id==='saber'?.52:.39)*Math.sin(Math.PI*cut)+.16*(cut-back)-.055*(up-cut),
    y:.16*weight-.25*(cut-back)};
}
export function guardHand(hand,gun,c,s,reach,weight){
  const x=.11-gun.position.x,y=.035-gun.position.y;
  hand.position.x+=weight*((c*x+s*y)/reach-hand.position.x);
  hand.position.y+=weight*((c*y-s*x)/reach-hand.position.y);
}
