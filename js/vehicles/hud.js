import {vehicles as V,arms as A,rules as R} from '../config/vehicles.js';
import {nearby,atDepot} from './simulation.js';
import {teal,red,gold,white,label,ink} from './art.js';
import {lessons} from './course.js';
export function hud(c,s,p,cam,u){
 const v=s.cars[p.car],cfg=V[v?.type],q=s.course,flash=Math.sin(s.time*14)>0?red:gold;
 function box(x,y,w,h,col='#0a1625e8'){c.fillStyle=col;c.fillRect(x,y,w,h)}
 function text(t,x,y,color=white,size=16,a){label(c,t,x,y,color,size,a)}
 function ring(x,y,r,color){c.strokeStyle=color;c.lineWidth=2;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.stroke()}
 const left=(t,x,y,col,size)=>text(t,x,y,col,size,'left');
 if(q){
  box(264,10,890,79);box(264,10,5,79,gold);
  text('科目 0'+(q.i+1)+'   /   '+lessons[q.i][0]+'   ·   '+q.step+' / '+(lessons[q.i].length-1),710,36,gold);
  text(lessons[q.i][q.step],710,69,white,21);
  function mark(x,y,r,caption){
   const pos=Math.max(52,Math.min(1388,x-cam));
   ring(pos,y,r,gold);text(caption,pos,y-r-9,gold);
  }
  if(q.i===0&&q.step===2)mark(570,620,30,'坡顶');
  if(q.i===0&&q.step===5)mark(q.line,652,32,'通过');
  if(q.i===1&&q.step===2)mark(644,329,92,'检查点');
  if(q.i===1&&q.step===4)mark(1290,370,90,'机降区');
  if(q.i===1&&q.step===5)mark(1820,374,65,'黑鹰空投');
  if(q.i===2&&q.step===2)text('参考  /  45°   ·   约 58% 力度',734,125,gold);
  text('N 跳过科目　 T 重练　 Esc 返回',1260,72,white,14);
 }else{
  box(489,12,461,61);text('蓝队  '+s.score.blue,570,52,'#69bbff',23);text('红队  '+s.score.red,865,52,red,23);
  const t=Math.max(0,Math.ceil(R.seconds-s.time));text(Math.floor(t/60)+':'+String(t%60).padStart(2,'0'),720,40,gold,22);
  text('先达 '+R.score+' 击杀',720,62,white,13);
  box(16,17,307,85);
  for(const a of [...s.cars,...Object.values(s.people)])if(a.hp&&!(a.car>=0)){
    const w=a.type?6:3;box(22+a.x*292/s.map.width,20+a.y*.098,w,w,a.id===p.id||a===v?gold:a.team==='blue'?'#4baaff':red);
  }
  left(s.map.name+'  /  击杀 '+p.score+'   阵亡 '+p.deaths,20,123,gold);
  for(const [i,e] of s.events.filter(e=>e.kind==='kill').slice(-4).entries())text((s.people[e.id]?.name||'爆炸')+'  ▸  '+e.value,1408,96+i*24,gold,15,'right');
 }
 box(18,741,1404,62);box(18,741,5,62,gold);
 if(p.waiting){text('等待可用载具，刷新后自动部署',720,780,gold,22);return}
 if(!p.hp){text('阵亡   /   '+Math.ceil(p.respawn)+' 秒后重新部署',720,781,gold,24);return}
 left(v?cfg.name:p.chute?'空降缓降':'单兵  /  护甲 '+Math.ceil(p.ap),38,765,gold,17);
 const frac=v?v.hp/cfg.hp:p.hp/100;
 box(38,778,185,9,'#344658');box(38,778,185*frac,9,frac<.3?red:teal);
 left(Math.ceil(v?v.hp:p.hp),233,790,white,17);
 if(v){
  const seat=v.crew.indexOf(p.id),gunner=(v.crew[1]||(!cfg.door&&v.crew[0]))===p.id;
  left((['驾驶','炮手'][seat]||'乘员')+' '+(seat+1)+' / '+v.crew.length,302,768);
  left((s.map.only?'专属载具':(cfg.seats>1?'C 换座　':'')+'E 脱离'),302,790,teal,14);
  const buttons=cfg.guns.map((key,i)=>(i?'右键 ':'左键 ')+A[key].name+' '+(v.cd[i]>0?v.cd[i].toFixed(1)+'s':'就绪'));
  left(cfg.aura?(v.active?'医疗与补给光环生效':'停稳后补给'):gunner?buttons.join('   /   '):'炮手位控制武器',512,768,gold);
  if(v.turning&&gunner)text('炮塔转向中 · 对准后开火',720,702,gold,17);
  if(cfg.speed)left((v.brake?(cfg.air?'悬停制动':'制动'):Math.round(Math.hypot(v.vx,v.vy))+' px/s'),1020,785,v.brake?gold:teal,15);
  left(cfg.air?'W / S 升降　A / D 平飞　空格急停悬停':v.type==='gun'?'鼠标调角度和力度　左键发射':'A / D 行驶　空格急刹　鼠标瞄准',512,791,white,15);
  if(cfg.defense)left('F 干扰弹  '+(v.def?v.def.toFixed(1)+'s':'就绪'),1164,779,teal);
  if(v.type==='gun'){
   const g=A.howitzer;
   text('仰角 '+Math.round(Math.asin(-Math.sin(v.aim))*180/Math.PI)+'°   力度 '+Math.round(v.power*100)+'%',720,655,gold,21);
   box(620,664,200,7,ink);box(620,664,200*v.power,7,gold);
   for(let t=.13;t<.68;t+=.052)box(v.x-cam+Math.cos(v.aim)*g.speed*v.power*t,v.y-cfg.h*.34+Math.sin(v.aim)*g.speed*v.power*t+g.gravity*t*t/2,5,5,gold);
  }
  if(v.warning)text((v.from<v.x?'◀  ':'')+(v.warning===2?'导弹逼近':'LOCK ON  被锁定')+(v.from>=v.x?'  ▶':''),720,174,flash,30);
  if(frac<R.critical)text(s.map.only?'装甲危急':'装甲危急   E 立即跳车',720,215,flash,23);
 }else{
  const n=nearby(s,p);
  if(n)text('E  '+(n.crew[0]?'搭乘':'操作')+' '+V[n.type].name,720,688,gold,21);
  if(atDepot(s.map,p))text('补给台　3 领取驾束弹　4 领取软锁弹',720,630,teal,19);
  ['rifle','rpg','beam','seeker'].forEach((k,i)=>left((i+1)+'  '+(A[k]?.name||p.key.toUpperCase())+'  '+(i?p.ammo[k]:p.mag),310+i*190,767,p.slot===k?gold:white));
  left(q?'A D 移动　空格跳跃　E 登乘　驾束弹须按住右键　软锁弹等待锁定':'A D 移动　空格跳跃　W S 爬梯　G 手雷　R 换弹　驾束弹须按住右键　软锁弹等待锁定',310,791,white,14);
  const wait=p.slot==='rifle'?p.loading:p.cd;
  left(wait>0?'装填 '+wait.toFixed(1)+'s':'武器就绪',1208,777,teal);
  if(p.slot==='beam'&&u.alt){
   c.save();c.setLineDash([9,7]);c.beginPath();c.moveTo(p.x-cam,p.y);c.lineTo(u.x-cam,u.y);
   c.strokeStyle='#58ffca98';c.lineWidth=1.5;c.stroke();c.restore();
  }
  if(p.target>=0){
   const a=s.cars[p.target],x=a.x-cam;ring(x,a.y,74,p.lock>=1?red:gold);box(x-52,a.y+79,104,6,ink);box(x-52,a.y+79,p.lock*104,6,red);
   text(p.lock>=1?'已锁定':'锁定 '+Math.round(p.lock*100)+'%',x,a.y-99,gold);
  }
 }
 const x=u.x-cam,y=u.y;ring(x,y,11,white);box(x-1,y-17,2,34,teal);box(x-17,y-1,34,2,teal);
}
