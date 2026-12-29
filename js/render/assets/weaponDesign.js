// 枪身可印刷区域，使用武器局部坐标，不改变实际挂点。图案合并进原网格。
const panels={
 m4a1:[[183,12,344,106],[521,12,304,91]],akm:[[178,15,334,103],[502,12,274,73]],
 vector:[[280,32,550,100]],mp5:[[178,12,334,104],[438,16,150,82]],
 svd:[[197,19,369,95],[578,11,330,66]],awp:[[183,12,338,102],[505,2,284,68]],
 m870:[[183,12,346,104],[533,-30,242,60]],lmg:[[183,19,344,117],[516,5,298,111],[309,-153,173,147]],
 deagle:[[240,28,414,84]],g18:[[192,28,326,84]],
 rpg:[[110,21,308,119],[416,21,190,115]],beam:[[820,21,212,103],[110,21,308,116]],
 seeker:[[820,21,212,155],[110,21,308,116]]
};
// 侧面印刷，层间留出深度，避开实体枪口及弹匣外轮廓。
export function applyDesign(b,p,id,{tag,motif:n},colors){
 const [dark,base,light,accent]=colors;
 for(const [index,[x,y,w,h]] of panels[id].entries()){
  const unit=h/100,half=w/unit/2;
  const z=id==='seeker'||id==='beam'?81:76;
  b(dark,x,y,(z+49)/2,w+4,h+4,z-50,4);
  const poly=(c,d,points)=>p(c,z+d,0.65,points.map((a,i)=>(i%2?y:x)+unit*a));
  const box=(c,d,X,Y,W,H)=>b(c,x+X*unit,y+Y*unit,z+d,W*unit,H*unit,.65);
  box(tag==='cyber'?dark:base,0,0,0,half*2,100);
  if(tag==='depot'){
   if(id==='m4a1'){
    for(let i=0;i<11;i++){
     const a=-half+((i*67+index*23)%101)/101*(half*2-58),v=-48+(i*31)%57;
     poly(i%3?dark:light,1+i*.8,[a,v,a+26,v+2,a+37,v+17,a+54,v+16,a+46,v+32,a+17,v+29,a+11,v+15]);
    }
    box(accent,11,half-32,29,42,9);
   }else if(id==='mp5'){
    for(let i=-half+7;i<half-18;i+=31)poly(dark,2,[i,-43,i+12,-43,i+26,44,i+14,44]);
    box(accent,3,0,-15,half*1.93,6);box(light,4,-half+14,14,15,42);
   }else if(id==='akm'){
    poly(light,2,[-half,31,-45,11,-20,46,8,22,half-4,34,25,2,half,-21,10,-15,-8,-39,-51,-8,-half,-25]);
    poly(dark,3,[-36,0,-19,24,29,13,9,-6,45,-16,-1,-15,-9,-27]);
    poly(light,5,[-48,44,-9,19,19,25,55,10,75,7,69,-4,29,-3,44,-13,68,-10,48,-23,19,-18,-2,-40,-11,-18,-55,-24,-30,-2,-61,18,-19,9]);
    poly(dark,6,[-20,17,27,9,19,2,3,4]);box(accent,7,13,8,10,4);
    for(let i=0;i<3;i++)poly(accent,6,[-62-i*21,19,-52-i*21,12,-65-i*21,-6,-61-i*21,9]);
   }else if(id==='vector'){
    for(let i=-half+15;i<half-22;i+=38)poly(i>0?accent:light,3,[i,-39,i+20,1,i,39,i+10,39,i+31,0,i+10,-39]);
    box(light,5,0,2,2*half,5);
   }else if(id==='awp'){
    for(const side of [-1,1]){
     poly(dark,2,[side*half,-47,side*half,47,side*19,4,side*57,-18]);
     b(light,x+side*w*.29,y,80,w*.28,9,10,3);
    }
    for(const side of [-1,1]){
     b(accent,x+side*w*.36,y+23,86,w*.18,13,18,4);
     b(light,x+side*w*.38,y-24,85,w*.16,9,15,3);
    }
    poly(light,8,[0,46,29,0,0,-45,-29,0]);box(accent,10,0,0,18,18);
   }else{
    for(let i=-half+10;i<half-28;i+=39){
     b(dark,x+i*unit,y,80,27,h*.96,16,6);
     poly(light,13,[i-8,47,i+8,13,i,-7,i+18,-46,i-4,-13,i+1,9]);
    }
    box(accent,15,0,0,half*1.8,5);
   }
   continue;
  }
  for(const side of [-1,1]){
   for(const sign of [-1,1]){
    const X=side*(half-6),Y=sign*43;
    box(0x151e26,11,X,Y,10,10);
    box(0x8d9fa6,12,X,Y,5,5);
   }
   if(half>105)box(dark,10,side*(half-16),-34,4,26);
  }
  if(tag==='camo'){
   // 五类切型，用枪型编号控制错行、块宽和拼色。
   const cols=Math.max(3,Math.floor(w/h*2)+n%3),dx=half*2/cols;
   for(let j=0;j<cols;j++){
    const a=-half+dx*j,t=(j*7+j*j*3+n*7+index*3)%13;
    const dot=(u,v)=>[a+dx*(t%2?1-u:u),t%3===0?-v:v];
    const cut=(c,d,...pairs)=>poly(c,d,pairs.flatMap(([u,v])=>dot(u,v)));
    const c=t%2?dark:accent,k=10+t*2;
    switch(n%5){
     case 0:
      cut(c,1,[0,-50],[0,k],[.48,k],[.48,k-17],[1,k-17],[1,-50]);
      box(light,2,a+.42*dx,32-t*4,dx*.58,15);
      box(t%2?accent:dark,3,a+.74*dx,t*4-32,dx*.5,21);break;
     case 1:
      cut(c,1,[0,-50],[.36,-50],[.54,-5],[1,50],[.54,50],[.18,k-25]);
      cut(light,2,[0,k],[.55,45],[.27,k-17]);break;
     case 2:
      cut(c,1,[0,-k],[.16,23],[.53,50],[1,k],[.81,-k],[.32,-48]);
      cut(light,2,[.06,3],[.48,k],[.81,4],[.57,-k]);break;
     case 3:
      cut(c,1,[0,50],[1,k-30],[.3,-50],[0,-50]);
      cut(light,2,[1,50],[.26,k],[1,4-k]);break;
     case 4:
      cut(c,1,[0,-50],[1,-50],[1,k],[.64,k-15],[.23,k-30],[0,k-13]);
      cut(light,2,[0,k-4],[.63,k-18],[1,k],[1,k+10],[.42,k+1]);break;
    }
   }
  }else if(tag==='anime'){
   // 漫画速度线、星芒与逐枪绘制的角色剪影。
   if(tag==='depot'){
   if(id==='m4a1'){
    for(let i=0;i<11;i++){
     const a=-half+((i*67+index*23)%101)/101*(half*2-58),v=-48+(i*31)%57;
     poly(i%3?dark:light,1+i*.8,[a,v,a+26,v+2,a+37,v+17,a+54,v+16,a+46,v+32,a+17,v+29,a+11,v+15]);
    }
    box(accent,11,half-32,29,42,9);
   }else if(id==='mp5'){
    for(let i=-half+7;i<half-18;i+=31)poly(dark,2,[i,-43,i+12,-43,i+26,44,i+14,44]);
    box(accent,3,0,-15,half*1.93,6);box(light,4,-half+14,14,15,42);
   }else if(id==='akm'){
    poly(light,2,[-half,31,-45,11,-20,46,8,22,half-4,34,25,2,half,-21,10,-15,-8,-39,-51,-8,-half,-25]);
    poly(dark,3,[-36,0,-19,24,29,13,9,-6,45,-16,-1,-15,-9,-27]);
    poly(light,5,[-48,44,-9,19,19,25,55,10,75,7,69,-4,29,-3,44,-13,68,-10,48,-23,19,-18,-2,-40,-11,-18,-55,-24,-30,-2,-61,18,-19,9]);
    poly(dark,6,[-20,17,27,9,19,2,3,4]);box(accent,7,13,8,10,4);
    for(let i=0;i<3;i++)poly(accent,6,[-62-i*21,19,-52-i*21,12,-65-i*21,-6,-61-i*21,9]);
   }else if(id==='vector'){
    for(let i=-half+15;i<half-22;i+=38)poly(i>0?accent:light,3,[i,-39,i+20,1,i,39,i+10,39,i+31,0,i+10,-39]);
    box(light,5,0,2,2*half,5);
   }else if(id==='awp'){
    for(const side of [-1,1]){
     poly(dark,2,[side*half,-47,side*half,47,side*19,4,side*57,-18]);
     b(light,x+side*w*.29,y,80,w*.28,9,10,3);
    }
    for(const side of [-1,1]){
     b(accent,x+side*w*.36,y+23,86,w*.18,13,18,4);
     b(light,x+side*w*.38,y-24,85,w*.16,9,15,3);
    }
    poly(light,8,[0,46,29,0,0,-45,-29,0]);box(accent,10,0,0,18,18);
   }else{
    for(let i=-half+10;i<half-28;i+=39){
     b(dark,x+i*unit,y,80,27,h*.96,16,6);
     poly(light,13,[i-8,47,i+8,13,i,-7,i+18,-46,i-4,-13,i+1,9]);
    }
    box(accent,15,0,0,half*1.8,5);
   }
   continue;
  }
  for(const side of [-1,1]){
    const r=half*side;
    if(n%3===0){
     poly(accent,1,[r,-43,r,-10,0,24,0,4]);
     for(let k=0;k<3;k++)box(light,2,r*(.52+.16*k),34-k*7,8,8);
    }else if(n%3===1){
     poly(accent,1,[r,-37,r,0,r*.59,-10,r*.48,18,0,-22,0,-37,r*.44,-10,r*.59,-30]);
    }else{
     for(let k=0;k<3;k++){
      const a=r*(.46+.18*k);
      poly(accent,1,[a-9,-42,a+10,-42,a+24,42,a+5,42]);
     }
    }
    poly(light,2,[r,18,r,43,0,-27,0,-33]);
    const a=r*.73;
    poly(0xffffff,3,[a-13,1,a-3,5,a,22,a+4,5,a+13,1,a+4,-3,a,-19,a-3,-3]);
   }
   if(index)continue;
   const hat=[
    [-40,9,-41,48,-17,31,17,31,41,48,40,9],
    [-39,11,-49,50,-12,24,12,24,49,50,39,11],
    [-24,13,-35,48,-21,49,-7,18,8,18,22,49,35,48,24,13],
    [-47,-10,-47,22,-26,43,26,43,47,22,47,-10,31,-10,31,18,-31,18,-31,-10],
    [-51,15,-37,33,-24,21,0,49,24,21,37,33,51,15],
    [-35,5,-60,40,-20,28,0,49,20,28,60,40,35,5],
    [-56,14,-22,25,8,49,36,46,11,38,26,22,55,14],
    [-43,15,-54,42,-25,33,-14,49,0,32,36,40,41,20],
    [-35,18,-44,46,-19,31,0,50,19,31,44,46,35,18],
    [-41,19,-32,46,32,46,41,19],
    [-40,8,-49,33,-39,46,-20,44,-11,26,11,26,20,44,39,46,49,33,40,8],
    [-41,3,-60,41,-28,18,-18,29,18,29,28,18,60,41,41,3],
    [-32,9,-48,28,-47,49,-28,28,28,28,47,49,48,28,32,9]
   ][n];
   poly(dark,4,hat);
   poly(dark,5,[-39,-37,-35,13,-20,30,20,30,37,12,41,-38,23,-27,0,-47,-23,-27]);
   poly(light,6,[-30,6,-23,17,25,17,29,-14,19,-29,0,-39,-22,-28]);
   poly(n%2?accent:base,7,[-32,6,-24,21,0,27,24,21,32,1,11,12,5,1,-3,15,-16,0,-16,12]);
   for(const s of [-1,1]){
    box(dark,8,s*14,-10,9,17);box(0xffffff,9,s*14-1,-6,4,5);
    box(0xff8496,8,s*21,-20,8,4);
   }
   poly(dark,8,[-5,-22,5,-22,0,-28]);
   poly(accent,9,[-8,27,0,36,8,27,0,18]);
  }else{
   // 霓虹线路围绕单枪专属多边形芯片，缺口与节点随枪型改变。
   const sides=3+n%6;
   for(const [d,r,c] of [[1,44,base],[2,39,light],[3,31,dark],[4,17,accent]]){
    const xy=[];
    for(let i=0;i<sides;i++){
     const a=2*Math.PI*i/sides+n*.31;
     xy.push(Math.cos(a)*r,Math.sin(a)*r);
    }
    poly(c,d,xy);
   }
   for(const s of [-1,1]){
    for(let i=0;i<3;i++){
     const a=half-7,b=44+(half-60)*((i+n)%3)/4,Y=(i-1)*(20+n%5*3)*s;
     const c=i===n%3?accent:light;
     const shift=n%2?8*s:-6*s;
     poly(c,5,[s*35,Y*.55+shift-2,s*b,Y-2,s*a,Y-2,s*a,Y+2,s*b,Y+2,s*35,Y*.55+shift+2]);
     box(c,6,s*(a-2),Y,10,12);
    }
    for(let j=0;j<2+(n%4);j++)box(accent,7,s*(half-6-j*10),s*43,6,7);
   }
  }
 }
}
