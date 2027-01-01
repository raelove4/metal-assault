import {drawZones,drawStrip,objective} from './hardpointHud.js';
import {displayMode} from '../ui/modeGoals.js';
import {armsInfo} from './armsInfo.js';
import {drawPointMap} from './weaponPoints.js';
import {drawKit} from './kitArt.js';
import {throwable} from '../shared/tactical.js';
import {hint,presetHint} from '../core/preferences.js';
import {VIEW_W as W,VIEW_H as H,WORLD_VIEW_W,WORLD_VIEW_H} from '../state.js';
import {GAMEPLAY_CONFIG} from '../config/gameplay.js';
import {VISUAL_CONFIG} from '../config/visualConfig.js';
import {modeGoal,goalField} from '../config/modes.js';
import {weaponCanvas} from './armoryView.js';
import {ammoInfo,clock,fraction,onRadar,rankedTeam} from './combatInfo.js';

const cfg=VISUAL_CONFIG.hud;
const white='#f2f7ff',muted='#a7bbcd',gold='#ffca67',blue='#58beff',red='#ff777a',green='#68e7b4';
const panel='#08131ef2',edge='#405466',slate='#1b2b3b';
export function rect(c,x,y,w,h,color,border){
  c.fillStyle=color;c.fillRect(x,y,w,h);
  if(border){
    c.strokeStyle=border;c.lineWidth=1;c.strokeRect(x+.5,y+.5,w-1,h-1);
  }
}
export function label(c,t,x,y,size,color=white,align='left',width=500,bold=true){
  c.font=(bold?'700 ':'')+size+'px "Segoe UI","Microsoft YaHei",sans-serif';
  c.fillStyle=color;c.textBaseline='middle';c.textAlign=align;
  c.fillText(String(t),x,y,width);
}
export function meter(c,x,y,w,h,pct,color,sections=0){
  rect(c,x,y,w,h,'#304253');
  rect(c,x,y,Math.round(w*pct),h,color);
  for(let i=1;i<sections;i++)rect(c,x+Math.round(w*i/sections),y,1,h,'#08131eb8');
}
export function drawMatch(c,s,mode,map){
  mode=displayMode(mode,s.isOnline);
  c.save();
  const {width,height,top:y,teamOffset}=cfg.score,x=(W-width)/2;
  rect(c,x,y,width,height,panel,edge);
  const practice=mode.isPractice;
  drawStrip(c,s,map);
  const timer=mode.id==='hardpoint'&&s.hardpoint?.phase==='overtime'?cfg.hardpoint.colors.overtime:s.matchTimeLeft<=cfg.timerWarningSec?red:gold;
  label(c,clock(s.matchTimeLeft),W/2,y+18,21,timer,'center');
  if(!practice){
    const target=mode[goalField(mode)];
    for(const team of ['blue','red']){
      const left=team==='blue',color=left?blue:red,n=s.teamScore[team];
      const start=left?x:x+width-110;
      rect(c,start,y,110,34,left?'#133c5d':'#53252e');
      const len=Math.round(110*fraction(n,target));
      rect(c,start+(left?110-len:0),y+32,len,3,color);
      const mine=s.player.team===team;
      label(c,(left?'蓝队':'红队')+(mine?' · 我方':''),start+55+(left?-15:15),y+17,12,color,'center',mode.id==='hardpoint'?52:80);
      label(c,n,W/2+(left?-teamOffset:teamOffset),y+17,22,white,'center',36);
    }
  }else{
    label(c,'战术靶场',x+15,y+17,14,blue);
    label(c,'自由练习',x+width-15,y+17,14,green,'right');
  }
  const summary=practice?map.name.split('/')[0]:mode.short+'　·　'+modeGoal(mode);
  const arms=armsInfo(s,mode);
  const extra=mode.id==='arms_race'?(arms?.room||(s.matchState==='ended'?'对局结束':'军备同步中')):mode.isRoundBased?'双方存活 '+alive(s,'blue')+' : '+alive(s,'red'):'配置 0'+(s.activePresetIdx+1);
  label(c,summary+'　/　'+extra,W/2,y+47,12,muted,'center',width-12);
  if(arms&&s.matchState==='playing'&&s.player.alive&&!s.player.awaitingKit){
    const right=W/2+202,top=y+height+2;
    rect(c,right-404,top,404,26,panel,edge);
    label(c,arms.gun,right-392,top+13,12,white,'left',120);
    label(c,arms.progress,right-260,top+13,12,muted,'left',132);
    label(c,arms.refresh,right-12,top+13,13,arms.pending?gold:green,'right',112);
  }
  c.restore();
}
function alive(s,team){
  let n=0;
  for(const f of s.fighters)if(f.team===team&&f.alive&&!f.disconnected)n++;
  return n;
}
export function drawRadar(c,s,map){
  c.save();
  const {width:w,height:h,right,top:y,selfDot,otherDot}=cfg.minimap;
  const x=W-w-right,sx=w/map.width,sy=h/map.height,me=s.player;
  rect(c,x-1,y-1,w+2,h+21,panel,edge);
  label(c,map.name.split('/')[0].trim(),x+6,y+h+10,11,muted,'left',w-92);
  label(c,hint('KeyM')+'  战术地图',x+w-6,y+h+10,11,gold,'right');
  c.beginPath();c.rect(x,y,w,h);c.clip();
  for(const p of map.platforms)rect(c,x+p.x*sx,y+p.y*sy,Math.max(1.5,p.w*sx),Math.max(1.5,p.h*sy),'#526679');
  for(const d of s.doors)rect(c,x+d.x*sx,y+d.y*sy,2,d.h*sy,d.openAmount>.5?green:gold);
  rect(c,x+s.camera.x*sx,y+s.camera.y*sy,(s.camera.width||WORLD_VIEW_W)*sx,(s.camera.height||WORLD_VIEW_H)*sy,'#ffcf6612',me.isScoped?blue:'#ffd36b88');
  s.drawMapExtras?.(c,x,y,sx,sy,false);
  drawPointMap(c,s,x,y,sx,sy,false);
  drawZones(c,s,map,x,y,sx,sy,'mini');
  for(const f of s.fighters){
    if(f===me||!onRadar(me,f))continue;
    c.fillStyle=f.team===me.team?blue:red;
    c.beginPath();
    if(f.team===me.team)c.arc(x+f.cx*sx,y+f.cy*sy,otherDot,0,Math.PI*2);
    else c.rect(x+f.cx*sx-otherDot,y+f.cy*sy-otherDot,2*otherDot,2*otherDot);
    c.fill();
  }
  if(me.alive){
    c.translate(x+me.cx*sx,y+me.cy*sy);c.rotate(me.aimAngle||0);
    c.beginPath();c.moveTo(selfDot*2,0);c.lineTo(-selfDot,selfDot);c.lineTo(-selfDot,-selfDot);c.closePath();
    c.strokeStyle='#121923';c.lineWidth=2;c.stroke();c.fillStyle=gold;c.fill();
  }
  c.restore();
  return y+h+20;
}
function slot(c,x,y,key,caption,active,color,icon,status,w=cfg.bottom.slotSize,id){
  rect(c,x,y,w,56,active?'#393125':'#132333',active?gold:edge);
  label(c,hint(typeof key==='number'?'Digit'+key:'Key'+key),x+5,y+9,11,active?gold:muted,'left',w-10);
  if(!icon&&typeof key==='number')return;
  if(icon){
    c.drawImage(weaponCanvas(icon),x+4,y+14,w-8,22);
    label(c,caption,x+w/2,y+46,11,active?gold:white,'center',w-4);
  }else{
    drawKit(c,id,x+w/2-4,y+20,33);
    label(c,status,x+w-4,y+24,11,color,'right',w*.32);
    label(c,caption,x+w/2,y+46,11,active?gold:white,'center',w-4);
  }
}
export function drawLoadout(c,p){
  c.save();
  const {height:h,bottom,marginX:x,slotSize,slotGap,statWidth,statGap}=cfg.bottom;
  const y=H-bottom-h,w=W-2*x;
  rect(c,x,y,w,h,panel,edge);
  if(p.stageKit && p.awaitingKit){
    label(c,'正在同步军备',x+16,y+h/2,14,muted);
    c.restore();
    return;
  }
  const count=p.weapons[3]?.isMelee?4:3,step=(slotSize+slotGap)*6/(count+2);
  let left=x+8;
  for(let i=0;i<count;i++,left+=step){
    const weapon=p.weapons[i];
    if(weapon&&p.tempGuns?.[i])rect(c,left,y+1,step-slotGap,2,gold);
    slot(c,left,y+3,i===3?6:i+1,weapon?.name||weapon?.short||'',!!weapon&&i===p.weaponIdx,muted,weapon,'',step-slotGap);
  }
  for(const [key,name,qty,cd,color] of [
    ['G',throwable(p.throwableId).name,p.grenades,p.grenadeCd,throwable(p.throwableId).color],
    ['Q',p.gadget.name||p.gadget.short,p.gadgetCharges,p.gadgetCd,p.gadget.color||green]
  ]){
    slot(c,left,y+3,key,name,key==='G'?p.isAimingGrenade:p.gadgetCastTimer>0,qty&&cd<=0?color:muted,null,
      qty&&cd>0?cd.toFixed(1)+'s':'×'+qty,step-slotGap,key==='G'?throwable(p.throwableId).id:p.gadget.id);
    left+=step;
  }
  left+=10;
  for(const [i,[name,n,max,color]] of [
    ['生命',p.hp,p.maxHp,p.hp<=35?red:green],
    ['护甲',p.ap,p.maxAp,blue],
    ['耐力',p.stamina,GAMEPLAY_CONFIG.fighter.stamina.max,gold]
  ].entries()){
    const bx=left+i*(statWidth+statGap);
    label(c,i===2&&n<p.perkMods.rollCost?'耐力不足':name,bx,y+18,12,i===2&&n<p.perkMods.rollCost?red:muted);
    label(c,Math.ceil(Math.max(n,0)),bx+statWidth,y+17,17,color,'right');
    meter(c,bx,y+31,statWidth,8,fraction(n,max),color,5);
    if(i===2)rect(c,bx+Math.round(statWidth*fraction(p.perkMods.rollCost,max)),y+29,2,12,white);
  }
  const stance=p.onLadder?'爬梯':p.rollTimer>0?'翻滚中':!p.onGround?'空中':({stand:'站立',crouch:'静音蹲',prone:'静音趴'}[p.stance]||'站立');
  label(c,stance,left,y+50,12,white);
  p.perkMods.activeNames.forEach((pk,i)=>label(c,'◆ '+pk.name,left+64+i*87,y+50,11,pk.color,'left',84));
  const rx=left+3*statWidth+2*statGap+17,rw=x+w-rx-12;
  rect(c,rx,y+9,1,h-18,edge);
  const a=ammoInfo(p),weapon=p.weapon;
  const busy=p.reloadTimer>0||p.gadgetCastTimer>0;
  const color=busy?gold:a.low?red:white;
  label(c,(p.tempGuns?.[p.weaponIdx]?'临时 · ':'')+weapon.name,rx+14,y+20,15,white,'left',rw-128);
  label(c,p.ammoHint||a.hint,rx+14,y+42,12,busy||a.low?color:muted,'left',rw-122);
  if(weapon.isMelee)label(c,'近战',rx+rw,y+29,21,blue,'right');
  else{
    label(c,String(a.ammo).padStart(2,'0'),rx+rw-52,y+28,34,color,'right');
    label(c,'/ '+String(a.reserve).padStart(2,'0'),rx+rw,y+34,15,muted,'right',49);
  }
  if(!weapon.isMelee||busy)meter(c,rx+14,y+52,rw-14,6,a.progress,busy?gold:a.low?red:gold,busy?0:Math.min(30,weapon.mag));
  c.restore();
}
export function drawBoard(c,s,mode,map,avatar){
  mode=displayMode(mode,s.isOnline);
  const arms=armsInfo(s,mode);
  const lists=['blue','red'].map(team=>rankedTeam(s.fighters,team));
  const {width:w,rowHeight}=cfg.scoreboard;
  const rows=Math.max(...lists.map(t=>t.length),1);
  const rh=Math.min(rowHeight,Math.floor((H-210)/rows));
  const h=166+rh*rows,x=(W-w)/2,y=Math.round((H-h)/2),col=(w-48)/2;
  c.save();
  rect(c,0,0,W,H,'#03091291');
  rect(c,x,y,w,h,'#081420fa',edge);
  rect(c,x+18,y+16,4,23,gold);
  label(c,'战局计分板',x+32,y+28,19);
  label(c,map.name.split('/')[0]+'　/　'+mode.short+' · '+modeGoal(mode),x+162,y+28,13,muted);
  label(c,clock(s.matchTimeLeft),x+w-20,y+28,20,gold,'right');
  lists.forEach((list,i)=>{
    const left=x+16+i*(col+16),team=i?'red':'blue',color=i?red:blue;
    rect(c,left,y+54,col,40,i?'#4e2530':'#13344f');
    rect(c,left,y+54,3,40,color);
    label(c,(i?'红队':'蓝队')+(s.player.team===team?'　·　我方':''),left+14,y+74,16,color);
    label(c,'存活 '+alive(s,team)+' / '+list.length,left+col-80,y+74,12,white,'right');
    label(c,s.teamScore[team],left+col-15,y+74,22,color,'right');
    const hot=mode.id==='hardpoint';
    const pos=hot?[col-300,col-266,col-232,col-185,col-135,col-83,col-32]:[col-190,col-143,col-96,col-39];
    label(c,arms?'作战人员 · 已达阶段':'作战人员',left+15,y+111,12,muted);
    (hot?['击杀','阵亡','助攻','控制','争夺','贡献','延迟']:['击杀','阵亡','助攻','延迟']).forEach((v,j)=>label(c,v,left+pos[j],y+111,12,muted,'center'));
    list.forEach((f,j)=>{
      const by=y+126+j*rh,cy=by+rh/2-2,me=f===s.player;
      rect(c,left,by,col,rh-4,me?'#392f1f':slate,me?gold:null);
      avatar(c,f,left+10,cy-12,24);
      const status=f.disconnected?'掉线':!f.alive?'阵亡':me?'本人':'';
      const row=arms&&s.arms.players.find(r=>r.id===f.id);
      label(c,row?'[段'+row.effective+'] '+f.name:f.name,left+44,cy,14,me?gold:f.alive?white:muted,'left',hot?col-399:col-306);
      if(status)label(c,status,left+col-(hot?322:224),cy,11,me?gold:muted,'right');
      [f.kills,f.deaths,f.assists].forEach((v,k)=>label(c,v??0,left+pos[k],cy,15,k?muted:white,'center'));
      if(hot){
        const r=f.hot;
        [Math.floor((r?.controlMs||0)/1000)+'s',Math.floor((r?.contestMs||0)/1000)+'s',r?.points||0]
          .forEach((n,k)=>label(c,n,left+pos[k+3],cy,14,k===2?gold:white,'center',46));
      }
      const ping=Math.round(f.ping||0),net=s.isOnline&&!f.isBot&&!f.disconnected&&ping>0;
      label(c,net?ping+' ms':f.isBot?'BOT':'—',left+pos.at(-1),cy,12,net?(ping<80?green:ping<150?gold:red):muted,'center',hot?52:62);
    });
  });
  const point=objective(s,map);
  if(point)label(c,point.summary,W/2,y+h-20,14,point.accent,'center',w-410);
  label(c,'松开 '+hint('Tab')+' 返回',x+20,y+h-20,12,muted);
  label(c,arms?arms.refresh:mode.id==='arms_race'?'军备模式':'配置 0'+(s.activePresetIdx+1)+'　 /　 '+(s.isOnline?'联机':mode.isPractice?'靶场':'人机练习'),x+w-20,y+h-20,12,gold,'right');
  c.restore();
}

