// Local lifecycle checks. Bypass GPU work to isolate subscription and object ownership.
const {chromium}=require('playwright'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--disable-webgl']});
 try{
  const page=await browser.newPage();
  await page.route('**/*',r=>{
   const url=new URL(r.request().url());
   if(url.origin!=='https://example.test')return r.abort();
   if(url.pathname==='/')return r.fulfill({contentType:'text/html',body:'<script type="importmap">{"imports":{"three":"/tools/node_modules/three/build/three.module.js"}}</script>'});
   return r.fulfill({path:path.resolve(__dirname,'..',url.pathname.slice(1))});
  });
  await page.goto('https://example.test/');
  const result=await page.evaluate(async()=>{
   const {renderConfig}=await import('/js/render/renderConfig.js');
   const {layer}=await import('/js/vehicles/infantry.js');
   const {StylePipeline}=await import('/js/render/stylePipeline.js');
   const before=renderConfig._listeners.size;
   let freed=0;
   for(let i=0;i<20;i++){
    const scene=layer();
    if(renderConfig._listeners.size!==before+1)throw Error('missing subscription');
    scene.dispose();
    const style=new StylePipeline();
    style.toonGradient.addEventListener('dispose',()=>freed++);
    style.dispose();style.dispose();
    renderConfig.applyQualityPreset(i%2?'low':'medium');
    if(renderConfig._listeners.size!==before)throw Error('retained subscriber');
   }
   return {before,after:renderConfig._listeners.size,freed};
  });
  assert.equal(result.freed,20);console.log('PASS lifecycle',result);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
