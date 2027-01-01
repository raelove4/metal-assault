// Injected module bindings, never replace the host's globals. Keep account writes in RAM.
import {toyPath} from '../js/shared/toyAccess.js';
import {NETWORK_CONFIG} from '../js/config/networkConfig.js';
const prefix='findFlame:toy:',memory=new Map();
let active=null;
export const localStorage={
  getItem:key=>active?(memory.get(key)??null):globalThis.localStorage.getItem(prefix+key),
  setItem:(key,value)=>active?memory.set(key,String(value)):globalThis.localStorage.setItem(prefix+key,value),
  removeItem:key=>active?memory.delete(key):globalThis.localStorage.removeItem(prefix+key)
};
export const api=NETWORK_CONFIG.endpoints.apiBase;
export function session(){return active}
export function activate(data){
  active={online:data.online===true,token:data.token,account:data.account};
  setTimeout(()=>location.reload(),Math.min(3600000,data.expiresAt-Date.now()));
  const check=()=>{if(!document.hidden)request('session').catch(()=>{})};
  window.addEventListener('pageshow',check);
  document.addEventListener('visibilitychange',check);
}
export async function request(path,body='{}',signal){
  if(!['login','avatar','appearance','session','logout'].includes(path))throw Error('未开放');
  const headers={'Content-Type':'application/json'};
  if(active)headers.Authorization='Bearer '+active.token;
  const result=await globalThis.fetch(api+'/api/toy/'+path,{method:'POST',body,headers,
    signal:signal||AbortSignal.timeout(10000),redirect:'error',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
  if(active&&result.status===401)location.reload();
  return result;
}
export async function fetch(url,options){
  for(const action of ['appearance','avatar']){
    if(active&&url===api+'/api/account/'+action&&options?.method==='POST')
      return request(action,options.body,options.signal);
  }
  const target=new URL(url);
  if(!active?.online||target.origin!==api||target.username||target.password||
    !toyPath(target.pathname))
    throw Error('平台网络服务尚未开通');
  const result=await globalThis.fetch(target,{...options,credentials:'omit',redirect:'error',
    cache:'no-store',referrerPolicy:'no-referrer'});
  if(result.status===401)location.reload();
  return result;
}

