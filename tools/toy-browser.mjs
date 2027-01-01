import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright');
export async function test(sign,local){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-swiftshader']});
 const base='https://example.test/toy/',api='https://api.metalassault.online',errors=[],logins=[];
 try{
  for(const device of [1,2]){
   const page=await browser.newPage({viewport:{width:1440,height:900}});
   page.setDefaultTimeout(6000);
   page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
   const jwt=await sign({sub:'browser'});
   await page.route('**/*',async r=>{
    const req=r.request(),url=req.url();
    if(url.startsWith(base))return r.fulfill({path:path.resolve(process.argv[3],url.slice(base.length).split('?')[0])});
    if(url==='https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js')
     return r.fulfill({contentType:'application/javascript',body:`let calls=0;window.toy={
       isSupport:async k=>k==='getIdentityToken',
       getIdentityToken:async()=>{if(++calls===1)throw Error('user_denied');if(calls===2)throw {reason:'not_logged_in'};return {token:'${jwt}'}}
     }`});
    if(!url.startsWith(api+'/api/toy/')){errors.push(url);return r.abort()}
    const {origin,authorization}=req.headers();
    const response=await fetch(local+url.slice(api.length),{method:req.method(),body:req.postData(),
      headers:{origin,'Content-Type':'application/json',...(authorization?{authorization}:{})}});
    const data=await response.text();
    if(!response.ok)errors.push([response.status,url]);
    if(url.endsWith('/login')&&req.method()==='POST')logins.push(JSON.parse(data));
    return r.fulfill({status:response.status,headers:{'access-control-allow-origin':response.headers.get('access-control-allow-origin'),
      'content-type':'application/json'},body:data});
   });
   await page.goto(base+'index.html');
   await page.click('#toy-login');
   await page.getByText(/你已取消授权/).waitFor();
   await page.click('#toy-login');await page.getByText(/请先在 B站登录/).waitFor();
   await page.evaluate(()=>{const b=document.querySelector('#toy-login');b.click();b.click()});
   await page.locator('#toy-login').waitFor({state:'detached'});
   assert.equal(logins.length,device);
   if(device===1)await page.click('#kit-apply');
   await page.click('#lobby-profile-badge');
   const stored=await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage]));
   assert(!stored.includes(jwt)&&!stored.includes(logins.at(-1).token)&&!stored.includes(logins.at(-1).account.uid));
   if(device===2){
    assert(logins[1].account.appearance);
    assert.equal(logins[1].account.uid,logins[0].account.uid);
    await page.click('#btn-drawer-auth-action');await page.waitForSelector('#toy-guest');
   }
   await page.close();
  }
  assert.deepEqual(errors,[]);
  console.log('PASS two Chromium contexts, simulated SDK denial/retry, double click, real local service, create/reload, credential isolation, logout');
 }finally{await browser.close()}
}
