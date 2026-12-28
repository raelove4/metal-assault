import {ACHIEVEMENTS} from '../config/achievements.js';
import {achievementBook,currentTitle} from '../shared/achievements.js';

const filters=['全部','生涯','战斗','载具','稀有','已解锁'];
const marks={
 生涯:'M12 5l2 5 5 .5-4 3.5 1 5-4-2.5L8 19l1-5-4-3.5 5-.5Z',
 战斗:'M12 3v5m0 8v5M3 12h5m8 0h5M12 5a7 7 0 1 1 0 14 7 7 0 1 1 0-14Z',
 载具:'M5 10h14l2 4-2 3H5l-2-3Zm3 0 2-4h5l2 4m-1-2h6M7 14h10'
};
export function titleBadge(p){
 const a=currentTitle(p);
 return a?'<span class="honor-tag '+(a.rare?'rare':'')+'">'+(a.rare?'◆ ':'')+a.title+'</span>':'';
}
export function catalog(p,filter='全部'){
 const b=achievementBook(p);
 const owns=a=>b.unlocked[a.id]===true;
 const owned=ACHIEVEMENTS.filter(owns);
 const cards=ACHIEVEMENTS.filter(a=>filter==='全部'||a.group===filter||
   (filter==='稀有'&&a.rare)||(filter==='已解锁'&&owns(a)));
 const tabs=filters.map(k=>'<button data-honor-filter="'+k+'" aria-pressed="'+(k===filter)+'">'+k+'</button>').join('');
 const list=cards.map(a=>{
  const equipped=owns(a)&&b.title===a.id;
  const progress=owns(a)?a.target:Math.min(a.target,b.stats[a.stat]||0);
  const action=owns(a)?'<button aria-label="'+(equipped?'卸下':'佩戴')+a.title+'" aria-pressed="'+equipped+'" data-honor="'+(equipped?'':a.id)+'">'+(equipped?'卸下':'佩戴')+'</button>':'<small>未解锁</small>';
  return '<article class="honor-card '+(a.rare?'rare ':'')+(owns(a)?'owned ':'')+(equipped?'equipped':'')+'">'+
   '<header><svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+marks[a.group]+'"/></svg><strong>'+a.name+'</strong><small>'+(a.rare?'稀有 · ':'')+a.group+'</small></header>'+
   '<p>'+a.desc+'</p><div class="honor-meter"><progress value="'+progress+'" max="'+a.target+'"></progress>'+progress+' / '+a.target+'</div>'+
   '<footer><span class="honor-tag '+(a.rare?'rare':'')+'">'+(a.rare?'◆ ':'')+a.title+'</span>'+action+'</footer></article>';
 }).join('');
 return '<h3>成就图鉴<small>已解锁 '+owned.length+' / '+ACHIEVEMENTS.length+'　稀有 '+owned.filter(a=>a.rare).length+' / '+ACHIEVEMENTS.filter(a=>a.rare).length+'</small></h3>'+
 '<small>匹配与人机对战累计，标明「在线匹配」的除外。称号永久解锁，可佩戴一个。</small>'+
 '<div class="honor-filters">'+tabs+'</div><div class="honor-grid">'+(list||'<small>暂无已解锁成就。完成一场对战即可获得首个称号。</small>')+'</div>';
}
