// 只给实际改动的零件生成变体，Canvas 与 WebGL 共享相同板件和挂点。
const slotParts={
 tube:[0],chin:[0],turret:[1,4],hull:[2,3],shield:[2],
 engine:[3],fuselage:[1,2,4],van:[0,2,3]
};
export function variant(name,fit){
 return (slotParts[name]||[]).map(i=>fit?.[i]||'0').join('');
}
const cache=new WeakMap();
export function fitted(layers,type,name,fit){
 const key=variant(name,fit);
 if(!/[12]/.test(key))return layers;
 if(!cache.has(layers))cache.set(layers,new Map());
 const variants=cache.get(layers);
 if(variants.has(key))return variants.get(key);
 const out=layers.slice(),ink='#101820',steel='#536572',edge='#adbfbe';
 function box(color,x,y,w,h){out.push({color,points:[x,y,x+w,y,x+w,y+h,x,y+h]})}
 function unit(x,y,w,h,n){
  box(ink,x,y,w,h);box(steel,x+1,y+1,w-2,h-2);box(edge,x+1,y+1,w-2,1);
  box(n===1?'#f5b956':'#82d6d2',x+2,y+2,2,h-3);
  for(let j=6;j<w-2;j+=3)box(ink,x+j,y+3,1.5,h-5);
 }
 for(const i of slotParts[name]){
  const n=+fit[i];if(!n)continue;
  if(i===0){
   if(type==='medic'){
    unit(-29,-35,n===1?17:27,11,n);box('#fff5db',-23,-30,7,2);box('#fff5db',-20.5,-32.5,2,7);
   }else{
    const x=({tank:96,apc:62,jeep:44,gun:89,apache:35,hawk:44})[type];
    if(n===1)unit(x-18,-6,19,12,n);
    else{box(ink,x-23,-4,23,9);box(edge,x-22,-3,21,1.5);box(steel,x-21,1,20,2);unit(x-19,-5,8,10,n)}
   }
  }else if(i===1){
   if(type==='tank'){
    box(ink,-3,-20,n===1?30:25,4);box(edge,0,-19,23,1);unit(-12,-23,16,10,n);
   }else for(let j=0;j<n+1;j++)unit(-9+j*10,6,10,n===1?13:10,n);
  }else if(i===2){
   const x=type==='gun'?-18:type==='medic'?5:-26,y=type==='gun'?-9:type==='medic'?0:1;
   for(let j=0;j<3;j++)unit(x+j*11,y,11,n===1?10:6,n);
  }else if(i===3){
   const air=name==='engine',x=type==='medic'?35:air?-34:-44,y=air?-31:-7;
   unit(x,y,16,10,n);
   if(n===1)box(ink,x+3,y-4,9,4);
   else box(edge,x+2,y+6,12,2);
  }else{
   const x=type==='tank'?-24:-47;
   for(let j=0;j<(n===1?3:2);j++)unit(x+j*7,-13,7,10,n);
  }
 }
 variants.set(key,out);return out;
}
