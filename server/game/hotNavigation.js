import {compileZones,insideZone} from '../../js/shared/objectiveZones.js';
import {GAMEPLAY_CONFIG} from '../../js/config/gameplay.js';
import {HOT_BOTS as cfg} from '../../js/config/botConfig.js';

const cache=new WeakMap(),fc=GAMEPLAY_CONFIG.fighter;
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const mid=l=>l.x+l.w/2;
const spans=(p,x,pad=0)=>x>=p.left-pad&&x<=p.right+pad;

// 水平可走区合并同高接缝，小掩体和连续浅台阶由实际跳跃处理。
export function network(map){
  if(cache.has(map))return cache.get(map);
  const runs=[];
  for(const p of [...map.platforms].sort((a,b)=>b.y-a.y||a.x-b.x)){
    if(p.y<fc.height.stand+36||p.y>map.groundY||p.w<fc.width)continue;
    const prev=runs.at(-1);
    if(prev&&prev.y===p.y&&prev.right>=p.x){
      prev.right=Math.max(prev.right,p.x+p.w);
      prev.drop&&=p.type==='oneWay';
    }else runs.push({left:p.x,right:p.x+p.w,y:p.y,drop:p.type==='oneWay',edges:[]});
  }
  const floors=runs.filter(p=>p.y===map.groundY||
    p.right-p.left>=cfg.platformWidth&&p.y<map.groundY-cfg.stepHeight&&
      !runs.some(q=>q.y>p.y&&q.y-p.y<=45&&q.left<=p.left&&q.right>=p.right));
  const at=(x,y)=>floors.filter(p=>spans(p,x,fc.width/2)&&p.y>=y-1&&p.y-y<=cfg.stepHeight)
    .sort((a,b)=>a.y-b.y)[0];
  const link=(a,b,x,type,dir=0)=>a.edges.push({from:a,to:b,x,type,dir});
  for(const l of map.ladders){
    const x=mid(l),top=at(x,l.y),base=at(x,l.y+l.h);
    if(!top||!base||top===base)continue;
    link(base,top,x,'up');link(top,base,x,'down');
  }
  for(const a of floors){
    for(const b of floors){
      if(a===b||Math.abs(b.y-a.y)>cfg.jumpRise)continue;
      for(const dir of [-1,1]){
        const x=dir>0?a.right:a.left,gap=dir>0?b.left-x:x-b.right;
        if(gap>0&&gap<=cfg.jumpGap)link(a,b,x,'jump',dir);
      }
    }
    if(a.y===map.groundY||a.edges.some(e=>e.type==='down'))continue;
    const ground=floors.find(p=>p.y===map.groundY);
    if(!ground)continue;
    if(a.drop)link(a,ground,(a.left+a.right)/2,'drop');
    else{
      if(a.left>0)link(a,ground,a.left,'fall',-1);
      if(a.right<map.width)link(a,ground,a.right,'fall',1);
    }
  }
  // 从每个目的平台反向计算可行入口。只缓存地形，不缓存比赛、队伍或路线数据。
  const targets=new Map();
  for(const dest of floors){
    const dist=new Map([[dest,0]]),open=[dest];
    while(open.length){
      const next=open.shift();
      for(const node of floors)for(const e of node.edges)if(e.to===next){
        const d=dist.get(next)+Math.abs(next.y-node.y)+100;
        if(d<(dist.get(node)??Infinity)){dist.set(node,d);open.push(node)}
      }
    }
    targets.set(dest,new Map(floors.map(p=>[p,p.edges.filter(e=>dist.get(e.to)<dist.get(p))])));
  }
  const zones=compileZones(map);
  const nav={floors,at,zones,targets,stations:new Map()};
  cache.set(map,nav);
  return nav;
}

export function station(nav,zone,index,outer=false){
  const key=zone.id+':'+index+':'+outer;
  if(nav.stations.has(key))return nav.stations.get(key);
  const part=zone.parts[0],center=part.x+part.w/2;
  let floor=nav.at(center,part.bottom);
  const offsets=[0,-1,1,-2,2],side=index%2?1:-1;
  const offset=outer?side*(part.w/2+cfg.screenGap+Math.floor(index/2)*cfg.spacing):
    offsets[index%offsets.length]*Math.min(cfg.spacing,(part.w-40)/4);
  const ideal=center+offset;
  // 整个平台均属热点时，外围人员守相邻入口，避免挤在点内边缘。
  if(outer&&floor&&!spans(floor,ideal)){
    const approach=floor.edges.find(e=>e.type==='jump'&&e.dir===side);
    if(approach)floor=approach.to;
  }
  const inset=24+(outer?Math.floor(index/2)*cfg.spacing:0);
  let x=floor?clamp(ideal,floor.left+inset,floor.right-inset):center;
  if(!outer){
    // 在真实可站立区间取样，避开掩体侧面和边界的舍入误差。
    const w=fc.width,h=fc.height.stand;
    let best=Infinity;
    for(const p of zone.parts)for(const s of p.spans){
      for(let cx=s.left+8;cx<=s.end-8;cx+=4){
        const cost=Math.abs(cx-ideal);
        if(cost>=best)continue;
        const valid=[-8,0,8].every(d=>insideZone(zone,{x:cx+d-w/2,y:p.bottom-h,stance:'stand'}));
        if(valid){best=cost;x=cx}
      }
    }
  }
  const goal={x,y:part.bottom,floor,zone,outer};
  nav.stations.set(key,goal);
  return goal;
}

