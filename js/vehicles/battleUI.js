import {paintGun} from '../config/weaponLevels.js';
import {SONAR_ENABLED} from '../config/perks.js';
import {VIEW_W as W,VIEW_H as H} from '../state.js';
import {getProfile} from '../core/progression.js';
import {hint} from '../core/preferences.js';
import {newHighlights,creditKill,tickHighlights} from '../core/highlights.js';
import {drawBoard,drawCountdown,drawLoadout,drawMatch,drawRadar,rect,label,meter} from '../render/combatHud.js';
import {drawCanvasAvatar,drawSpectate,drawFeed} from '../render/pvpHud.js';
import {drawReport,reportHit} from '../render/afterAction.js';
import {drawKill} from '../render/combatFx.js';
import {drawTacticalMap} from '../render/tacticalMap.js';
import {onRadar} from '../render/combatInfo.js';
import {VISUAL_CONFIG} from '../config/visualConfig.js';
import {vehicles,arms,rules,ground} from '../config/vehicles.js';
import {spec} from '../config/vehicleMods.js';
import {WEAPONS_DB as guns} from '../config/weapons.js';
import {GADGETS_DB} from '../config/perks.js';
import {atTypes,firearm} from './soldier.js';
import {weaponCanvas} from '../render/armoryView.js';
import {gunnerOf} from './tactics.js';
import {hud} from './hud.js';
import {panels} from './battlePanels.js';

