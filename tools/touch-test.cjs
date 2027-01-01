// Optional packaged-browser acceptance. Requests are served in memory, no public API or writes.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,args:['--disable-webgl']});
 try{
 for(const target of ['toy']){
  const dir=path.resolve(process.argv[2],target);
  const page=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:844,height:390}});
  page.setDefaultTimeout(20000);
  const errors=[],remote=[],miss=[];
  page.on('pageerror',e=>{errors.push(e.message);console.log(e.stack?.slice(0,450))});
  await page.routeWebSocket('**/*',s=>{errors.push(s.url());s.close()});
  const base='https://example.test/toy/test/';
  await page.route('**/*',r=>{
   const url=r.request().url();
   if(target==='toy'&&url==='https://s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js')return r.abort();
   if(!url.startsWith(base)){
    remote.push(url);
    return r.fulfill({status:503,body:'{}',headers:{'access-control-allow-origin':'*'}});
   }
   const name=new URL(url).pathname.slice('/toy/test/'.length);
   if(!require('node:fs').existsSync(path.join(dir,name))){miss.push(name);return r.abort()}
   return r.fulfill({path:path.join(dir,name)});
  });
  if(target==='toy')await page.addInitScript(()=>localStorage.setItem('ma_auth_token_v1','web-sentinel'));
  await page.goto(base+'index.html?gp&gfx&server=ws://forbidden.invalid'+(target==='toy'?'&room=unused&vehicleRoom=unused':''));
  const click=s=>page.locator(s).tap();
  if(target==='web')await click('#btn-auth-guest');else await click('#toy-guest');
  await click('#kit-apply');
  await click('#btn-practice-range');
  await page.waitForSelector('[data-pad=aim]',{timeout:12000});
  if(process.env.TOUCH_SCREENSHOT)await page.screenshot({path:'/tmp/ffmob.png'});
  console.log('range',errors);
  const btn=id=>page.locator('[data-pad="'+id+'"]:visible');
  const center=async id=>{
   const b=await btn(id).boundingBox();return {x:b.x+b.width/2,y:b.y+b.height/2};
  };
  const cdp=await page.context().newCDPSession(page);
  const multi=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const a={...await center('move'),id:1},b={...await center('aim'),id:2},c={...await center('Mouse0'),id:3};
  await multi('touchStart',a,b,c);
  await multi('touchMove',{...a,x:a.x+28},{...b,y:b.y-28},c);
  assert.equal(await page.locator('.ff-pad .held').count(),3);
  await multi('touchCancel');
  assert.equal(await page.locator('.ff-pad .held').count(),0);
  await btn('Digit3').tap();await page.waitForSelector('[data-pad=Digit3].selected');
  await btn('KeyM').tap();await page.getByText('收起',{exact:true}).first().waitFor();
  await btn('KeyM').tap();await btn('aim').waitFor();
  await btn('edit').tap();
  await multi('touchStart',a);await multi('touchMove',{...a,x:a.x+20});await multi('touchEnd');
  await click('.ff-edit [data-ui=done]');
  assert(Math.abs((await center('move')).x-a.x-20)<2);
  await btn('pause').tap();
  await click('#pause-settings');await click('[data-page=touch]');
  await click('[data-touch=assist]');await click('[data-touch=dragFire]');
  await click('#settings [data-done]');
  await click('#btn-pause-resume');
  await btn('aim').waitFor();
  await page.setViewportSize({width:390,height:844});await page.waitForSelector('.ff-rotate');
  await page.setViewportSize({width:844,height:390});await btn('aim').waitFor();
  await btn('pause').tap();await click('#btn-pause-lobby');
  await click('#btn-open-modes');await click('[data-armor]');await click('#btn-start-bot-match');
  await page.waitForSelector('#vehicle-hub [data-pad=move]',{timeout:25000});
  if(process.env.TOUCH_SCREENSHOT)await page.screenshot({path:'/tmp/ffcar.png'});
  const driver={...await center('move'),id:1},gun={...await center('aim'),id:2};
  await multi('touchStart',driver,gun);
  await multi('touchMove',{...driver,x:driver.x+25},{...gun,y:gun.y-25});
  assert.equal(await page.locator('#vehicle-hub .ff-pad .held').count(),2);
  await multi('touchCancel');
  await btn('KeyM').tap();await btn('KeyM').getByText('收起').waitFor();
  await btn('KeyM').tap();await btn('move').waitFor();
  await btn('pause').tap();await page.waitForSelector('#vehicle-hub .ff-touch',{state:'hidden'});
  assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);assert.deepEqual(miss,[]);
  console.log('PASS mobile touch, gestures, settings, rotation, armor');
  await page.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
