import {vehicles} from './vehicles.js';

// 只传目录 ID。底色、阴影、高光、深色块与阵营标记分离。
// 新增限定涂装时设置 types 和 free:false，授权列表仅由服务端提供。
export const vehicleSkins={
 laureate:{name:'金翼教官',free:false,paint:['#bd873e','#684225','#ffe79a','#222f40']},
 stock:{name:'原厂',free:true},
 tundra:{name:'雪原',free:true,paint:['#d2dce0','#879eac','#fbffff','#40546a']},
 midnight:{name:'夜幕',free:true,paint:['#42506a','#283147','#a4b5cf','#161f32']}
};
// 远端显示只检查目录与车型，不能拿本机库存过滤他人的合法装扮。
export function trainingSkins(records){
 return [0,1,2,3,4].every(i=>records?.[i]===true)?['laureate']:[];
}
export function displayId(type,id){
 if(!Object.hasOwn(vehicles,type)||typeof id!=='string'||!Object.hasOwn(vehicleSkins,id))return 'stock';
 const def=vehicleSkins[id];
 return !def.types||def.types.includes(type)?id:'stock';
}
export function skinId(type,id,owned=[]){
 const key=displayId(type,id);
 return vehicleSkins[key].free||owned.includes(key)?key:'stock';
}
export function skinLoadout(raw,owned=[]){
 return Object.fromEntries(Object.keys(vehicles).map(t=>[t,skinId(t,raw?.[t],owned)]));
}
export function palette(type,id){
 return vehicleSkins[displayId(type,id)].paint;
}
