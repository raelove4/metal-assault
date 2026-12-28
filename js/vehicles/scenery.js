// 静态建筑只在载入地图时绘制，所有可交互的表面由地图坐标驱动。
export function landmarks(c,m,{rect:r,shape:p,line:l,disc:o,truss,tower,label}){
 const dark='#263744',metal='#586976',light='#bdcbd0',yellow='#e3ac54';
 const text=(s,x,y,size=18)=>label(c,s,x,y,light,size);
 function hangar(x,n){
  p(metal,x-254,728,x-254,461,x-182,416,x+182,416,x+254,461,x+254,728);
  r(x-231,473,462,255,dark);
  for(let i=-4;i<=4;i++){
   r(x+i*49-20,488,40,28,'#587c89');r(x+i*49-20,521,40,4,'#81939b');
   r(x+i*49,539,6,189,'#3c525d');
  }
  truss(x-250,471,10,50,'#344857');text('HANGAR   /   0'+n,x,445);
 }
 function transport(){
  p('#a5b3b1',-297,487,-329,347,-264,347,-182,460,163,461,242,483,319,537,339,575,318,599,203,611,-94,611,-243,563);
  p('#647985',-269,543,321,553,335,580,304,600,-90,609,-242,562);
  p('#324959',171,475,232,488,279,524,188,522);
  for(let i=0;i<3;i++)l('#84999f',4,188+i*22,481,202+i*22,525);
  for(let j=-190;j<160;j+=27)r(j,499,14,14,dark);
  p('#798d96',-319,361,-271,361,-223,438,-298,428);
  text('XF',-282,397,25);
  p('#899ea6',-304,473,62,473,180,492,-24,537,-227,511);
  for(const x of [-153,3]){
   r(x-45,533,94,66,'#677882');o(x+42,566,34,'#b6c1bf',dark);o(x+42,566,26,dark);
   for(let i=0;i<10;i++)l('#5e7582',3,x+42,566,x+42+23*Math.cos(i*.628),566+23*Math.sin(i*.628));
   o(x+42,566,8,light);
  }
  for(const x of [-112,225]){
   r(x-6,609,12,86,metal);l(dark,6,x-32,606,x,687);
   for(const dx of [-18,18]){o(x+dx,701,25,dark);o(x+dx,701,12,metal)}
  }
 }
 if(m.scene==='air'){
  hangar(265,1);hangar(m.width-265,2);hangar(m.width/2,3);
  for(const d of m.decks){
   const x=d.x+d.w/2;
   if(d.kind==='tower')tower(x,false);
   if(d.kind==='wing'){
    c.save();c.translate(x,0);if(x>m.width/2)c.scale(-1,1);transport();c.restore();
   }
  }
  for(const a of m.spawns.filter(a=>['apache','hawk'].includes(a.type))){
   c.save();c.translate(a.x,714);c.scale(1,.22);o(0,0,74,'#435765',light);o(0,0,63,'#4a5d6b',yellow);c.restore();
   text('H',a.x,719,20);
  }
  for(let x=12;x<m.width;x+=94){r(x,719,45,4,light);o(x+54,720,3,yellow)}
 }else if(m.scene==='bridge'){
  r(0,614,m.width,196,'#436477');
  for(let i=0;i<370;i++)r(i*97%m.width,619+i*29%101,18+i%70,2,i%2?'#728798':'#395766');
  for(let x=0;x<m.width;x+=480){
   r(x,395,41,334,metal);r(x+6,402,6,325,light);
   l(dark,9,x,427,x+245,718,x+480,427);
   for(let y=414;y<716;y+=32)o(x+29,y,3,dark);
  }
  for(const d of m.decks)if(d.kind==='crane'){
   const x=d.x+d.w/2;
   c.save();c.translate(x,0);if(x>m.width/2)c.scale(-1,1);
   for(let j=0;j<9;j++)l('#945a34',10,-46,171+j*62,46,233+j*62,-46,233+j*62,46,171+j*62);
   for(const a of [-54,44])r(a,125,12,603,'#5a4134');
   truss(-210,162,12,62,'#a96533');
   l(dark,4,-202,131,-12,48,506,131);r(-18,44,14,110,metal);o(-11,44,4,'#f76943');
   r(-188,165,97,48,metal);r(-47,186,113,80,'#bd7736');r(-37,195,94,40,dark);
   for(const a of [-27,4,35])r(a,198,18,31,'#70919b');
   for(const a of [418,490])l(dark,3,a,162,454,287);
   l(dark,4,360,365,454,287,548,365);o(454,287,11,yellow,dark);
   c.restore();
  }
  truss(0,725,52,100,'#2d3e4a');
 }else{
  for(let x=0;x<m.width;x+=367){
   const top=423+86*Math.sin(x);
   p('#786e65',x-110,728,x-52,top+40,x,top,x+120,top+18,x+245,728);
   for(let i=0;i<4;i++)l('#5a5551',9,x+i*19,top+41,x+i*26-48,660);
  }
  for(const a of m.spawns.filter(a=>a.type==='gun')){
   const x=a.x;
   p(metal,x-156,674,x-122,544,x-82,524,x+82,524,x+122,544,x+156,674);
   r(x-110,550,220,39,dark);text('ARTY   /   '+(x<m.width/2?'01':'02'),x,577,22);
   for(let i=-3;i<=3;i++)r(x+i*32-10,601,20,46,'#34444a');
   l(dark,5,x,525,x,394);o(x,394,5,'#f97847');
   l(metal,4,x-62,417,x,468,x+62,417,x-62,417);
  }
 }
}
export function obstacle(c,a){
 if(!a.hp)return;
 const {x,y,w,h,kind}=a;
 c.save();c.translate(x,y);
 const r=(x,y,w,h,k)=>{c.fillStyle=k;c.fillRect(x,y,w,h)};
 const ink='#192631',rim='#c0b391';
 r(0,0,w,h,ink);
 if(kind==='fuel'){
  r(3,2,w-6,h-4,'#b5412d');r(6,3,4,h-6,'#ec7850');
  for(const y of [7,41])r(0,y,w,5,'#4d3831');
  c.translate(w/2,27);c.rotate(.785);r(-8,-8,16,16,'#ffcc5a');r(-4,-4,8,8,ink);
 }else if(kind==='block'){
  r(2,2,w-4,h-4,'#687785');r(5,4,w-10,h-9,'#42505b');
  for(const j of [6,63,120]){
   r(5,j,w-10,52,'#52616b');r(6,j,w-12,3,'#97a4a6');
   for(let i=0;i<5;i++)r(16,j+13+i*5,w-32,3,'#263643');
   for(const x of [8,w-11])for(const y of [j+6,j+44])r(x,y,3,3,ink);
  }
  r(2,h-20,w-4,12,ink);
  for(let i=0;i<4;i++)for(let j=0;j<10;j++)r(9+i*14-j*.58,h-19+j,7,1,'#ffc558');
 }else if(kind==='crate'){
  r(3,3,w-6,h-6,'#855537');
  for(let j=5;j<h;j+=14)r(4,j,w-8,10,'#ad7846');
  for(const i of [5,w-10])r(i,2,5,h-4,'#e0b377');
  c.translate(6,h-6);c.rotate(-.785);r(0,-3,w*1.13,6,'#e0b377');
 }else if(kind==='barrier'){
  r(2,2,w-4,h-4,'#687784');r(5,4,w-10,8,'#9faab1');r(1,17,w-2,20,ink);
  for(let j=0;j<18;j++)for(let i=0;i<3;i++)r(14+i*23-j*.6,18+j,11,1,'#ffc558');
  r(9,h-8,15,8,ink);r(w-24,h-8,15,8,ink);
 }else{
  for(let j=0;j<h;j+=18)for(let i=j%36?-16:0;i<w;i+=32){
   const x=Math.max(i+1,1),width=Math.min(w-1,i+31)-x;
   if(width<=0)continue;
   r(x,j+1,width,16,'#866547');r(x,j+2,width,11,'#b29564');r(x+1,j+2,width-2,3,rim);
  }
 }
 c.restore();
 c.save();c.translate(x,y);
 r(2,1,w-4,2,'#fff5dc72');r(w-7,2,5,h-4,'#0c192548');
 for(let j=0;j<15;j++)r(3+(j*27)%(w-11),4+j*17%(h-8),2+j%4,1,j%2?'#140f093b':'#fffeea55');
 if(a.maxHp&&a.hp<a.maxHp){
  for(let i=0;i<Math.ceil((1-a.hp/a.maxHp)*7);i++){
   const bx=8+i*31%(w-16),by=8+i*13%(h-16);
   r(bx-3,by-2,6,6,'#fff8cb7a');r(bx-2,by-3,5,5,ink);
  }
 }
 c.restore();
 if(a.maxHp&&a.hp<a.maxHp){
  c.fillStyle=ink;c.fillRect(x,y-7,w,4);c.fillStyle='#ffbf65';c.fillRect(x,y-7,w*a.hp/a.maxHp,3);
 }
}