export function drawCountdown(c,s,map,mode){
  c.save();
  rect(c,0,0,W,H,'#03101d55');
  const x=W/2,y=H/2-18;
  rect(c,x-196,y-75,392,150,panel,edge);
  rect(c,x-196,y-75,392,3,gold);
  label(c,map.name.split('/')[0].trim()+'　/　'+mode.short,x,y-50,17,white,'center',360);
  label(c,Math.max(1,Math.ceil(s.countdownTimer)),x,y-3,56,gold,'center');
  label(c,hint('Tab')+'  计分板　 '+hint('KeyM')+'  战术地图　 '+(mode.id==='arms_race'?'出生时分配军备':presetHint()+'  切换配置'),x,y+49,13,muted,'center',465);
  c.restore();
}

// 在战场坐标中绘制，沿用游戏的相机和震屏原点。不给敌人补充定位信息。
export function drawFriendlyMarkers(c,s){
  const me=s.player;
  c.save();
  s.drawMapExtras?.(c,x,y,sx,sy,false);
  for(const f of s.fighters){
    if(f===me||!f.alive||f.disconnected||f.team!==me.team)continue;
    if(me.alive&&Math.abs(f.cx-me.cx)<24&&Math.abs(f.y-me.y)<22)continue;
    const x=f.cx,y=f.y-11;
    if(f.isBot){
      rect(c,x-6,y-3,12,3,'#0a1827');
      rect(c,x-5,y-2,10,1.5,blue);
    }else{
      const name=Array.from(f.name||'队友').slice(0,8).join('');
      const width=Math.min(72,Math.max(29,name.length*8+7));
      rect(c,x-width/2,y-13,width,13,'#091928db');
      label(c,name,x,y-7,8,blue,'center',width-4);
      meter(c,x-width/2,y,width,2,fraction(f.hp,f.maxHp),blue);
    }
  }
  if(me.alive){
    const x=me.cx,y=me.y-12;
    rect(c,x-11,y-14,22,12,'#101923ed');
    label(c,'我',x,y-8,8,gold,'center');
    c.fillStyle=gold;c.strokeStyle='#0b121c';c.lineWidth=1;
    c.beginPath();c.moveTo(x-5,y-2);c.lineTo(x+5,y-2);c.lineTo(x,y+3);c.closePath();c.stroke();c.fill();
  }
  c.restore();
}