const gold='#ffca67',green='#68e7b4',blue='#58beff',red='#ff777a',edge='#405466',muted='#a7bbcd';
function weaponFor(p,k){
 if(!k)return null;
 if(k==='melee')return guns[p.meleeId];
 if(firearm(k)){
  const id={rifle:p.primary,backup:p.backup,side:p.side}[k];
  return p.slot===k?p.w||{...guns[id],visualParts:p.parts,hasLaser:p.laser,silentRadar:p.quiet}:guns[id];
 }
 return {...guns.rpg,variant:k,launcherMod:p.launcher?.type===k?p.launcher.mod:'',name:k==='rpg'?guns.rpg.name:arms[k].name,
  short:k==='rpg'?'RPG':arms[k].name.split(' ')[0],mag:arms[k].ammo,auto:false};
}
function infantry(p){
 const weapons=[...p.loadout,'melee'].map(k=>paintGun(getProfile(),weaponFor(p,k)));
 const i=p.slot==='melee'?3:p.loadout.indexOf(p.slot),rocket=i!==3&&!firearm(p.slot),g=GADGETS_DB[p.gadget];
 const weapon=weaponFor(p,p.slot);
 const empty=p.slot==='rpg'?'弹药耗尽':'前往 AT 补给箱';
 return {...p,weapons,weapon,weaponIdx:i,maxHp:100,stance:p.crouch?'crouch':'stand',onGround:p.grounded,
  ammo:{[i]:rocket?p.ammo[p.slot]:p.mag},reserveAmmo:{[i]:rocket?0:p.reserve},
  ammoHint:rocket&&!p.cd?(p.ammo[p.slot]?(p.slot==='beam'?hint('Mouse2')+' 持续引导':p.slot==='seeker'?'瞄准载具锁定':'无制导 · 高爆'):empty):'',
  reloadTimer:rocket?p.cd:p.loading,reloadTotal:rocket?arms[p.slot].cd:(p.loadingTotal||weapon.reload),
  perkMods:{rollCost:p.rollCost,activeNames:p.bonuses||[]},gadget:g,grenadeCd:p.frag,gadgetCd:p.gcd,gadgetCharges:p.charges,
  gadgetCastTimer:p.cast,gadgetCastTotal:g.castTime,isAimingGrenade:p.throwing};
}
export function drawAT(c,p,y=58){
 for(const [i,k] of atTypes.entries()){
  if(!p.atOwned?.[k]&&!p.ammo[k])continue;
  const active=k===p.slot,col=active?gold:muted;
  rect(c,12,y,144,48,active?'#393125':'#08131ef2',active?gold:edge);
  label(c,hint('Digit'+(i+4)),18,y+11,11,col,'left',28);
  c.drawImage(weaponCanvas(paintGun(getProfile(),weaponFor(p,k))),18,y+17,64,23);
  label(c,arms[k].name.split(' ')[0],89,y+14,13,col);
  label(c,'× '+p.ammo[k],89,y+33,14,p.ammo[k]?green:red,'left',62);
  y+=52;
 }
}
function cockpit(c,s,p,v){
 const a=spec(v),seat=v.crew.indexOf(p.id),control=gunnerOf(v,s.people)===p.id;
 const {height:h,bottom,marginX:x}=VISUAL_CONFIG.hud.bottom,y=H-bottom-h;
 rect(c,x,y,W-x*2,h,'#08131ef2',edge);
 const stat=(x,w,title,n,frac,color,sub)=>{
  label(c,title,x,y+18,13,muted,'left',w*.59);
  label(c,n,x+w,y+18,14,color,'right',w*.41);
  meter(c,x,y+31,w,8,Math.max(0,Math.min(1,frac)),color,8);
  label(c,sub,x,y+50,12,muted,'left',w);
 };
 stat(22,177,a.name,Math.ceil(v.hp),v.hp/a.hp,v.hp/a.hp<rules.critical?red:green,'基础减伤 '+Math.round(a.armor*100)+'%  ·  座位 '+(seat+1)+'/'+a.seats);
 stat(216,158,seat?control?'炮手':'乘员':a.speed?'驾驶':'炮位',Math.round(Math.hypot(v.vx,v.vy))+' px/s',a.speed?Math.abs(v.vx)/a.speed:v.power,blue,
  s.map.only?'专属载具':(a.seats>1?hint('KeyC')+' 换座   ':'')+hint('KeyE')+' 脱离');
 a.weapons.forEach((w,i)=>{
  const t=v.cd[i],bx=394+235*i;
  rect(c,bx,y+3,226,56,control&&!t?'#393125':'#132333',control&&!t?gold:edge);
  label(c,hint(i?'Mouse2':'Mouse0')+' · '+w.name,bx+10,y+24,14,control?gold:muted,'left',132);
  label(c,t?t.toFixed(1)+' s':control?'∞ 就绪':'炮手控制',bx+215,y+24,13,t?gold:green,'right',72);
  meter(c,bx+10,y+44,205,7,Math.max(0,1-t/w.cd),t?gold:green,12);
 });
 if(a.aura)stat(398,448,'医疗与弹药补给',v.active?v.tick.toFixed(1)+' s':'未启动',v.active?1-v.tick/a.resupply:0,green,'停稳自动开启 · 范围 '+a.aura+' px · 每秒恢复 '+a.heal+' HP');
 else if(a.guns.length===1)stat(636,210,v.type==='gun'?'仰角 '+Math.round(Math.asin(-Math.sin(v.aim))*180/Math.PI)+'°':'乘员',v.type==='gun'?Math.round(v.power*100)+'%':v.crew.filter(Boolean).length+' / '+a.seats,v.type==='gun'?v.power:v.crew.filter(Boolean).length/a.seats,blue,v.type==='gun'?'移动鼠标调节力度':'座位占用');
 const motion=v.type==='gun'?'准星弹道预估 · 曲射':hint('KeyA')+' / '+hint('KeyD')+(a.air?' 平飞  '+hint('KeyW')+' / '+hint('KeyS')+' 升降':' 行驶')+'  '+hint('Space')+(a.air?' 悬停':' 急刹');
 if(a.defense)stat(871,284,(seat?'驾驶员':hint('KeyF'))+(a.air?' 热诱弹':' 烟幕弹'),v.shield?'生效中':v.def?v.def.toFixed(1)+' s':'就绪',1-v.def/a.defense,green,motion);
 else{label(c,v.brake?'制动中':a.air?'航空机动':a.speed?'地面机动':'固定阵地',871,y+21,15,gold);label(c,motion,871,y+50,13,muted)}
}

