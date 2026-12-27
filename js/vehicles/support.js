import {wheelTravel} from './physics.js';
import {gunSocket} from '../config/vehicles.js';
import {finish as f} from './finish.js';

export const support={
 gun:{paint:['#81895f','#50593f','#c5c99b','#363b2d'],gun:89,travel:13},
 medic:{paint:['#c8c7a9','#868e74','#f7f2d4','#4e5849'],r:12,axle:19.5}
};
export function supportParts(type,team,paint=support[type].paint){
 const gun=type==='gun',parts={},[base,shade,light,deep]=paint;
 const {ink,rubber,metal,edge,gold,lens}=f,band=f[team];
 let layer;
 const start=name=>layer=parts[name]=[];
 const p=(color,...points)=>layer.push({color,points});
 const b=(color,x,y,w,h)=>p(color,x,y,x+w,y,x+w,y+h,x,y+h);
 function disc(col,x,y,r,n=18){
  const a=[];
  for(let i=0;i<n;i++){const t=i*2*Math.PI/n;a.push(x+r*Math.cos(t),y+r*Math.sin(t))}
  p(col,...a);
 }
 function panel(x,y,w,h,col=base){
  b(ink,x,y,w,h);b(col,x+1,y+1,w-2,h-2);b(light,x+1,y+1,w-2,.85);b(deep,x+1,y+h-2,w-2,1);
 }
 function bolts(x,y,count,step){
  for(let i=0;i<count;i++){disc(deep,x+i*step,y,1.1,7);b(edge,x+i*step-.6,y-.7,1.2,.9)}
 }
 function vents(x,y,n,h){
  for(let i=0;i<n;i++){b(ink,x+3*i,y,1.7,h);b(edge,x+3*i+1.7,y,.6,h)}
 }
 function stripe(x,y,h){
  b(ink,x-1,y-1,10,h+2);b(band,x,y,5,h);b(band,x+6.5,y,1.7,h);b('#edf8ff',x,y,5,.9);
 }
 start('wheel');
 const r=gun?14:12;
 disc(ink,0,0,r,24);disc(rubber,0,0,r-1.1,24);
 for(let i=0;i<16;i++){
  const a=Math.PI*i/8;
  disc(metal,(r-1.6)*Math.cos(a),(r-1.6)*Math.sin(a),.85,6);
 }
 disc(ink,0,0,r*.71);disc(gun?shade:metal,0,0,r*.6);disc(deep,0,0,r*.47);
 for(let i=0;i<6;i++)disc(edge,Math.cos(i*1.047)*r*.39,Math.sin(i*1.047)*r*.39,.82,6);
 disc(ink,0,0,3.3);disc(base,0,0,2.1);
 if(gun){
  start('outriggers');
  for(const sign of [-1,1]){
   const poly=(col,...q)=>p(col,...q.map((v,i)=>i%2?v:v*sign));
   poly(ink,3,-5,21,-2,51,18,50,23,37,21,9,10);
   poly(shade,6,-3,20,0,48,18,39,18,12,9);
   poly(light,18,0,22,2,44,16,39,14);
   poly(deep,23,6,35,14,33,15,22,10);
   panel(sign*45-8,17,16,7,metal);
   b(ink,sign*45-1,11,2,10);b(edge,sign*45-3,11,6,1.4);
   bolts(27*sign,9,1,0);
  }
  panel(-23,-9,46,18,shade);panel(-13,-17,26,12,metal);
  start('cradle');
  p(ink,-22,-7,-17,-13,20,-13,26,-5,23,6,-24,6);
  p(shade,-20,-6,-16,-11,18,-11,23,-4,21,4,-21,4);
  panel(-15,-12,14,13);stripe(-13,-10,9);
  panel(5,-11,13,12,metal);vents(7,-8,3,5);
  start('tube');
  // 炮尾、复进机、身管、分段箍与制退器
  panel(-19,-7,42,14,metal);panel(-24,-6,9,12,shade);
  b(ink,14,-4.4,67,8.8);b(metal,14,-3.2,67,6.4);b(edge,21,-2.8,56,1.3);
  panel(16,-6,25,12);panel(51,-5,6,10,shade);
  panel(74,-6,15,12,metal);vents(76,-4,3,8);b(ink,87,-5,2,10);
  b(ink,1,4,42,5);b(edge,9,5,32,1.6);panel(-5,3,26,7,shade);
  start('shield');
  p(ink,-20,-13,-6,-19,10,-16,16,-6,12,12,-13,14,-21,3);
  p(base,-18,-12,-6,-17,9,-14,14,-6,10,10,-12,12,-19,3);
  p(shade,-18,-4,-8,-9,5,2,11,1,10,10,-12,12,-18,2);
  p(light,-17,-12,-6,-17,7,-14,-6,-14);
  stripe(-14,-9,15);bolts(-10,9,4,5);
  disc(ink,2,-1,8);disc(metal,2,-1,6);disc(edge,2,-1,3);disc(ink,2,-1,1.5);
  panel(-23,-22,13,8,metal);b(lens,-20,-20,7,2.7);
  b(ink,-17,-15,2,5);
 }else{
  start('van');
  b(ink,-53,1,105,19);b(metal,-19,15,39,3);
  p(ink,-55,-25,10,-25,16,-20,32,-20,44,-6,55,-3,56,13,46,17,-55,15);
  p(base,-53,-23,9,-23,15,-18,31,-18,42,-5,53,-1,54,11,-53,11);
  p(shade,-53,-6,-33,-10,-20,1,-3,-3,16,6,44,6,49,11,-53,11);
  boxRoof();
  panel(-51,-22,58,32);panel(-48,-19,11,25,shade);vents(-46,-16,2,9);
  b(ink,-48,-1,9,2);bolts(-46,4,2,6);
  panel(-34,-21,30,30,'#f0efdf');b('#eb4b3e',-23,-17,8,22);b('#eb4b3e',-30,-10,22,8);
  b(deep,2,-21,1.3,28);b(metal,-1,-13,6,2);
  panel(11,-17,22,27);b(ink,13,-15,17,11);
  p('#254558',14,-14,27,-14,29,-6,14,-6);p('#79b4c9',14,-14,26,-14,14,-8);
  b(lens,14,-14,11,1);p(ink,33,-16,42,-5,33,-5);p('#6299b4',34,-13,39,-6,34,-6);
  b(deep,14,-2,6,1.6);stripe(20,-2,9);
  vents(36,-2,3,5);b(gold,48,0,5,4);b(ink,49,7,9,6);b(edge,50,8,6,1);
  b('#e85a44',-54,3,3,6);b(metal,-56,11,8,5);
  for(const x of [-35,35]){
   p(ink,x-17,16,x-12,7,x+10,7,x+17,16,x+12,16,x+8,10,x-9,10,x-13,16);
   b(edge,x-11,7,20,1);
  }
  function boxRoof(){
   panel(-52,-28,56,5,shade);panel(-46,-31,15,5,metal);
   b(ink,12,-23,17,4);b(ink,14,-28,13,6);b('#904633',15,-27,11,4);
   b(edge,15,-27,10,1);
  }
  start('beacon');b('#ff7845',14,-28,13,5);b('#fff3ba',16,-28,8,2);
  start('supply');b(ink,-18,11,34,6);b('#5aefc3',-16,12,30,3);b('#eafffa',-15,12,26,1);
 }
 return parts;
}

export function supportPose(v,emit,time){
 const a=v.tilt||0,f=v.team==='red'?-1:1,s=Math.sin(a),c=Math.cos(a);
 const body=(name,x=0,y=0,roll=0,show=true)=>emit(name,x*f*c-y*s,x*f*s+y*c,a+roll,show?f:0);
 if(v.type==='gun'){
  const aim=v.aim||0,side=Math.cos(aim)<0?-1:1,offset=(v.recoil||0)*support.gun.travel;
  const o=gunSocket(v);
  body('outriggers');
  emit('cradle',o.x,o.y,0,side);
  emit('tube',o.x-offset*Math.cos(aim),o.y-offset*Math.sin(aim),aim-(side<0?Math.PI:0),side*Math.max(.18,Math.abs(v.yaw??1)));
  emit('shield',o.x,o.y,0,side);
  body('wheel',-5,10);
 }else{
  body('van');
  for(const x of [-35,35])body('wheel',x,support.medic.axle+wheelTravel(v,x*f),v.x/support.medic.r);
  body('beacon',0,0,0,!!v.active&&Math.sin(time*7)>0);
  body('supply',0,0,0,!!v.active);
 }
}
