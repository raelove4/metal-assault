import {PROGRESSION_CONFIG as rules} from './progressionConfig.js';

// 每项为起始等级、军衔、临时标识。最高军衔后继续积累等级。
export const RANKS = [
 [1,'新兵','◇'],[5,'列兵','Ⅰ'],[10,'上等兵','Ⅱ'],
 [15,'下士','⌃'],[20,'中士','⌃⌃'],[25,'上士','⌃⌃⌃'],
 [30,'军士长','◆'],[35,'准尉','◆◆'],
 [40,'少尉','✦'],[45,'中尉','✦✦'],[50,'上尉','✦✦✦'],
 [55,'少校','✧'],[60,'中校','✧✧'],[65,'上校','✧✧✧'],
 [70,'准将','★'],[80,'少将','★★'],[90,'中将','★★★'],[100,'上将','★★★★']
].map(([level,name,icon])=>({level,name,icon}));
export const rankOf=level=>RANKS.findLast(r=>level>=r.level)||RANKS[0];
export function rankLabel(level){
 const r=rankOf(level);
 return r.icon+' '+r.name;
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
 100:[{type:'credits',amount:2000}]
};
export const rewardTypes={
 credits:'金币',avatar:'头像',vehicleSkin:'载具涂装',
 weapon:'武器',tracers:'曳光弹',visors:'护目镜',weaponSkin:'武器皮肤',nameplate:'名片',badge:'徽章'
};
export function rewardsBetween(from,to){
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
  ...rankAvatars
];


