import {vehicles} from '../config/vehicles.js';
export const lessons=[
 ['地面装甲','E 登乘坦克，A / D 驶上坡面','沿上坡观察炮管仰角变化，越过黄旗','左键主炮摧毁沙墙，右键机枪打掉侦察靶','耐久告急！按 E 跳车','E 登乘悍马，向右穿过标线','E 离车，登乘防空装甲车，左键击落低空靶'],
 ['空中机动','E 登上阿帕奇，W 起飞，S 下降','A / D 平飞，穿过金色检查环','左键航炮击落空靶，右键火箭摧毁地靶','飞至降落区上空，E 高空脱离','E 登上黑鹰，升空后越过空投线，E 机降'],
 ['固定火炮','按 E 进入炮位','鼠标指向右上方，距离控制力度，左键越墙击中远靶','近敌接近！4 秒内按 E 撤出炮位'],
 ['后勤支援','E 驾驶救护车靠近友军','停稳在友军附近，等待治疗和弹药补给完成'],
 ['反装甲与规避','在补给台按 3 领取驾束弹','按住右键并左键发射，持续引导至移动装甲靶','返回补给台按 4 领取软锁弹','准星跟随靶机，锁定后左键击落','E 登乘坦克，等待来袭告警','导弹接近时按 F 释放干扰弹']
];
export function begin(s,p,i){
 s.course={i,step:1,hits:0,rounds:0};s.map.hills=i===0?[[370,310,62]]:[];s.map.stations=i===4?[190]:[];
 const add=(type,x,team='blue',y,hp)=>{
   const v=s.spawn({type,x,y:y??728-vehicles[type].h/2,team,respawn:6});
   if(hp)v.hp=hp;
   v.target=team==='red';return v;
 };
 if(i===0){
  add('tank',210);add('jeep',810,'red',undefined,33);
  s.walls.push({x:725,y:633,w:42,h:95,hp:80,require:'shell'});
 }
 if(i===1){add('apache',210);add('apache',1040,'red',255,42);add('apc',1110,'red',undefined,60);add('hawk',1290)}
 if(i===2){add('gun',210);add('tank',1150,'red',undefined,25);s.walls.push({x:630,y:512,w:70,h:216,hp:99999})}
 if(i===3){
  add('medic',210);const ally=s.add('ally','友军','blue',{primary2Id:'rpg'});ally.x=873;ally.hp=43;ally.ammo.rpg=0;ally.ap=0;
 }
 if(i===4){add('apc',810,'red',undefined,120);add('apache',1080,'red',280,115);p.ammo.beam=p.ammo.seeker=0}
 p.x=166;p.y=705;
}
export function courseTick(s,p,v,input){
 const c=s.course,k=c.step,x=p.x,y=p.y,kind=v?.type;
 const advance=()=>{c.step++;c.since=s.time};
 const add=(type,x,team='blue',y,hp)=>{
  const a=s.spawn({type,x,y:y??728-vehicles[type].h/2,team,respawn:5});a.target=team==='red';if(hp)a.hp=hp;return a;
 };
 if(c.i===0){
  if(k===1&&kind==='tank')advance();
  if(k===2&&kind==='tank'&&x>=570){advance()}
  if(k===3&&!s.walls[0].hp&&c.mg&&kind==='tank'){v.hp=135;advance()}
  if(k===4&&!v){add('jeep',x+84);c.line=x+380;advance()}
  if(k===5&&kind==='jeep'&&x>c.line){add('apc',x+94);add('apache',x+536,'red',360,60);advance()}
  if(k===6&&c.flak)c.done=true;
 }
 if(c.i===1){
  if(k===1&&kind==='apache'&&y<590)advance();
  if(k===2&&kind==='apache'&&Math.hypot(x-644,y-329)<95)advance();
  if(k===3&&c.auto&&c.rocket)advance();
  if(k===4&&p.chute&&Math.abs(p.exitX-1290)<135)advance();
  if(k===5&&p.chute&&p.exitType==='hawk'&&p.exitX>1750)c.done=true;
 }
 if(c.i===2){
  if(k===1&&v)advance();
  if(k===2&&c.howitzer){advance();add('jeep',675,'red')}
  if(k===3){const a=s.cars.at(-1);a.x=Math.max(310,675-115*(s.time-c.since));if(!v)c.done=true}
 }
 if(c.i===3){
  if(k===1&&v)advance();
  const a=s.people.ally;
  if(k===2&&a.hp>=98&&a.ammo.rpg>0)c.done=true;
 }
 if(c.i===4){
  const [a,b]=s.cars;a.x=805+140*Math.sin(s.time*1.45);b.y=280+70*Math.cos(s.time);b.x=1000+120*Math.sin(s.time);
  if(k===1&&p.slot==='beam')advance();
  if(k===2&&c.beam)advance();
  if(k===3&&p.slot==='seeker'){add('tank',p.x+55);advance()}
  if(k===4&&c.seeker)advance();
  if(k===5&&kind==='tank'){advance();c.next=s.time+1}
  if(k===6&&v&&s.time>c.next&&v.shield<=0&&v.def<=0){
   s.launch({id:'drone',team:'red'},'seeker',v.x+970,510,Math.PI-.19,1,v.id);c.next=s.time+4;
  }
  if(k===6&&c.evaded)c.done=true;
 }
}
