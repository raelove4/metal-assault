// 军用运输车，局部坐标 150 × 76。车体与车轮合并为同一个场景网格。
export function cargoTruck(box,disc,snow){
  const frame=0x27302e,rubber=0x1c2225,hub=0x696c59;
  const body=snow?0x6f8081:0x64704d,light=snow?0x9aa8a3:0x899269;
  const cloth=snow?0x506166:0x49553e,edge=snow?0x38474e:0x343f30;
  const panel=(x,y,w,h,z,c,rot=0)=>box(x,y,w,h,z,1,c,rot);
  // 底盘、货厢、篷架与束带
  box(3,49,144,10,9,25,frame);
  box(5,7,82,40,11,25,cloth);
  box(9,4,74,4,10,23,light);
  panel(6,8,80,4,12,edge);
  for(let x=8;x<86;x+=18){
    panel(x,9,2.6,24,13,edge);
    panel(x+1,10,.8,20,14,light);
    panel(x+4,16,1.8,13,12,edge,-.26);
  }
  box(3,31,85,18,14,28,body);
  for(let y=34;y<=46;y+=5)panel(4,y,82,1,15,edge);
  for(let x=5;x<=86;x+=16){
    panel(x,31,2.5,18,16,light);
    panel(x+.3,44,1.8,2,17,frame);
  }
  panel(2,47,4,5,17,0xb84731);
  box(62,53,24,10,12,14,hub);
  for(const x of [65,80])panel(x,53,2,10,13,frame);
  // 驾驶室、风挡、进气格栅与后视镜
  box(90,12,32,39,12,25,body);
  box(88,9,34,4,14,27,light);
  panel(93,14,25,17,13,frame);
  panel(95,16,20,13,14,0x283e48);
  panel(99,16.5,3,12,15,0x59808a,-.38);
  panel(107,15,2,15,16,edge);
  panel(93,32,24,17,13,edge);
  panel(94,33,22,15,14,body);
  panel(96,35,6,1.6,15,frame);
  panel(104,38,9,3,15,0xc3c3a3);
  box(121,30,24,20,13,26,body);
  panel(121,29,24,3,14,light);
  for(let x=124;x<140;x+=3)panel(x,34,1.4,7,15,frame);
  panel(141,36,5,7,16,0xe3c987);
  panel(118,23,10,1.6,16,frame);
  panel(125,17,4,8,17,frame);
  box(139,49,11,6,17,29,hub);
  panel(89,54,23,3,16,frame);
  panel(91,58,18,2,17,light);
  box(87,0,2.5,36,8,3,frame);
  // 两根后轴与前轴
  for(const x of [19,46,126]){
    box(x-13,47,26,4,16,29,edge);
    disc(x,64,12,17,7,rubber);
    disc(x,64,9,17.6,1,0x343b3a);
    disc(x,64,6.5,18.2,1,hub);
    disc(x,64,3.5,19,1,frame);
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4;
      panel(x+Math.cos(a)*10-1,64+Math.sin(a)*10-.7,2,1.4,18,0x414742,-a);
    }
  }
  if(snow){
    panel(8,3,76,2.4,13,0xc0d1d2);
    panel(88,8,33,2.4,16,0xc0d1d2);
    panel(123,28,21,2,16,0xc0d1d2);
  }
}
