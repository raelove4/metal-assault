// 统一配置，前后端同步发布。推荐不改变在售资格。规则按完整 SKU 覆盖。
import {uniforms,prints,finishes,separates,optics} from './collection.js';
export const shopConfig={
 daily:[...Object.entries(separates).map(([key,[slot]])=>'part:'+slot+':'+key),
  ...optics.visors.map(([key])=>'visors:'+key)],
 weekly:[...Object.keys(prints).map(id=>'weaponSkin:'+id+':depot'),...Object.keys(finishes).map(id=>'vehicleSkin:'+id)],
 theme:Object.keys(uniforms).map(id=>'outfit:'+id),
 savings:{daily:10,weekly:20,theme:10},
 // 各组独立计数，period 可选 daily、weekly、forever。
 limits:{},
 // enabled、start/end (UTC 毫秒)、rotation、discount (减免百分比)、limit (组名)。
 // rotation:'daily' 或 'weekly' 指仅对应推荐期在售。未配置则常驻。
 // 常驻品可另配 promo:{start,end,discount}，结束即恢复原价。
 rules:{}
};

// 金币基础价。无独立价格的部件默认等权，可按完整物品 ID 覆盖。
export const memberValues={'part:eyewear:smoke':200};
export const defaultPartValue=300;
export const bundles={
 patrol:{name:'巡逻双枪',cost:1280,members:['weaponSkin:m4a1:depot','weaponSkin:mp5:depot']},
 convoy:{name:'装甲纵队',cost:2240,members:['vehicleSkin:badland','vehicleSkin:scarlet']},
 frontier:{name:'边境先遣',cost:2400,members:['part:hat:scoutcap','weaponSkin:m4a1:depot','vehicleSkin:badland','avatar:compass']}
};
// 暂不提供独立展示系统。将来填入 {name,cost} 即可登记交易物品。
export const reservedGoods={nameplate:{},badge:{}};
