import {launchers,courseKey,courseRecords,required,normalizeLauncher} from '../config/antiArmor.js';
import {garage,readMods} from './garage.js';
import {metrics} from './coach.js';
import {trainingSkins,vehicleSkins,skinId,skinLoadout} from '../config/vehicleSkins.js';
import {armored} from './armor.js';
import {makeTrails,shake as impactShake} from "./combatFx.js";
import {Battle,clean,clamp,nearby} from './simulation.js';
import {background,scene,paintCar} from './art.js';
import {obstacle} from './scenery.js';
import {carried} from './soldier.js';
import {battleUI,drawAT} from './battleUI.js';
import {actionFor,hint,prefs} from '../core/preferences.js';
import {settleMatch,sanitizePreset} from '../core/progression.js';
import {networkView} from './netView.js';
import {record,maxTicks} from './drillLog.js';
import {view} from './view.js';
import {hud} from './hud.js';
import {lessons} from './course.js';
import {layer} from './infantry.js';
import {vehicles as V,arenas} from '../config/vehicles.js';
import {state} from '../state.js';
import {loadLook,ownerKey} from '../core/localLook.js';
import {getSavedNickname,getSavedAccount,getAuthToken,API_BASE} from '../net/authAdapter.js';
import {resolveMatchEndpoint} from '../config/networkConfig.js';
import {PROTOCOL,REJOIN_SECONDS} from '../shared/version.js';
import {vehicleSound} from './sound.js';
import {unlockAudio,playRoundEnd} from '../core/audio.js';
import {Client} from 'https://esm.sh/colyseus.js@0.15';

