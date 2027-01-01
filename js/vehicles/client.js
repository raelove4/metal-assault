import {meter,stopMeter} from '../render/performance.js';
import {mountTouch} from '../ui/touchPad.js';
import {gunnerOf} from './tactics.js';
import {gunSocket} from '../config/vehicles.js';
import {depotAt,depotWait} from './simulation.js';
import {reclaim,wireExit,requestExit} from '../shared/recovery.js';
import {followedOut} from '../ui/queue.js';
import {setVehicleOnline} from '../core/gameplayTuning.js';
import {localMatchPeriod} from '../core/worldClock.js';
import {throwable} from '../shared/tactical.js';
import {drawFields,tacticalOverlay} from '../render/tacticalFx.js';
import {modStorage,skinStorage,readPaint} from '../core/vehicleGarage.js';
import {getCurrentAccount,isGuestSession,syncAccountProfileToCloud,roomToken,matching,readSettlement} from '../core/authClient.js';
import {courseKey,courseRecords,required,normalizeLauncher} from '../config/antiArmor.js';
import {equippedEffects} from '../shared/items.js';
import {refreshGoals} from '../ui/modeGoals.js';
import {garage,readMods} from './garage.js';
import {metrics} from './coach.js';
import {ownedSkins,trainingSkins} from '../config/vehicleSkins.js';
import {armored} from './armor.js';
import {makeTrails,shake as impactShake} from "./combatFx.js";
import {Battle,clean,clamp,nearby} from './simulation.js';
import {background,scene,paintCar} from './art.js';
import {carried} from './soldier.js';
import {battleUI,drawAT} from './battleUI.js';
import {actionFor,prefs} from '../core/preferences.js';
import {getProfile,settleMatch,sanitizePreset} from '../core/progression.js';
import {networkView} from './netView.js';
import {record,maxTicks} from './drillLog.js';
import {view} from './view.js';
import {hud} from './hud.js';
import {lessons} from './course.js';
import {layer} from './infantry.js';
import {vehicles as V,arenas} from '../config/vehicles.js';
import {state} from '../state.js';
import {equippedLook,ownerKey} from '../core/localLook.js';
import {getSavedNickname,getSavedAccount,getAuthToken,API_BASE} from '../net/authAdapter.js';
import {resolveMatchEndpoint} from '../config/networkConfig.js';
import {PROTOCOL,REJOIN_SECONDS} from '../shared/version.js';
import {vehicleSound} from './sound.js';
import {unlockAudio,playRoundEnd} from '../core/audio.js';
import {Client} from 'https://esm.sh/colyseus.js@0.15';

