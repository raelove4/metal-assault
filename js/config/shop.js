// 统一配置，前后端同步发布。推荐不改变在售资格。规则按完整 SKU 覆盖。
import {uniforms,prints,finishes,separates,optics} from './collection.js';
export const shopConfig={
 daily:[...Object.entries(separates).map(([key,[slot]])=>'part:'+slot+':'+key),
  ...Object.entries(optics).flatMap(([type,rows])=>rows.map(([key])=>type+':'+key))],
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
