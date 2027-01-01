// Optional packaged-browser acceptance. Requests are served in memory, no public API or writes.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,args:['--enable-unsafe-swiftshader']});
 try{
 for(const target of ['toy','web']){
  const dir=path.resolve(process.argv[2],target);
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.setDefaultTimeout(8000);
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
  const click=s=>page.locator(s).click();
  if(target==='web')await click('#btn-auth-guest');else await click('#toy-guest');
  await click('#kit-apply');
  await page.keyboard.press('m');
  assert.equal(await page.locator('#map-editor-overlay').count(),0);
  await click('#lobby-profile-badge');
  const toy=target==='toy';
  assert.equal(await page.locator('#drawer-avatar-file').count(),toy?0:1);
  assert.equal(await page.locator('#comms form').count(),toy?0:1);
  assert.equal(await page.locator('#auth-modal').count(),toy?0:1);
  await click('#btn-drawer-close');
  await click('#btn-practice-range');
  await page.locator('#gameCanvas.in-game').waitFor();
  assert.equal(await page.locator('.ff-touch:visible').count(),0);
  await page.keyboard.down('d');await page.mouse.move(920,460);await page.mouse.click(920,460);
  await page.keyboard.up('d');await page.keyboard.press('3');
  await page.keyboard.press('Escape');await click('#btn-pause-lobby');
  await click('#btn-open-modes');
  if(!toy){await page.locator('#btn-start-pvp-match').waitFor();await click('[data-tab="bot_practice"]')}
  else assert.equal(await page.locator('[data-tab="custom_room"]').isVisible(),false);
  await click('[data-armor]');
  await click('#btn-start-bot-match');
  await page.locator('#vehicle-hub[open]').waitFor();
  await page.locator('#vehicle-hub canvas').first().waitFor({state:'attached'});
  if(toy){
   assert.equal(await page.evaluate(()=>localStorage.getItem('ma_auth_token_v1')),'web-sentinel');
   assert.deepEqual(remote,[]);
  }else assert(remote.length&&remote.every(u=>u.startsWith('https://api.metalassault.online/')));
  assert.deepEqual(miss,[]);assert.deepEqual(errors,[]);
  console.log('PASS',target,'guest/profile/modes/armor, blocked external HTTP requests',remote.length);
  await page.close();
  if(toy){
   const failure=await browser.newPage();
   await failure.route('**/*',r=>{
    const u=r.request().url();
    if(!u.startsWith(base)||u.includes('/app/main-'))return r.abort();
    return r.fulfill({path:path.join(dir,u.slice(base.length).split('?')[0])});
   });
   await failure.goto(base+'index.html');
   await failure.locator('#ff-start button').waitFor({timeout:5000});
   assert.match(await failure.locator('#ff-start').textContent(),/加载失败/);
   await failure.close();
   console.log('PASS missing module recovery');
  }
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
