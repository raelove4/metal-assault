import {WEAPONS_DB} from '../config/weapons.js';
import {rankLabel} from '../config/ranks.js';
import {rewardSummary} from '../ui/rankPanel.js';
import {hint} from '../core/preferences.js';
import {rankedTeam} from './combatInfo.js';
import {getProfile,getXpForNextLevel} from '../core/progression.js';
import {VIEW_W,VIEW_H} from '../state.js';

const gold='#ffcb6a',ink='#081420',white='#f3f7ff',muted='#a6bdce',line='#354957';
const blue='#65caff',red='#ff8580';
function slide(h){
  const age=h?Math.max(0,h.endAge-h.reportDelay):1;
  return 16*Math.max(0,1-age*2.8)**3;
}
export function reportVisible(h){
  return !(h?.ribbon?.age<.48&&(h.endAge===0||h.endAge<h.reportDelay));
}
const home={x:685,y:487,w:185,h:35};
export function reportHit(s,x,y){
  if(!reportVisible(s.highlights))return false;
  x-=(VIEW_W-900)/2;
  y-=(VIEW_H-532)/2+slide(s.highlights);
  return x>=home.x&&x<home.x+home.w&&y>=home.y&&y<home.y+home.h;
}
export function drawReport(c,s,mode,map){
  const p=s.player,h=s.highlights,r=s.matchSettlement,{winner,reason}=s.matchResult;
  const enter=1-slide(h)/16;
  const win=winner===p.team,draw=winner==='draw',accent=draw?gold:win?blue:red;
  const team=rankedTeam(s.fighters,p.team);
  const box=(x,y,w,d,color)=>{c.fillStyle=color;c.fillRect(x,y,w,d)};
  function text(t,x,y,size,color=white,align='left',width=500){
    c.fillStyle=color;c.font='bold '+size+'px "Segoe UI","Microsoft YaHei",sans-serif';
    c.textAlign=align;c.textBaseline='middle';c.fillText(String(t),x,y,width);
  }
  c.save();
  box(0,0,VIEW_W,VIEW_H,'#030914ce');
  c.translate((VIEW_W-900)/2,(VIEW_H-532)/2+slide(h));
  box(-1,-1,902,534,line);box(0,0,900,532,ink);
  const gradient=c.createLinearGradient(0,0,900,0);
  gradient.addColorStop(0,accent+'48');gradient.addColorStop(.6,'#132332');gradient.addColorStop(1,'#182b39');
  box(0,0,900,132,gradient);box(0,0,900*enter,3,accent);
  c.save();c.transform(1,0,-.42,1,0,0);
  for(let i=0;i<5;i++)box(486+i*19,4,10,128,'#ffffff09');
  c.restore();
  text('行动战报    /    '+mode.short+'    ·    '+map.name.split('/')[0],30,26,14,muted,'left',365);
  text(draw?'平 局':win?'胜 利':'失 败',28,79,48,accent);
  text(reason||'对局结束',172,83,16,white,'left',240);
  for(const [x,id,name,color] of [[636,'blue','蓝队',blue],[798,'red','红队',red]]){
    text(name+(id===p.team?' · 我方':''),x,34,15,color,'center');
    text(mode.id==='hardpoint'?s.teamScore[id]+' 分':s.teamScore[id],x,81,mode.id==='hardpoint'?38:50,white,'center');
    box(x-50,114,100,3,color);
  }
  text(':',717,76,35,muted,'center');
  text('个人表现',30,163,19);text(p.name,142,164,15,gold,'left',132);
  if(Number.isInteger(r?.humanKills))text('真人 '+r.humanKills+'   Bot '+r.botKills,287,164,13,muted,'left',125);
  const place=team.indexOf(p);
  if(place>=0)text('队内排名   '+(place+1)+' / '+team.length,541,164,14,muted,'right');
  const {kills,deaths,assists}=r?.summary?r:p;
  const kda=((kills+assists)/Math.max(1,deaths)).toFixed(2);
  for(const [i,[label,n]] of [['击杀',kills],['阵亡',deaths],['助攻',assists],['KDA',kda]].entries()){
    const x=30+i*130;
    box(x,189,122,85,'#152636');text(label,x+15,210,14,muted);
    text(n,x+14,247,31,i===0?gold:white);
  }
  const hot=r?.hot||p.hot;
  if(mode.id==='hardpoint'&&hot){
    const o=s.matchResult.objective||hot;
    const sec=ms=>Math.floor((ms??0)/1000)+' 秒';
    const data=[['控制',sec(hot.controlMs)],['争夺',sec(hot.contestMs)],['贡献',hot.points],
      ['夺取',hot.captures],['进攻击杀',hot.attackKills],['防守击杀',hot.defenseKills]];
    data.forEach(([title,n],i)=>{
      const x=30+i%3*174,y=305+Math.floor(i/3)*42;
      text(title,x,y,14,muted);text(n,x+145,y,18,i===2?gold:white,'right',72);box(x,y+19,146,1,line);
    });
    text('用时 '+sec(o.elapsedMs)+'   ·   加时 '+sec(o.overtimeMs)+'   ·   加时参与 '+sec(hot.otMs)+'   ·   加时目标击杀 '+hot.otKills,30,396,15,white,'left',505);
    text([hot.best?'最佳目标表现':'',hot.clutch?'加时关键表现':''].filter(Boolean).join('   /   ')||'目标贡献 '+hot.objective,30,435,16,gold);

  }else{
  for(const [i,[label,n]] of [['爆头',r?.headshots??h?.heads],['近战',r?.meleeKills??h?.knives],['爆破',r?.blastKills??h?.blasts],['复仇',h?.revenge],['最高连杀',h?.multi],['单命最高击杀',h?.streak]].entries()){
    const x=30+(i%3)*174,y=305+Math.floor(i/3)*42;
    text(label,x,y,14,muted);text(n||0,x+145,y,19,white,'right');box(x,y+19,146,1,line);
  }
  text('主要击杀来源',30,396,14,muted);
  text(h?.leader?h.leader.name+'   /   '+h.leader.count+' 杀':'暂无击杀',155,396,17,gold,'left',380);
  text('队内击杀最多',30,435,14,muted);
  text(team[0]?.kills?team[0].name+'   /   '+team[0].kills+' 杀':'—',155,435,16,white,'left',370);
  }
  box(570,151,300,307,'#122330');box(570,151,3,25,gold);
  text('作战奖励',591,165,18);
  if(r?.hot)text('含目标经验 +'+r.hot.xp+' XP',850,165,13,muted,'right');
  if(r?.unranked){
    text(r.practice?'本机练习':'访客连接',591,249,21,gold);
    text(r.practice?'本局不计战绩和奖励':'本局未连接正式账号，不计入云端',591,295,15,muted);
  }else if(r?.pending){
    text(r.delayed?'结算待确认':'服务器结算中…',591,249,21,gold);
    text(r.delayed?'请稍后重新登录核对战报':'可返回大厅，结算由服务器完成',591,295,15,muted);
  }else if(!r||r.isCustomRoom){
    text(r?'自定义房间':'暂无结算数据',591,249,23,gold);
    if(r){
      text('本局不发放经验和金币',591,295,15);
      text('仅保留详情，不计正式统计与任务',591,327,14,muted);
    }
  }else{
    const profile=getProfile(),next=getXpForNextLevel(profile.level);
    text('+'+r.xpGained+' XP',591,217,24,blue,'left',135);
    text('+'+r.creditsGained+' 金币',850,217,19,gold,'right',118);
    if(r.levelsGained)text('晋升奖励　'+rewardSummary(r.levelRewards),591,244,13,gold,'left',258);
    text(rankLabel(r.newLevel),591,268,15,r.levelsGained?gold:white,'left',160);
    text(next?profile.xp+' / '+next:'已满阶',850,268,14,muted,'right');
    box(591,289,258,6,line);box(591,289,258*enter*(next?Math.min(1,profile.xp/next):1),6,blue);
    text(s.matchResult.forfeit?(r.xpGained?'仅计个人表现 · 不推进任务':'对手退出 · 本局不发奖或推进任务'):r.previousDay?'跨日对局 · 按开局日结算任务':
      r.missionsCompletedNow?'完成 '+r.missionsCompletedNow+' 项每日任务 · 返回大厅领取':'每日任务进度已记录',591,329,14,'#81e6bf','left',258);
    if(['arms_race','hardpoint'].includes(mode.id)&&r.uncreditedGuns?.length){
      const names=r.uncreditedGuns.map(id=>WEAPONS_DB[id]?.short||id);
      text('仅记战绩 · '+names.join(' / '),591,351,12,muted,'left',258);
    }
    const items=[...(r.gunRewards||[]),...r.newlyUnlockedAtts];
    text(items.length?'枪械成长与奖励   × '+items.length:'本局无新增枪械奖励',591,374,14,items.length?gold:muted);
    items.slice(0,2).forEach((name,i)=>text(name+(i===1&&items.length>2?' 等':''),591,404+i*24,14,white,'left',258));
  }
  box(0,476,900,1,line);
  text('按住 '+hint('Tab')+'   查看全场战绩',30,504,14,muted);
  if(!s.isOnline||['arms_race','hardpoint'].includes(mode.id))
    text(s.isOnline?'ENTER   再次部署':'ENTER   再来一局',658,504,14,white,'right');
  box(home.x,home.y,home.w,home.h,gold);
  text('ESC   返回大厅',778,505,15,ink,'center');
  c.restore();
}
