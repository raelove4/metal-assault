import {API_BASE} from '../net/authAdapter.js';
import {getCurrentAccount,roomToken} from '../core/authClient.js';
import {AVATARS_DB} from '../config/rankData.js';
import {state} from '../state.js';

const phases={LOBBY:'在大厅',MATCHMAKING:'匹配中',IN_ROOM:'在房间',IN_BATTLE:'战斗中',RECONNECTING:'重连中',OFFLINE:'离线'};
const labels={request:'申请已发出',accept:'已成为好友',cancel:'已撤回申请',reject:'已拒绝申请',remove:'已解除好友关系',invite:'已发送房间邀请，60 秒内有效',dismiss:'已忽略邀请'};
let dialog,openPanel,serial=0;
export function closeFriends(){if(dialog?.open)dialog.close()}
export function inviteFriends(){openPanel?.(true)}
function element(tag,text,cls){
 const node=document.createElement(tag);
 if(cls)node.className=cls;
 node.textContent=text;return node;
}
export function initFriends(join,avatarMark,startGroup){
 const entry=document.getElementById('lobby-friends');
 if(!entry||dialog)return;
 const badge=entry.querySelector('b');
 dialog=document.createElement('dialog');dialog.id='friends';dialog.setAttribute('aria-labelledby','friend-title');
 dialog.innerHTML=`<header><div><small>CONTACTS　/　通讯录</small><h2 id="friend-title">我的好友</h2></div>
  <button data-refresh>刷新</button><button data-close aria-label="关闭好友面板">×</button></header>
  <div class="fr-id"><span>我的 UID</span><code></code><button data-copy>复制</button></div>
  <nav><button data-tab="party">组队</button><button data-tab="friend">好友</button><button data-tab="inbox">申请与邀请</button><button data-tab="find">添加好友</button></nav>
  <form hidden><input maxlength="64" placeholder="输入完整昵称或 UID" aria-label="完整昵称或 UID" autocomplete="off" required><button class="primary">查找</button></form>
  <section aria-label="玩家列表"></section><footer role="status"></footer>`;
 document.body.append(dialog);
 const get=q=>dialog.querySelector(q),list=get('section'),form=get('form'),input=get('input'),status=get('footer');
 let group={},owner,token,tab,inviting,records=[],hits=[],searched=false,busy=false,loading=false,lastPoll=0;
 const count=n=>{badge.hidden=!n;badge.textContent=n?String(n):''};
 const same=n=>n===serial&&owner===getCurrentAccount()?.uid&&token===safeToken();
 function safeToken(){try{return roomToken()}catch{return ''}}
 function reset(){
  serial++;owner=getCurrentAccount()?.uid;token=safeToken();
  group={};closeFriends();count(0);records=[];hits=[];list.replaceChildren();input.value='';get('code').textContent='';
  loading=busy=false;lastPoll=0;
 }
 async function api(path,body,isParty=false){
  const response=await fetch(API_BASE+(isParty?'/api/party':'/api/friends')+path,{method:body?'POST':'GET',cache:'no-store',
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},signal:AbortSignal.timeout(8000),
   body:body?JSON.stringify(body):undefined});
  const data=await response.json();
  if(!response.ok||!data.ok)throw Error(data.error||'请求失败');
  return data;
 }
 function message(error){
  return error.name==='TypeError'||error.name==='TimeoutError'?'连接中断，请刷新确认最新状态':error.message;
 }
 async function refresh(manual=false,quiet=false){
  if(owner!==getCurrentAccount()?.uid||token!==safeToken())reset();
  if(!owner||!token||busy||loading||document.hidden)return;
  if(!dialog.open&&state.currentScreen!=='lobby')return;
  if(!manual&&Date.now()-lastPoll<(dialog.open?(tab==="party"?1600:5000):15000))return;
  const n=serial,full=dialog.open;
  lastPoll=Date.now();loading=true;
  try{
   const data=await api(full?'':'?badge=1');
   if(!same(n))return;
   if(full){
    const changed=JSON.stringify(group)!==JSON.stringify(data.party)||JSON.stringify(data.players)!==JSON.stringify(records);
    records=data.players;group=data.party||{};
    if(dialog.open&&(manual||changed))draw();
    if(manual&&!quiet)status.textContent='已同步';
   }
   count(data.count);watchLaunch();
  }catch(e){if(same(n)&&dialog.open)status.textContent=message(e)}
  finally{if(n===serial)loading=false}
 }
 function action(row,p,key,title,primary=false){
  const btn=element('button',title,primary?'primary':'');btn.dataset.action=key;
  btn.onclick=async()=>{
   if(busy||!token)return;
   if(key==='remove'&&!confirm('确定解除与「'+p.nickname+'」的好友关系？'))return;
   const n=++serial;loading=false;busy=true;btn.disabled=true;status.textContent='处理中…';
   let result,proceed=false;
   try{
    const handleInvite=key==='join'||key==='dismiss';
    await api('',{target:p.uid,action:handleInvite?'dismiss':key,version:p.version,
     ticket:handleInvite?p.invite.ticket:undefined});
    result=labels[key];proceed=key==='join';
   }
   catch(e){result=message(e)}
   if(!same(n))return;
   busy=false;btn.disabled=false;
   if(proceed){
    const room=p.invite;
    delete p.invite;
    count(records.filter(r=>r.state==='incoming'||r.invite).length);
    if(dialog.open){closeFriends();join(room)}
    return;
   }
   status.textContent=result;
   await refresh(true,true);
  };
  row.append(btn);
 }
 function watchLaunch(){
  if(!dialog.open||tab!=='party'||!group.launch||state.currentScreen!=='lobby'||document.hidden)return;
  const launch=group.launch;
  closeFriends();
  startGroup(launch).catch(()=>alert('集合失败，请返回组队面板重新准备'));
 }
 function partyButton(row,title,action,extra={},primary=false){
  const btn=element('button',title,primary?'primary':'');
  btn.dataset.party=action;
  btn.onclick=async()=>{
   if(busy||!same(serial))return;
   if(['kick','disband','transfer'].includes(action)&&!confirm('确认'+title+'？'))return;
   const n=++serial;busy=true;loading=false;btn.disabled=true;
   try{
    const result=await api('',{action,version:group.version,...extra},true);
    if(!same(n))return;
    group=result.party;tab='party';
    status.textContent=action==='invite'?'已邀请，60 秒内有效':'';
    draw();watchLaunch();
   }catch(e){if(same(n))status.textContent=message(e)}
   finally{if(n===serial){busy=false;btn.disabled=false;lastPoll=0}}
  };
  row.append(btn);
 }
 function line(title,note){
  const row=element('article',''),main=element('div','','fr-main');
  main.append(element('strong',title),element('small',note));row.append(main);list.append(row);
  return row;
 }
 function drawParty(friends){
  const {members,invite,mode,matching}=group;
  if(invite){
   const row=line(invite.name,'邀请你组队 · 60 秒有效');
   partyButton(row,'加入','join',{version:invite.id},true);
   partyButton(row,'拒绝','decline',{version:invite.id});
  }
  if(!members){
   if(tab==='party')partyButton(line('组建小队','邀请大厅好友，同阵营匹配 · 2–5 人'),'创建队伍','create',{},true);
   return;
  }
  const lead=members[0].uid===owner,me=members.find(m=>m.uid===owner);
  const modes={tdm:'团队死斗',elimination:'歼灭模式',bridge:'人载联合 · 钢桥',runway:'人载联合 · 机场',armor:'纯载具'};
  const header=line(modes[mode]+'　'+members.length+'/5',matching?'正在集合队员…':'请保持面板开启 · 匹配到对手后人机补位');
  if(!matching){
   if(lead)partyButton(header,'开始匹配','start',{},true);
   else partyButton(header,me?.ready?'取消准备':'准备','ready',{ready:!me?.ready},true);
  }
  if(lead&&!matching){
   const options=element('div','','party-options');list.append(options);
   for(const [key,title] of Object.entries(modes))partyButton(options,title,'mode',{mode:key},key===mode);
  }
  for(const m of members){
   const row=line(m.name,(m===members[0]?'队长':m.ready?'已准备':'未准备')+' · '+phases[m.phase]);
   if(lead&&m.uid!==owner&&!matching){
    partyButton(row,'转让队长','transfer',{target:m.uid});
    partyButton(row,'移出','kick',{target:m.uid});
   }
  }
  if(matching)return;
  const controls=element('div','','party-options');list.append(controls);
  partyButton(controls,'退出队伍','leave');
  if(lead){
   partyButton(controls,'解散队伍','disband');
   if(members.length<5){
    const candidates=friends.filter(f=>f.presence==='LOBBY'&&!members.some(m=>m.uid===f.uid));
    if(!candidates.length)line('邀请好友','暂无其他大厅好友');
    for(const f of candidates)partyButton(line(f.nickname,f.uid),'邀请组队','invite',{target:f.uid});
   }
  }
 }
 function draw(){
  const friends=records.filter(p=>p.state==='friend'),pending=records.filter(p=>p.state==='incoming'||p.invite);
  const online=friends.filter(p=>p.presence!=='OFFLINE').length;
  get('[data-tab=friend]').textContent='好友 '+online+'/'+friends.length;
  get('[data-tab=inbox]').textContent='申请与邀请'+(pending.length?' · '+pending.length:'');
  for(const b of dialog.querySelectorAll('[data-tab]'))b.setAttribute('aria-pressed',String(b.dataset.tab===tab));
  form.hidden=tab!=='find';
  list.replaceChildren();
  get('[data-tab=party]').textContent=group.invite?'组队 •':group.members?'组队 '+group.members.length:'组队';
  if(tab==='party'){drawParty(friends);return}
  if(tab==='inbox'&&group.invite)drawParty(friends);
  const lookup=new Map(records.map(p=>[p.uid,p]));
  const rows=tab==='find'?hits.map(p=>lookup.get(p.uid)||{uid:p.uid,nickname:p.nickname,avatarId:p.avatarId,state:'none'}):
   tab==='inbox'?[...pending,...records.filter(p=>p.state==='outgoing')]:
   friends.sort((a,b)=>(a.presence==='OFFLINE')-(b.presence==='OFFLINE')||a.nickname.localeCompare(b.nickname,'zh'));
  if(!rows.length&&!list.childElementCount){
   const tip=tab==='find'?(searched?'未找到其他玩家，请核对昵称或 UID':'同名玩家可通过 UID 区分'):
    tab==='inbox'?'暂无好友申请或房间邀请':inviting?'还没有好友可邀请':'还没有好友，试试用昵称或 UID 添加';
   list.append(element('p',tip,'fr-empty'));
  }
  for(const p of rows){
   const row=element('article',''),icon=element('div','','fr-icon'),info=element('div','','fr-main');
   const av=AVATARS_DB.find(a=>a.id===p.avatarId)||AVATARS_DB[0];
   icon.innerHTML=avatarMark(av);icon.style.color=av.color;
   info.append(element('strong',p.nickname),element('code',p.uid));
   row.append(icon,info);
   if(p.state==='friend'){
    if(tab==='inbox'&&p.invite){
     info.append(element('small',(p.invite.vehicle?'载具':'步战')+'私人房 · '+(p.invite.locked?'需密码':'无密码')));
     action(row,p,'join','前往',true);action(row,p,'dismiss','忽略');
    }else{
     row.append(element('span',phases[p.presence]||'离线',p.presence==='OFFLINE'?'':'fr-online'));
     if(inviting){if(p.presence==='LOBBY')action(row,p,'invite','邀请',true)}
     else {
      if(state.currentScreen==='lobby'){
       const dm=element('button','私聊');
       dm.onclick=()=>{closeFriends();window.dispatchEvent(new CustomEvent('ma:whisper',{detail:p.uid}))};
       row.append(dm);
      }
      action(row,p,'remove','删除');
     }
    }
   }else if(p.state==='incoming'){
    info.append(element('small','希望添加你为好友'));action(row,p,'accept','同意',true);action(row,p,'reject','拒绝');
   }else if(p.state==='outgoing'){
    info.append(element('small','等待对方确认'));action(row,p,'cancel','撤回');
   }else action(row,p,'request','添加',true);
   list.append(row);
  }
 }
 form.onsubmit=async e=>{
  e.preventDefault();if(busy||!input.value.trim())return;
  const n=++serial;busy=true;loading=false;status.textContent='查找中…';
  try{
   const data=await api('?q='+encodeURIComponent(input.value.trim()));
   if(!same(n))return;
   hits=data.players;searched=true;status.textContent='';draw();
  }catch(error){if(same(n))status.textContent=message(error)}
  finally{if(n===serial){busy=false;void refresh(true,true)}}
 };
 get('[data-copy]').onclick=async()=>{
  try{await navigator.clipboard.writeText(owner);status.textContent='已复制 UID'}
  catch{window.prompt('复制我的 UID',owner)}
 };
 get('[data-close]').onclick=closeFriends;
 get('[data-refresh]').onclick=()=>refresh(true);
 for(const b of dialog.querySelectorAll('[data-tab]'))b.onclick=()=>{
  tab=b.dataset.tab;lastPoll=0;draw();status.textContent='';if(tab==='find')input.focus();
 };
 openPanel=(invite=false)=>{
  if(owner!==getCurrentAccount()?.uid||token!==safeToken())reset();
  if(!owner||!token){alert('请先登录正式账号使用好友功能。游客仍可复制房号加入私人房。');return}
  inviting=invite;tab=!invite&&!badge.hidden?'inbox':'friend';hits=[];input.value='';searched=false;
  get('h2').textContent=invite?'邀请好友进入私人房':'我的好友';
  get('code').textContent=owner;get('nav').hidden=invite;status.textContent='同步中…';
  draw();dialog.showModal();
  if(!busy){serial++;loading=false;void refresh(true)}
 };
 entry.onclick=()=>openPanel();
 dialog.addEventListener('close',()=>{lastPoll=0});
 window.addEventListener('ma:character-ready',()=>{reset();void refresh(true)});
 window.addEventListener('ma:profile-synced',()=>{if(owner!==getCurrentAccount()?.uid||token!==safeToken())reset()});
 document.addEventListener('visibilitychange',()=>refresh(true));
 window.addEventListener('focus',()=>refresh());
 setInterval(()=>refresh(),1000);
 reset();void refresh(true);
}
