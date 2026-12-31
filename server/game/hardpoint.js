// 只在服务器选线和积分。时间单位均为开战后的整数毫秒，时段左闭右开。
import {connected} from '../services/sessions.js';
import {randomInt} from 'node:crypto';
import {HotCredit} from './hotCredit.js';
import {HARDPOINT,HOT_CREDIT,HOT_BALANCE} from '../../js/config/hardpoint.js';
import {compileHardpoint,routePoint,canOccupy} from '../../js/shared/hardpoint.js';
import {NETWORK_CONFIG} from '../../js/config/networkConfig.js';

const other=team=>team==='blue'?'red':'blue';
const reasons={
  target:'达到热点目标积分',time:'正常时间结束，积分领先',
  lead:'加时取得领先',cleared:'加时对方失去争夺资格',
  limit:'加时结束，积分领先',draw:'加时结束，双方同分'
};
// 仅用于过滤瞬时反复越界。合法回点立即参与控制且在点时不会被判离点。
const settleMs=NETWORK_CONFIG.sync.simulationIntervalMs;

export class Hardpoint {
  credit=new HotCredit();
  #inside=[];
  // 以致命伤害前的有效站位判定。跨轮换帧按命中时刻选择区域。
  kill(attacker,victim,rows,t){
    if(!this.active||attacker.team===victim.team)return;
    const period=Math.min(this.steps-1,Math.floor(t/this.rotation));
    const zone=this.#zones.get(routePoint(this.#route,period));
    const valid=r=>canOccupy(zone,r,{...r,now:t,playing:true});
    if(!rows.some(r=>r.id===victim.id&&valid(r)))return;
    const defense=this.credit.period===period&&this.credit.owner===attacker.team&&
      rows.some(r=>r.team===attacker.team&&valid(r));
    this.credit.target(attacker.id,defense,t>=this.regulation);
  }
  #config;
  #zones;
  #route;
  #routes;
  #choose;
  #width;
  #locked=-1;

