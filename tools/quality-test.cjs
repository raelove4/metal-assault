// Packaged browser benchmark. Serve exactly the local package and block external network.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
(async()=>{
 const cycles=process.argv[3]==='cycles';
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[cycles?'--disable-webgl':'--enable-unsafe-swiftshader']});
 try{
 const dir=path.resolve(process.argv[2],'toy'),base='https://example.test/';
 const page=await browser.newPage({viewport:{width:1280,height:720},deviceScaleFactor:1.5});
 page.setDefaultTimeout(60000);
 const errors=[],files=new Set();
 page.on('pageerror',e=>{console.log(e.message);errors.push(e.message)});
 await page.routeWebSocket('**/*',s=>s.close());
 await page.route('**/*',r=>{
  if(!r.request().url().startsWith(base))return r.abort();
  const file=path.join(dir,new URL(r.request().url()).pathname);
  if(!fs.existsSync(file))return r.abort();
  files.add(file);return r.fulfill({path:file});
 });
 await page.goto(base+'index.html');
 const click=s=>page.locator(s).click();
 await page.locator('#toy-guest').waitFor();
 const bytes=()=>[...files].reduce((s,f)=>s+fs.statSync(f).size,0);
 console.log('local startup',files.size,bytes());assert(bytes()<=5000000);
 await click('#toy-guest');await click('#kit-apply');
 const cdp=await page.context().newCDPSession(page);
 const sample=async()=>{
  await cdp.send('HeapProfiler.collectGarbage');
  const {usedSize}=await cdp.send('Runtime.getHeapUsage');
  const {nodes,jsEventListeners}=await cdp.send('Memory.getDOMCounters');
  console.log({usedSize,nodes,jsEventListeners});
 };
 await sample();
 if(cycles){
  // Fixed settings, no GPU. Isolate JS/DOM lifetime from shader and texture warmup.
  for(let i=1;i<=20;i++){
   await page.evaluate(()=>document.querySelector('#btn-practice-range').click());
   await page.waitForSelector('#gameCanvas.in-game');
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))));
   await page.keyboard.press('Escape');
   await page.waitForSelector('#btn-pause-lobby');
   await page.evaluate(()=>document.querySelector('#btn-pause-lobby').click());
   await page.locator('.ff-meter').waitFor({state:'detached'});
   if(i===1||i%5===0){console.log('cycle',i);await sample()}
  }
  assert.deepEqual(errors,[]);console.log('PASS 20 range returns');return;
 }
 for(const level of ['low','medium','high','ultra']){
  console.log('select',level);
  await click('#lobby-settings');await click('[data-page=visual]');
  await click('[data-quality='+level+']');
  await click('#settings [data-done]');
  await click('#btn-practice-range');
  await page.waitForSelector('#world3d-canvas');
  const result=await page.evaluate(async n=>{
   const frame=()=>new Promise(requestAnimationFrame);
   for(let i=0;i<4;i++)await frame();
   const canvas=document.querySelector('#world3d-canvas');
   const a=[];let t=await frame();
   for(let i=0;i<n;i++){const u=await frame();a.push(u-t);t=u}
   return {width:canvas.width,height:canvas.height,frames:n,fps:+(1000*n/a.reduce((x,y)=>x+y)).toFixed(2),
    p95:+a.sort((x,y)=>x-y)[Math.ceil(n*.95)-1].toFixed(2),meter:document.querySelector('.ff-meter')?.textContent};
  },Number(process.argv[3]||30));
  console.log(level,result);
  assert.equal(result.width,Math.floor(1180*({low:.65,medium:.85,high:1,ultra:1.5})[level]));
  await page.keyboard.press('Escape');await click('#btn-pause-lobby');
  await page.locator('.ff-meter').waitFor({state:'detached'});await sample();
 }
 assert.deepEqual(errors,[]);console.log('PASS package quality');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
