import {validateObjectives,routePoint} from '../shared/hardpoint.js';
import {HARDPOINT} from '../config/hardpoint.js';
import {GAMEPLAY_CONFIG} from '../config/gameplay.js';

const clamp=(x,min,max)=>Math.max(min,Math.min(x,max));
const zones=m=>m.objectiveZones??[],routes=m=>m.hardpointRoutes??[];
const center=b=>({x:b.x+b.w/2,y:b.y+b.h/2});
const floors=(m,b)=>[...new Set([m.groundY,...m.platforms.filter(p=>
  p.x<b.x+b.w&&p.x+p.w>b.x&&p.y>=b.h&&p.y<=m.groundY).map(p=>p.y)])].sort((a,b)=>a-b);
function snapFloor(m,b,bottom){
  b.x=clamp(Math.round(b.x),0,m.width-b.w);
  const floor=floors(m,b).reduce((a,v)=>Math.abs(v-bottom)<Math.abs(a-bottom)?v:a);
  b.y=floor-b.h;
}
function unique(list,prefix){
  let n=1;
  while(list.some(z=>z.id===prefix+n))n++;
  return prefix+n;
}
export function renameZone(m,z,id){
  if(!/^[a-zA-Z0-9_-]{1,64}$/.test(id)||Object.hasOwn(Object.prototype,id)||zones(m).some(v=>v!==z&&v.id===id))
    throw Error('区域 ID 无效或重复');
  for(const r of routes(m))r.sequence=r.sequence.map(k=>k===z.id?id:k);
  z.id=id;
}
export function removeZone(m,z){
  for(const r of routes(m))r.sequence=r.sequence.filter(k=>k!==z.id);
  m.objectiveZones=zones(m).filter(v=>v!==z);
}
export function preview(m,r){
  const n=Math.ceil(HARDPOINT.timeLimitSec/HARDPOINT.rotationSec);
  const lookup=new Map(zones(m).map(z=>[z.id,z]));
  return Array.from({length:Math.min(n,256)},(_,i)=>{
    const id=routePoint(r,i),z=lookup.get(id);
    return {id,z,pos:z?center(z.parts[0]):null};
  });
}

// 静态连通性仅提示：按实体占用格粗筛封闭区域，不把自由飞行当作跳跃可达证明。
export function accessWarnings(m,compiled){
  if(!compiled)return [];
  const out=[],step=Math.max(12,Math.ceil(m.width/320),Math.ceil(m.height/160));
  const w=Math.ceil(m.width/step),h=Math.ceil(m.groundY/step);
  const blocked=new Uint8Array(w*h);
  const cell=(x,y)=>clamp(Math.floor(y/step),0,h-1)*w+clamp(Math.floor(x/step),0,w-1);
  for(const p of m.platforms)if(p.type==='solid'){
    const l=clamp(Math.ceil(p.x/step-.5),0,w),end=clamp(Math.ceil((p.x+p.w)/step-.5),0,w);
    for(let y=Math.max(0,Math.ceil(p.y/step-.5));y<h&&(y+.5)*step<p.y+p.h;y++)blocked.fill(1,y*w+l,y*w+end);
  }
  for(const team of ['blue','red']){
    const reach=new Set(m.spawns[team].map(s=>cell(s.x+13,s.y+20)));
    for(const i of reach)for(const j of [i-w,i+w,i%w?i-1:-1,(i+1)%w?i+1:-1])
      if(j>=0&&j<w*h&&!blocked[j])reach.add(j);
    for(const z of compiled.zones.values())if(z.enabled&&!z.parts.some(p=>p.spans.some(s=>
      reach.has(cell((s.left+s.end)/2,p.bottom-12)))))out.push(z.id+' · '+(team==='blue'?'蓝':'红')+'方疑似无法进入');
  }
  return out;
}

