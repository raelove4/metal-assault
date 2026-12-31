// 表现层只解析当前房间公布的 ID。地图几何按实例缓存，不展开路线。
import {compileZones} from '../shared/objectiveZones.js';
import {VIEW_W as W,VIEW_H as H,ZOOM} from '../state.js';
import {VISUAL_CONFIG} from '../config/visualConfig.js';

const cfg=VISUAL_CONFIG.hud.hardpoint;
const names={neutral:'无人控制',blue:'蓝方控制',red:'红方控制',contested:'双方争夺'};
const cache=new WeakMap();
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function geometry(map){
  if(cache.has(map))return cache.get(map);
  const zones=new Map();
  for(const z of compileZones(map).values()){
    if(!z.enabled||!z.modes.includes('hardpoint'))continue;
    const rects=[];
    for(const part of z.parts)for(const {left,end,ceiling} of part.spans){
      const top=Math.max(part.y,ceiling);
      if(part.bottom<=top)continue;
      const prev=rects.at(-1);
      if(prev&&prev.right===left&&prev.top===top&&prev.bottom===part.bottom)prev.right=end;
      else rects.push({left,right:end,top,bottom:part.bottom});
    }
    if(!rects.length)continue;
    const main=rects.reduce((a,b)=>a.right-a.left>=b.right-b.left?a:b);
    const offset=map.objectiveZones.find(v=>v.id===z.id).markerOffset;
    const x=(main.left+main.right)/2,y=main.bottom;
    zones.set(z.id,{rects,x,y,top:main.top,mx:x+(offset?.x||0),my:main.top+(offset?.y||0),label:z.label,name:z.name});
  }
  cache.set(map,zones);
  return zones;
}
const secs=ms=>Math.ceil(ms/1000)+'秒';
export function objective(s,map){
  const h=s.hardpoint;
  if(s.currentModeId!=='hardpoint'||s.matchState!=='playing'||!h||!Object.hasOwn(names,h.control))return;
  const zones=geometry(map),now=zones.get(h.current);
  if(!now)return;
  const ot=h.phase==='overtime',next=!ot&&h.next!==h.current&&zones.get(h.next);
  const grace=ot&&h.graceLeftMs!=null;
  const tie=h.scores.blue===h.scores.red;
  const trailing=h.scores.blue<h.scores.red?'蓝方':'红方';
  const status=names[h.control];
  const detail=grace?trailing+'离点 '+(Math.ceil(h.graceLeftMs/100)/10).toFixed(1)+'秒':
    ot?(tie?'同分 · 先领先即胜':'守住最终点'):next?'下一点 '+next.label+' '+next.name: '本轮剩余';
  const time=secs(ot?h.remainingMs:h.pointLeftMs);
  const color=cfg.colors[h.control];
  const accent=grace?cfg.colors.alert:ot?cfg.colors.overtime:next?cfg.colors.preview:color;
  return {now,next,ot,grace,detail,status,color,accent,time,
    summary:now.label+' '+now.name+' · '+status+'  /  '+(ot?'加时 ':'')+time+' · '+detail};
}

function text(c,t,x,y,px,color,width){
  c.font='bold '+px+'px "Segoe UI","Microsoft YaHei",sans-serif';
  c.textAlign='center';c.textBaseline='middle';c.fillStyle=color;c.fillText(t,x,y,width);
}
function badge(c,t,x,y,w,h,color,dash=false){
  c.fillStyle='#081421f5';c.fillRect(x-w/2,y-h/2,w,h);
  c.lineWidth=1.4;c.strokeStyle=color;c.setLineDash(dash?[4,3]:[]);
  c.strokeRect(x-w/2,y-h/2,w,h);c.setLineDash([]);
  text(c,t,x,y+.4,Math.min(13,h-3),color,w-4);
}
export function drawStrip(c,s,map){
  const o=objective(s,map);
  if(!o)return;
  const x=W/2,y=VISUAL_CONFIG.hud.score.top+VISUAL_CONFIG.hud.score.height+18;
  c.save();
  c.fillStyle='#07121af5';c.fillRect(x-220,y-15,440,30);
  c.fillStyle=o.color;c.fillRect(x-220,y-15,4,30);
  c.fillStyle=o.accent;c.fillRect(x+216,y-15,4,30);
  badge(c,o.now.label,x-198,y,24,20,o.color);
  text(c,o.now.name,x-136,y,14,'#fff',88);
  // 空心、实心、交叉分别表示无人、控制、争夺，不只依赖颜色。
  c.strokeStyle=c.fillStyle=o.color;c.lineWidth=1.7;c.beginPath();
  if(s.hardpoint.control==='contested'){
    c.moveTo(x-88,y-4);c.lineTo(x-80,y+4);c.moveTo(x-88,y+4);c.lineTo(x-80,y-4);c.stroke();
  }else{
    c.arc(x-84,y,4,0,Math.PI*2);
    if(s.hardpoint.control==='neutral')c.stroke();else c.fill();
  }
  text(c,o.status,x-47,y,13,o.color,54);
  if(o.grace){c.fillStyle='#591e2d';c.fillRect(x+74,y-14,142,28)}
  c.fillStyle='#435260';c.fillRect(x-14,y-9,1,18);
  text(c,(o.ot?'加时 ':'')+o.time,x+31,y,14,o.accent,78);
  text(c,o.detail,x+145,y,13,o.grace?'#ffd8dd':o.accent,136);
  c.restore();
}

