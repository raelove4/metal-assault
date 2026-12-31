import {HOT_BOTS as cfg} from '../../js/config/botConfig.js';
import {HARDPOINT} from '../../js/config/hardpoint.js';
import {network,station,steer} from './hotNavigation.js';

// 仅使用房间公开快照与本队名册。敌方占领与争夺只从公共控制状态得知。
export class HotBots {
  constructor(map){
    this.nav=network(map);
    this.tasks=new Map();
    this.teams={blue:{traffic:new Map()},red:{traffic:new Map()}};
  }
  update(view,allies){
    if(!view?.current){
      this.tasks.clear();
      for(const ctx of Object.values(this.teams))ctx.sign=null;
      return;
    }
    for(const team of ['blue','red']){
      const ctx=this.teams[team],own=allies.filter(a=>a.team===team);
      ctx.traffic.clear();
      const sign=[view.current,view.next,view.control,view.phase,view.scores.blue,view.scores.red,
        ...own.map(a=>a.id+':'+Number(a.isBot)+Number(a.inside))].join('|');
      if(sign===ctx.sign&&view.elapsedMs<ctx.until)continue;
      ctx.sign=sign;ctx.until=view.elapsedMs+cfg.thinkSec*1000;
      const previous=new Map();
      for(const [id,task] of this.tasks)if(task.team===team){
        previous.set(id,task);this.tasks.delete(id);
      }
      this.plan(view,team,own,previous);
    }
  }
  plan(v,team,side,previous){
    if(!side.some(a=>a.isBot))return;
    const zone=this.nav.zones.get(v.current);
    if(!zone)return;
    const ot=v.phase==='overtime',next=!ot&&this.nav.zones.get(v.next);
    const enemy=team==='blue'?'red':'blue',own=v.scores[team],other=v.scores[enemy];
    const lead=own-other,held=v.control===team;
    const center=station(this.nav,zone,0),bots=side.filter(a=>a.isBot);
    const humans=side.filter(a=>!a.isBot&&a.inside).length;
    const on=side.filter(a=>a.inside);
    const urgency=ot||v.control==='contested'||v.control===enemy;
    const target=HARDPOINT.targetScore;
    const remaining=Math.min(v.pointLeftMs,v.remainingMs)/HARDPOINT.pointIntervalMs;
    const decisive=Math.max(own,other)+Math.ceil(remaining)>=target;
    const preserve=on.length===1&&on[0].isBot;
    // 预告时优先抽调外围队员，不放弃关键回合、唯一争夺者或空点。
    // 僵持至预告末段且己方至少三名有效争夺者时，允许一人先行。
    const spare=v.control==='contested'&&on.length>=3&&v.pointLeftMs<=cfg.lastPushSec*1000;
    let moving=0;
    if(next&&!decisive&&v.pointLeftMs<=cfg.previewLeadSec*1000&&on.length&&
        (!urgency||lead>cfg.closeScore||spare)){
      moving=held&&(lead>=cfg.criticalGap||lead<=-cfg.criticalGap||v.pointLeftMs<cfg.lastPushSec*1000)?2:1;
      moving=Math.max(0,Math.min(moving,cfg.maxAdvance,bots.length-Math.max(0,2-humans)));
    }
    const cost=a=>{
      const last=previous.get(a.id);
      if(preserve&&a.inside)return -10000;
      // 同一点保持槽位顺序。人员变化和轮换时才重新分配，避免队友来回对调。
      if(last?.current===zone.id)return last.slot*10;
      return (a.inside?-3000:0)+Math.abs(a.x-center.x)+Math.abs(a.y-center.y)*2;
    };
    bots.sort((a,b)=>cost(a)-cost(b)||a.id.localeCompare(b.id));
    const guards=Math.max(humans?0:1,cfg.maxGuards-humans);
    const occupied=side.filter(a=>!a.isBot&&a.inside).map(a=>a.x);
    // 站位从中心向两侧展开，先守敌方来向。红蓝双方使用镜像顺序。
    const slot=i=>team==='red'||!i?i:i%2?i+1:i-1;
    const places=Array.from({length:Math.max(bots.length,HARDPOINT.teamSize)},(_,i)=>station(this.nav,zone,slot(i)));
    const freePlace=()=>{
      // 优先保持中心、侧翼顺序，真人已站的位置留给真人。
      const free=places.find(g=>occupied.every(x=>Math.abs(x-g.x)>=cfg.spacing*.65));
      const pick=free??places[0];
      occupied.push(pick.x);
      places.splice(places.indexOf(pick),1);
      return pick;
    };
    const primary=held&&!(ot&&lead<=0)?guards:Math.max(1,bots.length-moving-(bots.length>=4&&!ot?1:0));
    let flank=0,early=0;
    bots.forEach((b,i)=>{
      const pin=preserve&&b.inside;
      let role,goal;
      if(!pin&&i>=bots.length-moving){
        role='advance';goal=station(this.nav,next,slot(early++));
      }else if(!pin&&i>=primary){
        role='screen';
        const index=flank++;
        goal=station(this.nav,zone,team==='blue'?(index^1):index,true);
      }else{
        role=ot?(lead>0?'clear':lead<0?'contest':'capture'):
          held?'guard':humans||i?'support':'attack';
        goal=freePlace();
      }
      this.tasks.set(b.id,{team,current:zone.id,slot:i,role,goal,pin});
    });
  }
  move(bot,dt,solids){
    const task=this.tasks.get(bot.id);
    if(!task)return;
    return steer(bot,task,this.nav,solids,dt,this.teams[bot.team].traffic);
  }
}
