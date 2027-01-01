import test from 'node:test';
import assert from 'node:assert/strict';
import {FrameMonitor,bufferScale,chooseQuality,meter,stopMeter,tier} from '../js/render/performance.js';
import {renderConfig} from '../js/render/renderConfig.js';
import {budget} from '../tools/budget.mjs';
import limits from '../tools/release.json' with {type:'json'};
test('buffer cap and decorative limits follow presets without increasing low DPR',()=>{
 for(const [q,d,n] of [['low',.65,80],['medium',.85,160],['high',1,300],['ultra',1.5,500]]){
  chooseQuality(q,false);assert.equal(bufferScale(3),d);assert.equal(bufferScale(.5),.5);assert.equal(tier().particles,n);
 }
});
test('slow window hysteresis, recovery and reset',()=>{
 const m=new FrameMonitor();let t=0;m.tick(t);
 function period(dt){let v;while(!v)v=m.tick(t+=dt);return v}
 assert.equal(period(40).p95,40);assert(!period(40).drop);assert.equal(period(16).fps,62.5);
 assert(!period(40).drop);assert(!period(40).drop);assert(period(40).drop);
 for(let i=0;i<5;i++)assert(!period(40).drop);
 m.reset();assert.equal(m.tick(999999),undefined);
});
test('opt-in only, paused samples ignored, one level at a time, low floor and teardown',()=>{
 globalThis.document={hidden:false,createElement:()=>({setAttribute(){},remove(){}})};
 const host={append(){}},run=(start,n,active=true)=>{for(let i=0;i<=n;i++)meter(host,start+i*40,active,'3D')};
 try{
  chooseQuality('high',false);run(0,160);assert.equal(renderConfig.get('qualityPreset'),'high');
  chooseQuality('high',true);run(0,100);run(4100,1,false);run(8000,60);assert.equal(renderConfig.get('qualityPreset'),'high');
  run(11000,180);assert.equal(renderConfig.get('qualityPreset'),'medium');
  chooseQuality('low',true);run(0,200);assert.equal(renderConfig.get('qualityPreset'),'low');
 }finally{stopMeter(host);chooseQuality('ultra',false);delete globalThis.document}
});
test('budget counts every byte once, unknown assets charged to startup, overage surfaced',()=>{
 const r=budget([{name:'app/boot.js',bytes:10},{name:'assets/maps/a.webp',bytes:8000001},{name:'assets/unknown/foo.png',bytes:3}],limits);
 assert.equal(r.startup,13);assert.equal(r.categories.maps,8000001);assert.deepEqual(r.over,['maps']);
 assert.equal(Object.values(limits.groups).reduce((a,b)=>a+b),38000000);
});