const root=document.createElement('dialog');
root.id='vehicle-hub';document.body.append(root);
const query=q=>root.querySelector(q);
let arena='runway',choice='tank',closeGame,session=0,records;
const storage=()=>courseKey(getSavedAccount()?.uid);
const garageOwner=()=>isGuestSession()?undefined:getCurrentAccount()?.uid;
const modKey=()=>modStorage(garageOwner());
const skinKey=()=>skinStorage(garageOwner());
const readSkins=()=>readPaint(skinKey(),records,getProfile().level,getProfile().rewardBook);
function drawCard(canvas,type,skin){
 const c=canvas.getContext('2d');
 c.clearRect(0,0,canvas.width,canvas.height);c.save();
 if(armored(type)){c.translate(type==='tank'?132:151,77);c.scale(1.65,1.65)}
 else if(V[type].air){c.translate(168,84);c.scale(1.01,1.01)}
 else if(type==='gun'){c.translate(125,89);c.scale(1.65,1.65)}
 else {c.translate(155,68);c.scale(1.9,1.9)}
 paintCar(c,{x:0,y:0,fit:readMods(modKey())[type],aim:V[type].air ? .08 : type==='gun' ? -.39 : 0,type,team:'blue',tilt:0,skin},.018);
 c.restore();
}
function save(){
 try{localStorage.setItem(storage(),JSON.stringify(records));return true}catch{return false}
}
function stop(){
 session++;closeGame?.();closeGame=null;setVehicleOnline(false);
}
// 部署、训练选科均由主界面持有。只在实际开局或改装时打开载具层。
function enter(onExit,defer=false){
 stop();
 records=courseRecords(getSavedAccount()?.uid);
 root.onclose=()=>{stop();root.replaceChildren();onExit(root.returnValue)};
 root.returnValue='';
 if(!defer&&!root.open)root.showModal();
}
function menu(course,error='',target=course?'training':'mode'){
 stop();
 if(root.open)root.close(target);
 else{root.returnValue=target;root.onclose()}
 if(error)alert(error);
}
export function deploy(level,preferred,online,options,onExit){
 enter(onExit,online);
 arena=level;choice=preferred;
 root.oncancel=e=>{e.preventDefault();menu(false)};
 return start(null,online,options);
}
export function train(i,onExit){
 enter(onExit);
 root.oncancel=e=>{e.preventDefault();menu(true)};
 return start(i);
}
export function workshop(onExit,initialPaint){
 enter(dest=>dest?.startsWith('shop:')?onExit('shop','vehicleSkin:'+dest.slice(5)):onExit(dest));
 const skins=readSkins();
 function show(type,message){
  garage(root,type,modKey(),skins[type],ownedSkins(records,getProfile().level,getProfile().rewardBook),paint=>{
   skins[type]=paint;
   try{localStorage.setItem(skinKey(),JSON.stringify(skins));return true}catch{return false}
  },{select:show,exit:screen=>root.close(screen),message,initialPaint});
  initialPaint=null;
  if(message&&garageOwner()){
   const status=root.querySelector('[role=status]');
   status.textContent=message+' · 正在同步';
   syncAccountProfileToCloud({immediate:true}).then(ok=>{
    if(status.isConnected&&status.textContent.endsWith('正在同步'))status.textContent=ok?'配装已同步至账号 · '+V[type].name:message+' · 云端未确认，请检查同步提示';
   });
  }
 }
 show('tank');
}
async function start(i,online=false,opts={}){
 stop();setVehicleOnline(online);const token=session;unlockAudio();
 const training=i!=null,look=equippedLook(ownerKey(getSavedAccount()),getProfile()),preset=sanitizePreset(state.presets[state.activePresetIdx]);
 const kits=state.presets.map(raw=>{
  const k=sanitizePreset(raw);
  return {...k,launcher:normalizeLauncher(required(k.launcher,getProfile()).length?{type:k.launcher.type}:k.launcher)};
 });
 let accountBound=false;
 let level=training?'drill':arena;
 const kit={...preset,launcher:normalizeLauncher(required(preset.launcher,getProfile()).length?{type:preset.launcher.type}:preset.launcher)};
 const name=getSavedNickname()||'驾驶员';
 let id='me',s,room,raf,done=false,dt=0,prev=performance.now(),lastSend=0,acc=0;
 const ctrl=new AbortController(),listen=(el,t,fn)=>el.addEventListener(t,fn,{capture:true,signal:ctrl.signal});
 root.innerHTML='<div class="vh-stage"><canvas width="1440" height="810"></canvas><button class="vh-quit">Esc　返回</button><div class="vh-note">准备战场…</div></div>';
 const quit=async action=>{if((!online||done||await requestExit(room))&&token===session)action()};
 query('.vh-quit').onclick=()=>quit(()=>menu(training));
 const canvas=query('canvas'),c=canvas.getContext('2d'),note=query('.vh-note');
 let back,models,wire,recovering=false,requested=-Infinity;
 const log=[],captureCourse=training&&getAuthToken();
 let ticks=0,restartAt=0;
 const sound=vehicleSound();
 listen(document,'visibilitychange',()=>{if(document.hidden)sound.pause()});
 const trails=makeTrails(),cam=view();
 let pad;
 let waiting,ui,ping=0,nextPing=0;
 const cancel=root.oncancel;
 closeGame=()=>{stopMeter(root);pad?.dispose();waiting?.dispose();root.oncancel=cancel;ui?.dispose();sound.pause();ctrl.abort();cancelAnimationFrame(raf);room?.leave();
  if(!done&&room?.receiptId&&room.abandoned){
   if(accountBound)readSettlement(room.receiptId,()=>{},false);
   else if(online&&!training&&s?.people[id]&&isGuestSession()){
    const p=s.people[id];
    settleMatch({matchId:room.receiptId,exit:'quit'},{...p,kills:p.score},
     {custom:s.custom,online,stats:p.stats||{},mode:s.map.only?'纯载具':'联合战场',mapId:level,score:s.score});
   }
  }
  models?.dispose()};
 if(online){
  refreshGoals();
  try{
   const endpoint=resolveMatchEndpoint(location),client=new Client(endpoint);
   const accountToken=endpoint===API_BASE&&!new URLSearchParams(location.search).has('server')?roomToken():'';
   accountBound=!!accountToken;
   const identity=getSavedAccount()||getProfile();
   const login={visit:opts.visit,seatKey:opts.plan?.key,avatarId:identity?.avatarId,avatarUrl:identity?.avatarUrl,arena,choice,kits,preset:state.activePresetIdx,vehicleSync:1,provider:accountToken?'account':'guest',accountToken,mods:readMods(modKey()),skins:readSkins(),protocol:PROTOCOL,name,kit,look,password:opts.password,fillBots:opts.fillBots};
   matching(true);
   try{room=opts.plan?.rejoin?await reclaim(client,opts.plan):opts.plan?await client.joinById(opts.plan.room,login):opts.formalBot?await client.create('combined_bot',{...login,difficulty:opts.difficulty}):opts.code?await client.joinById(opts.code,login):opts.create?await client.create('combined_private',login):await client.joinOrCreate('combined',login)}finally{matching(false)}
   if(opts.code&&room.name!=='combined_private'){room.leave();throw Error('房间类型错误')}
   if(token!==session){room.leave();return}
   if(opts.plan){room.sessionId=opts.plan.sid;room.plan=opts.plan}
   id=room.sessionId;
   waiting=opts.wait(root,room,grouped=>menu(false,'',grouped?'lobby':'mode'));
   query('.vh-stage').hidden=true;
   const portraits=new Map();
   room.onMessage('portrait',p=>{if(!s)portraits.set(p.id,p.url)});
   room.onMessage('lobby',l=>{
    if(token===session&&!s)waiting?.update(l,portraits);
   });
   wire=networkView(id,arenas);
   const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
   function attach(link){
    wireExit(link);
    link.accountBound=accountBound;
    window.dispatchEvent(new CustomEvent('ma:radio',{detail:{room:link,root:waiting?document.body:root,phase:()=>
     token!==session||link!==room||done||recovering||ui?.blocked?'':waiting?'room':'team'}}));
    link.onMessage('latency',t=>{ping=Math.round(performance.now()-t)});
    link.onMessage('frame',packet=>{
     if(token!==session||link!==room||done)return;
     if(packet.full?.matchId)link.receiptId=packet.full.matchId;
     const data=wire.receive(packet,performance.now());
     if(!data){if(performance.now()-requested>700){requested=performance.now();link.send('sync')}return}
     if(data.people[id]&&!Array.isArray(data.people[id].loadout)){
      menu(false,'载具后端版本不匹配，请刷新并更新服务器');return;
     }
     if(waiting){
      waiting.dispose();waiting=null;query('.vh-stage').hidden=false;if(!root.open)root.showModal();root.append(document.getElementById('radio-dock'));
     }
     if(data.arena!==level){arena=level=data.arena;back=background(arenas[level])}
     if(recovering){recovering=false;prev=performance.now();held.clear();input=clean();trails.paths.clear()}
     s={...data,map:arenas[level]};
    });
    link.onLeave(async code=>{
     if(token!==session||done||link!==room)return;
     if(waiting&&accountBound&&link.name==='combined_private'&&code!==4021){menu(false,'','lobby');return}
     if(code===4021&&waiting){menu(false,'','lobby');followedOut();return}
     if(!s||!link.reconnectionToken||![1001,1005,1006,1011,1012,1013].includes(code)){
      menu(false,code===4015?'队伍匹配取消，请重新准备':'载具房间连接已断开');return;
     }
     recovering=true;sound.pause();wire.reset();held.clear();input=clean();
     note.hidden=false;note.textContent='连接中断 · 正在返回原对局…';
     const until=performance.now()+REJOIN_SECONDS*1000;
     for(const wait of [180,380,650,1050,1350,1700,1900,1300,1200,300]){
      await delay(wait);
      if(token!==session||done||link!==room)return;
      if(performance.now()>=until)break;
      try{
       const pending=client.reconnect(link.reconnectionToken);
       const next=await Promise.race([pending,delay(until-performance.now())]);
       if(!next){pending.then(r=>r.leave()).catch(()=>{});break}
       if(token!==session||done||link!==room){next.leave();return}
       if(next.sessionId!==id||next.roomId!==link.roomId){next.leave();break}
       room=next;next.receiptId=link.receiptId;attach(next);next.send('sync');
       setTimeout(()=>{if(token===session&&room===next&&recovering&&!done)menu(false,'未收到恢复快照')},3500);
       return;
      }catch{}
     }
     if(token===session&&link===room)menu(false,'自动重连结束，登录账号可在有效期内返回对局','lobby');
    });
   }
   attach(room);if(room.returning)room.send('sync');
  }catch{if(token===session)menu(false,opts.code?'加入失败，请检查房间号、密码和开局状态':'连接失败，请检查登录状态和服务器版本');return}
 }else{
  s=new Battle(level,i);
  s.veteran=!training&&opts.difficulty==='veteran';
  if(training){Object.assign(s.people.me,equippedEffects(getProfile()));s.people.me.appearance=look;s.setSkins(s.people.me,readSkins(),ownedSkins(records,getProfile().level,getProfile().rewardBook))}
  else{
   const p=s.add('me',name,'blue',kit,false,look);Object.assign(p,equippedEffects(getProfile()));s.setSkins(p,readSkins(),ownedSkins(records,getProfile().level,getProfile().rewardBook));s.setMods(p,readMods(modKey()));
   if(s.map.only){s.leave(p,true);p.choice=choice;s.assign(p)}
   s.configure(p,kits.map(kit=>({kit,notice:''})),s.map.only?[...new Set(s.map.spawns.map(a=>a.type))].indexOf(choice):state.activePresetIdx);
   s.period=localMatchPeriod();
   s.deploy();
   for(let j=1;j<10;j++)s.add('b'+j,'支援 '+j,j<5?'blue':'red',{},true);
  }
 }
 back=background(s?.map||arenas[level]);models=layer();
 let input=clean({x:740,y:570}),mx=740,my=570;
 const send=()=>{
  if(!room||done||!s||recovering)return;
  lastSend=performance.now();
  const cmd=wire.send(input,lastSend),me=s.people[id];
  if(input.use&&me){
   cmd.seated=me.car;
   cmd.vehicle=me.car>=0?me.car:nearby(s,me)?.id??-1;
  }
  room.send('drive',cmd);
  for(const k of ['use','seat','jump','flare','frag','slot','reload','roll','gadget','melee'])input[k]=false;
 };
 const move=e=>{if(e.pointerType==='touch'&&pad?.enabled)return;pad?.mouse();const r=canvas.getBoundingClientRect();mx=(e.clientX-r.left)*1440/r.width;my=(e.clientY-r.top)*810/r.height;cam.aim(input,mx,my)};
 listen(canvas,'pointermove',move);
 let pointer=-1;const held=new Set();
 function release(){
  held.clear();input=clean();cam.aim(input,mx,my);
  if(pointer>=0&&canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer);
  send();
 }
 function select(n){
  if(done||recovering)return;
  if(online)room.send('preset',n);else s.select(s.people[id],n);
 }
 function mount(){
  query('.vh-quit').hidden=true;
  const skins=readSkins();
  ui=battleUI(query('.vh-stage'),c,online,kits,s.map,(el,type)=>drawCard(el,type,skins[type]),{
   select,release,again:()=>start(i,false,opts),garage:()=>quit(()=>menu(false)),home:()=>quit(()=>{stop();root.close('lobby')})
  });
  root.oncancel=e=>{e.preventDefault();ui.pause()};
 }
 function press(code,down){
  const k=code.startsWith('@')?code.slice(1):actionFor(code);
  if(recovering||!s?.people[id]||document.getElementById('settings')?.open)return;
  if(ui&&ui.key(k||code,down,s,s.people[id]))return;
  if(!k||done)return;
  const firstPress=down&&!held.has(code);
  if(down)held.add(code);else held.delete(code);
  const on=down||[...held].some(key=>(key.startsWith('@')?key.slice(1):actionFor(key))===k);
  if(training&&down&&k==='KeyT'){start(i);return}
  if(training&&down&&k==='KeyN'){end(true);return}
  if(k==='Space')input.brake=on;
  if(/^Key[WASD]$/.test(k))input[k[3].toLowerCase()]=on;
  if(k==='Mouse0')input.fire=on;
  if(k==='Mouse2')input.alt=on;
  if(k==='KeyG'&&throwable(s.people[id].throwableId).contact){
   if(firstPress)input.frag=true;
   input.throwing=false;
  }else if(k==='KeyG'){
   if(!on&&input.throwing)input.frag=true;
   input.throwing=on;
  }
  if(down){
   const action={KeyE:'use',KeyC:'seat',KeyF:'flare',Space:'jump',KeyR:'reload',KeyQ:'gadget',ShiftLeft:'roll'}[k];
   if(action)input[action]=true;
   if(/^Digit[1-6]$/.test(k))input.slot='key'+k[5];
   if(k==='KeyV'){
    input.melee=true;
    if(s.people[id].car<0)input.fire=false;
   }
  }
  send();
 }
 pad=mountTouch(root,{
  key:(k,on)=>press('@'+k,on),clear(){if(ui)ui.board=false;release()},
  forward:()=>s.people[id].team==="blue"?0:Math.PI,
  pause:()=>ui?ui.pause():quit(()=>menu(training)),
  aim(a,power){
   const p=s.people[id],v=s.cars[p.car],o=v?gunSocket(v):{x:0,y:0};
   const reach=v?.type==='gun'?1400*power:!v&&['beam','seeker'].includes(p.slot)?900*power:360;
   mx=cam.x((v||p).x+o.x+Math.cos(a)*reach);
   my=cam.y((v||p).y+o.y+Math.sin(a)*reach);
   cam.aim(input,mx,my);
  }
 });
 function controls(p){
  if(!pad.enabled||recovering||waiting||done||!root.open||ui?.paused||s.course?.failed||
     document.querySelector('dialog[open]:not(#vehicle-hub)'))return null;
  if(ui?.map)return {group:'map',map:true};
  if(!p.hp||p.waiting||s.time<0&&!training)return {group:'spectate',dead:true,combined:true};
  const v=s.cars[p.car],shared={training,radio:online&&!prefs.noRadio,combined:true};
  if(!v){
   const slots=carried(p),i=depotAt(s.map,p),at=i>=0&&!depotWait(p,i,s.time);
   const labels=slots.map((k,n)=>k?['主一','主二','副枪','追光','猎空','近战'][n]:null);
   if(at){labels[2]='领追光';labels[3]='领猎空'}
   return {...shared,group:'combined',move:true,vertical:true,gun:true,
     use:nearby(s,p)?'登乘':null,slots:labels,selected:'Digit'+(slots.indexOf(p.slot)+1),
     alt:p.slot==='beam'?'制导':null,throwLabel:throwable(p.throwableId).short};
  }
  const cfg=V[v.type],driver=v.crew[0]===id,gun=gunnerOf(v,s.people)===id&&cfg.guns.length>0;
  const mobile=driver&&cfg.speed>0;
  return {...shared,group:v.type+'-'+v.crew.indexOf(id),car:true,move:mobile,vertical:cfg.air,
   flight:cfg.air,brake:mobile,defense:driver&&cfg.defense?(cfg.air?'热诱':'烟幕'):null,
   gun,artillery:v.type==='gun',seat:!s.map.only&&v.crew.length>1,exit:!s.map.only,
   autoGun:driver&&cfg.guns.length&&!cfg.door&&s.people[v.crew[1]]?.bot,
   alt:cfg.guns.length>1?(cfg.air?'火箭':'副炮'):null};
 }
 listen(canvas,'pointerdown',e=>{if(!done&&e.pointerType==='touch'&&pad.enabled)return;move(e);if(done)return e.button===0&&ui?.click(mx,my);pointer=e.pointerId;canvas.setPointerCapture(pointer);press('Mouse'+e.button,true)});
 listen(window,'mouseup',e=>press('Mouse'+e.button,false));
 listen(canvas,'contextmenu',e=>e.preventDefault());
 listen(window,'clear-game-input',()=>{if(!waiting&&s&&!done)release()});
 listen(window,'blur',e=>{if(e.target===window){if(ui)ui.blur();else release()}});
 listen(canvas,'wheel',e=>{
  if(!ui||ui.blocked||!prefs.wheel||recovering||s.time<0)return;
  const p=s.people[id];
  if(!p.hp||p.car>=0)return;
  e.preventDefault();
  const step=(e.deltaY>0)!==prefs.invert?1:-1;
  const slots=carried(p);let n=slots.indexOf(p.slot);
  do{n=(n+slots.length+step)%slots.length}while(!slots[n]);
  input.slot=slots[n];send();
 });
 function end(skip=false){
  stopMeter(root);done=true;pad?.update(null);sound.pause();playRoundEnd(!skip&&(!s.over||s.over===(s.people[id].team==='blue'?'蓝队胜利':'红队胜利')));
  let title=s.over,info='';
  if(training){
   const first=!records[i]&&!skip;
   if(!skip)records[i]=true;
   title=skip?'已跳过 · '+lessons[i][0]:lessons.every((_,n)=>records[n])?'五科通过 · 载具训练完成':lessons[i][0]+' · 通过';
   info=save()?'训练进度 '+lessons.filter((_,n)=>records[n]).length+' / 5':'当前浏览器无法保存进度';
   note.classList.add('vh-report');
   const values=metrics(s);
   const unlocked=trainingSkins(records).length;
   info='<span class="vh-results">'+['本科用时','命中 / 发射','命中率'].map((name,n)=>'<span>'+name+'<strong>'+values[n]+'</strong></span>').join('')+'</span>'+info+
    '<br>'+(skip?'本次未计入通关':unlocked?(first?'首次全科通过 · 解锁':'已解锁')+'「金翼教官」载具涂装':first?'本科首次通过 · 集齐五科可解锁涂装':'本科重练完成');
  }else{
   const p=s.people[id],stats=p.stats,custom=!!(s.custom||opts.code||opts.create);
   const winner=s.winner??(s.score.blue===s.score.red?'draw':s.score.blue>s.score.red?'blue':'red');
   if(!online&&!isGuestSession()){ui.finish(winner,{unranked:true,practice:true},custom);return}
   if(online&&!isGuestSession()){
    if(!accountBound){ui.finish(winner,{unranked:true},custom);return}
    const pending=readSettlement(s.matchId,reward=>{
     if(token===session&&room)ui.finish(winner,reward,custom);
    });
    ui.finish(winner,pending,custom);return;
   }
   const context={custom,online,stats,seconds:Math.max(0,Math.floor(s.time)),mode:s.map.only?'纯载具':'联合战场',mapId:level,score:s.score};
   const result={winner,period:s.period,matchId:s.matchId,split:{[id]:{humanKills:stats.humanKills,botKills:stats.botKills}}};
   const reward=settleMatch(result,{...p,kills:p.score},context);
   ui.finish(winner,{...reward,humanKills:stats.humanKills,botKills:stats.botKills},custom);return;
  }
  note.hidden=false;note.innerHTML='<h2>'+title+'</h2><p>'+info+'</p><button data-home>返回</button> <button data-redo>重玩</button>'+(training&&i<4?' <button class="vh-gold" data-next>下一科 ›</button>':'');
  query('[data-home]').onclick=()=>menu(training);query('[data-redo]').onclick=()=>opts.plan||opts.code||opts.create?menu(false):start(i,online,opts);
  if(!skip&&captureCourse){
   const status=document.createElement('p');note.append(status);
   status.textContent='正在核验并同步本科进度…';
   if(ticks>maxTicks)status.textContent='本机通过 · 联机核验需在 5 分钟内完成本科目';
   else fetch(API_BASE+'/api/account/vehicle-course',{method:'POST',headers:{Authorization:'Bearer '+captureCourse,'Content-Type':'application/json'},body:JSON.stringify({i,log})})
    .then(async res=>{if(!res.ok||!(await res.json()).ok)throw Error();status.textContent='本科进度已同步至账号'})
    .catch(()=>{status.textContent='账号同步失败 · 请登录后重练'});
  }
  if(query('[data-next]'))query('[data-next]').onclick=()=>start(i+1);
 }
 for(const type of ['keydown','keyup'])listen(window,type,e=>{
  if(document.getElementById('settings')?.open)return;
  if(document.getElementById('friends')?.open)return;
  if(waiting)return;
  e.stopImmediatePropagation();e.preventDefault();
  const down=type==='keydown',k=e.code;
  if(e.repeat)return;
  if(down&&k==='Escape'){if(ui)ui.pause();else void quit(()=>menu(training));return}
  if(done&&!ui)return;
  press(k,down);
 });
 function frame(now){
  if(done||session!==token)return;
  raf=requestAnimationFrame(frame);
  dt=Math.min(.08,(now-prev)/1000);prev=now;
  meter(root,now,!recovering&&!!s?.people[id]&&!waiting&&!ui?.paused&&!s.course?.failed&&s.time>=0,
    models.hardware?'3D':'2D',models.stats);
  if(recovering||!s?.people[id]){pad.update(null);return}
  if(s.course?.failed){
   pad.update(null);
   if(!restartAt){sound.pause();restartAt=now+2000}
   note.hidden=false;
   note.textContent=s.course.failed+' · '+Math.ceil((restartAt-now)/1000)+' 秒后重练本科';
   if(now>=restartAt)start(i);
   return;
  }
  if(online)s=wire.draw(input,now,dt);
  note.hidden=true;const p=s.people[id];
  if(!training&&!ui)mount();
  pad.update(controls(p));
  if(ui?.paused&&!online){sound.pause();return}
  if(online){
   if(now>nextPing){nextPing=now+2500;room.send('latency',now)}
   if(p.hp&&!p.waiting&&now-lastSend>=33)send()
  }
  else{acc+=dt;s.inputs.set(id,input);while(acc>=1/60){if(captureCourse&&++ticks<=maxTicks){Object.assign(input,clean(input));record(log,input)}s.step();acc-=1/60;if(s.course?.done||s.course?.failed)break}}
  if(online||acc<dt)pad.sampled();
  const v=s.cars[p.car];
  const focus=ui?ui.follow(s,p):p;
  cam.step(focus,s.cars[focus.car],ui?.blocked||!p.hp?720:mx,dt,s.map.width);cam.aim(input,mx,my);
  s.localId=id;s.showTags=document.getElementById('btn-pause-bot-tag')?.textContent.includes('开启');
  if(ui?.paused)sound.pause();else sound.update(s,p,now);
  const magnitude=impactShake(s,p,v),shift=Math.sin(now*.097)*magnitude/cam.z;
  const offset=clamp(cam.left+(cam.z===1?Math.round(shift):shift),0,s.map.width-cam.width);
  c.save();
  c.clearRect(0,0,canvas.width,canvas.height);
  c.translate(0,cam.top);c.scale(cam.z,cam.z);
  const padding=cam.top/cam.z;
  if(padding){
   c.drawImage(back,offset,0,cam.width,1,0,-padding,cam.width,padding+1);
   c.drawImage(back,offset,809,cam.width,1,0,809,cam.width,padding+1);
  }
  scene(c,s,offset,back,()=>models.draw(c,s,offset,dt,cam.width,id,getProfile()),models.hardware,trails);
  c.translate(-offset,0);drawFields(c,s.fields,focus);
  c.restore();tacticalOverlay(c,s.fields,p,1440,810);if(ui)ui.draw(s,p,cam,input,dt,ping);else{hud(c,s,p,cam,input);if(p.hp&&p.car<0)drawAT(c,p,108)}
  if(s.over||s.course?.done)end();
 }
 raf=requestAnimationFrame(frame);
}
