import {PROGRESSION_CONFIG as rules} from './progressionConfig.js';

// level 仅为从 1 开始的军衔阶段索引。按大军衔顺序展开。
export const RANK_NAMES = [['新兵', '◇'],
 ['列兵', 'Ⅰ'],
 ['上等兵', 'Ⅱ'],
 ['下士', '⌃'],
 ['中士', '⌃⌃'],
 ['上士', '⌃⌃⌃'],
 ['军士长', '◆'],
 ['准尉', '◆◆'],
 ['少尉', '✦'],
 ['中尉', '✦✦'],
 ['上尉', '✦✦✦'],
 ['少校', '✧'],
 ['中校', '✧✧'],
 ['上校', '✧✧✧'],
 ['准将', '★'],
 ['少将', '★★'],
 ['中将', '★★★'],
 ['上将', '★★★★']];
export const RANK_STEPS=['Ⅰ','Ⅱ','Ⅲ','Ⅳ','Ⅴ'];
export const RANKS=RANK_NAMES.flatMap(([title,icon],i)=>RANK_STEPS.map((step,j)=>({
 level:i*RANK_STEPS.length+j+1,name:title+step,icon
})));
export const MAX_RANK=RANKS.length;
export const rankIndex=n=>Number.isSafeInteger(n)?Math.max(1,Math.min(MAX_RANK,n)):1;
export const rankOf=n=>RANKS[rankIndex(n)-1];
export const rankLabel=n=>rankOf(n).name;
// 当前阶段升下一阶的需求。末阶返回 0，禁止继续发晋升奖励。
export const RANK_XP={};
export function rankNeed(n){
 if(n===MAX_RANK)return 0;
 const {firstLevelXp,xpStep}=rules.leveling;
 const need=RANK_XP[n]??(firstLevelXp+(n-1)*xpStep);
 if(rankIndex(n)!==n||!Number.isSafeInteger(need)||need<=0)throw new RangeError('军衔经验阈值必须是正整数');
 return need;
}
export function normalizeRank(p){
 if(!p)return p;
 const level=rankIndex(p.level);
 const xp=level===MAX_RANK||!Number.isSafeInteger(p.xp)?0:Math.max(0,Math.min(p.xp,rankNeed(level)-1));
 return p.level===level&&p.xp===xp?p:{...p,level,xp};
}

export const rankAvatars=[
 {id:'falcon',name:'猎隼',color:'#f6bd60',path:'M6 12l10 5 10-5-10 13zM12 10h8'},
 {id:'polar',name:'极星',color:'#68e3de',path:'M16 8l3 7 7 2-7 3-3 7-3-7-7-3 7-2z'},
 {id:'bolt',name:'雷霆',color:'#ce9fff',path:'M18 8L9 19h7l-2 8 9-12h-7z'}
];
// 每级基础金币在 progressionConfig.js 的 leveling.creditsPerLevel。
// 此表只配置额外奖励。外观按已达等级派生，重复登录不重复入账。
export const LEVEL_REWARDS={
 3:[{type:'avatar',id:'falcon'}],
 5:[{type:'vehicleSkin',id:'dune'}],
 10:[{type:'credits',amount:250},{type:'avatar',id:'polar'}],
 15:[{type:'vehicleSkin',id:'reef'}],
 20:[{type:'avatar',id:'bolt'}],
 25:[{type:'credits',amount:500}],
 50:[{type:'credits',amount:1000}],
 75:[{type:'credits',amount:1500}],
 90:[{type:'credits',amount:2000}]
};
export const rewardTypes={
 credits:'金币',part:'角色部件',avatar:'头像',vehicleSkin:'载具涂装',
 tracers:'曳光弹',visors:'护目镜',weaponSkin:'武器皮肤',nameplate:'名片',badge:'徽章'
};
export function rewardsBetween(from,to){
 from=rankIndex(from);to=rankIndex(to);
 const result={credits:Math.max(0,to-from)*rules.leveling.creditsPerLevel};
 for(const key of Object.keys(rewardTypes))if(key!=='credits')result[key]=[];
 for(const [level,items] of Object.entries(LEVEL_REWARDS)){
  if(+level<=from||+level>to)continue;
  for(const {type,id,amount} of items){
   if(type==='credits')result.credits+=amount;
   else if(!result[type].includes(id))result[type].push(id);
  }
 }
 return result;
}
export function rankInventory(level=1){
 const {credits,...inventory}=rewardsBetween(1,Number.isSafeInteger(level)?level:1);
 return inventory;
}
export function unlockLevel(type,id){
 return Number(Object.keys(LEVEL_REWARDS).find(l=>LEVEL_REWARDS[l].some(x=>x.type===type&&x.id===id)))||0;
}
export const AVATARS_DB = [
  { id: 'vanguard', name: '先锋', tag: '蓝方突击', color: '#38bdf8' },
  { id: 'reaper',   name: '收割', tag: '狙击代号', color: '#f87171' },
  { id: 'ghost',    name: '幽灵', tag: '潜行侦察', color: '#a78bfa' },
  { id: 'ironclad', name: '铁壁', tag: '重装防线', color: '#fbbf24' },
  { id: 'medic',    name: '医护', tag: '战地支援', color: '#4ade80' },
  { id: 'viper',    name: '蝰蛇', tag: '爆破专家', color: '#fb923c' },
  ...rankAvatars,
  {id:'compass',name:'北境罗盘',tag:'军需商店',color:'#47d3c1',cost:600,path:'M16 4l3 9 9 3-9 3-3 9-3-9-9-3 9-3z'}
];


