import {gunSocket} from '../config/vehicles.js';
// 侧视图共用板件，机头和舱门的武器独立于机体。
export const aircraft={
 apache:{paint:['#6f784f','#484f34','#b7bb81','#30372b'],hub:-8,tail:-134,radius:124,gun:35},
 hawk:{paint:['#536973','#364856','#93aeb4','#25323b'],hub:-5,tail:-140,radius:134,gun:44}
};
export function airParts(type,team,paint=aircraft[type].paint){
 const cargo=type==='hawk',spec=aircraft[type],parts={};
 const [base,shade,light,deep]=paint;
 const ink='#101822',metal='#4d5d64',steel='#a6b9bd',gold='#ffbc4d',band=team==='red'?'#ff5146':'#279aff';
 let layer;
 const start=name=>layer=parts[name]=[];
 const poly=(color,...points)=>layer.push({color,points});
 const box=(color,x,y,w,h)=>poly(color,x,y,x+w,y,x+w,y+h,x,y+h);
 function circle(col,x,y,r,n=14){
  const pts=[];
  for(let i=0;i<n;i++){const a=i*Math.PI*2/n;pts.push(x+r*Math.cos(a),y+r*Math.sin(a))}
  poly(col,...pts);
 }
 function grille(x,y,n,h){
  for(let j=0;j<n;j++){box(ink,x+j*3,y,2,h);box(light,x+2+j*3,y,.62,h)}
 }
 function glass(x,y,w,h){
  box(ink,x,y,w,h);box('#203a4b',x+1.4,y+1.4,w-2.8,h-2.8);
  poly('#4f8297',x+2,y+2,x+w-2,y+2,x+2,y+h-2);
  box('#ade6ee',x+2,y+2,w-4,1);
 }
 start('airTail');
 const t=spec.tail;
 poly(ink,-38,8,t-1,-15,t-13,-49,t+2,-49,t+23,-26,-30,-17);
 poly(base,-46,4,t+1,-17,t-10,-47,t+1,-47,t+21,-24,-46,-16);
 poly(shade,-44,4,t+1,-17,t+10,-20,-48,-8);
 poly(light,t+15,-23,-52,-17,-56,-14,t+17,-21);
 poly(deep,-103,-20,-88,-18,-80,-6,-95,-10);
 poly(ink,t-6,-14,t+23,-17,t+34,-8,t+3,-10);
 box(band,t-9,-47,10,4);
 for(const x of [-108,-102])poly(band,x,-22,x+3,-22,x+1,-11,x-2,-12);
 start('gear');
 for(const x of cargo?[-51,39]:[-104,33]){
  const rear=x<0&&!cargo,y=rear?5:cargo?25:21;
  const top=rear?-14:7;
  poly(ink,x-2,y,x+4,top,x+10,top,x+2,y);
  box(steel,x+3,top+1,2,(y-top)*.6);
  circle(ink,x,y,rear?4:6.5);circle(metal,x,y,rear?2:4);circle(steel,x,y,1.65);
 }
 const h=spec.hub;
 box(ink,h-4,-51,8,19);box(steel,h-2,-50,2,16);
 box(ink,h-12,-46,24,4);box(metal,h-9,-45,18,1.2);
 start('fuselage');
 if(cargo){
  poly(ink,-76,-16,-52,-32,26,-32,56,-21,79,2,75,15,48,23,-47,22,-69,7);
  poly(base,-73,-15,-51,-30,25,-30,55,-19,76,3,72,13,48,20,-46,19,-66,5);
  poly(shade,-71,-13,-44,-17,-34,8,43,7,72,2,70,13,46,18,-45,18);
  poly(deep,-54,12,57,12,46,20,-43,19);
  poly(light,-52,-29,25,-29,53,-19,23,-25,-52,-26);
  glass(-56,-16,15,16);glass(15,-21,20,21);
  poly(ink,37,-21,54,-17,70,0,37,0);
  poly('#34627a',39,-18,53,-15,66,-2,39,-2);
  poly('#90d6e9',40,-17,52,-14,59,-7,40,-12);
  box(ink,-38,-23,50,40);box('#202c33',-36,-21,46,35);
  box(deep,-33,-18,18,27);box(metal,-36,11,45,3);
  box(light,-40,-24,54,2);box(metal,7,-19,3,31);
  box(band,16,3,18,4);box(steel,39,3,6,1.6);
  box(ink,-42,18,61,4);box(steel,-40,18,56,1.2);
  grille(-68,-10,3,8);
 }else{
  poly(ink,-69,-10,-51,-27,1,-30,22,-23,40,-19,58,-4,70,-2,74,8,63,15,33,19,-32,17);
  poly(base,-65,-9,-50,-25,0,-28,21,-21,39,-17,57,-2,69,0,71,7,61,13,32,17,-32,15);
  poly(shade,-55,-8,-19,-13,-1,3,68,3,66,9,31,15,-31,13);
  poly(deep,-49,-1,12,8,56,6,44,14,-32,14);
  // 双座串列驾驶舱
  poly(ink,-8,-25,5,-25,23,-10,17,-1,-12,-3);
  poly('#30516a',-6,-23,4,-23,20,-10,15,-4,-9,-5);
  poly('#93d6e9',-5,-22,3,-22,12,-14,-7,-18);
  poly(ink,18,-19,38,-16,56,0,20,0);
  poly('#335d72',21,-17,37,-14,51,-2,23,-2);
  poly('#95d9ed',22,-16,35,-13,43,-6,24,-10);
  poly(light,8,-27,38,-19,44,-13,34,-17,16,-21);
  box(band,19,3,17,3);circle(ink,66,8,8);circle(metal,66,8,6);circle('#69dbf0',68,7,3);
  poly(ink,-52,-5,-5,-7,15,4,-49,7);poly(shade,-48,-3,-6,-5,7,3,-46,5);
 }
 box(gold,cargo?69:53,6,5,2);
 for(let i=0;i<6;i++)box(light,18+i*5,11,1.3,1.2);
 start('engine');
 poly(ink,-65,-24,-52,-39,-18,-39,8,-30,6,-22,-53,-17);
 poly(base,-61,-25,-51,-37,-19,-37,4,-30,4,-24,-52,-19);
 poly(shade,-59,-24,-43,-29,-28,-30,-12,-24,-51,-20);
 box(light,-50,-37,31,1.8);box(ink,-65,-33,16,9);box(metal,-63,-31,13,5);
 grille(-45,-34,6,8);box(band,-23,-34,5,9);
 if(!cargo){
  // 翼下挂架及火箭巢
  box(ink,-38,0,7,12);box(ink,-9,0,7,13);
  poly(ink,-48,5,-16,5,-9,11,-16,18,-47,18,-51,12);
  box(metal,-47,7,30,9);box(steel,-45,8,25,1.6);box(gold,-38,7,3,9);
  circle(ink,-16,11.5,7.5);circle(metal,-16,11.5,6);
  for(let j=0;j<6;j++)circle(ink,-16+3.8*Math.cos(j*1.047),11.5+3.8*Math.sin(j*1.047),1.45,7);
  circle(ink,-16,11.5,1.5);
 }
 start('passenger');
 box(ink,-5,-5,10,10);circle('#998754',0,-2,4);box('#abdfe6',-2,-2,5,1.6);box(band,-4,3,9,2);
 start('chin');
 box(ink,-4,-5,spec.gun*.52,10);box(metal,0,-3,10,5);
 box(ink,8,-2.6,spec.gun-8,5);box(steel,10,-1.7,spec.gun-13,1.4);
 box(ink,spec.gun-6,-3.4,6,7);box(gold,10,-4,2.5,8);
 circle(ink,0,0,6);circle(metal,0,0,4);circle(steel,0,0,2);
 start('tailFan');
 for(const sign of [-1,1]){
  box(ink,sign*2,-2.2,sign*18,4.4);box(light,sign*16,-2.2,sign*3,4.4);
  box(ink,-2.2,sign*2,4.4,sign*18);box(light,-2.2,sign*16,4.4,sign*3);
 }
 circle(metal,0,0,4);circle(steel,0,0,2);
 start('blade');
 const r=spec.radius;
 poly(ink,-r,-2,-24,-2,0,-1,25,-2,r,-2,r,2,24,2,0,1,-25,2,-r,2);
 box(steel,-r+2,-2,2*r-4,.85);
 for(const x of [-r+3,r-10])box(gold,x,-2,7,4);
 start('hub');
 box(ink,-10,-4,20,8);box(steel,-8,-3,16,2);box(metal,-6,-7,12,4);
 if(!cargo){
  box(ink,-2,-12,4,7);poly(ink,-12,-11,-7,-17,7,-17,12,-11,9,-8,-9,-8);
  box(base,-8,-14,16,4);box(light,-6,-15,12,1.6);
 }
 return parts;
}
export function airPose(v,emit,time){
 const spec=aircraft[v.type],hawk=v.type==='hawk',f=v.team==='red'?-1:1;
 const a=v.tilt||0,c=Math.cos(a),s=Math.sin(a);
 const part=(name,x=0,y=0,rot=0,scale=1)=>emit(name,x*f*c-y*s,x*f*s+y*c,a+rot,f*scale);
 part('airTail');part('gear');part('fuselage');part('engine');
 if(hawk)for(let i=1;i<5;i++)part('passenger',-35+i*9,-6,0,v.crew?.[i]?1:0);
 part('tailFan',spec.tail,-35,time*33*f);
 const phase=time*12+(v.id||0)*.47;
 for(const t of [phase,phase+Math.PI/2]){
  const dx=Math.cos(t),dy=Math.sin(t)*.052;
  part('blade',spec.hub,-52,Math.atan2(dy,dx)*f,Math.hypot(dx,dy));
 }
 part('hub',spec.hub,-52);
 const gun=gunPose(v);
 emit('chin',gun.x,gun.y,gun.angle,gun.side);
}
export function gunPose(v){
 const {x,y}=gunSocket(v),aim=v.aim||0,side=Math.cos(aim)<0?-1:1;
 return {x:x-Math.cos(aim)*(v.recoil||0)*3,
  y:y-Math.sin(aim)*(v.recoil||0)*3,angle:aim-(side<0?Math.PI:0),side};
}
