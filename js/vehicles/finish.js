// 固定材质与队色不进入皮肤调色板。所有板件在生成模板时一次性处理。
export const finish={
 ink:'#101923',metal:'#52616d',edge:'#a7b7b9',rubber:'#222c36',
 lens:'#91e6ef',gold:'#ffc15b',blue:'#279aff',red:'#fa5041'
};
export function weather(parts,[base,shade,light,deep],skin){
 // 在装甲板内部沿水平截线加擦痕，避免磨损越过边界或随镜头抖动。
 for(const [name,layers] of Object.entries(parts)){
  let seed=701+name.length;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  parts[name]=layers.flatMap(layer=>{
   const {points:p,color}=layer;
   if(color!==base&&color!==shade)return layer;
   const ys=p.filter((_,i)=>i%2),top=Math.min(...ys),height=Math.max(...ys)-top;
   if(height<6)return layer;
   const out=[layer];
   const patterned=['badland','scarlet','circuit'].includes(skin);
   for(const frac of patterned?[.22,.4,.56,.73]:[.17,.72,.84]){
    const y=top+height*frac,xs=[];
    for(let i=0;i<p.length;i+=2){
     const j=(i+2)%p.length;
     if((p[i+1]>y)!==(p[j+1]>y))xs.push(p[i]+(p[j]-p[i])*(y-p[i+1])/(p[j+1]-p[i+1]));
    }
    xs.sort((a,b)=>a-b);
    for(let i=1;i<xs.length;i+=2){
     const span=xs[i]-xs[i-1];if(span<13)continue;
     if(patterned&&span>17){
      const start=xs[i-1]+span*.15,end=xs[i]-span*.15,h=Math.min(2,height*.09);
      if(skin==='badland'){
       const mid=start+(end-start)*random()*.5;
       out.push({color:frac<.5?shade:deep,points:[mid,y,mid+span*.27,y,mid+span*.27,y+h,mid,y+h]});
      }else if(skin==='scarlet'){
       const x=start+(end-start)*frac;
       out.push({color:light,points:[x,y-h,x+span*.2,y-h,x+span*.24,y+h,x+span*.04,y+h]});
      }else if(frac===.4||frac===.73){
       out.push({color:light,points:[start,y,end,y,end,y+.7,start,y+.7]});
       out.push({color:light,points:[end-2,y-1,end+1,y-1,end+1,y+2,end-2,y+2]});
      }
      continue;
     }
     const w=Math.min(11,span*(.12+.18*random())),x=xs[i-1]+2+(span-w-4)*random();
     out.push({color:frac===.72?deep:light,points:[x,y,x+w,y-.6,x+w*.65,y+.15,x+1,y+.65]});
    }
   }
   return out;
  });
 }
 return parts;
}