// 与战斗画面共用摄像机原点。近战优先引导至可步行接近的同层假人。
export function drawCourseMarker(c,s,origin){
  const step=s.tutorial.current,p=s.player;
  if(!p.alive||!['hit','knife'].includes(step))return;
  let target,dist=Infinity;
  for(const f of s.fighters){
    if(!f.isDummy||!f.alive)continue;
    const d=Math.abs(f.cx-p.cx)+Math.abs(f.cy-p.cy)*(step==='knife'?12:1);
    if(d<dist){target=f;dist=d}
  }
  if(!target)return;
  const x=Math.min(origin.x+WORLD_VIEW_W-34,Math.max(origin.x+34,target.cx));
  const y=Math.max(origin.y+60,target.y-45);
  const title=x!==target.cx?(x>target.cx?'← 目标':'目标 →'):step==='hit'?'射击目标':dist<(p.weapons?.[3]?.meleeRange??54)?'近战':'靠近目标';
  c.save();
  rect(c,x-27,y-9,54,15,'#101923f2',gold);
  label(c,title,x,y-1,9,gold,'center',50);
  if(x===target.cx){
    c.fillStyle=gold;c.beginPath();c.moveTo(x-5,y+8);c.lineTo(x+5,y+8);c.lineTo(x,y+13);c.fill();
  }
  c.restore();
}