export function battleState(s,p,cam,online,ping){
 const fighters=Object.values(s.people).map(f=>({...f,w:0,h:0,cx:f.x,cy:f.y,aimAngle:f.aim,kills:f.score,isBot:f.bot,disconnected:f.offline,
  alive:!!f.hp&&!f.waiting,respawnTimer:f.respawn,ping:f.id===p.id?ping:f.ping,
  radarRevealTimer:f.reveal||(SONAR_ENABLED&&p.sonar&&Math.hypot(p.x-f.x,p.y-f.y)<650?1:0)}));
 const player=fighters.find(f=>f.id===p.id),m=s.map,short=m.only?'纯载具':'联合战场';
 const profile=getProfile();
 player.avatarId=profile.avatarId;player.avatarUrl=profile.avatarUrl;
 const platforms=[...m.decks,...s.walls.filter(w=>w.hp)];
 for(let x=0;x<m.width;x+=32){
  const y=ground(m,x);platforms.push({x,y,w:32,h:810-y});
 }
 const map={...m,platforms,height:810,ladders:m.decks.map(d=>({x:d.ladder-10,y:d.y,w:20,h:ground(m,d.ladder)-d.y}))};
 function drawMapExtras(c,x,y,sx,sy,large){
  c.save();
  for(const a of [...m.stations.map(x=>({x,y:ground(m,x)})),...m.caches||[]]){
   rect(c,x+a.x*sx-2,y+a.y*sy-5,5,5,green);
   if(large)label(c,'AT',x+a.x*sx,y+a.y*sy-14,10,green,'center');
  }
  for(const v of s.cars){
   if(!v.hp||v.team!==p.team&&!onRadar(player,{alive:true,cx:v.x,cy:v.y,team:v.team,radarRevealTimer:v.crew.some(id=>s.people[id]?.reveal)||SONAR_ENABLED&&p.sonar&&Math.hypot(v.x-p.x,v.y-p.y)<650}))continue;
   const bx=x+v.x*sx,by=y+v.y*sy,col=v.id===p.car?gold:v.team===p.team?blue:red;
   const w=large?18:7;
   rect(c,bx-w/2,by-w/3,w,w*.66,'#101c29',col);
   if(large)label(c,vehicles[v.type].name,bx,by-15,10,col,'center',65);
  }
  c.restore();
 }
 return {player,fighters,doors:[],supplies:[],barrels:s.walls.filter(w=>w.kind==='fuel'&&w.hp).map(w=>({...w,alive:true})),teamScore:s.score,isOnline:online,drawMapExtras,map,mode:{id:s.map.only?'armor':'combined',name:short,short,targetKills:rules.score},
  matchTimeLeft:Math.max(0,rules.seconds-Math.max(0,s.time)),countdownTimer:-s.time,matchState:'playing',activePresetIdx:p.preset||0,pendingPresetIdx:p.pending||0,
  camera:{x:cam.left,y:0,width:cam.width,height:810}};
}

