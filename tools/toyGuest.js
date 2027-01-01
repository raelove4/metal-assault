import {api,session,activate,request} from './toyRuntime.js';
export const API_BASE=api;
export const getSavedAccount=()=>session()?.account??null;
export const getSavedNickname=()=>getSavedAccount()?.nickname??'训练员';
export const getAuthToken=()=>session()?.token??'';
export const getAuthHeaders=()=>session()?{Authorization:'Bearer '+session().token}:{};
export const getUserIdentity=async()=>session()?{uid:getSavedAccount().uid,provider:'account',name:getSavedNickname(),token:getAuthToken()}:{provider:'guest',name:'训练员',token:''};
export function setSavedNickname(){}
export function logoutAccount(){}
export async function loginWithAccount(){return {ok:false,error:'请使用平台登录'}}
export const registerAccount=loginWithAccount;

function timed(promise,ms){
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),ms)})])
    .finally(()=>clearTimeout(timer));
}
async function support(){
  if(!window.toy){
    const tag=document.createElement('script');
    tag.src='https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js';
    try{
      await timed(new Promise((resolve,reject)=>{
        tag.onload=resolve;tag.onerror=reject;document.head.append(tag);
      }),8000);
    }finally{tag.remove()}
  }
  if(typeof window.toy?.getIdentityToken!=='function'||
     await timed(window.toy.isSupport('getIdentityToken'),4000)!==true)throw Error();
}
function failure(error){
  const reason=typeof error==='string'?error:error?.reason||error?.type||error?.code||error?.message;
  if([reason,error?.code,error?.data?.code,error?.detail?.code].some(n=>String(n)==='307044'))
    return ['平台请求较多，稍后再试。',30000];
  const messages={
    unsupported:'当前环境不支持身份授权，可选择访客练习。',
    user_denied:'你已取消授权，可重新授权或选择访客练习。',
    not_logged_in:'请先在 B站登录，再返回本页授权。',
    permission_denied:'作品尚未取得外部服务权限，请使用访客练习。',
    not_configured:'作品身份服务尚未配置，请使用访客练习。',
    token_used:'此凭据已使用，请重新授权。',
    invalid_identity:'凭据无效或已过期，请重新授权。',
    timeout:'授权超时，请重试或选择访客练习。'
  };
  return [Object.hasOwn(messages,reason)?messages[reason]:'身份服务暂不可用，请稍后重试或选择访客练习。',0];
}
export function chooseToyIdentity(guest,accept){
  const panel=document.createElement('dialog');
  panel.style.cssText='margin:auto;background:#18242e;color:white;border:1px solid #708495;padding:22px;width:min(92vw,400px);line-height:1.6;max-height:95vh;overflow:auto';
  panel.innerHTML=`<h2>寻焰战区</h2><p>授权后，服务器将验证本作品的身份凭据并关联游戏角色。访客仅限本机练习，无对局收益。正式联机以服务端开放状态为准。</p>
    <p role="status" id="toy-status"></p><button id="toy-login">授权登录</button> <button id="toy-guest">访客练习</button>`;
  document.body.append(panel);
  panel.oncancel=e=>e.preventDefault();
  panel.showModal();
  const login=panel.querySelector('#toy-login'),skip=panel.querySelector('#toy-guest');
  const message=panel.querySelector('#toy-status'),action=document.querySelector('#btn-drawer-auth-action');
  action.textContent='切换身份';
  action.onclick=async()=>{
    action.disabled=true;
    try{if(session())await request('logout')}catch{}finally{location.reload()}
  };
  let ready=false;
  async function prepare(){
    login.disabled=true;message.textContent='正在检查平台支持…';
    try{
      await support();ready=true;login.textContent='授权登录';message.textContent='请在 B站内完成授权';
    }catch{
      message.textContent='平台身份暂不可用，可直接练习。';login.textContent='重新检测';
    }finally{login.disabled=false}
  }
  skip.onclick=()=>{panel.remove();guest()};
  login.onclick=async()=>{
    if(login.disabled)return;
    if(!ready)return prepare();
    skip.disabled=login.disabled=true;
    message.textContent='等待授权与验证…';
    try{
      const result=await timed(window.toy.getIdentityToken(),30000);
      if(typeof result?.token!=='string'||!result.token)throw Error();
      const response=await request('login',JSON.stringify({token:result.token}));
      const data=await response.json();
      if(!response.ok)throw Error(data.code);
      if(!data.ok||data.account?.provider!=='toy'||!data.account.uid||
        data.account.uid!==data.profile?.uid||!/^[a-f0-9]{64}$/.test(data.token)||
        !Number.isSafeInteger(data.expiresAt)||data.expiresAt<=Date.now())throw Error();
      activate(data);
      action.textContent='退出平台角色';
      panel.remove();accept(data);
    }catch(error){
      if(session()){location.reload();return}
      const [msg,delay]=failure(error);
      message.textContent=msg;
      skip.disabled=false;
      if(delay)setTimeout(()=>{login.disabled=false},delay);
      else login.disabled=false;
    }
  };
  void prepare();
}
