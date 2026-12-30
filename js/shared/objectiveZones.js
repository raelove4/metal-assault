// 两端共用。坐标是世界像素，矩形下沿即指定支撑面，避免依赖可重排的平台数组下标。
import {GAMEPLAY_CONFIG} from '../config/gameplay.js';
import {rectOverlap} from './movement.js';
const fc=GAMEPLAY_CONFIG.fighter;
const token=s=>typeof s==='string' && /^[a-zA-Z0-9_-]{1,64}$/.test(s) && !Object.hasOwn(Object.prototype,s);
const title=s=>typeof s==='string' && s.trim() && s.length<=64 && !/[<>\x00-\x1f]/.test(s);
const positive=n=>Number.isFinite(n)&&n>0;
function check(ok,message){if(!ok)throw new Error(message)}
function box(b){return b && Number.isFinite(b.x)&&Number.isFinite(b.y)&&positive(b.w)&&positive(b.h)}
function connected(a,b){
  const dx=Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x);
  const dy=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);
  return dx>=0 && dy>=0 && dx+dy>0;
}
function compilePart(b,map){
  check(box(b)&&b.x>=0&&b.y>=0&&b.x+b.w<=map.width&&b.y+b.h<=map.groundY,'区域尺寸或边界无效');
  const {x,y,w,h}=b, bottom=y+h, right=x+w;
  const surfaces=map.platforms.filter(p=>p.x<right && p.x+p.w>x && p.y<=bottom && p.y+p.h>=y-fc.height.stand);
  const floors=surfaces.filter(p=>p.y===bottom);
  if(bottom===map.groundY)floors.push({x:0,w:map.width});
  check(floors.length,'区域缺少支撑面');
  // 按平台左右边缘切分可站立区间。上层单向板同样能分隔两处目标。
  const edges=[...new Set([x,right,...surfaces.flatMap(p=>[p.x,p.x+p.w]).filter(v=>v>x&&v<right)])].sort((a,b)=>a-b);
  const spans=[];
  for(let i=1;i<edges.length;i++){
    const left=edges[i-1],end=edges[i],contains=p=>p.x<=left&&p.x+p.w>=end;
    if(!floors.some(contains))continue;
    const above=surfaces.filter(p=>p.y<bottom&&contains(p));
    if(above.some(p=>p.type==='solid'&&p.y+p.h>bottom-fc.height.prone))continue;
    const ceiling=Math.max(-Infinity,...above.map(p=>p.type==='solid'?p.y+p.h:p.y));
    spans.push({left,end,ceiling});
  }
  check(spans.length,'区域完全阻塞');
  const solids=map.platforms.filter(p=>p.type==='solid'&&
    rectOverlap(x-fc.width/2,y-fc.height.stand,w+fc.width,h+fc.height.stand,p.x,p.y,p.w,p.h));
  // 脚底可用时还要容得下角色宽度，避免狭缝被误认作可占点的地板。
  const half=fc.width/2, top=bottom-fc.height.prone;
  const walls=solids.filter(p=>p.y<bottom&&p.y+p.h>top);
  check(spans.some(s=>{
    let cx=Math.max(s.left,half);
    for(const p of walls.sort((a,b)=>a.x-b.x)){
      if(cx+half<=p.x)break;
      cx=Math.max(cx,p.x+p.w+half);
    }
    return cx<s.end&&cx+half<=map.width;
  }),'区域无容身位置');
  return {x,y,w,h,bottom,spans,solids};
}

export function compileZones(map){
  check(positive(map?.width)&&positive(map.height)&&positive(map.groundY)&&map.groundY<=map.height&&
    Array.isArray(map.platforms)&&map.platforms.every(p=>box(p)&&['solid','oneWay'].includes(p.type)),'地图地形无效');
  const list=map.objectiveZones===undefined?[]:map.objectiveZones;
  check(Array.isArray(list)&&list.length<=64,'区域列表无效');
  const zones=new Map();
  for(const z of list){
    check(token(z?.id)&&!zones.has(z.id)&&title(z.name)&&title(z.label),'区域标识重复或无效');
    check(typeof z.enabled==='boolean'&&typeof z.firstAllowed==='boolean'&&Array.isArray(z.modes)&&
      z.modes.length>0&&z.modes.every(token)&&new Set(z.modes).size===z.modes.length,'区域模式或开关无效');
    check(z.markerOffset===undefined||(Number.isFinite(z.markerOffset?.x)&&Number.isFinite(z.markerOffset?.y)),'标识偏移无效');
    check(Array.isArray(z.parts)&&z.parts.length>0&&z.parts.length<=32,'区域矩形列表无效');
    const parts=z.parts.map(b=>compilePart(b,map));
    const linked=new Set([parts[0]]);
    for(const a of linked)for(const b of parts)if(connected(a,b))linked.add(b);
    check(linked.size===parts.length,'复合区域不相连');
    zones.set(z.id,{id:z.id,name:z.name,label:z.label,enabled:z.enabled,firstAllowed:z.firstAllowed,
      modes:[...z.modes],parts,width:map.width,groundY:map.groundY});
  }
  return zones;
}

// 使用权威角色的左上角和实际姿态。水平左闭右开，上下边界包含，隔层边界归上层。
export function insideZone(zone,p){
  if(!zone?.enabled||!p||typeof p.stance!=='string'||!Object.hasOwn(fc.height,p.stance)||!Number.isFinite(p.x)||!Number.isFinite(p.y))return false;
  const h=fc.height[p.stance],x=p.x+fc.width/2,y=p.y+h;
  if(p.x<0||p.x+fc.width>zone.width||p.y<0||y>zone.groundY)return false;
  return zone.parts.some(b=>y>=b.y&&y<=b.bottom&&
    b.spans.some(s=>x>=s.left&&x<s.end&&y>s.ceiling)&&
    !b.solids.some(q=>rectOverlap(p.x,p.y,fc.width,h,q.x,q.y,q.w,q.h)));
}
