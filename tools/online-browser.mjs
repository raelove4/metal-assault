// Loopback-only TLS tunnel. Playwright relays the approved HTTPS and WSS origins to loopback.
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:tls';
import {connect} from 'node:net';
import {request} from 'node:https';
import WebSocket from 'ws';
import {once} from 'node:events';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import path from 'node:path';
const {chromium}=createRequire(import.meta.url)('playwright');
export async function test({base,loginPort,sign}){
 const dir=mkdtempSync(path.join(tmpdir(),'ff-local-'));
 let tunnel,browser;
 try{
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-keyout','key','-out','cert'],{cwd:dir,stdio:'ignore'});
  tunnel=createServer({key:readFileSync(dir+'/key'),cert:readFileSync(dir+'/cert')},socket=>{
   const dest=connect(Number(new URL(base).port),'127.0.0.1');
   socket.on('error',()=>dest.destroy());dest.on('error',()=>socket.destroy());
   socket.pipe(dest).pipe(socket);
  });
  tunnel.listen(0,'127.0.0.1');await once(tunnel,'listening');
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-swiftshader','--no-proxy-server',
   '--host-resolver-rules=MAP api.metalassault.online 127.0.0.1:'+tunnel.address().port+',MAP * ~NOTFOUND']});
  const page=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:1440,height:900}});
  const errors=[],sockets=[],prefix='https://example.test/game/',api='https://api.metalassault.online';
  const jwt=await sign({sub:'chromium_online'});
  page.setDefaultTimeout(9000);
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
  page.on('response',r=>{if(r.status()>=400)errors.push([new URL(r.url()).pathname,r.status()])});
  page.on('requestfailed',r=>console.log('failed',new URL(r.url()).pathname,r.failure()?.errorText));
  const tls={ca:readFileSync(dir+'/cert'),servername:'localhost'};
  await page.routeWebSocket('**/*',route=>{
   const url=new URL(route.url());
   sockets.push(url.origin);
   if(url.origin!=='wss://api.metalassault.online')return route.close();
   const peer=new WebSocket('wss://127.0.0.1:'+tunnel.address().port+url.pathname+url.search,{...tls,origin:'https://example.test'});
   const pending=[];
   route.onMessage(data=>peer.readyState===1?peer.send(data):pending.push(data));
   peer.on('open',()=>pending.forEach(data=>peer.send(data)));
   peer.on('message',(msg,binary)=>route.send(binary?msg:msg.toString()));
   peer.on('error',error=>errors.push(error.message));
   peer.on('close',()=>route.close().catch(()=>{}));
   route.onClose(()=>peer.close());
  });
  await page.route('**/*',async r=>{
   const req=r.request(),u=req.url();
   if(u.startsWith(prefix))return r.fulfill({path:path.resolve(process.argv[3],u.slice(prefix.length).split('?')[0])});
   if(u==='https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js')
    return r.fulfill({contentType:'application/javascript',body:`window.toy={isSupport:async()=>true,getIdentityToken:async()=>({token:'${jwt}'})}`});
   if(u===api+'/api/toy/login'){
    const response=await fetch('http://127.0.0.1:'+loginPort+'/demo/api/toy/login',{method:'POST',body:req.postData(),
      headers:{origin:req.headers().origin,'Content-Type':'application/json'}});
    return r.fulfill({status:response.status,headers:{'access-control-allow-origin':'https://example.test',
      'content-type':'application/json'},body:await response.text()});
   }
   if(u.startsWith(api+'/')){
    const url=new URL(u);
    const res=await new Promise((resolve,reject)=>{
     const headers={...req.headers()};delete headers['accept-encoding'];
     request({...tls,host:'127.0.0.1',port:tunnel.address().port,path:url.pathname+url.search,
      method:req.method(),headers},resolve).on('error',reject).end(req.postData());
    });
    const chunks=[];for await(const data of res)chunks.push(data);
    return r.fulfill({status:res.statusCode,headers:{'access-control-allow-origin':res.headers['access-control-allow-origin']||'',
     'content-type':'application/json'},body:Buffer.concat(chunks)});
   }
   errors.push(new URL(u).origin);return r.abort();
  });
  // Playwright's WebSocket interception accepts Node options asynchronously.
  // Match Chromium's synchronous rejection so the library uses its browser branch.
  await page.addInitScript(()=>{
   window.WebSocket=class extends window.WebSocket{
    constructor(url,protocols){
     if(protocols&&typeof protocols==='object'&&!Array.isArray(protocols))throw new TypeError('protocols');
     super(url,protocols||[]);
    }
   };
  });
  await page.goto(prefix+'index.html');
  await page.click('#toy-login');await page.click('#kit-apply');
  await page.click('#lobby-friends');
  await page.waitForSelector('#friends[open]');
  await page.keyboard.press('Escape');
  await page.click('#btn-open-modes');
  await page.click('[data-tab=custom_room]');
  await page.click('#btn-create-custom');
  await page.waitForSelector('#btn-wait-leave');
  assert(!await page.locator('#btn-wait-copy').isVisible());
  assert.equal(await page.locator('#comms form').count(),0);
  assert(sockets.length>=2&&sockets.every(o=>o==='wss://api.metalassault.online'));
  assert.deepEqual(errors,[]);
  console.log('PASS Chromium local HTTPS/WSS, dispatch, profile, friends, private room, no external link');
 }finally{await browser?.close();tunnel?.close();rmSync(dir,{recursive:true,force:true})}
}
