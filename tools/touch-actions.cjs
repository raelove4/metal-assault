// Exercise the real controller with an isolated action sink and no game server.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
 const page=await browser.newPage({hasTouch:true,viewport:{width:740,height:360}});
 const base='https://example.test/';
 await page.route('**/*',r=>{
  const url=r.request().url();
  if(url===base)return r.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="/css/touch.css"><body></body>'});
  if(!url.startsWith(base+'js/')&&!url.startsWith(base+'css/'))return r.abort();
  return r.fulfill({path:path.resolve(__dirname,'..',url.slice(base.length))});
 });
 await page.goto(base);
 await page.evaluate(async()=>{
  const {mountTouch}=await import('/js/ui/touchPad.js');
  const {touch}=await import('/js/core/touch.js');
  touch.dragFire=true;
  window.events=[];
  window.addEventListener('ff-radio',e=>events.push('radio'+e.detail));
  window.pad=mountTouch(document.body,{key:(k,on)=>events.push(k+Number(on)),aim(){},clear:()=>events.push('clear')});
  pad.update({group:'foot',move:true,gun:true,radio:true,mode:'hardpoint',phase:'overtime'});
 });
 const cdp=await page.context().newCDPSession(page);
 const send=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
 const start=async id=>{
  const b=await page.locator('[data-pad='+id+']').boundingBox();
  const p={x:b.x+b.width/2,y:b.y+b.height/2,id:1};
  await send('touchStart',p);return p;
 };
 const check=async list=>assert.deepEqual(await page.evaluate(()=>events.splice(0)),list);
 await start('stance');await page.waitForTimeout(510);await send('touchEnd');
 await check(['KeyS1','KeyS0','KeyC1','KeyC0']);
 await start('Mouse0');await send('touchEnd');await check(['Mouse01']);
 await page.evaluate(()=>pad.sampled());await check(['Mouse00']);
 let a=await start('aim');await send('touchMove',{...a,x:a.x-35});await send('touchEnd');
 await page.evaluate(()=>pad.sampled());await check(['Mouse01','Mouse00']);
 await start('KeyG');await page.evaluate(()=>window.dispatchEvent(new Event('blur')));await send('touchEnd');
 await check(['KeyG1','clear']);
 a=await start('radio');
 const w=await page.locator('.ff-wheel').boundingBox();
 assert((await page.locator('.ff-wheel').textContent()).includes('守住最终热点'));
 await send('touchMove',{x:w.x+w.width/2,y:w.y+20,id:1});await send('touchEnd');await check(['radio0']);
 await start('Mouse0');await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));await send('touchEnd');
 await check(['Mouse01','clear']);
 await page.evaluate(()=>pad.dispose());assert.equal(await page.locator('.ff-touch').count(),0);
 console.log('PASS stance, quick fire, drag threshold, blur, radio, pagehide, disposal');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
