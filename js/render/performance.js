import {renderConfig} from './renderConfig.js';

// Physical buffer scale only. Physics, pointer coordinates and the HUD stay in logical pixels.
export const tiers={
 low:{name:'流畅',dpr:.65,particles:80},
 medium:{name:'均衡',dpr:.85,particles:160},
 high:{name:'精细',dpr:1,particles:300},
 ultra:{name:'极致',dpr:1.5,particles:500}
};
export const policy={windowMs:2000,slow:42,windows:3,cooldown:12000,avatars:32};
export const tier=()=>tiers[renderConfig.get('qualityPreset')]||tiers.ultra;
export function bufferScale(device=1){
 return Math.min(device||1,tier().dpr);
}
export class FrameMonitor{
 constructor(){this.reset()}
 reset(){this.prev=null;this.slow=0;this.samples=[];this.sum=0;this.after=0}
 tick(now){
  const dt=now-this.prev,start=this.prev===null;this.prev=now;
  if(start||dt<=0)return;
  this.samples.push(dt);this.sum+=dt;
  if(this.sum<policy.windowMs&&this.samples.length<600)return;
  const frames=this.samples.sort((a,b)=>a-b),fps=1000*frames.length/this.sum;
  const p95=frames[Math.ceil(frames.length*.95)-1];
  this.samples=[];this.sum=0;
  this.slow=now>=this.after&&fps<policy.slow?this.slow+1:0;
  const drop=this.slow>=policy.windows;
  if(drop){this.slow=0;this.after=now+policy.cooldown}
  return {fps,p95,drop};
 }
}
const monitor=new FrameMonitor();
let owner,adaptive=false,badge;
export function chooseQuality(level,auto){
 adaptive=!!auto;
 monitor.reset();
 renderConfig.applyQualityPreset(level);
 if(badge)badge.textContent=tier().name+' · 采样中';
}
export function stopMeter(host){
 if(host!==owner)return;
 monitor.reset();badge?.remove();badge=null;owner=null;
}
export function meter(host,now,running,backend,stats){
 if(!running||document.hidden){stopMeter(host);return}
 if(owner!==host){
  stopMeter(owner);owner=host;
  badge=document.createElement('output');badge.className='ff-meter';
  badge.setAttribute('aria-live','off');host.append(badge);
 }
 badge.hidden=!renderConfig.get('showFps');
 const result=monitor.tick(now);
 if(!result)return;
 const level=renderConfig.get('qualityPreset'),levels=Object.keys(tiers),i=levels.indexOf(level);
 const lower=adaptive&&result.drop&&i>0;
 const suffix=stats?' · '+stats.calls+' 批 / '+stats.triangles+' 面':'';
 badge.textContent=backend+' '+tier().name+' · '+result.fps.toFixed(1)+' FPS · P95 '+Math.round(result.p95)+' ms'+suffix;
 if(lower){
  renderConfig.applyQualityPreset(levels[i-1]);
  badge.textContent+=' → '+tier().name;
 }
}
globalThis.document?.addEventListener?.('visibilitychange',()=>monitor.reset());