export function battleUI(stage,c,online,kits,map,card,actions){
 const h=newHighlights(),feed=[];
 let last=0,target='',alive=true,final=null,hidden=false,summary;
 const ui={paused:false,board:false,map:false,
  dispose(){panel.dispose()},
  get blocked(){return ui.paused||ui.map||!!final},
  resume(){
   if(final||!ui.paused)return;
   ui.paused=ui.map=ui.board=false;
   panel.sync(summary?.player||{},0,false,false,false);actions.release();
  },
  pause(){
   if(ui.paused)return ui.resume();
   if(final)return actions.home();
   if(ui.map||ui.board){ui.map=ui.board=false}
   else ui.paused=true;
   actions.release();panel.sync(summary?.player||{},0,ui.paused,false,false);
  },
  blur(){ui.board=false;actions.release();if(!online&&!ui.paused&&!final){ui.map=false;ui.pause()}},
  key(k,down,s,p){
   if(k==='Tab'){
    if(!ui.paused&&!ui.map)ui.board=down;
    if(final)paintEnd();
    return true;
   }
   if(final){if(!online&&down&&k==='Enter')actions.again();return true}
   if(ui.paused)return true;
   if(k==='KeyM'){
    if(down){ui.map=!ui.map;ui.board=false;actions.release()}
    return true;
   }
   if(ui.map)return true;
   if(/^F[1-5]$/.test(k)){
    if(down)actions.select(Number(k[1])-1);
    return true;
   }
   if(!p.hp&&down&&(k==='KeyA'||k==='KeyD')){
    const a=mates(s,p),i=a.findIndex(f=>f.id===target);
    target=a[(i+(k==='KeyA'?-1:1)+a.length)%a.length]?.id;
   }
   return s.time<0||!p.hp||p.waiting;
  },
  follow(s,p){
   if(p.hp){target='';alive=true;return p}
   if(alive){ui.map=ui.board=false;actions.release();alive=false}
   const list=mates(s,p),other=list.find(f=>f.id===target)||list[0];
   target=other?.id;return other||p;
  },
  draw(s,p,cam,u,dt,ping){
   const a=summary=battleState(s,p,cam,online,ping),{mode,map}=a;
   tickHighlights(h,dt,false);
   for(const e of s.events){
    if(e.n<=last||e.kind!=='kill')continue;
    last=e.n;
    const k=s.people[e.id];
    feed.unshift({killer:k?.name||'环境',killerTeam:k?.team,victim:e.value,victimTeam:e.team,weapon:e.weapon,isHeadshot:e.head,isRevenge:e.revenge,t:e.t});
    if(e.id===p.id)creditKill(h,{multiKill:e.chain,streak:e.streak},e.value,e.revenge,{source:{name:e.weapon,short:e.weapon,id:e.weaponId,blast:e.blast},headshot:e.head});
   }
   const feedCfg=VISUAL_CONFIG.hud.killFeed;
   feed.length=Math.min(feed.length,feedCfg.maxEntries);
   a.killFeed=feed.map(f=>({...f,life:feedCfg.lifetimeSec+f.t-s.time})).filter(f=>f.life>0).slice(0,p.hp?4:3);
   a.spectateTarget=s.people[target];
   hidden=ui.map||ui.board;
   panel.sync(p,s.time,ui.paused,hidden,false);
   if(a.player.alive&&!hidden&&!ui.paused&&s.time>=0){
    c.save();c.beginPath();c.rect(0,0,1440,714);c.clip();hud(c,s,p,cam,u,true);c.restore();
   }
   c.save();c.scale(1440/W,810/H);
   drawMatch(c,a,mode,map);
   drawFeed(c,a,VISUAL_CONFIG.hud,drawRadar(c,a,map));
   if(p.waiting)label(c,'正在等待空闲载具 · 刷新后自动部署',W/2,115,18,gold,'center');
   else if(p.hp){
    const v=s.cars[p.car];
    if(v)cockpit(c,s,p,v);else{drawLoadout(c,infantry(p));drawAT(c,p)}
    if(SONAR_ENABLED&&p.sonar)label(c,'声呐 '+p.sonar.toFixed(1)+' s',20,v?210:176,15,green);
    if(s.time>=0&&s.time<VISUAL_CONFIG.hud.messages.goSec)label(c,'开始作战',W/2,178,26,gold,'center');
    if(!hidden&&!ui.paused&&s.events.some(e=>e.id===p.id&&['hit','metal'].includes(e.kind)&&s.time-e.t<.16)){
     const x=cam.x(u.x)*W/1440,y=cam.y(u.y)*H/810;
     c.strokeStyle='#fff';c.lineWidth=2;c.beginPath();
     for(const i of [-1,1])for(const j of [-1,1]){c.moveTo(x+5*i,y+5*j);c.lineTo(x+10*i,y+10*j)}
     c.stroke();
    }
    drawKill(c,h,W/2,v?.warning?198:112);
   }else{
    if(map.only)a.respawnLabel='☠ 你已阵亡 · '+p.respawn.toFixed(1)+' 秒后重新部署 · 优先 '+vehicles[[...new Set(map.spawns.map(a=>a.type))][p.pending]]?.name;
    drawSpectate(c,a,mode);
   }
   if(s.time<0)drawCountdown(c,a,map,mode);
   if(ui.map)drawTacticalMap(c,a,map,mode);
   else if(ui.board)drawBoard(c,a,mode,map,drawCanvasAvatar);
   c.restore();
  },
  finish(winner,reward,custom){
   final=summary;ui.paused=false;ui.map=false;
   panel.sync(final.player,0,false,true,true);
   final.highlights={...h,endAge:1,reportDelay:0};
   final.matchResult={winner,reason:final.matchTimeLeft?'达到目标击杀':'时间结束'};
   final.matchSettlement={newlyUnlockedAtts:[],...reward,isCustomRoom:custom};
   paintEnd();
  },
  click(x,y){
   if(!final||ui.board)return;
   x=x*W/1440;y=y*H/810;
   if(reportHit(final,x,y))actions.home();
   else if(!online&&x>=W/2+65&&x<W/2+220&&y>=H/2+221&&y<H/2+256)actions.again();
  }
 };
 function paintEnd(){
  c.save();c.scale(1440/W,810/H);rect(c,0,0,W,H,'#081420');
  drawReport(c,final,final.mode,final.map);
  if(ui.board)drawBoard(c,final,final.mode,final.map,drawCanvasAvatar);c.restore();
 }
 const mates=(s,p)=>Object.values(s.people).filter(f=>f.id!==p.id&&f.hp&&!f.waiting&&!f.offline&&f.team===p.team);
 const panel=panels(stage,online,kits,map,card,{...actions,pause:ui.pause,resume:ui.resume});
 return ui;
}
