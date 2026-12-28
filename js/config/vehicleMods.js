import {vehicles as V,arms} from './vehicles.js';
import {handling} from './vehicleHandling.js';

// 固定五个挂点，线上仅传每个挂点的目录编号。皮肤另行授权。
export const stock='00000';
const weapons={
 shell:['重型穿甲炮','快装短炮'],mg:['重弹同轴机枪','速射同轴机枪'],
 auto:['重型航炮','高速转管炮'],rocket:['重型火箭巢','轻型火箭巢'],
 flak:['高威力高射炮','双联速射炮'],heavy:['大口径机枪','轻量速射机枪'],
 howitzer:['重型榴弹炮','快装榴弹炮']
};
export function slots(type){
 const d=V[type];
 return [type==='medic'?'医疗站':d.door?'舱门机枪':'主武器',d.guns[1]?'副武器':null,'装甲',d.speed?'动力':null,d.defense?'防御':null];
}
export function options(type,i){
 const d=V[type],id=d.guns[i];
 if(i===0&&type==='medic')return [['标准医疗舱','均衡治疗与补给'],['急救舱','治疗加快，范围缩小'],['补给舱','扩大范围，补给更快，治疗减慢']];
 if(i<2&&id){
  const [heavy,rapid]=weapons[id];
  return [[arms[id].name,'标准火力'],[heavy,'单发伤害提高，射击间隔延长'],[rapid,'射击间隔缩短，单发伤害降低']];
 }
 if(i===2)return [['原厂护板','标准防护'],['复合护板',d.speed?'减伤提高，极速降低':'减伤提高，转炮变慢'],['轻质护板',d.speed?'极速提高，减伤降低':'转炮加快，减伤降低']];
 if(i===3&&d.speed)return [['原厂动力','标准传动'],['高速传动','极速提高，加速减慢'],['高扭传动','加速更快，极速降低']];
 if(i===4&&d.defense){
  const name=d.air?'热诱弹':'烟幕弹';
  return [[name,'标准干扰'],['长效'+name,'持续更久，冷却延长'],['快装'+name,'冷却缩短，持续更短']];
 }
 return [];
}
export function normalize(type,raw){
 if(typeof raw!=='string'||!/^[012]{5}$/.test(raw))return stock;
 return slots(type).map((slot,i)=>slot?raw[i]:'0').join('');
}
export const loadouts=raw=>Object.fromEntries(Object.keys(V).map(t=>[t,normalize(t,raw?.[t])]));
export const replace=(code,i,n)=>code.slice(0,i)+n+code.slice(i+1);
// 下标依次对应标准、长效、快装。基础冷却秒数在 vehicles.js 各车型 defense 中设置。
export const countermeasures={
 smoke:{deflectRadius:550,duration:[2.2,3,1.55],cooldownMult:[1,1.25,.8]},
 flare:{deflectRadius:550,duration:[2.2,3,1.55],cooldownMult:[1,1.25,.8]}
};
const memo=new Map();
export function spec({type,fit=stock}){
 const key=type+':'+fit;
 if(memo.has(key))return memo.get(key);
 const code=normalize(type,fit),d=V[type],h=handling[type];
 const [, ,plate,drive,guard]=Array.from(code,Number);
 const device=d.air?countermeasures.flare:countermeasures.smoke;
 const tuned={...d,armor:d.armor+[0,.04,-.055][plate],
  speed:d.speed*[1,.91,1.09][plate]*[1,1.11,.92][drive],
  accel:(h.accel||0)*[1,.79,1.26][drive],slew:(h.slew||0)*(type==='gun'?[1,.8,1.23][plate]:1),
  deflectRadius:device.deflectRadius,
  defense:(d.defense||0)*device.cooldownMult[guard],duration:device.duration[guard],
  weapons:d.guns.map((id,i)=>{
   const n=+code[i],g=arms[id];
   return Object.freeze({...g,name:options(type,i)[n][0],dmg:g.dmg*[1,1.18,.81][n],cd:g.cd*[1,1.24,.82][n]});
  })};
 if(type==='medic'){
  tuned.heal=[10,14,7][code[0]];tuned.aura=[175,135,208][code[0]];tuned.resupply=[5,5,3.8][code[0]];
 }
 Object.freeze(tuned.weapons);Object.freeze(tuned);
 if(code===fit)memo.set(key,tuned);
 return tuned;
}
export function measures(v){
 const d=spec(v),rows=[];
 d.weapons.forEach((g,i)=>{
  rows.push([(i?'副':'主')+'武器伤害',g.dmg,'',1],[(i?'副':'主')+'射击间隔',g.cd,' s',-1]);
 });
 if(d.aura)rows.push(['每秒治疗',d.heal,' HP',1],['支援半径',d.aura,' px',1],['补给间隔',d.resupply,' s',-1]);
 rows.push(['基础减伤',d.armor*100,'%',1]);
 if(d.speed)rows.push(['水平极速',d.speed,' px/s',1],['加速度',d.accel,' px/s²',1]);
 else rows.push(['炮管转速',d.slew,'°/s',1]);
 if(d.defense)rows.push(['干扰时间',d.duration,' s',1],['干扰冷却',d.defense,' s',-1]);
 return rows;
}
