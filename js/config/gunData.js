import {isMelee} from './melee.js';
import {prints,grade} from './collection.js';
import {signatureSkins,rarity} from './signatureSkins.js';
export function skinCatalog(id){
 if(isMelee(id))return {stock:GUN_SKINS.stock};
 return Object.hasOwn(catalogs,id)?catalogs[id]:GUN_SKINS;
}
// 每把枪独立累计。爆头和使用该枪取得击杀的胜场均为额外经验。
export const GUN_XP={kill:10,headshot:5,win:10,thresholds:[0,20,30,40,50,60,70,80,90,100,150,200]};
export const GUN_SKINS={
 stock:{name:'原厂',colors:['#283342','#56697b','#96acbb','#e7ab4c']},
 tide:{name:'潮汐',level:4,colors:['#123044','#177e91','#85e2dc','#ffb951']},
 frost:{name:'极夜',level:10,colors:['#252746','#625798','#c6d7ff','#7ee6ff']},
 ember:{name:'赤焰',challenge:{kills:30},colors:['#421f29','#b33229','#ff7c36','#ffe08a']},
 crown:{name:'黑金典藏',exclusive:true,challenge:{kills:30,wins:5},colors:['#211d25','#705128','#ffe393','#fda626']}
};
for(const [key,value] of Object.entries(GUN_SKINS))value.rarity=rarity[key];
const catalogs=Object.fromEntries(Object.entries(signatureSkins).map(([id,list])=>[id,{...GUN_SKINS,...list}]));
for(const [id,[name,cost,palette]] of Object.entries(prints)){
 catalogs[id].depot={name,cost,colors:palette.split(' ').map(c=>'#'+c),tag:'depot',rarity:grade(cost),style:'军需限定'};
}
export function gunProgress(p,id){
 const row=p?.weaponStats?.[id]||{};
 const kills=Math.max(0,row.kills||0,p?.weaponKills?.[id]||0);
 const headshots=Math.min(kills,Math.max(0,row.headshots||0)),wins=Math.max(0,row.wins||0);
 const {kill,headshot,win,thresholds}=GUN_XP;
 const xp=isMelee(id)?0:kills*kill+headshots*headshot+wins*win;
 const level=thresholds.filter(n=>xp>=n).length;
 return {level,xp,kills,headshots,wins,max:thresholds.length,next:thresholds[level]};
}