// 主场景与两种地图共用经地形裁切的矩形，标记在角色和雷达圆点下方。
export function drawZones(c,s,map,ox=0,oy=0,sx=1,sy=1,view='world'){
  const o=objective(s,map);
  if(!o)return;
  const mini=view==='mini',world=view==='world';
  c.save();
  for(const z of [o.next,o.now]){
    if(!z)continue;
    const preview=z===o.next,color=preview?cfg.colors.preview:o.color;
    c.strokeStyle=color;c.lineWidth=mini?1:world?1.6:2;
    c.setLineDash(preview?(mini?[3,2]:[7,5]):[]);
    c.beginPath();
    for(const r of z.rects)c.rect(ox+r.left*sx,oy+r.top*sy,(r.right-r.left)*sx,(r.bottom-r.top)*sy);
    c.fillStyle=color+(preview?'14':mini?'55':'29');c.fill();c.stroke();
    if(!preview&&!mini){
      c.fillStyle=color;
      for(const r of z.rects)c.fillRect(ox+r.left*sx,oy+r.bottom*sy-2,(r.right-r.left)*sx,2);
    }
    const title=mini?z.label:z.label+'  '+(preview?'预告':o.status);
    const w=mini?14:world?78:100,h=mini?13:18;
    const x=clamp(z.mx*sx,w/2,map.width*sx-w/2),y=clamp(z.my*sy,h/2,map.height*sy-h/2);
    badge(c,title,ox+x,oy+y,w,h,color,preview);
  }
  c.restore();
}
export function guidance(s,z,origin){
  const p=s.player,t=s.spectateTarget;
  const f=!p.alive&&t?.alive&&t.team===p.team?t:p;
  const dx=z.x-f.cx,dy=z.y-(f.y+f.h);
  const x=(z.x-origin.x)*ZOOM,y=((z.top+z.y)/2-origin.y)*ZOOM;
  if(x>=0&&x<=W&&y>=0&&y<=H)return;
  const horizontal=x<0?'←':x>W?'→':'';
  const vertical=Math.abs(dy)>cfg.layerPx?(dy<0?'↑':'↓'):horizontal?'':y<0?'↑':'↓';
  const distance=Math.max(1,Math.round(Math.hypot(dx,dy)/cfg.pxPerMeter));
  return {x:clamp(x,84,W-84),y:clamp(y,x>W-268?292:p.alive?146:208,p.alive?H-110:H-190),
    label:horizontal+vertical+' '+z.label+' · '+distance+' 米'};
}
export function drawGuidance(c,s,map,origin){
  const o=objective(s,map);
  if(!o)return;
  c.save();
  let first;
  for(const z of [o.now,o.next]){
    if(!z)continue;
    const g=guidance(s,z,origin);
    if(!g)continue;
    if(first&&Math.abs(first.x-g.x)<154&&Math.abs(first.y-g.y)<32)g.y+=g.y>H/2?-32:32;
    const preview=z===o.next;
    badge(c,(preview?'预告 ':'当前 ')+g.label,g.x,g.y,148,25,preview?cfg.colors.preview:o.color,preview);
    first=g;
  }
  c.restore();
}