function choose(nav,from,goal,x,avoid,traffic){
  const options=nav.targets.get(goal.floor)?.get(from)||[];
  let best,cost=Infinity;
  for(const edge of options){
    const value=Math.abs(x-edge.x)+Math.abs(goal.x-edge.x)+
      (edge===avoid?cfg.rerouteCost:0)+(traffic.get(edge)||0)*cfg.crowdCost;
    if(value<cost){best=edge;cost=value}
  }
  return best;
}

// 只产生标准按键。跳跃、梯子、落地、受困和碰撞仍由 BotSimulation 执行。
export function steer(bot,task,nav,solids,dt,traffic){
  const goal=task.goal,x=bot.cx,y=bot.y+bot.h;
  const input={moveX:0,up:false,down:false,jump:false};
  const state=bot.hotMotion??={x,y,stall:0,avoid:0,escape:0};
  const from=nav.at(x,y)??(y>=nav.floors[0].y-cfg.stepHeight-50?nav.floors[0]:undefined);
  if(state.goal!==goal.zone||state.outer!==goal.outer){
    Object.assign(state,{goal:goal.zone,outer:goal.outer,edge:null,escape:0,stall:0,avoid:0});
  }
  const standing=bot.onGround&&!bot.onLadder;
  const inside=insideZone(goal.zone,bot);
  if(standing&&(goal.outer?from===goal.floor&&Math.abs(goal.x-x)<=cfg.stopPx:
      inside&&(task.pin||Math.abs(goal.x-x)<=cfg.stopPx))){
    state.edge=null;state.stall=0;state.x=x;state.y=y;return input;
  }
  state.avoid-=dt;state.escape-=dt;
  if(Math.hypot(x-state.x,y-state.y)>cfg.progressPx){
    state.x=x;state.y=y;state.stall=0;
  }else state.stall+=dt;
  if(state.stall>cfg.stuckSec){
    state.bad=state.edge;state.edge=null;state.avoid=cfg.avoidSec;
    state.escape=cfg.escapeSec;state.stall=0;
    state.dir=x<60?1:x>goal.zone.width-60?-1:x<goal.x?-1:1;
  }
  if(state.escape>0)return {...input,moveX:state.dir,jump:bot.onLadder||standing};
  let e=state.edge;
  if(standing&&(!e||e.from!==from)){
    e=state.edge=choose(nav,from,goal,x,state.avoid>0?state.bad:null,traffic);
  }
  if(e)traffic.set(e,(traffic.get(e)||0)+1);
  let dest=goal.x;
  if(e?.type==='up'||e?.type==='down'){
    dest=e.x;
    const dx=dest-x;
    if(Math.abs(dx)<=10||bot.onLadder){
      input.moveX=Math.abs(dx)>4?Math.sign(dx):0;
      if(e.type==='up'&&y>e.to.y-10){input.up=true;return input}
      if(e.type==='down'&&y<e.to.y-1){input.down=true;return input}
      state.edge=null;
      if(bot.onLadder)return {...input,moveX:Math.sign(goal.x-x)||1};
    }
  }else if(e?.type==='jump'){
    dest=e.x+e.dir*160;
    input.jump=standing&&(e.x-x)*e.dir<=2;
  }else if(e?.type==='fall')dest=e.x+e.dir*55;
  else if(e?.type==='drop'){
    if(standing)return {...input,down:true,jump:true};
    return input;
  }else if(bot.onLadder){
    return {...input,moveX:Math.sign(goal.x-x)||1,jump:true};
  }else if(standing&&!from&&y<goal.y-40){
    return {...input,down:true,jump:true,moveX:Math.sign(goal.x-x)};
  }
  const dx=dest-x;
  input.moveX=Math.abs(dx)>cfg.stopPx?Math.sign(dx):0;
  if(standing&&input.moveX){
    const dir=input.moveX;
    for(const p of solids){
      const gap=(dir>0?p.x-x:x-p.x-p.w)-bot.w/2;
      if(gap>=-0.1&&gap<cfg.jumpLead&&p.y<y&&p.y+p.h>bot.y&&y-p.y<=cfg.jumpRise){
        input.jump=true;break;
      }
    }
    if(state.stall>cfg.jumpAfter)input.jump=true;
  }else if(standing&&!input.moveX&&goal.outer)state.stall=0;
  return input;
}
