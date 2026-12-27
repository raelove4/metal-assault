// 无外部素材。天际线在切图时绘制一次，WebGL 与 Canvas 共用同一底图。
let lastKey='',cached;
export function panorama(map,night=map.timeOfDay==='night'){
  const key=[map.backdrop,map.width,map.height,night].join('/');
  if(key===lastKey)return cached;
  const canvas=document.createElement('canvas');
  const W=canvas.width=map.width,H=canvas.height=map.height;
  const c=canvas.getContext('2d'),mid=W/2;
  let seed=W;
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const box=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
  function path(color,size,...xy){
    c.beginPath();c.moveTo(xy[0],xy[1]);
    for(let i=2;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1]);
    if(size){c.lineWidth=size;c.strokeStyle=color;c.stroke()}
    else{c.fillStyle=color;c.fill()}
  }
  function disc(x,y,r,color){
    c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();
  }
  function sky(...colors){
    const g=c.createLinearGradient(0,0,0,H);
    colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col));box(0,0,W,H,g);
  }
  function glow(x,y,r,color){
    const g=c.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');disc(x,y,r,g);
  }
  function ridge(y,step,amp,color){
    const points=[0,H];
    for(let i=0;i<W+step;i+=step)points.push(i,y-rnd()*amp);
    path(color,0,...points,W,H);
  }
  function tower(x,y,w,h,color){
    for(const sign of [-1,1])path(color,5,x+sign*w*.3,y,x+sign*w*.55,y+h);
    for(let n=0;n<5;n++){
      const r=w*(.3+n*.05),l=y+h*n/5;
      path(color,3,x-r,l,x+r,l,x-r-w*.05,l+h/5);
      path(color,2,x-r,l,x+r+w*.05,l+h/5);
    }
  }
  function mast(x,y,h,color){
    box(x-2,y,4,h,color);
    for(let i=0;i<4;i++)box(x-13+i*2,y+48-i*12,26-i*4,3,color);
    glow(x,y,16,'#ff56389f');disc(x,y,3,'#ffb275');
  }
  if(map.backdrop==='dust_relay'){
    sky('#628fa4','#f6d5a2','#da9564');
    glow(mid+125,179,180,'#fff4babe');disc(mid+125,179,57,'#fff1bd');
    for(let i=0;i<44;i++)box(rnd()*W,83+rnd()*163,48+rnd()*192,1+rnd()*4,'#fff4d834');
    ridge(344,104,116,'#c39778');ridge(418,75,136,'#ac7961');
    for(let x=30;x<W;x+=296){
      const y=332+rnd()*98;
      path('#976958',0,x-76,y+90,x-8,y,x+5,y-26,x+85,y-26,x+94,y+5,x+119,y+44,x+143,y+58,x+186,y+128,x-76,y+128);
      box(x+14,y-22,69,6,'#d39669');
    }
    ridge(535,110,117,'#83594c');
    for(const x of [136,mid-350,mid+350,W-136]){
      const y=x<300||x>W-300?299:188;
      tower(x,y+29,83,360,'#605454');
      c.save();c.translate(x,y);c.scale(x<mid?1:-1,1);c.rotate(-.56);
      path('#484750',4,-98,-11,0,-84,98,-11);
      path('#484750',5,0,-84,0,30);
      box(-7,-92,14,16,'#654a42');
      c.fillStyle='#4f4d50';c.beginPath();c.moveTo(-111,-13);c.quadraticCurveTo(0,122,111,-13);c.fill();
      for(const end of [-90,-55,-20,20,55,90])path('#82756a',2,end,-10,0,49);
      box(-112,-16,224,6,'#bfa17d');c.restore();
      mast(x+109,y-72,344,'#766057');
    }
    for(let x=0;x<W;x+=182){
      const y=403+rnd()*88;
      box(x,y,169,205,'#745a50');box(x+8,y+7,155,155,'#564d49');
      for(let i=0;i<8;i++)box(x+12+i*19,y+9,14,8,'#c09965');
      box(x-4,y-4,177,6,'#443e40');
    }
    box(0,0,W,H,'#ffd4971a');
  }else if(map.backdrop==='neon_cross'){
    sky('#10192e','#405174','#a66974');
    glow(mid,147,211,'#87dfff65');disc(mid,148,42,'#d5f7ff');
    for(let layer=0;layer<3;layer++){
      for(let x=-12;x<W;){
        const w=45+Math.floor(rnd()*80),y=90+layer*80+rnd()*141+135*Math.max(0,1-Math.abs(mid-x)/250);
        const col=['#354863','#283952','#1b2a41'][layer];
        box(x,y,w,H-y,col);box(x+9,y-11,w*.32,12,col);
        if(rnd()<.44)mast(x+21,y-62,65,col);
        box(x+4,y+4,2,H-y,'#66879a55');
        for(let py=y+12;py<535;py+=17)for(let px=x+10;px<x+w-10;px+=15)
          box(px,py,9,8,rnd()<.32?(rnd()<.62?'#75c2c791':'#ffbb8170'):'#0d1a312b');
        x+=w+4;
      }
    }
    for(let x=50;x<W;x+=310){
      const y=206+90*rnd(),pink=x<mid;
      const accent=pink?'#fa8eac':'#61e5ee';
      box(x-12,y-10,133,363,'#172338');box(x-15,y-12,140,6,'#58738d');
      for(let i=0;i<5;i++){
        box(x,y+12+i*64,91,37,'#2b3b53');
        box(x,y+20+i*64,91,12,'#475972');box(x+44,y+12+i*64,4,36,'#162335');
        box(x-14,y+48+i*64,133,6,'#0c1829');
      }
      box(x+102,y+9,32,106,'#0c1326');glow(x+119,y+61,90,accent+'52');
      box(x+106,y+13,24,98,accent);box(x+108,y+15,20,94,'#232338');
      c.fillStyle=accent;c.font='bold 16px sans-serif';
      Array.from(pink?'東区鉄道':'北站出口').forEach((v,i)=>c.fillText(v,x+110,y+35+i*21));
    }
    for(let x=-100;x<W;x+=455){
      for(const dy of [0,8,30]){
        c.beginPath();c.moveTo(x,168+dy);c.quadraticCurveTo(x+190,282+dy,x+456,164+dy);
        c.lineWidth=2;c.strokeStyle='#111d31';c.stroke();
      }
      box(x,144,7,446,'#111e30');box(x-22,161,53,5,'#111e30');
    }
    for(let i=0;i<1750;i++){
      const x=rnd()*W,y=rnd()*H;path('#92ddff27',1,x,y,x-5,y+12);
    }
  }else{
    sky('#577e88','#adc0b2','#ffba79');
    disc(mid-211,160,68,'#ffe6b2');
    ridge(387,105,155,'#80938e');ridge(480,123,138,'#647e7d');
    for(let x=44;x<W;x+=290){
      const y=111+rnd()*152;
      for(let i=0;i<19;i++)disc(x+13+i*6+rnd()*18,y-8-i*6,12+i*1.6,'#d8d8c42a');
      box(x,y,42,492,'#536568');box(x,y,9,492,'#879487');
      for(let i=0;i<3;i++){
        box(x,y+i*41,42,18,'#ab5740');box(x+4,y+i*41,6,18,'#db8160');
      }
      box(x-4,y-4,50,5,'#384b52');box(x+45,y,3,500,'#394951');
      for(let py=y;py<548;py+=12)box(x+39,py,10,2,'#3d5056');
    }
    for(const x of [217,mid-273,mid+273,W-217]){
      tower(x,142,79,418,'#344c51');mast(x+13,75,68,'#3c5054');
      for(let j=0;j<4;j++){
        box(x-51,147+j*88,102,8,'#3f5355');box(x-51,145+j*88,102,3,'#f6a043');
      }
      box(x-11,147,19,425,'#995a3d');
    }
    for(let x=0;x<W;x+=421){
      const y=315+rnd()*75;
      disc(x+91,y,81,'#41565a');box(x+10,y,162,332,'#41565a');
      box(x+24,y-27,24,320,'#526969');box(x+131,y-33,33,310,'#32494e');
      for(let i=0;i<4;i++)box(x+4,y+51*i,174,8,'#2f4549');
      c.fillStyle='#bdbea1';c.font='900 30px monospace';c.fillText('TK-'+String(Math.floor(x/421)+10),x+40,y+38);
    }
    for(let i=0;i<3;i++){
      box(0,461+i*24,W,21,'#32444a');box(0,463+i*24,W,5,'#826853');
      for(let x=2;x<W;x+=108)box(x,458+i*24,6,26,'#26383e');
    }
  }
  if(night&&map.timeOfDay==='day')box(0,0,W,H,'#0b1b3e9d');
  if(!night&&map.timeOfDay==='night')box(0,0,W,H,'#fdc68040');
  lastKey=key;cached=canvas;
  return canvas;
}
