// 共用侧视图零件。以世界像素定义轮廓，坐标向右、向下；后画的板件在外层。
export const chassis={
 tank:{wheels:[-43,-26,-9,8,25,42],r:8.4,axle:19.4,gun:96,travel:10,track:true,
  paint:['#b69f72','#776949','#e7d39a','#514f40']},
 apc:{wheels:[-42,-15,15,42],r:12.4,axle:17,gun:62,travel:4,
  paint:['#7d9272','#475e52','#b5c69a','#303e39']},
 jeep:{wheels:[-32,32],r:13,axle:13,gun:44,travel:2,
  paint:['#bc874b','#835730','#ffcb79','#4a4134']}
};
const ink='#111924',rubber='#212c35',steel='#576570',edge='#9ba9a9',lens='#8be6ee',brass='#ffc15c';
const digits=['1111110','0110000','1101101','1111001','0110011','1011011','1011111','1110000','1111111','1111011'];
export function partsFor(type,team,paint=chassis[type].paint){
 const spec=chassis[type],tank=type==='tank',apc=type==='apc';
 const [base,shade,light,deep]=paint,band=team==='blue'?'#279aff':'#fa5041';
 const parts={};let plates;
 function start(name){plates=parts[name]=[]}
 function poly(color,...points){plates.push({color,points})}
 function box(color,x,y,w,h){poly(color,x,y,x+w,y,x+w,y+h,x,y+h)}
 function line(color,x,y,u,v,width=1){
  const m=width/2/Math.hypot(u-x,v-y),a=(y-v)*m,b=(u-x)*m;
  poly(color,x+a,y+b,u+a,v+b,u-a,v-b,x-a,y-b);
 }
 function circle(color,x,y,r,n=16){
  const pts=[];
  for(let i=0;i<n;i++){const a=i*Math.PI*2/n;pts.push(x+r*Math.cos(a),y+r*Math.sin(a))}
  poly(color,...pts);
 }
 function bevel(x,y,w,h,col=base){
  box(ink,x,y,w,h);box(col,x+1,y+1,w-2,h-2);box(light,x+1,y+1,w-2,.85);box(deep,x+1,y+h-2,w-2,1);
 }
 function vents(x,y,count,step,h){
  for(let i=0;i<count;i++){box(ink,x+i*step,y,1.65,h);box(edge,x+i*step+1.65,y,.55,h)}
 }
 function bolts(x,y,n,step){
  for(let i=0;i<n;i++){box(deep,x+i*step,y,1.8,2);box(light,x+i*step,y,1.3,.9)}
 }
 function id(text,x,y,s){
  const segs=[[0,0,3,1],[2,0,1,3],[2,2,1,3],[0,4,3,1],[0,2,1,3],[0,0,1,3],[0,2,3,1]];
  for(const digit of text){
   segs.forEach(([u,v,w,h],i)=>{if(digits[digit][i]==='1')box('#fff3ce',x+u*s,y+v*s,w*s,h*s)});
   x+=4*s;
  }
 }
 function window(x,y,w,h){
  box(ink,x,y,w,h);box('#264258',x+1.3,y+1.3,w-2.6,h-2.6);
  poly('#487692',x+1.3,y+1.3,x+w-2,y+1.3,x+2,y+h-2);
  line(lens,x+2,y+1.6,x+w-2,y+1.6);
 }
 function stripe(x,y,h){
  box(ink,x-1,y,10,h);box(band,x,y,5,h);box(band,x+6.4,y,2,h);
  box('#fff6dd',x,y,5,1.2);
 }
 start('frame');
 if(tank){
  poly(ink,-65,1,65,1,64,16,50,30,-50,30,-65,16);
  poly(steel,-62,6,62,6,61,15,49,28,-49,28,-62,15);
  poly(rubber,-59,7,59,7,57,16,47,26,-47,26,-57,16);
  for(const x of [-54,54]){circle(ink,x,12,7);circle(shade,x,12,5);circle(steel,x,12,3)}
  for(let i=0;i<4;i++)for(const side of [-1,1])line(edge,side*(51+i*3),27-i*3,side*(53+i*3),29-i*3,1.6);
 }else{
  box(ink,apc?-55:-44,1,apc?110:88,16);
  box(steel,-23,12,46,3);
  for(const x of spec.wheels)line(shade,x-7,9,x,spec.axle,4);
 }
 start('wheel');
 const r=spec.r;
 circle(ink,0,0,r,24);circle(rubber,0,0,r-.95,24);
 for(let i=0;i<(tank?6:14);i++){
  const a=i*Math.PI*2/(tank?6:14);
  line(steel,(r-2.5)*Math.cos(a),(r-2.5)*Math.sin(a),(r-.6)*Math.cos(a+.09),(r-.6)*Math.sin(a+.09),1.35);
 }
 circle(ink,0,0,r*.71);circle(tank?base:steel,0,0,r*.61);circle(deep,0,0,r*.48);
 for(let j=0;j<5;j++){const a=j*1.257;circle(edge,Math.cos(a)*r*.39,Math.sin(a)*r*.39,.76,6)}
 circle(ink,0,0,r*.26);circle(base,0,0,r*.16);
 if(tank){
  start('tread');
  for(let i=-8;i<=7;i++){box(ink,i*6,27.4,5,3);box('#988971',i*6,28,4,1.1)}
 }
 start('hull');
 if(tank){
  poly(ink,-67,-9,-47,-13,32,-13,67,-1,66,11,-64,11);
  poly(base,-65,-7,-46,-11,31,-11,64,0,62,8,-62,8);
  poly(shade,-64,-1,-37,-9,-13,-10,-25,5,-61,4);
  poly(light,22,-10,32,-10,61,-.5,40,-2);
  line(light,-62,-7,-42,-11,1.6);vents(-58,-7,6,3,5);
  bevel(-39,-15,17,5,steel);
  for(let i=0;i<6;i++){
   const x=-61+i*20;bevel(x,-1,21,14,i===1||i===4?shade:base);
   poly(i%2?deep:shade,x+2,10,x+6,3,x+13,3,x+18,6,x+19,10);
   bolts(x+2,1,2,14);line(light,x+9,8,x+12,7,.8);
  }
  stripe(-39,-.5,12);box(brass,57,-2,7,3);
  line(ink,-50,-9,-57,-39,1.4);box(ink,-57.8,-40,2,3);
 }else if(apc){
  poly(ink,-60,-18,-47,-22,26,-22,59,-3,60,7,52,15,-57,15);
  poly(base,-58,-16,-45,-20,25,-20,57,-2,56,5,49,12,-55,12);
  poly(shade,-56,-7,-38,-17,-29,-8,-5,-9,5,3,24,-6,39,2,24,11,-55,11);
  poly(deep,-52,2,-13,6,12,1,36,5,55,2,49,11,-55,12);
  line(light,-47,-19,25,-19,1.5);line(light,26,-19,55,-2,2);
  bevel(-53,-14,16,15,shade);vents(-50,-11,4,3,8);
  bevel(-32,-15,20,19);window(-29,-12,14,6);box(ink,-19,-4,5,1.5);
  stripe(-8,-12,15);
  window(21,-15,12,9);poly('#24455d',34,-13,50,-4,36,-4);box(brass,48,-1,7,3);
  for(const x of spec.wheels){line(ink,x-12,9,x-7,3,3);line(ink,x-7,3,x+7,3,3);line(ink,x+7,3,x+12,9,3);line(light,x-7,2,x+6,2)}
  line(ink,-49,-19,-54,-45,1.3);bolts(-35,0,4,9);
 }else{
  poly(ink,-51,-9,-35,-12,-27,-23,15,-23,28,-10,49,-6,52,9,42,12,-49,12);
  poly(base,-49,-7,-32,-10,-26,-21,14,-21,26,-8,47,-5,49,7,-48,9);
  box(ink,-49,-12,7,24);box(steel,-48,-10,2,17);
  bevel(-25,-21,20,30);bevel(-5,-21,23,30);
  window(-23,-19,16,11);window(-3,-19,18,11);
  poly('#1b3848',18,-17,26,-8,18,-8);
  line(lens,17,-18,24,-10,1.2);line(light,25,-8,46,-4,1.8);
  for(const x of [-23,-3]){box(ink,x,-6,6,1.5);bolts(x,5,2,12)}
  stripe(-39,-8,12);vents(28,-4,4,3,4);
  for(const x of [-32,32]){
   poly(ink,x-16,10,x-11,0,x+10,0,x+16,10,x+12,10,x+8,4,x-9,4,x-13,10);
   line(light,x-10,1,x+9,1);
  }
  box(ink,43,4,11,5);box(brass,44,-3,5,5);box('#ed6340',-49,2,3,4);
  line(ink,-34,-11,-39,-40,1.35);bevel(-30,-25,47,5,shade);
 }
 // 高光、排气槽、侧面擦痕不随帧随机变化。
 if(tank){
  poly(deep,1,-9,14,-10,19,-6,13,-2,-3,-2);
  poly(shade,-13,-9,3,-9,8,-6,2,-3,-19,-4);
  bevel(-66,-5,6,11,steel);box(ink,-65,-4,4,2);
  line(light,25,6,30,4,1);line(edge,50,10,53,8);
 }else if(apc){
  line(light,-27,-2,-21,-4);box(ink,-59,-13,4,12);
  poly(deep,-10,-19,1,-19,10,-14,16,-14,14,-12,-2,-13);
 }else{
  poly(shade,-19,2,-14,-3,-8,-1,-7,6,-14,6);
  line(light,-23,3,-19,1);line(light,8,5,13,4);
  box(deep,24,-7,13,1.4);box(steel,-48,8,6,3);
 }
 start('turret');
 if(tank){
  bevel(-23,-18,18,7,shade);window(-19,-17,10,5);bevel(6,-17,11,6,steel);
  poly(ink,-43,-9,-25,-14,19,-14,39,-3,35,10,-33,12,-43,6);
  poly(base,-41,-7,-24,-12,18,-12,36,-2,32,8,-32,10,-41,5);
  poly(shade,-41,-5,-23,-7,-10,0,3,0,17,9,-33,9);
  poly(deep,9,-12,18,-12,33,-2,26,5,17,4);
  line(light,-28,-11,16,-11,1.5);bevel(-46,-9,14,15,shade);vents(-44,-6,3,3,9);
  stripe(-29,-8,15);bolts(-17,6,4,7);
  for(let i=0;i<3;i++)line(steel,16+i*4,4,19+i*4,-3,2.4);
 }else if(apc){
  bevel(-18,-13,28,16,shade);bevel(-12,-19,12,7,steel);box(lens,-11,-17,8,2);
  stripe(-16,-11,12);bevel(4,-10,13,10,base);
 }else{
  bevel(-12,-10,17,7,steel);bevel(-14,-16,8,10,shade);box(brass,-12,-13,4,5);
  box(ink,6,-17,3,13);
 }
 start('tube');
 const len=spec.gun;
 if(tank){
  bevel(27,-4,len-29,8,steel);box(edge,39,-3,len-46,1.5);
  bevel(52,-5,15,10,shade);bevel(len-14,-5,14,10,steel);
  vents(len-12,-3,3,3,6);box(ink,len-2,-5,2,10);
 }else if(apc){
  for(const y of [-6,2]){box(ink,0,y,len,4);box(edge,4,y+.7,len-9,1);box(steel,len-7,y-1,6,6)}
  bevel(6,-8,22,16,shade);vents(13,-5,4,3,10);
 }else{
  box(ink,-9,-2,len+9,4);box(edge,9,-1,len-11,1);
  bevel(-5,-5,24,10,steel);vents(4,-3,4,3,6);box(ink,len-6,-3,6,6);
 }
 start('mount');
 if(tank){
  bevel(3,-7,33,14,shade);box(ink,33,-6,6,12);box(edge,33,-5,2,8);
 }
 circle(ink,0,0,tank?8:5);circle(steel,0,0,tank?6:3.5);circle(edge,-1,-1,2);
 start('mark');
 id(tank?'61':apc?'24':'07',-5.5,-3.7,1.5);
 return parts;
}
