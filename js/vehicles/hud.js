import {throwable} from '../shared/tactical.js';
import {SONAR_ENABLED} from '../config/perks.js';
import {spec as vehicleSpec} from '../config/vehicleMods.js';
import {cue,metrics} from './coach.js';
import {gunnerOf} from './tactics.js';
import {vehicles as V,arms as A,rules as R,ground,gunSocket} from '../config/vehicles.js';
import {hint,prefs} from '../core/preferences.js';
import {firearm} from './soldier.js';
import {WEAPONS_DB} from '../config/weapons.js';
import {GADGETS_DB} from '../config/perks.js';
import {GAMEPLAY_CONFIG as cfgGame} from '../config/gameplay.js';
import {launcherStats} from '../config/antiArmor.js';
import {artillery,nearby,depotAt,depotWait,laserStop} from './simulation.js';
import {teal,red,gold,white,label,ink} from './art.js';
import {lessons} from './course.js';
export function hud(c,s,p,cam,u,shared=false){
 const v=s.cars[p.car],cfg=v&&vehicleSpec(v),q=s.course,flash=Math.sin(s.time*14)>0?red:gold;
 function box(x,y,w,h,col='#0a1625e8'){c.fillStyle=col;c.fillRect(x,y,w,h)}
 function text(t,x,y,color=white,size=16,a){label(c,t,x,y,color,size,a)}
 function keys(t){return t.replace(/左键|右键|空格|[WASDEFCNT]/g,k=>hint(({左键:'Mouse0',右键:'Mouse2',空格:'Space'})[k]||'Key'+k)).replace(/([34]) 领取/g,(_,n)=>hint('Digit'+n)+' 领取')}
 function ring(x,y,r,color){c.strokeStyle=color;c.lineWidth=2;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.stroke()}
 const left=(t,x,y,col,size)=>text(t,x,y,col,size,'left');
 if(q){
  box(264,10,890,79);box(264,10,5,79,gold);
  text('科目 0'+(q.i+1)+'   /   '+lessons[q.i][0]+'   ·   '+q.step+' / '+(lessons[q.i].length-1),710,36,gold);
  text(keys(lessons[q.i][q.step]),710,69,white,21);
  function mark(x,y,r,caption){
   const pos=Math.max(52,Math.min(1388,cam.x(x)));
   y=cam.y(y);r*=cam.z;
   ring(pos,y,r,gold);text(caption,pos,y-r-9,gold);
  }
  const [key,caption,goal]=cue(s);
  const pulse=(1+Math.sin(s.time*5))*.5;
  box(16,12,230,78);
  const down=pulse>.53;
  box(27,22+(down?3:0),65,27,down?gold:'#355169');
  text(hint(key),59,42+(down?3:0),down?ink:white,14);
  left(caption,101,43,white,14);
  const [elapsed,,accuracy]=metrics(s);
  left(elapsed+'   /   命中率 '+accuracy,28,77,teal,14);
  if(goal){
   const x=goal.x,y=goal.y;
   mark(x,y,30+7*pulse,cam.x(x)>1388?'向右 ›':cam.x(x)<52?'‹ 向左':'目标');
   if(q.i===2&&q.step===2||key.startsWith('Mouse')){
    c.save();c.setLineDash([6,10]);c.lineDashOffset=-s.time*32;
    c.strokeStyle='#ffd578ab';c.lineWidth=2;c.beginPath();
    c.moveTo(cam.x(p.x),cam.y(p.y));c.lineTo(cam.x(x),cam.y(y));c.stroke();c.restore();
   }
  }
  if(q.i===0&&q.step===2)mark(570,620,30,'坡顶');
  if(q.i===0&&q.step===5)mark(q.line,652,32,'通过');
  if(q.i===1&&q.step===2)mark(644,329,92,'检查点');
  if(q.i===1&&q.step===4)mark(1290,370,90,'机降区');
  if(q.i===1&&q.step===5&&p.car===3)mark(1820,374,65,'黑鹰空投');
  if(q.i===2&&q.step===2)text('参考  /  45°   ·   约 58% 力度',734,125,gold);
  text(hint('KeyN')+' 跳过　 '+hint('KeyT')+' 重练',1287,72,white,14);
 }else if(!shared){
  box(489,12,461,61);text('蓝队  '+s.score.blue,570,52,'#69bbff',23);text('红队  '+s.score.red,865,52,red,23);
  const t=Math.max(0,Math.ceil(R.seconds-s.time));text(Math.floor(t/60)+':'+String(t%60).padStart(2,'0'),720,40,gold,22);
  text('先达 '+R.score+' 击杀',720,62,white,13);
  box(16,17,307,85);
  const scale=289/s.map.width;
  box(25+cam.left*scale,21,cam.width*scale,77,'#87c8e81e');
  for(const x of [cam.left,cam.left+cam.width])box(25+x*scale,21,1,77,'#93b7d6');
  for(const d of s.map.decks)box(25+d.x*scale,24+d.y*.09,d.w*scale,2,'#9aaebf');
  for(const a of s.map.caches||[])box(23+a.x*scale,19+a.y*.09,5,5,teal);
  for(const a of s.walls)if(a.hp)box(25+a.x*scale,24+a.y*.09,Math.max(2,a.w*scale),a.h*.09,'#c5a071');
  for(const a of Object.values(s.people))if(a.hp&&!a.waiting&&a.car<0){
   if(a.team!==p.team&&!a.reveal&&!(SONAR_ENABLED&&p.sonar&&Math.hypot(a.x-p.x,a.y-p.y)<=650))continue;
   const x=25+a.x*scale,y=24+a.y*.09;
   box(x-2,y-2,4,4,a.id===p.id?gold:a.team==='blue'?'#4baaff':red);
   if(a.id===p.id)ring(x,y,5,gold);
  }
  for(const a of s.cars)if(a.hp){
   const x=25+a.x*scale,y=24+a.y*.09,dir=a.team==='blue'?1:-1;
   const col=a===v?gold:dir===1?'#65beff':red;
   c.save();c.translate(x,y);c.scale(dir,1);
   if(a===v)ring(0,0,8,gold);
   box(-5,-5,10,10,ink);
   if(V[a.type].air){
    box(-5,-4,10,1,col);box(-2,-1,6,4,col);box(-5,0,4,1,col);box(0,-4,1,4,col);
    if(a.type==='hawk')box(-1,0,2,2,ink);
   }else if(a.type==='medic'){
    box(-4,-1.5,8,3,col);box(-1.5,-4,3,8,col);
   }else if(a.type==='gun'){
    box(-4,2,8,2,col);c.rotate(-.78);box(-2,-1,8,2,col);
   }else{
    box(-4,0,8,3,col);box(-2,-2,4,2,col);
    if(a.type==='tank')box(0,-2,5,1,col);
    else{box(-3,3,2,1,col);box(2,3,2,1,col);if(a.type==='apc')box(1,-5,2,4,col)}
   }
   c.restore();
  }
  left(s.map.name+'  /  击杀 '+p.score+'   阵亡 '+p.deaths,20,123,gold);
  for(const [i,e] of s.events.filter(e=>e.kind==='kill').slice(-4).entries())text((s.people[e.id]?.name||'爆炸')+'  ▸  '+e.value,1408,96+i*24,gold,15,'right');
 }
 if(!shared){box(18,750,1404,60);box(18,750,5,60,gold)}
 if(p.notice&&s.time<8)text(p.notice,720,108,gold,17);
 if(p.waiting){text('等待可用载具，刷新后自动部署',720,780,gold,22);return}
 if(!p.hp){text('阵亡   /   '+Math.ceil(p.respawn)+' 秒后重新部署',720,781,gold,24);return}
 if(!shared)left(v?cfg.name:p.chute?'空降缓降':'单兵  /  护甲 '+Math.ceil(p.ap),33,765,gold,v?15:17);
 const frac=v?v.hp/cfg.hp:p.hp/100;
 if(!shared){box(38,778,185,9,'#344658');box(38,778,185*frac,9,frac<.3?red:teal);
 left(Math.ceil(v?v.hp:p.hp),233,790,white,17)}
 if(v){
  const seat=v.crew.indexOf(p.id),gunner=gunnerOf(v,s.people)===p.id;
  const role=i=>!i?(cfg.speed?'驾驶':'炮位'):i===1&&cfg.guns.length?'炮手':'乘员';
  const right=(t,x,y,col=white,size=15)=>text(t,x,y,col,size,'right');
  function meter(x,y,w,f,col){box(x,y,w,5,'#33485b');box(x,y,w*Math.min(1,Math.max(0,f)),5,col)}
  if(!shared){
  const state=frac<R.critical?'危急':frac<.4?'重损':frac<.7?'受损':'良好';
  right(state+' · 基础减伤 '+Math.round(cfg.armor*100)+'%',284,764,frac<R.critical?flash:teal,13);
  for(const x of [300,520,1082])box(x,752,1,40,'#435566');
  left(role(seat)+' 0'+(seat+1)+'   /   '+v.crew.length+' 座',316,765,gold);
  left(keys(s.map.only?'专属载具':(cfg.seats>1?'C 换座　':'')+'E 脱离'),316,790,white,14);
  }
  const row=q?104:shared?74:137;
  v.crew.forEach((id,i)=>{
   const y=row+24*i,own=id===p.id;
   box(18,y,207,23,own?'#343127ed':'#091725cb');box(18,y,3,23,own?gold:'#52708c');
   const duty=i===1&&s.people[id]?.bot&&gunner?'待命':role(i);
   left((i+1)+'  '+duty,28,y+17,own?gold:teal,13);
   c.save();c.beginPath();c.rect(91,y,131,23);c.clip();
   left(id?(s.people[id]?.offline?'离线 · ':'')+(s.people[id]?.name||'队友'):'空位',92,y+17,own?gold:id?white:'#8598ac',14);c.restore();
  });
  if(!seat&&cfg.guns.length&&!cfg.door&&s.people[v.crew[1]]?.bot)
   left(hint('KeyQ')+' · '+(v.assist?'收回火控':'交给 Bot 炮手'),22,row+24*v.crew.length+18,gold,15);
  if(!shared){
  cfg.guns.forEach((key,i)=>{
   const x=539+i*269,g=cfg.weapons[i],t=v.cd[i],col=t>0?gold:teal;
   left((i?'副':'主')+'  '+g.name,x,764,white,14);
   right('∞  '+(t>0?t.toFixed(1)+' s':'就绪'),x+246,764,col);
   meter(x,771,246,1-t/g.cd,col);
   left(gunner?hint(i?'Mouse2':'Mouse0')+' 开火':cfg.door&&!v.crew[1]?'等待舱门炮手':'由炮手操作',x,795,gunner?gold:white,13);
  });
  if(cfg.aura){
   left(v.active?'医疗光环生效　+'+cfg.heal+' HP/s':'停稳后开启医疗与补给光环',539,765,teal);
   left('范围 '+cfg.aura+' px　弹药与护甲补给',539,790,white,14);
   if(v.active){meter(827,769,210,1-v.tick/cfg.resupply,teal);left('下次补给 '+Math.max(0,v.tick).toFixed(1)+' s',827,794,teal,14)}
  }
  }
  if(gunner&&cfg.guns.length&&v.type!=='gun'){
   const o=gunSocket(v);
   ring(cam.x(v.x+o.x+Math.cos(v.aim)*123),cam.y(v.y+o.y+Math.sin(v.aim)*123),5,v.turning?gold:teal);
   if(v.turning)text('炮塔转向中 · 对准后开火',720,617,gold,17);
  }
  if(!shared&&cfg.speed){
   left(v.brake?'制动中':Math.round(Math.hypot(v.vx,v.vy))+' px/s',1100,766,v.brake?gold:teal,17);
   left(keys(cfg.air?'W / S 升降　A / D 平飞　空格悬停':'A / D 行驶　空格急刹'),1100,791,white,14);
  }
  if(!shared&&cfg.defense){
   right((seat===0?hint('KeyF')+' ':'驾驶员 ')+(cfg.air?'热诱弹 ':'烟幕弹 ')+(v.shield?'生效中':v.def?v.def.toFixed(1)+'s':'就绪'),1400,766,v.def&&!v.shield?gold:teal);
   meter(1234,772,166,1-v.def/cfg.defense,teal);
  }
  if(cfg.air){
   const floor=ground(s.map,v.x)-cfg.h/2,alt=Math.max(0,floor-v.y);
   box(1255,250,166,119);box(1255,250,3,119,teal);
   left('离地高度',1271,274,teal,14);
   left(Math.round(alt)+' px',1271,301,white,22);
   left((v.vy<-1?'↑ ':v.vy>1?'↓ ':'悬停 ')+Math.round(Math.abs(v.vy))+' px/s',1271,328,gold,15);
   left(v.y<=R.ceiling+12?'高度上限':'垂直速度',1271,351,v.y<=R.ceiling+12?red:white,13);
   box(1399,263,4,92,'#52677a');box(1393,353-90*Math.min(1,alt/(floor-R.ceiling)),16,4,gold);
  }
  if(v.type==='gun'){
   if(!shared){
   left('仰角  '+Math.round(Math.asin(-Math.sin(v.aim))*180/Math.PI)+'°',817,766,gold);
   left('力度  '+Math.round(v.power*100)+'%',817,791,white,14);
   meter(911,782,143,v.power,gold);
   left('鼠标调节仰角和力度',1100,768,gold);
   left('虚线预估弹道',1100,792,white,14);
   }
   const g=A.howitzer,o=gunSocket(v),aim=artillery(v,u.x,u.y);
   if(!aim.valid)text('超出射界',cam.x(u.x),cam.y(u.y)+32,red,14);
   const end=Math.min(g.lifetime,aim.valid?aim.time:.69),dots=Math.ceil(end/.05);
   for(let i=1;i<=dots;i++){
    const t=end*i/dots;
    const x=v.x+o.x+Math.cos(aim.angle)*g.speed*aim.power*t,y=v.y+o.y+Math.sin(aim.angle)*g.speed*aim.power*t+g.gravity*t*t/2;
    if(y>=ground(s.map,x)||s.walls.some(w=>w.hp&&x>=w.x&&x<=w.x+w.w&&y>=w.y&&y<=w.y+w.h))break;
    box(cam.x(x)-2,cam.y(y)-2,5,5,gold);
   }
  }
  if(v.warning){
   const a=Math.atan2((v.fromY??v.y)-v.y,v.from-v.x);
   box(571,127,298,46);box(571,127,4,46,flash);
   text(v.warning===2?'导弹逼近':'正在被锁定',698,158,flash,23);
   c.save();c.translate(827,150);c.rotate(a);c.scale(.66,.66);c.translate(-101,0);
   c.fillStyle=flash;c.beginPath();c.moveTo(113,0);c.lineTo(87,-13);c.lineTo(93,0);c.lineTo(87,13);c.closePath();c.fill();c.restore();
  }
  if(frac<R.critical)text(s.map.only?'装甲危急':keys('装甲危急   E 立即跳车'),720,208,flash,22);
 }else{
  const n=nearby(s,p);
  if(s.events.some(e=>e.kind==='seatBusy'&&e.id===p.id))text('座位已满或超出距离',720,603,gold,17);
  if(n)text(hint('KeyE')+'  '+(s.people[n.crew[0]]?.bot?'接管':n.crew[0]?'搭乘':'操作')+' '+V[n.type].name,720,688,gold,21);
  const boxId=depotAt(s.map,p),cd=depotWait(p,boxId,s.time);
  if(boxId>=0)left(cd?'AT 补给冷却 · '+cd+'S':keys('补给箱　3 领取驾束弹　4 领取软锁弹'),104,554,cd?gold:teal,19);
  if(!shared){
  const names=p.loadout.map(k=>k==='rpg'?'RPG':WEAPONS_DB[p[k==='rifle'?'primary':k]]?.name||'—');
  p.loadout.forEach((k,i)=>{
   const x=298+i*131;
   if(k===p.slot)box(x-6,752,126,22,'#614725');
   left(hint('Digit'+(i+1))+' '+names[i]+(A[k]?' ×'+p.ammo[k]:''),x,769,p.slot===k?gold:white,14);
  });
  const wait=p.loading||p.cd,g=GADGETS_DB[p.gadget];
  const status=p.cast?'使用中 '+p.cast.toFixed(1)+'s':p.gcd?p.gcd.toFixed(1)+'s':'×'+p.charges;
  left(q?keys('A D 移动　空格跳跃　E 登乘　驾束须按住右键　软锁等待锁定'):
   hint('ShiftLeft')+' 翻滚 · 耐力 '+Math.floor(p.stamina)+'　'+hint('KeyG')+' '+throwable(p.throwableId).name+' ×'+p.grenades+'　'+hint('KeyQ')+' '+g.short+' '+status+'　'+hint('KeyR')+' 换弹　'+(SONAR_ENABLED&&p.sonar?'声呐 '+p.sonar.toFixed(1)+'s':''),298,792,white,14);
  left(p.slot==='melee'?WEAPONS_DB[p.meleeId].name:firearm(p.slot)?p.mag+' / '+p.reserve:A[p.slot]?.name+' ×'+p.ammo[p.slot],1230,767,gold,17);
  left(wait>0?'就绪倒计时 '+wait.toFixed(1)+'s':'武器就绪',1230,791,teal,14);
  }
  if(p.throwing){
   const g=cfgGame.grenade;
   for(let t=.05;t<.8;t+=.05){
    const x=p.x+(Math.cos(p.aim)*g.throwSpeed+p.vx*g.inheritVx)*t,y=p.y+(Math.sin(p.aim)*g.throwSpeed+g.liftVy)*t+cfgGame.fighter.gravity*g.gravityMult*t*t/2;
    if(y>=ground(s.map,x)||[...s.map.decks,...s.walls].some(r=>r.hp!==0&&x>r.x&&x<r.x+r.w&&y>=r.y&&y<=r.y+r.h))break;
    box(cam.x(x),cam.y(y),4,4,gold);
   }
  }
  const notice=s.events.findLast(e=>e.kind==='equipment'&&e.id===p.id&&s.time-e.t<1);
  const lost=s.events.findLast(e=>e.kind==='lost'&&e.id===p.id&&s.time-e.t<.86);
  const missile=s.shots.find(b=>b.owner===p.id&&b.guide);
  if(notice)text(notice.value,720,564,gold,18);
  else if(lost)text(lost.value+' · 失去制导',720,564,red,18);
  else if(missile){
   ring(cam.x(missile.x),cam.y(missile.y),14,teal);
   text((missile.guide==='beam'?'激光引导':'追踪中')+'  /  '+missile.age.toFixed(1)+' s',720,564,teal,16);
  }
  if(p.slot==='beam'&&u.alt){
   const stop=laserStop(s,p,u),to=stop||u,color=stop?red:teal;
   c.save();c.setLineDash([12,5]);c.lineDashOffset=-s.time*42;
   c.beginPath();c.moveTo(cam.x(p.x),cam.y(p.y));c.lineTo(cam.x(to.x),cam.y(to.y));
   c.strokeStyle=color;c.lineWidth=1.6;c.stroke();c.restore();
   ring(cam.x(to.x),cam.y(to.y),5+2*Math.sin(12*s.time),color);
   if(stop)text('激光受阻',cam.x(to.x),cam.y(to.y)-15,red,14);
  }
  if(p.slot==='seeker'&&p.ammo.seeker){
   const spec=launcherStats(p.launcher?.type==='seeker'?p.launcher:{type:'seeker'});
   c.save();c.globalAlpha=.45;c.setLineDash([5,7]);ring(cam.x(u.x),cam.y(u.y),spec.ring*cam.z,p.lock?gold:teal);c.restore();
  }
  if(p.slot==='seeker'&&s.cars[p.target]?.hp){
   const a=s.cars[p.target],x=cam.x(a.x),y=cam.y(a.y),spec=V[a.type],col=p.lock>=1?red:gold;
   const pad=9+24*(1-p.lock),w=spec.w*cam.z/2+pad,h=spec.h*cam.z/2+pad;
   for(const i of [-1,1])for(const j of [-1,1]){
    box(x+i*w,y+j*h,-i*16,-j*3,col);box(x+i*w,y+j*h,-i*3,-j*14,col);
   }
   const top=Math.max(100,y-h-27);
   box(x-59,top-19,118,27,ink);box(x-59,top+4,p.lock*118,4,col);
   text(p.lock>=1?'已锁定':'锁定 '+Math.round(p.lock*100)+'%',x,top,col);
  }
 }
 const x=cam.x(u.x),y=cam.y(u.y);if(shared){
  const arm=8*prefs.size/100,gap=4+(p.bloom||0);
  c.strokeStyle=prefs.color;c.lineWidth=2*prefs.size/100;
  c.beginPath();
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
   c.moveTo(x+dx*gap,y+dy*gap);c.lineTo(x+dx*(gap+arm),y+dy*(gap+arm));
  }
  c.stroke();return;
 }
 ring(x,y,11,white);box(x-1,y-17,2,34,teal);box(x-17,y-1,34,2,teal);
}