const root=document.createElement('dialog');
root.id='vehicle-hub';document.body.append(root);
const query=q=>root.querySelector(q);
let queue='pvp_match';
let arena='runway',choice='tank',closeGame,task,session=0,records;
const storage=()=>courseKey(getSavedAccount()?.uid);
const modKey=()=>'ma_h5_vehicle_mods_v1:'+(getSavedAccount()?.uid||'guest');
const skinKey=()=>'ma_h5_vehicle_skins_v1:'+(getSavedAccount()?.uid||'guest');
const memory=new Map();
function readSkins(){
 const key=skinKey();
 if(memory.has(key))return memory.get(key);
 let raw;
 try{raw=JSON.parse(localStorage.getItem(key))}catch{}
 const skins=skinLoadout(raw,trainingSkins(records));memory.set(key,skins);return skins;
}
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
 session++;closeGame?.();closeGame=null;
}
function menu(course,error=''){
 stop();
 records=courseRecords(getSavedAccount()?.uid);

 task=course;
 root.innerHTML='<section class="vh-panel"><header><h2>'+(course?'载具操作训练':'载具作战')+'</h2><button data-toggle>'+(course?'载具作战':'操作训练')+'</button><button data-back>返回大厅</button></header><main></main><footer></footer></section>';
 query('[data-back]').onclick=()=>root.close();
 query('[data-toggle]').onclick=()=>menu(!course);
 const main=query('main'),footer=query('footer');
 if(course){
  main.innerHTML='<p>独立训练场　 /　完成 '+lessons.filter((_,i)=>records[i]).length+' / 5　 ·　'+hint('KeyN')+' 跳过　'+hint('KeyT')+' 重练　Esc 返回</p>'+lessons.map(([name],i)=>'<button class="vh-course" data-i="'+i+'"><strong>0'+(i+1)+'　'+name+'</strong>  '+['坦克 · 悍马 · 防空装甲车','阿帕奇 · 黑鹰 · 空降','仰角 · 力度 · 越障射击','治疗 · 弹药 · 护甲','驾束 · 软锁 · 干扰弹'][i]+'<b>'+(records[i]?'已通过　重练':'开始训练 ›')+'</b></button>').join('');
  for(const b of main.querySelectorAll('button'))b.onclick=()=>start(+b.dataset.i);
  footer.textContent=error||'五科通过解锁「金翼教官」涂装 · 跳过不计通过 · 联机需登录并核验全部五科，旧本机记录需重练。';
 }else{
  main.innerHTML='<div class="vh-tabs">'+['runway','bridge','armor'].map(id=>'<button data-map="'+id+'" aria-pressed="'+(arena===id)+'">'+arenas[id].name+'　'+(arenas[id].only?'纯载具':'联合')+'</button>').join('')+'</div><canvas width="1120" height="175"></canvas><p>'+(arenas[arena].only?'纯载具　/　选择优先车型，已占用时分配空车。全程锁定载具，阵亡后重新配车。':'步坦协同　/　1～3 配装　4 / 5 反甲　V 近战')+'</p><div class="vh-fleet"></div><p id="vh-info"></p>';
  const map=arenas[arena],bg=background(map),ctx=bg.getContext('2d');
  for(const wall of map.walls)obstacle(ctx,wall);
  query('canvas').getContext('2d').drawImage(bg,0,0,1120,175);
  main.querySelector('p').textContent=map.brief+'　/　'+(map.only?'优先车型 · 阵亡自动配车':hint('KeyW')+' / '+hint('KeyS')+' 爬梯　'+hint('KeyE')+' 登乘　'+hint('KeyF')+' 干扰　'+hint('Digit3')+' / '+hint('Digit4')+' 箱旁领取　'+hint('Digit4')+' / '+hint('Digit5')+' 切 AT　'+hint('KeyV')+' 近战');
  for(const b of main.querySelectorAll('[data-map]'))b.onclick=()=>{arena=b.dataset.map;menu(false)};
  const fleet=query('.vh-fleet'),skins=readSkins();
  const rack=document.createElement('div');rack.className='vh-rack';main.append(rack);
  function showSkins(type,canvas){
   rack.replaceChildren();
   const title=document.createElement('b');title.textContent='载具涂装';rack.append(title);
   const status=document.createElement('small');status.textContent='按车型保存在本机 · 驾驶时生效';
   for(const [id,def] of Object.entries(vehicleSkins)){
    if(skinId(type,id,trainingSkins(records))!==id)continue;
    const b=document.createElement('button');b.textContent=def.name;
    b.setAttribute('aria-pressed',skins[type]===id);
    if(def.paint)b.style.setProperty('--coat','linear-gradient(120deg,'+def.paint[0]+' 50%,'+def.paint[1]+' 50%)');
    b.onclick=()=>{
     skins[type]=id;
     for(const a of rack.querySelectorAll('button'))a.setAttribute('aria-pressed',a===b);
     drawCard(canvas,type,id);
     try{localStorage.setItem(skinKey(),JSON.stringify(skins));status.textContent=V[type].name+' · 已保存至本机'}
     catch{status.textContent='存储不可用 · 本次会话生效'}
    };
    rack.append(b);
   }
   const open=document.createElement('button');open.className='vh-gold';open.textContent='载具改装 ›';
   open.onclick=()=>garage(root,type,modKey(),skins[type],trainingSkins(records),paint=>{
    skins[type]=paint;
    try{localStorage.setItem(skinKey(),JSON.stringify(skins));return true}catch{return false}
   },msg=>menu(false,msg));
   rack.append(status,open);
  }
  const types=[...new Set(arenas[arena].spawns.map(s=>s.type))];
  if(!types.includes(choice))choice=types[0];
  for(const type of types){
   const b=document.createElement('button');b.innerHTML='<canvas width="310" height="136"></canvas>'+V[type].name;
   drawCard(b.firstChild,type,skins[type]);
   b.onclick=()=>{
    choice=type;showSkins(type,b.firstChild);
    for(const a of fleet.children)a.setAttribute('aria-pressed',a===b);
    const d=V[type];query('#vh-info').textContent=d.hp+' 耐久　 /　'+d.seats+' 座　 /　'+['主炮破障，右键同轴机枪','左键航炮，右键火箭，W / S 升降','第二座控制舱门机枪，E 空降','大仰角速射，对空增伤','高速突袭，重机枪压制','鼠标调仰角，距离控制力度','停稳治疗并补充弹药'][Object.keys(V).indexOf(type)];
   };fleet.append(b);
  }
  fleet.children[types.indexOf(choice)].click();
  footer.innerHTML='<span></span><button data-local>人机对战</button><button class="vh-gold" data-net>在线作战 ›</button>';
  if(!arenas[arena].only){
   const select=document.createElement('select');select.setAttribute('aria-label','联合战场出击配置');
   state.presets.forEach((kit,i)=>select.add(new Option('配置 '+(i+1)+' · '+kit.primaryId.toUpperCase(),String(i))));
   select.value=String(state.activePresetIdx);
   select.onchange=()=>{state.activePresetIdx=state.pendingPresetIdx=Number(select.value);menu(false)};
   footer.insertBefore(select,query('[data-local]'));
  }
  const chosen=state.presets[state.activePresetIdx].launcher;
  const title=required(chosen,records).length?'AT 箱领取原厂弹':normalizeLauncher(chosen).type==='rpg'?'AT 箱手动领取':'AT 箱改装 · '+launchers[normalizeLauncher(chosen).type].title;
  footer.firstChild.textContent=error||'5v5 · 7 分钟 · 先达 20 击杀 · '+(arenas[arena].only?'空位由 Bot 补齐':title);
  query('[data-local]').onclick=()=>start(null);
  const pane=document.createElement('div');pane.className='vh-private';
  pane.innerHTML='<label><input type="checkbox" checked data-fill> 允许补充 Bot</label><input data-pass type="password" maxlength="32" placeholder="房间密码（可选）"><button data-create>创建自定义房</button><input data-code maxlength="24" placeholder="载具房间号"><button data-join>加入房间</button>';
  main.append(pane);
  const nav=document.createElement('nav');nav.className='vh-tabs vh-queue';
  for(const [id,title] of [['pvp_match','对战匹配'],['bot_practice','人机练习'],['custom_room','自定义房间']]){
   const btn=document.createElement('button');btn.textContent=title;btn.setAttribute('aria-pressed',id===queue);
   btn.onclick=()=>{queue=id;menu(false)};nav.append(btn);
  }
  query('header').insertBefore(nav,query('[data-toggle]'));
  pane.hidden=queue==='bot_practice';
  for(const el of pane.children)if(!el.matches('label'))el.hidden=queue!=='custom_room';
  query('[data-local]').hidden=queue!=='bot_practice';
  query('[data-net]').hidden=queue!=='pvp_match';
  const options=()=>({fillBots:query('[data-fill]').checked,password:query('[data-pass]').value});
  query('[data-net]').onclick=()=>start(null,true,{fillBots:options().fillBots});
  query('[data-create]').onclick=()=>start(null,true,{...options(),create:true});
  query('[data-join]').onclick=()=>{
   const code=query('[data-code]').value.trim();
   if(code)start(null,true,{...options(),code});else query('[data-code]').focus();
  };
 }
}
export function open(course,tab='pvp_match'){
 queue=tab;
 if(!root.open)root.showModal();
 menu(course);
}
root.oncancel=e=>{e.preventDefault();if(closeGame)menu(task);else root.close()};
root.onclose=()=>{stop();window.dispatchEvent(new Event('vehicle-lobby'))};
async function start(i,online=false,opts={}){
 stop();const token=session;unlockAudio();
 const training=i!=null,look=loadLook(ownerKey(getSavedAccount())),preset=sanitizePreset(state.presets[state.activePresetIdx]);
 const kits=state.presets.map(raw=>{
  const k=sanitizePreset(raw);
  return {...k,launcher:normalizeLauncher(required(k.launcher,records).length?null:k.launcher)};
 });
 let level=training?'drill':arena;
 const kit={...preset,launcher:normalizeLauncher(required(preset.launcher,records).length?null:preset.launcher)};
 const name=getSavedNickname()||'驾驶员';
 let id='me',s,room,raf,done=false,dt=0,prev=performance.now(),lastSend=0,acc=0;
 const ctrl=new AbortController(),listen=(el,t,fn)=>el.addEventListener(t,fn,{capture:true,signal:ctrl.signal});
 root.innerHTML='<div class="vh-stage"><canvas width="1440" height="810"></canvas><button class="vh-quit">Esc　返回</button><div class="vh-note">准备战场…</div></div>';
 query('.vh-quit').onclick=()=>menu(training);
 const canvas=query('canvas'),c=canvas.getContext('2d'),note=query('.vh-note');
 let back,models,wire,recovering=false,requested=-Infinity;
 const log=[],captureCourse=training&&getAuthToken();
 let ticks=0,restartAt=0;
 const sound=vehicleSound();
 listen(document,'visibilitychange',()=>{if(document.hidden)sound.pause()});
 const trails=makeTrails(),cam=view();
 let ui,ping=0,nextPing=0;
 const cancel=root.oncancel;
 closeGame=()=>{root.oncancel=cancel;ui?.dispose();sound.pause();ctrl.abort();cancelAnimationFrame(raf);room?.leave();models?.dispose()};
 if(online){
  try{
   const endpoint=resolveMatchEndpoint(location),client=new Client(endpoint);
   const accountToken=endpoint===API_BASE&&!new URLSearchParams(location.search).has('server')?getAuthToken():'';
   const login={arena,choice,kits,preset:state.activePresetIdx,vehicleSync:1,accountToken,mods:readMods(modKey()),skins:readSkins(),protocol:PROTOCOL,name,kit,look,password:opts.password,fillBots:opts.fillBots};
   room=opts.code?await client.joinById(opts.code,login):opts.create?await client.create('combined_private',login):await client.joinOrCreate('combined',login);
   if(opts.code&&room.name!=='combined_private'){room.leave();throw Error('房间类型错误')}
   if(token!==session){room.leave();return}
   id=room.sessionId;
   note.innerHTML='<h2>等待战友</h2><p data-status></p><p data-roster></p><button data-begin hidden>开始作战</button>';
   const begin=query('[data-begin]');
   begin.onclick=()=>room.send('start');
   room.onMessage('lobby',l=>{
    if(token!==session||s)return;
    const count=l.players.length;
    const status=l.custom?'自定义房 '+room.roomId+' · 不计奖励':count<2?'等待对方真人加入':l.fill?l.seconds+' 秒后补齐 Bot':'等待 10 名真人';
    query('[data-status]').textContent=arenas[l.arena].name+' · '+status+' · '+count+'/10';
    query('[data-roster]').textContent=l.players.map(p=>(p.team==='blue'?'蓝 ':'红 ')+p.name).join('　');
    begin.hidden=!l.custom||id!==l.host;begin.disabled=!l.fill&&count<2;
    if(begin.disabled)begin.textContent='等待对方加入';else begin.textContent='开始作战';
   });
   wire=networkView(id,arenas);
   const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
   function attach(link){
    link.onMessage('latency',t=>{ping=Math.round(performance.now()-t)});
    link.onMessage('frame',packet=>{
     if(token!==session||link!==room||done)return;
     const data=wire.receive(packet,performance.now());
     if(!data){if(performance.now()-requested>700){requested=performance.now();link.send('sync')}return}
     if(data.people[id]&&!Array.isArray(data.people[id].loadout)){
      menu(false,'载具后端版本不匹配，请更新至 P03-02V-12C');return;
     }
     if(data.arena!==level){arena=level=data.arena;back=background(arenas[level])}
     if(recovering){recovering=false;prev=performance.now();held.clear();input=clean();trails.paths.clear()}
     s={...data,map:arenas[level]};
    });
    link.onLeave(async code=>{
     if(token!==session||done||link!==room)return;
     if(!s||!link.reconnectionToken||![1001,1005,1006,1011,1012,1013].includes(code)){
      menu(false,'载具房间连接已断开');return;
     }
     recovering=true;sound.pause();wire.reset();held.clear();input=clean();
     note.hidden=false;note.textContent='连接中断 · 正在返回原对局…';
     const until=performance.now()+REJOIN_SECONDS*1000;
     for(const wait of [180,380,650,1050,1350,1700,1900]){
      await delay(wait);
      if(token!==session||done||link!==room)return;
      if(performance.now()>=until)break;
      try{
       const pending=client.reconnect(link.reconnectionToken);
       const next=await Promise.race([pending,delay(until-performance.now())]);
       if(!next){pending.then(r=>r.leave()).catch(()=>{});break}
       if(token!==session||done||link!==room){next.leave();return}
       if(next.sessionId!==id||next.roomId!==link.roomId){next.leave();break}
       room=next;attach(next);next.send('sync');
       setTimeout(()=>{if(token===session&&room===next&&recovering&&!done)menu(false,'未收到恢复快照')},3500);
       return;
      }catch{}
     }
     if(token===session&&link===room)menu(false,'重连超时，已离开载具对局');
    });
   }
   attach(room);
  }catch{if(token===session)menu(false,opts.code?'加入失败，请检查房间号、密码和开局状态':'连接失败，请确认服务器已更新到 P03-02V-12C');return}
 }else{
  s=new Battle(level,i);
  if(training){s.people.me.appearance=look;s.setSkins(s.people.me,readSkins(),trainingSkins(records))}
  else{
   const p=s.add('me',name,'blue',kit,false,look);s.setSkins(p,readSkins(),trainingSkins(records));s.setMods(p,readMods(modKey()));
   if(s.map.only){s.leave(p,true);p.choice=choice;s.assign(p)}
   s.configure(p,kits.map(kit=>({kit,notice:''})),s.map.only?[...new Set(s.map.spawns.map(a=>a.type))].indexOf(choice):state.activePresetIdx);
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
 const move=e=>{const r=canvas.getBoundingClientRect();mx=(e.clientX-r.left)*1440/r.width;my=(e.clientY-r.top)*810/r.height;cam.aim(input,mx,my)};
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
   select,release,again:()=>start(i),garage:()=>menu(false),home:()=>{stop();root.close()}
  });
  root.oncancel=e=>{e.preventDefault();ui.pause()};
 }
 function press(code,down){
  const k=actionFor(code);
  if(recovering||!s?.people[id]||document.getElementById('settings')?.open)return;
  if(ui&&ui.key(k||code,down,s,s.people[id]))return;
  if(!k||done)return;
  if(down)held.add(code);else held.delete(code);
  const on=down||[...held].some(key=>actionFor(key)===k);
  if(training&&down&&k==='KeyT'){start(i);return}
  if(training&&down&&k==='KeyN'){end(true);return}
  if(k==='Space')input.brake=on;
  if(/^Key[WASD]$/.test(k))input[k[3].toLowerCase()]=on;
  if(k==='Mouse0')input.fire=on;
  if(k==='Mouse2')input.alt=on;
  if(k==='KeyG'){
   if(!on&&input.throwing)input.frag=true;
   input.throwing=on;
  }
  if(down){
   const action={KeyE:'use',KeyC:'seat',KeyF:'flare',Space:'jump',KeyR:'reload',KeyQ:'gadget',ShiftLeft:'roll'}[k];
   if(action)input[action]=true;
   if(/^Digit[1-5]$/.test(k))input.slot='key'+k[5];
   if(k==='KeyV'){
    input.melee=true;
    if(s.people[id].car<0)input.fire=false;
   }
  }
  send();
 }
 listen(canvas,'pointerdown',e=>{move(e);if(done)return ui?.click(mx,my);pointer=e.pointerId;canvas.setPointerCapture(pointer);press('Mouse'+e.button,true)});
 listen(window,'mouseup',e=>press('Mouse'+e.button,false));
 listen(canvas,'contextmenu',e=>e.preventDefault());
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
  done=true;sound.pause();playRoundEnd(!skip&&(!s.over||s.over===(s.people[id].team==='blue'?'蓝队胜利':'红队胜利')));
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
   const winner=s.score.blue===s.score.red?'draw':s.score.blue>s.score.red?'blue':'red';
   const context={custom,online,stats,mode:s.map.only?'纯载具':'联合战场',mapId:level,score:s.score};
   const result={winner,matchId:room?.roomId,split:{[id]:{humanKills:stats.humanKills,botKills:stats.botKills}}};
   const reward=settleMatch(result,{...p,kills:p.score},context);
   ui.finish(winner,{...reward,humanKills:stats.humanKills,botKills:stats.botKills},custom);return;
  }
  note.hidden=false;note.innerHTML='<h2>'+title+'</h2><p>'+info+'</p><button data-home>返回</button> <button data-redo>重玩</button>'+(training&&i<4?' <button class="vh-gold" data-next>下一科 ›</button>':'');
  query('[data-home]').onclick=()=>menu(training);query('[data-redo]').onclick=()=>opts.code||opts.create?menu(false):start(i,online,opts);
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
  e.stopImmediatePropagation();e.preventDefault();
  const down=type==='keydown',k=e.code;
  if(e.repeat)return;
  if(down&&k==='Escape'){if(ui)ui.pause();else menu(training);return}
  if(done&&!ui)return;
  press(k,down);
 });
 function frame(now){
  if(done||session!==token)return;
  raf=requestAnimationFrame(frame);
  dt=Math.min(.08,(now-prev)/1000);prev=now;
  if(recovering||!s?.people[id])return;
  if(s.course?.failed){
   if(!restartAt){sound.pause();restartAt=now+2000}
   note.hidden=false;
   note.textContent=s.course.failed+' · '+Math.ceil((restartAt-now)/1000)+' 秒后重练本科';
   if(now>=restartAt)start(i);
   return;
  }
  if(online)s=wire.draw(input,now,dt);
  note.hidden=true;const p=s.people[id];
  if(!training&&!ui)mount();
  if(ui?.paused&&!online){sound.pause();return}
  if(online){
   if(now>nextPing){nextPing=now+2500;room.send('latency',now)}
   if(p.hp&&!p.waiting&&now-lastSend>=33)send()
  }
  else{acc+=dt;s.inputs.set(id,input);while(acc>=1/60){if(captureCourse&&++ticks<=maxTicks){Object.assign(input,clean(input));record(log,input)}s.step();acc-=1/60;if(s.course?.done||s.course?.failed)break}}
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
  const pad=cam.top/cam.z;
  if(pad){
   c.drawImage(back,offset,0,cam.width,1,0,-pad,cam.width,pad+1);
   c.drawImage(back,offset,809,cam.width,1,0,809,cam.width,pad+1);
  }
  scene(c,s,offset,back,()=>models.draw(c,s,offset,dt,cam.width),models.hardware,trails);
  c.restore();if(ui)ui.draw(s,p,cam,input,dt,ping);else{hud(c,s,p,cam,input);if(p.hp&&p.car<0)drawAT(c,p,108)}
  if(s.over||s.course?.done)end();
 }
 raf=requestAnimationFrame(frame);
}