export function objectiveEditor(panel,history,redraw){
  let zi=0,pi=0,ri=0,drag=null;
  function reset(){zi=pi=ri=0;drag=null;panel.scrollTop=0}
  function selected(m){
    zi=clamp(zi,0,Math.max(0,zones(m).length-1));
    ri=clamp(ri,0,Math.max(0,routes(m).length-1));
    const z=zones(m)[zi];
    pi=clamp(pi,0,Math.max(0,(z?.parts.length||1)-1));
    return {z,b:z?.parts[pi],r:routes(m)[ri]};
  }
  function commit(fn){
    history();fn();redraw();
  }
  function remove(m,z){
    const refs=routes(m).filter(r=>r.sequence.includes(z.id)).map(r=>r.name);
    if(refs.length&&!confirm('删除 '+z.id+' 并移除以下路线中的引用？请在保存前修复点序。\n'+refs.join('、')))return;
    commit(()=>{removeZone(m,z);pi=0});
  }
  function down(m,x,y,erase,zoom,forceNew,partOnly){
    const {b}=selected(m);
    if(!erase&&!forceNew&&b&&Math.abs(x-b.x-b.w)<9/zoom&&Math.abs(y-b.y)<9/zoom){
      drag={b,resize:true,bottom:b.y+b.h};return;
    }
    if(!forceNew)for(const i of [zi,...zones(m).map((_,k)=>k).reverse().filter(k=>k!==zi)]){
      if(!zones(m)[i])continue;
      const z=zones(m)[i],hit=p=>x>=p.x&&x<=p.x+p.w&&y>=p.y&&y<=p.y+p.h;
      const j=i===zi&&hit(z.parts[pi])?pi:z.parts.findLastIndex(hit);
      if(j<0)continue;
      if(erase)return remove(m,z);
      zi=i;pi=j;
      const item=z.parts[j];
      drag={b:item,dx:x-item.x,dy:y-item.y,sx:x,sy:y,
        group:partOnly?[]:z.parts.filter(p=>p!==item).map(p=>({p,dx:p.x-item.x,dy:p.y-item.y}))};
      redraw();return;
    }
    if(erase||x<0||x>m.width||y<0||y>m.groundY)return;
    const id=unique(zones(m),'Z'),w=Math.min(300,m.width),h=Math.min(120,m.groundY);
    const part={x:x-w/2,w,h};snapFloor(m,part,y+h/2);
    commit(()=>{
      (m.objectiveZones??=[]).push({id,name:'目标区域 '+id,label:id,enabled:true,firstAllowed:true,modes:['hardpoint'],parts:[part]});
      zi=zones(m).length-1;pi=0;
    });
  }
  function move(m,x,y){
    if(!drag)return false;
    const {b,resize,bottom,dx,dy,sx,sy}=drag;
    if(!drag.moved){
      if(!resize&&Math.hypot(x-sx,y-sy)<3)return true;
      history();drag.moved=true;
    }
    if(resize){
      b.w=clamp(Math.round(x-b.x),1,m.width-b.x);
      b.h=clamp(Math.round(bottom-y),1,bottom);b.y=bottom-b.h;
    }else{
      b.x=x-dx;snapFloor(m,b,y-dy+b.h);
      for(const ref of drag.group){ref.p.x=b.x+ref.dx;ref.p.y=b.y+ref.dy}
    }
    return true;
  }
  function up(){if(drag){drag=null;redraw()}}
  function render(m){
    const {z,b,r}=selected(m),scroll=panel.scrollTop;
    panel.replaceChildren();
    const el=(tag,text='',parent=panel)=>{
      const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;
    };
    function row(){return el('div')}
    function button(parent,label,fn,disabled=false){
      const node=el('button',label,parent);node.type='button';node.onclick=fn;node.disabled=disabled;return node;
    }
    function select(parent,label,arr,current,fn){
      const s=el('select','',parent);s.setAttribute('aria-label',label);
      arr.forEach(([v,t])=>s.add(new Option(t,v)));
      s.value=String(current);s.onchange=()=>fn(s.value);return s;
    }
    function field(parent,label,value,fn,type='text'){
      const wrap=el('label',label,parent),input=el('input','',wrap);
      input.type=type;input.setAttribute('aria-label',label);
      if(type==='checkbox')input.checked=value;else input.value=value;
      input.onchange=()=>{
        const v=type==='checkbox'?input.checked:type==='number'?input.valueAsNumber:input.value.trim();
        if(type==='number'&&!Number.isFinite(v)||type==='text'&&(!v||v.length>64||/[<>"\x00-\x1f]/.test(v))){
          alert('请填写有效的'+label);render(m);return;
        }
        try{commit(()=>fn(v))}catch(e){alert(e.message);render(m)}
      };
    }
    el('h4','目标区域  /  '+zones(m).length);
    el('small','点空白处新建 · Shift 强制新建 · 拖动整体吸附楼层 · Alt 拖单段 · 拖右上角缩放 · 右键删除');
    const pick=row();
    zones(m).forEach((v,i)=>{
      const btn=button(pick,(v.enabled?'':'停 · ')+v.label,()=>{zi=i;pi=0;redraw()});
      btn.title=v.id+' · '+v.name;btn.classList.toggle('active',i===zi);
    });
    if(z){
      let line=row();
      field(line,'区域 ID',z.id,v=>renameZone(m,z,v));
      field(line,'简称',z.label,v=>z.label=v);
      field(row(),'区域名称',z.name,v=>z.name=v);
      line=row();
      field(line,'启用',z.enabled,v=>z.enabled=v,'checkbox');
      field(line,'可作首点',z.firstAllowed,v=>z.firstAllowed=v,'checkbox');
      field(row(),'适用模式（逗号分隔）',z.modes.join(','),v=>z.modes=v.split(/[,，]/).map(k=>k.trim()));
      line=row();
      select(line,'矩形分段',z.parts.map((_,i)=>[i,'分段 '+(i+1)]),pi,v=>{pi=+v;redraw()});
      button(line,'添加分段',()=>commit(()=>{pi=z.parts.push({...b})-1}));
      button(line,'移除分段',()=>commit(()=>z.parts.splice(pi,1)),z.parts.length===1);
      line=row();
      for(const [k,label] of [['x','左 X'],['y','上 Y'],['w','宽'],['h','高']]){
        if(k==='w')line=row();
        field(line,label,b[k],v=>{
          if((k==='w'||k==='h')&&v<=0)throw Error('尺寸必须大于 0');
          if(k==='h')b.y+=b.h-v;
          b[k]=v;
        },'number');
      }
      line=row();
      const ys=floors(m,b);
      if(!ys.includes(b.y+b.h))ys.unshift(b.y+b.h);
      select(line,'落脚面',ys.map(v=>[v,'落脚 Y '+v]),b.y+b.h,v=>commit(()=>b.y=+v-b.h));
      button(line,'复制区域',()=>commit(()=>{
        const id=unique(zones(m),'Z'),copy=structuredClone(z);
        Object.assign(copy,{id,label:id,name:(z.name.slice(0,60)+' 副本'),enabled:false});
        // 原地复制并禁用，移动前保留每段支撑面。优先命中当前选区。
        zi=m.objectiveZones.push(copy)-1;pi=0;
      }));
      button(line,'删除区域',()=>remove(m,z));
    }
    el('h4','轮换路线  /  '+routes(m).length);
    const menu=row();
    if(r)select(menu,'预览路线',routes(m).map((v,i)=>[i,(v.enabled?'':'停用 · ')+v.name]),ri,v=>{ri=+v;redraw()});
    function add(copy){
      commit(()=>{
        const id=unique(routes(m),'route_');
        const sequence=zones(m).filter(v=>v.enabled&&v.modes.includes('hardpoint')).sort((a,b)=>Number(b.firstAllowed)-Number(a.firstAllowed)).map(v=>v.id);
        const item=copy?structuredClone(r):{sequence,enabled:true,loop:true};
        ri=(m.hardpointRoutes??=[]).push({...item,id,name:'路线 '+id.split('_').pop()})-1;
      });
    }
    button(menu,'新建路线',()=>add(false),zones(m).length<2);
    if(r){
      let line=row();
      field(line,'路线 ID',r.id,v=>{
        if(!/^[a-zA-Z0-9_-]+$/.test(v)||Object.hasOwn(Object.prototype,v)||routes(m).some(a=>a!==r&&a.id===v))throw Error('路线 ID 无效或重复');
        r.id=v;
      });
      field(line,'路线名称',r.name,v=>r.name=v);
      line=row();
      field(line,'路线启用',r.enabled,v=>r.enabled=v,'checkbox');
      field(line,'循环',r.loop,v=>r.loop=v,'checkbox');
      button(line,'复制路线',()=>add(true));
      button(line,'删除路线',()=>commit(()=>m.hardpointRoutes.splice(ri,1)));
      const seq=r.sequence;
      seq.forEach((id,i)=>{
        const step=row();el('b',String(i+1),step);
        select(step,'第'+(i+1)+'点',zones(m).map(v=>[v.id,v.label+' · '+v.name]),id,v=>commit(()=>seq[i]=v));
        const swap=j=>commit(()=>{[seq[i],seq[j]]=[seq[j],seq[i]]});
        button(step,'↑',()=>swap(i-1),i===0);
        button(step,'↓',()=>swap(i+1),i===seq.length-1);
        button(step,'移除',()=>commit(()=>seq.splice(i,1)));
      });
      button(row(),'追加热点',()=>commit(()=>seq.push((zones(m).find(v=>v.id!==seq.at(-1))||z).id)),!z||seq.length>=256);
      const steps=preview(m,r);
      el('strong',steps.map(s=>s.z?.label||'？').join(' → '));
      const dist=steps.slice(1).map(({pos},i)=>pos&&steps[i].pos?Math.abs(pos.x-steps[i].pos.x):0);
      if(steps.length<Math.ceil(HARDPOINT.timeLimitSec/HARDPOINT.rotationSec))el('small','仅预览前 256 轮');
      el('small','相邻水平距离 '+dist.join(' / ')+' px · 理论平移 '+dist.map(v=>(v/GAMEPLAY_CONFIG.fighter.speed.stand).toFixed(1)).join(' / ')+' 秒（不含爬梯绕行）');
    }
    try{
      const result=validateObjectives(m);
      const notes=[...(result?.warnings||[]),...accessWarnings(m,result)];
      el('output',notes.join(' · ')||(result?'✓ 校验通过 · '+result.steps+' 轮，'+result.routes.length+' 条启用路线':'未配置热点'));
    }catch(e){el('output',e.message).style.color='#ffaf83'}
    panel.scrollTop=scroll;
  }
  function draw(c,m,zoom){
    const {z,b,r}=selected(m);
    const steps=r?preview(m,r):[];
    c.save();
    c.lineWidth=2/zoom;
    for(const item of zones(m)){
      const color=!item.enabled?'#94a3b8':item===z?'#ffce63':'#53e2da';
      c.fillStyle=color+'29';c.strokeStyle=color;
      for(const p of item.parts){
        c.fillRect(p.x,p.y,p.w,p.h);c.strokeRect(p.x,p.y,p.w,p.h);
        if(p===b){c.fillStyle=color;c.fillRect(p.x+p.w-5/zoom,p.y-5/zoom,10/zoom,10/zoom);c.fillStyle=color+'29'}
      }
    }
    c.strokeStyle='#9cf5e6';c.fillStyle='#9cf5e6';
    for(let i=1;i<steps.length;i++){
      const a=steps[i-1].pos,d=steps[i].pos;
      if(!a||!d)continue;
      c.save();c.translate(a.x,a.y);c.rotate(Math.atan2(d.y-a.y,d.x-a.x));
      const len=Math.hypot(d.y-a.y,d.x-a.x);
      c.setLineDash([6/zoom,4/zoom]);c.beginPath();c.moveTo(0,0);c.lineTo(len,0);c.stroke();
      c.translate(len*.55,0);c.scale(1/zoom,1/zoom);c.beginPath();c.moveTo(7,0);c.lineTo(-6,-5);c.lineTo(-6,5);c.fill();c.restore();
    }
    for(const item of zones(m)){
      const p=center(item.parts[0]),order=steps.flatMap((s,i)=>s.z===item?[i+1]:[]).join('/');
      c.save();c.translate(p.x,p.y);c.scale(1/zoom,1/zoom);c.textAlign='center';c.font='bold 12px sans-serif';
      c.fillStyle='#081627ed';c.fillRect(-38,-13,76,26);
      c.fillStyle=item===z?'#ffd477':'#b5fffa';c.fillText(item.label+'  '+order,0,4,70);c.restore();
    }
    c.restore();
  }
  return {down,move,up,reset,draw,render,cancel(){drag=null}};
}
