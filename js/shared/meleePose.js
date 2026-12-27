// 仅控制视觉节奏，伤害在开火帧判定。前摇、挥砍、收刀。
export const SLASH_SECONDS=.29;
const rest={angle:0,x:0,y:0,weight:0};
function ease(t){
  t=Math.max(0,Math.min(1,t));
  return t*t*(3-2*t);
}
export function slashPose(seconds){
  if(!(seconds>0))return rest;
  const t=1-seconds/SLASH_SECONDS;
  const up=ease(t/.19),cut=ease((t-.19)/.43),back=ease((t-.62)/.38);
  const weight=up-back;
  return {weight,angle:1.08*weight-2.23*(cut-back),
    x:.39*Math.sin(Math.PI*cut)+.16*(cut-back)-.055*(up-cut),
    y:.16*weight-.25*(cut-back)};
}
export function guardHand(hand,gun,c,s,reach,weight){
  const x=.11-gun.position.x,y=.035-gun.position.y;
  hand.position.x+=weight*((c*x+s*y)/reach-hand.position.x);
  hand.position.y+=weight*((c*y-s*x)/reach-hand.position.y);
}
