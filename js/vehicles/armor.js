import {wheelTravel} from './physics.js';
import {support,supportParts,supportPose} from './support.js';
import {weather} from './finish.js';
import {aircraft,airParts,airPose,gunPose} from './airframe.js';
import {palette,displayId} from '../config/vehicleSkins.js';
import {chassis,partsFor} from './armorParts.js';
import {vehicles} from '../config/vehicles.js';

export const armored=type=>Object.hasOwn(chassis,type);
export const modeled=type=>armored(type)||Object.hasOwn(aircraft,type)||Object.hasOwn(support,type);
const library=new Map();
export function blueprint(type,team,skin){
 const id=displayId(type,skin),key=type+'/'+team+'/'+id;
 if(!library.has(key)){
  const build=armored(type)?partsFor:aircraft[type]?airParts:supportParts;
  const paint=palette(type,id)??(chassis[type]||aircraft[type]||support[type]).paint;
  library.set(key,weather(build(type,team,paint),paint));
 }
 return library.get(key);
}
// 以车身为原点。炮塔轴心与 Battle.input 中的弹道起点一致。
// chassis 朝向与射界分离，倒车不改变车头方向。
export function pose(v,emit,time=0){
 if(support[v.type])return supportPose(v,emit,time);
 if(aircraft[v.type])return airPose(v,emit,time);
 const spec=chassis[v.type],tilt=v.tilt||0,aim=v.aim||0;
 const facing=v.team==='red'?-1:1,side=Math.cos(aim)<0?-1:1;
 const sin=Math.sin(tilt),cos=Math.cos(tilt),mountY=-vehicles[v.type].h*.34;
 const recoil=(v.recoil||0)*spec.travel;
 const body=(name,x=0,y=0,roll=0)=>emit(name,x*facing*cos-y*sin,x*facing*sin+y*cos,tilt+roll,facing);
 body('frame');
 if(spec.track)body('tread',-((v.x*facing)%6+6)%6+3);
 if(!spec.track)body('hull');
 for(const x of spec.wheels)body('wheel',x,spec.axle+wheelTravel(v,x*facing),v.x/spec.r);
 if(spec.track)body('hull');
 emit('turret',0,mountY,tilt,side);
 const angle=side===1?aim:aim-Math.PI;
 const reach=Math.max(.18,Math.abs(v.yaw??1));
 emit('tube',-Math.cos(aim)*recoil,mountY-Math.sin(aim)*recoil,angle,side*reach);
 emit('mount',0,mountY,angle,side);
 if(spec.track)emit('mark',-13*side*cos,mountY-13*side*sin,tilt,1);
 else {
  const x=(v.type==='apc'?10.5:6.5)*facing,y=v.type==='apc'?-5:-.2;
  emit('mark',x*cos-y*sin,x*sin+y*cos,tilt,1);
 }
}
export function drawArmor(c,v,time=0){
 const plates=blueprint(v.type,v.team,v.skin);
 c.save();c.translate(v.x,v.y);
 pose(v,(part,x,y,a,flip)=>{
  if(!flip)return;
  c.save();c.translate(x,y);c.rotate(a);c.scale(flip,1);
  for(const {color,points} of plates[part]){
   c.beginPath();c.moveTo(points[0],points[1]);
   for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1]);
   c.closePath();c.fillStyle=color;c.fill();
  }
  c.restore();
 },time);
 c.restore();
}
export function accents(c,v){
 const air=aircraft[v.type],spec=air||chassis[v.type]||support[v.type],h=vehicles[v.type].h;
 if(!air){
 c.save();c.translate(v.x,v.y);c.rotate(v.tilt);
 c.fillStyle='#09121d88';c.beginPath();c.ellipse(0,h*.5,vehicles[v.type].w*.55,4,0,0,Math.PI*2);c.fill();c.restore();
 }
 if(spec.gun&&v.recoil>.19&&Math.abs(v.yaw??1)>.98){
  const g=air?gunPose(v):{x:0,y:-h*.34};
  c.save();c.translate(v.x+g.x,v.y+g.y);c.rotate(v.aim);c.translate(spec.gun-(air?0:v.recoil*spec.travel),0);
  const flash=v.recoil>.5?1:.48;c.scale(flash,flash);
  c.beginPath();c.moveTo(0,0);c.lineTo(14,-8);c.lineTo(11,-3);c.lineTo(33,0);
  c.lineTo(12,3);c.lineTo(16,8);c.closePath();c.fillStyle='#ffba3f';c.fill();
  c.fillStyle='#fff8d7';c.fillRect(0,-1.7,16,3.4);c.restore();
 }
}
