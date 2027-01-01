// Keep matchmaking POSTs and all returned seat addresses on the approved host.
import {Client as Base} from './node_modules/colyseus.js/build/esm/index.mjs';
import {session,api} from './toyRuntime.js';
export class Client extends Base {
 constructor(endpoint){
  if(endpoint!==api||!session()?.online)throw Error('平台联机尚未开放');
  super(api,{urlBuilder:url=>{
   if(![api,api.replace(/^https:/,'wss:')].includes(url.origin)||url.username||url.password)
    throw Error('未授权的房间地址');
   return url.href;
  }});
  // Use fetch with redirect refusal instead of an XHR that follows redirects with a seat payload.
  this.http.post=async(path,options)=>{
   const url=new URL(this.getHttpEndpoint(path));
   if(url.origin!==api||!url.pathname.startsWith('/matchmake/'))throw Error('无效的匹配地址');
   const result=await globalThis.fetch(url,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session().token},
    body:options.body,signal:AbortSignal.timeout(10000),credentials:'omit',
    referrerPolicy:'no-referrer',redirect:'error',cache:'no-store'});
   if(result.status===401)location.reload();
   if(!result.ok)throw Error('匹配服务不可用');
   return {data:await result.json()};
  };
 }
}