  // 仅在预告边界选择已有合法分支。保留已走过的前缀和开局选定的终点。
  #adjust(){
    const i=this.period+1;
    const tier=HOT_BALANCE.find(t=>Math.abs(this.scores.blue-this.scores.red)>=t.gap);
    if(!tier||this.steps!==5||i>=4||this.#route.sequence.length!==5)return;
    const sides={blue:[],red:[]},path=this.#route.sequence;
    for(const r of this.#routes){
      const s=r.sequence;
      if(s.length!==5||s[4]!==path[4]||!path.slice(0,i).every((id,k)=>s[k]===id))continue;
      const p=this.#zones.get(s[i]).parts[0],x=p.x+p.w/2;
      if(x!==this.#width/2)sides[x<this.#width/2?'blue':'red'].push(r);
    }
    if(!sides.blue.length||!sides.red.length)return;
    const pool=sides[this.#choose(100)<tier.percent?other(this.leader):this.leader];
    this.#route=pool[this.#choose(pool.length)];
  }
  #rows=[];
  #lastExit=null;
  #returned=null;
  #started=false;
  #done=false;
  constructor(map,config=HARDPOINT,choose=randomInt){
    const {routes,zones,steps}=compileHardpoint(map,config);
    const index=choose(routes.length);
    if(!Number.isInteger(index)||!routes[index])throw Error('热点路线选择无效');
    this.#config=structuredClone(config);
    this.#zones=zones;
    this.#route=routes[index];
    this.#routes=routes;
    this.#choose=choose;
    this.#width=map.width;
    this.steps=steps;
    this.at=0;
    this.period=0;
    this.regulation=config.timeLimitSec*1000;
    this.end=this.regulation;
    this.rotation=config.rotationSec*1000;
    this.pointEnd=Math.min(this.rotation,this.end);
    this.time={blue:0,red:0};
    this.scores={blue:0,red:0};
    this.counts={blue:0,red:0};
    this.control='neutral';
    this.overtime=false;
    this.result=null;
  }

  get active(){return this.#started&&!this.#done}
  get current(){return routePoint(this.#route,this.period)}
  get leader(){
    const {blue,red}=this.scores;
    return blue===red?null:blue>red?'blue':'red';
  }
  get graceEnd(){
    return this.#lastExit===null||this.#returned!==null?null:this.#lastExit+this.#config.overtime.graceMs;
  }

  // 避免暴露路线、未预告的点、区域人数及控制毫秒余数。
  view(){
    const active=this.active;
    const showNext=active&&!this.overtime&&this.period+1<this.steps&&
      this.pointEnd-this.at<=this.#config.previewSec*1000;
    return {
      phase:this.#done?'ended':this.overtime?'overtime':active?'playing':'countdown',
      elapsedMs:this.at, remainingMs:this.#done?0:this.end-this.at,
      current:active?this.current:null,period:this.period,
      pointLeftMs:active&&!this.overtime?this.pointEnd-this.at:0,
      next:showNext?routePoint(this.#route,this.period+1):null,
      control:active?this.control:'inactive',scores:{...this.scores},
      graceLeftMs:active&&this.graceEnd!==null?this.graceEnd-this.at:null
    };
  }

  start(rows){
    if(this.#started||this.#done)return;
    this.#started=true;
    this.#sample(rows);
    this.#count();
  }
  stop(){
    this.#done=true;
    this.#rows=[];
  }
  #sample(rows){
    // 每名角色每次快照仅一份。冻结位置，跨轮换时不能用新坐标回填旧时间。
    const unique=new Map();
    for(const row of rows){
      if(typeof row?.id==='string'&&row.id)unique.set(row.id,{...row});
    }
    this.#rows=[...unique.values()];
  }
  // 按同一份有效采样生成友军分工输入，不把无敌或离线角色算作守点者。
  squadRows(){
    const zone=this.#zones.get(this.current);
    return this.#rows.filter(r=>r.alive&&r.hp>0&&r.participant&&!r.spectator&&(r.isBot||r.connected))
      .map(r=>({id:r.id,team:r.team,isBot:r.isBot,x:r.x+13,y:r.y,
        inside:canOccupy(zone,r,{...r,now:this.at,playing:true})}));
  }
  #count(){
    const zone=this.#zones.get(this.current);
    const counts={blue:0,red:0};this.#inside=[];
    for(const row of this.#rows){
      if(canOccupy(zone,row,{...row,now:this.at,playing:true})){counts[row.team]++;this.#inside.push(row.id)}
    }
    this.counts=counts;
    this.control=counts.blue?(counts.red?'contested':'blue'):(counts.red?'red':'neutral');
  }
  #finish(code){
    this.result=Object.freeze({code,winner:this.leader||'draw',reason:reasons[code],
      elapsedMs:this.at,overtimeMs:Math.max(0,this.at-this.regulation),finalZone:this.current});
    this.stop();
    return this.result;
  }
  #grace(){
    const leader=this.leader;
    if(!leader){
      this.#lastExit=this.#returned=null;
      return;
    }
    if(this.counts[other(leader)]){
      if(this.#lastExit!==null){
        this.#returned??=this.at;
        if(this.at-this.#returned>=settleMs)this.#lastExit=this.#returned=null;
      }
    }else{
      if(this.#returned!==null&&this.at-this.#returned>=settleMs)this.#lastExit=null;
      this.#returned=null;
      this.#lastExit??=this.at;
      if(this.at>=this.graceEnd)return this.#finish('cleared');
    }
  }

  // rows 是该时刻所有移动、死亡和离场处理后的快照。省略时沿用最近的权威样本。
  // 只在首次进入终局时返回结果，迟到或重复的回调不会二次结算。
  advance(to,rows){
    if(!this.active||!Number.isSafeInteger(to)||to<this.at)return;
    const {pointIntervalMs:unit,targetScore,overtime}=this.#config;
    do{
      const owner=this.control,wasTied=!this.leader;
      let edge=Math.min(to,this.end,this.overtime?Infinity:this.pointEnd,this.graceEnd??Infinity);
      const announce=this.pointEnd-this.#config.previewSec*1000;
      const roll=!this.overtime&&this.period+1<this.steps&&this.#locked!==this.period;
      if(roll)edge=Math.min(edge,announce);
      // 即使长帧跨过保护结束，也从实际到期时刻恢复资格。
      for(const p of this.#rows){
        const ready=Math.max(p.invulnUntil,p.rollUntil);
        if(Number.isSafeInteger(ready)&&ready>this.at&&ready<edge)edge=ready;
      }
      if(owner==='blue'||owner==='red'){
        // 正常局可以一次跨过多分。加时最多推进到追平或下一分决胜。
        const goal=this.overtime&&wasTied?this.scores[owner]+1:
          this.overtime&&this.leader!==owner?this.scores[other(owner)]:targetScore;
        edge=Math.min(edge,this.at+goal*unit-this.time[owner]);
        this.time[owner]+=edge-this.at;
        this.scores[owner]=Math.floor(this.time[owner]/unit);
      }
      this.credit.interval(this,this.#inside,edge-this.at);
      this.at=edge;
      if(this.scores.blue>=targetScore||this.scores.red>=targetScore)return this.#finish('target');
      if(this.overtime&&wasTied&&this.leader)return this.#finish('lead');
      if(this.graceEnd!==null&&edge>=this.graceEnd)return this.#finish('cleared');
      if(roll&&edge===announce){this.#locked=this.period;this.#adjust()}
      if(edge===to&&rows!==undefined)this.#sample(rows);
      if(edge===this.end){
        if(this.overtime)return this.#finish(this.leader?'limit':'draw');
        this.#count();
        if(this.leader&&!this.counts[other(this.leader)])return this.#finish('time');
        this.overtime=true;
        this.end+=overtime.limitSec*1000;
      }else{
        if(!this.overtime&&edge===this.pointEnd){
          this.period++;
          this.pointEnd=Math.min(this.end,this.pointEnd+this.rotation);
        }
        this.#count();
      }
      if(this.overtime){
        const result=this.#grace();
        if(result)return result;
      }
    }while(this.at<to);
  }
}

// 时间戳均相对本局开战时刻。截止时间不随补丁反复递减。
export function publicPoint(g){
  const v=g.view();
  return {phase:v.phase,elapsedMs:v.elapsedMs,period:v.period,current:v.current??'',
    control:v.control,next:v.next??'',endMs:v.elapsedMs+v.remainingMs,
    pointEndMs:v.pointLeftMs?v.elapsedMs+v.pointLeftMs:0,
    graceEndMs:v.graceLeftMs===null?-1:v.elapsedMs+v.graceLeftMs};
}

export class RoomHardpoint {
  #room;
  #clock;
  #origin;
  #batch=false;
  #offline=new Set();
  #lastSync=-Infinity;
  #frameTime;
  #blast;
  offline(id){return this.#offline.has(id)||!this.#room.clients.some(c=>c.sessionId===id&&connected(this.#room,c))}
  // 同一爆炸只采一次伤害前站位，避免先处理自伤时改变防守判定。
  blast(run){
    return this.frame(()=>{
      const previous=this.#blast;
      this.#blast=this.#roster(this.#frameTime);
      try{return run()}finally{this.#blast=previous}
    });
  }
  kill(attacker,victim){
    const t=this.#frameTime??this.#elapsed();
    this.game.kill(attacker,victim,this.#blast??this.#roster(t),t);
  }
  board(final=false){return this.game.credit.board(this.#room.state.players,final)}
  sync(client){
    if(this.game.active)client.send('hot_credit',this.board());
  }
  constructor(room,map,clock=()=>performance.now()){
    this.#room=room;
    this.#clock=clock;
    this.game=new Hardpoint(map);
  }
  #elapsed(){return Math.max(this.game.at,Math.floor(this.#clock()-this.#origin))}
  #roster(t){
    const room=this.#room,rows=[],now=Date.now();
    const online=new Set(room.clients.filter(c=>connected(room,c)).map(c=>c.sessionId));
    const until=deadline=>t+Math.max(0,Math.ceil(deadline-now));
    room.state.players.forEach((p,id)=>{
      const m=room.playerMeta.get(id);
      if(!m||p.id!==id)return;
      rows.push({id,team:p.team,x:p.x,y:p.y,stance:p.stance,alive:p.alive,hp:p.hp,isBot:p.isBot,
        participant:!m.waitingRespawn&&!m.exited,spectator:!!m.spectator,invincible:!!m.invincible,
        connected:!this.#offline.has(id)&&online.has(id),
        invulnUntil:until(m.invulnUntil),rollUntil:until(m.rollUntil)});
    });
    return rows;
  }
  start(){
    if(this.#origin!==undefined)return;
    this.#origin=this.#clock();
    this.game.start(this.#roster(0));
    this.#publish();
  }
  #publish(result){
    const room=this.#room,s=room.state,g=this.game;
    if(s.hardpoint)Object.assign(s.hardpoint,publicPoint(g));
    s.blueScore=g.scores.blue;s.redScore=g.scores.red;
    s.matchTimeLeft=Math.max(0,g.end-g.at)/1000;
    if(g.active&&g.at-this.#lastSync>=HOT_CREDIT.syncMs){
      this.#lastSync=g.at;
      room.broadcast?.('hot_credit',this.board());
    }
    if(result&&s.matchState==='playing')room.endMatch(result.winner,result.reason);
  }
  stop(){
    this.game.stop();
    this.#publish();
  }
  refresh(){
    if(this.#batch||!this.game.active)return;
    const t=this.#elapsed();
    this.#publish(this.game.advance(t,this.#roster(t)));
  }
  connection(id,connected){
    if(connected)this.#offline.delete(id);
    else this.#offline.add(id);
    this.refresh();
  }
  // 同一物理帧或同次爆炸全部完成后只采样一次，避免按玩家遍历顺序判胜。
  frame(run){
    if(this.#batch||!this.game.active)return run();
    const g=this.game,t=this.#elapsed();
    if(t>g.at+1){
      const result=g.advance(t-1);
      if(result)return this.#publish(result);
    }
    this.#batch=true;this.#frameTime=t;
    try{return run()}
    finally{
      this.#batch=false;this.#frameTime=undefined;
      if(g.active)this.#publish(g.advance(t,this.#roster(t)));
    }
  }
}
