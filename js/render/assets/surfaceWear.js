// 固定局部随机序列，重建材质不会重排弹孔和裂纹，也不消耗战斗随机数。
export function surfaceRandom(seed) {
  let value=seed>>>0;
  return ()=>((value=(Math.imul(value,1664525)+1013904223)>>>0)/4294967296);
}

// 细节烘入可平铺的表面纹理，不使用与墙面共面的贴花。
export function drawSurfaceWear(ctx,size,wall,wear,hatch){
  const rng=surfaceRandom(wall?571:953);
  ctx.save();
  ctx.scale(size/512,size/512);
  ctx.fillStyle='#f7f6f2';ctx.fillRect(0,0,512,512);
  const stroke=(pts,color,width)=>{
    ctx.beginPath();ctx.moveTo(...pts[0]);
    for(let i=1;i<pts.length;i++)ctx.lineTo(...pts[i]);
    ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
  };
  const spot=(x,y,w,h,color)=>{
    ctx.save();ctx.translate(x,y);ctx.scale(w,h);
    const g=ctx.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,color);g.addColorStop(.5,color);g.addColorStop(1,'rgba(42,32,26,0)');
    ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
  };
  if(wear){
    for(let i=0;i<22;i++){
      spot(52+rng()*408,44+rng()*424,14+rng()*38,8+rng()*34,'rgba(46,40,36,.13)');
    }
    // 墙面水痕或金属锈蚀，向下逐渐收窄。
    for(let i=0;i<(wall?8:14);i++){
      const x=32+rng()*448,y=25+rng()*360;
      spot(x,y,10+rng()*18,6,wall?'#493c343d':'#8f41157a');
      for(let j=0;j<5;j++){
        const left=x+rng()*20-10,h=10+rng()*(wall?94:38);
        const g=ctx.createLinearGradient(0,y,0,y+h);
        g.addColorStop(0,wall?'#342e2744':'#87381687');g.addColorStop(1,'#59351e00');
        stroke([[left,y],[left+1,y+h]],g,1+rng()*4);
      }
    }
    if(wall){
      for(const [x,y] of [[50,35],[283,316],[389,122]]){
        let px=x,py=y;
        for(let n=0;n<10;n++){
          const nx=px+rng()*24-9,ny=py+3+rng()*12;
          stroke([[px,py],[nx,ny]],'#27262985',2-n*.12);
          if(n===3||n===7)stroke([[nx,ny],[nx-12,ny+5],[nx-16,ny+14]],'#302a285e',1);
          px=nx;py=ny;
        }
      }
      // 不规则凿痕与小范围旧弹孔，控制明暗对比以免和实时命中特效混淆。
      for(const [cx,cy] of [[128,290],[356,70],[239,179]]){
        for(let j=0;j<4;j++){
          const x=cx+j*12+rng()*7,y=cy+rng()*31;
          spot(x,y,7,7,'#312c289a');
          for(let k=0;k<6;k++){
            const a=rng()*6.283;
            stroke([[x,y],[x+Math.cos(a)*9,y+Math.sin(a)*8]],'#39342e54',1.3);
          }
          ctx.fillStyle='#252327dd';ctx.beginPath();ctx.arc(x,y,2+rng(),0,Math.PI*2);ctx.fill();
        }
      }
    }else{
      for(let i=0;i<7;i++){
        const x=58+400*rng(),y=24+454*rng();
        spot(x,y,39,10,'#29272969');
        for(let j=0;j<5;j++)spot(x+rng()*60-30,y+rng()*14,4+rng()*12,2+rng()*4,'#29272955');
      }
      for(let i=0;i<80;i++){
        const x=16+480*rng(),y=12+488*rng();
        stroke([[x,y],[x+12*rng(),y-6*rng()]],'#49352160',.7+1.6*rng());
      }
    }
    for(let i=0;i<6400;i++){
      ctx.fillStyle=i%3?'#2d262120':'#72645921';
      ctx.fillRect(rng()*512,rng()*512,1+rng()*2,1+rng());
    }
  }
  if(hatch)for(let i=0;i<1024;i+=16)stroke([[i,0],[i-512,512]],'#171c2317',1.3);
  ctx.restore();
}
