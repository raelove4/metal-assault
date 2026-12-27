// 坐标使用左上角，平台顶部同时作为落脚面。镜像时保留梯子和掩体的相对位置。
const obstacles={
 sandbag:[94,54,185],barrier:[80,69,240],crate:[61,62,78],fuel:[38,56,36],block:[70,180,420]
};
export function battlefield(scene,width){
 const hills=[],walls=[],decks=[],stations=[],caches=[];
 const pair=(x,fn)=>{fn(x,1);fn(width-x,-1)};
 const cover=(kind,cx,floor=728)=>{
  const [w,h,hp]=obstacles[kind];
  walls.push({kind,x:cx-w/2,y:floor-h,w,h,hp,maxHp:hp});
 };
 const platform=(kind,cx,y,w,ladder,h=17)=>decks.push({kind,x:cx-w/2,y,w,h,ladder});
 const slope=(x,w,h,flat=0)=>pair(x+w/2,cx=>hills.push([cx-w/2,w,h,flat]));
 if(scene!=='armor')pair(100,x=>stations.push(x));
 if(scene==='air'){
  cover('block',width/2);
  slope(1720,280,60);
  pair(480,(x,f)=>{
   platform('gantry',x,494,222,x-72*f);
   platform('tower',x,299,180,x+47*f);
  });
  pair(1320,(x,f)=>{
   stations.push(x);
   platform('wing',x,472,628,x-164*f);
   platform('tail',x-215*f,347,162,x-254*f);
   caches.push({x:x+65*f,y:472});
   cover('sandbag',x+206*f,472);
   cover('crate',x+113*f);
   cover('fuel',x+190*f);
  });
  pair(2110,(x,f)=>{
   platform('gantry',x,418,312,x-54*f);
   cover('barrier',x+75*f);
  });
  return {brief:'塔台观察 · 机翼补给 · 越坡突破',decks,stations,caches,walls,hills};
 }
 if(scene==='bridge'){
  cover('barrier',width/2);
  pair(610,(x,f)=>platform('truss',x,468,236,x-62*f));
  pair(1460,(x,f)=>{
   stations.push(x-185*f);
   platform('truss',x,458,720,x-230*f);
   platform('crane',x,270,202,x-45*f);
   platform('container',x+454*f,365,226,x+484*f,85);
   caches.push({x:x+140*f,y:458});
   cover('sandbag',x+275*f,458);
   cover('crate',x+58*f);cover('fuel',x+137*f);
  });
  pair(2320,(x,f)=>{
   platform('truss',x,486,344,x+84*f);
   cover('sandbag',x-34*f);
  });
  return {brief:'钢梁横穿 · 吊箱伏击 · 桥面突进',decks,stations,caches,walls,hills};
 }
 // 纯载具图，炮台有平顶，山脊间留出直升机低空突入的谷地。
 slope(488,362,52,140);slope(1130,420,78,54);slope(1780,344,66,32);
 cover('barrier',width/2);
 pair(1580,(x,f)=>{
  cover('crate',x+18*f);cover('fuel',x+98*f);
  cover('sandbag',x-493*f);
 });
 return {brief:'高台曲射 · 山脊掩护 · 低空侧袭',decks,stations,caches,walls,hills};
}
