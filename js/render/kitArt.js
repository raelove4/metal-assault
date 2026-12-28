// 48 单位零件图，SVG 和战场 Canvas 使用同一组轮廓和金属高光。
const ink='#101b26',steel='#839bad',edge='#d7e5ec',gold='#ffbb43',dark='#354953';
const shape=(color,d)=>[color,d],box=(c,x,y,w,h)=>shape(c,'M'+x+' '+y+'h'+w+'v'+h+'h-'+w+'Z');
const rim=[shape(ink,'M14 13V4H32L41 12V26H36V14L30 9H26V14Z'),box(steel,17,6,14,4),shape(edge,'M25 5H32L39 12V22H37V13L31 7H25Z'),box(gold,13,8,8,4)];
function can(body,light,band){
 return [...rim,shape(ink,'M11 12H35V41L32 45H14L11 41Z'),box(body,14,15,18,26),box(light,15,15,5,26),box('#00000042',28,15,4,26),box(band,13,19,20,5),box(steel,13,38,20,3),box(edge,14,15,16,2)];
}
function pen(c,shade){
 return [shape(ink,'M14 3H34V9H29V14H34V19H31V35H27V40H25V47H22V40H19V35H16V19H13V14H19V9H14Z'),
 box(steel,22,8,4,8),box(edge,16,5,16,3),box(edge,15,15,17,3),box(shade,18,19,11,14),box(c,18,21,8,11),
 box(edge,19,20,2,11),box(steel,21,34,5,4),box(edge,23,38,1.5,8),...[22,26,30].map(y=>box(ink,25,y,4,2))];
}
function pack(main,light){
 return [box(ink,13,7,22,12),box(steel,16,10,16,5),box(ink,3,13,42,29),box(main,6,16,36,23),
 box(light,6,16,34,4),box(ink,6,21,36,2),box('#00000042',6,35,36,4),box(steel,9,19,5,8),box(steel,34,19,5,8)];
}
const sprites={
 frag:[...rim,shape(ink,'M15 11H31L38 20V36L31 44H15L8 36V20Z'),
 ...[0,1,2].flatMap(j=>[0,1,2].map(i=>box(['#b1bb67','#839244','#546330'][i],11+i*8+(j===1?0:2-i*2),16+j*9,j===1?7:5,7))),
 box(gold,10,19,25,3),box(edge,14,12,16,2)],
 smoke:[...can('#50746a','#91b4a2','#7af6d4'),box(ink,14,25,18,11),shape(edge,'M16 33Q19 28 22 30T30 27V31Q27 35 23 33T16 35Z')],
 flash:[...can('#8ba5b8','#e6f4ff',gold),...[0,1,2].flatMap(i=>[0,1].map(j=>box(ink,15+i*6,26+j*6,4,4))),box('#fff9c7',14,19,12,2)],
 fire:[...can('#ac4431','#f57c40','#ffe39a'),shape('#ffdd66','M22 37Q14 33 21 28L22 31L25 24Q34 35 22 37Z'),shape('#fffad7','M22 36L24 31L26 36Z')],
 claymore:[shape(ink,'M12 31L5 45H11L18 31H30L37 45H43L36 31Z'),shape(steel,'M14 31L8 43H10L16 31M32 31L38 43H40L34 31'),
 box(ink,17,6,14,6),shape(ink,'M2 12Q24 5 46 12V35Q24 29 2 35Z'),shape('#727d49','M5 14Q24 9 43 14V31Q24 26 5 31Z'),
 shape('#bcc08b','M5 14Q24 9 43 14V17Q24 12 5 17Z'),box(dark,10,18,28,9),shape(gold,'M21 25L24 19L27 25Z'),box(edge,11,20,3,3),box(edge,34,20,3,3)],
 antiTank:[shape(ink,'M2 22L9 16H39L46 22V34L38 39H10L2 34Z'),box('#616e45',5,23,38,11),box('#afb879',6,22,36,4),box(ink,12,10,24,12),box(steel,15,13,18,7),box(edge,16,13,11,2),box(gold,5,28,38,4),...[9,18,27,36].map(x=>box(dark,x,26,4,10))],
 stim:pen('#ff6253','#903a39'),adrenaline:pen('#47eccb','#198c86').concat([box(gold,16,5,16,3),box(gold,20,34,7,4)]),
 armor_plate:[shape(ink,'M6 14L15 3H33L42 14V45H6Z'),shape(steel,'M9 15L17 6H31L39 15V42H9Z'),shape(dark,'M12 17L18 10H30L36 17V40H12Z'),box(edge,11,16,2,22),box('#72bfee',17,21,15,5),box(steel,17,30,15,2)],
 ammo_pack:[...pack('#586447','#a1ac72'),...[16,23,30].map(x=>shape(gold,'M'+x+' 35v-8l2-4 2 4v8Z'))],
 repair:[...pack('#287376','#69bdb7'),shape(edge,'M14 36L24 26L25 21L29 19L28 24L31 26L35 23L34 29L28 30L19 39Z'),box(gold,9,19,5,7)],
 shield:[shape(ink,'M7 6L24 2L41 6V38L24 46L7 38Z'),shape(steel,'M10 8L24 5L38 8V36L24 42L10 36Z'),box(dark,13,10,22,25),box(ink,12,11,24,10),box('#86e9ff',15,13,18,5),box(edge,16,13,11,2),box(gold,15,29,18,3),box(steel,22,22,4,7)]
};
for(const closed of [false,true]){
 const jaw=closed?'M6 41L9 13L15 20L20 14L21 24L14 22L12 41Z':'M17 41L0 20L9 22L11 16L15 26L10 25L22 39Z';
 sprites[closed?'closed':'trap']=[box(ink,8,36,32,9),box(steel,10,38,28,4),box(gold,18,32,12,6),[edge,jaw],[edge,jaw,true],box(dark,11,38,5,5),box(dark,32,38,5,5)];
}
const tilt=id=>({frag:23,smoke:19,flash:22,fire:18,stim:40,adrenaline:40,armor_plate:12})[id]||0;
export function kitSVG(id){
 if(!Object.hasOwn(sprites,id))return '';
 return '<svg viewBox="0 0 48 48" aria-hidden="true"><g transform="rotate('+tilt(id)+' 24 24)">'+sprites[id].map(([fill,d,flip])=>
 '<path fill="'+fill+'" d="'+d+'" '+(flip?'transform="translate(48 0) scale(-1 1)"':'')+((id==='trap'||id==='closed')&&fill===edge?' stroke="#101b26" stroke-width="2"':'')+'/>').join('')+'</g></svg>';
}
const cache=new Map();
export function drawKit(c,id,x,y,size,angle=0){
 if(!Object.hasOwn(sprites,id)||typeof Path2D==='undefined')return;
 if(!cache.has(id))cache.set(id,sprites[id].map(([fill,d,flip])=>[fill,new Path2D(d),flip]));
 c.save();c.translate(x,y);c.rotate(angle+tilt(id)*Math.PI/180);c.scale(size/48,size/48);c.translate(-24,-24);
 for(const [fill,path,flip] of cache.get(id)){
  if(flip){c.save();c.translate(48,0);c.scale(-1,1)}
  c.fillStyle=fill;c.fill(path);
  if((id==='trap'||id==='closed')&&fill===edge){c.strokeStyle=ink;c.lineWidth=2;c.stroke(path)}
  if(flip)c.restore();
 }
 c.restore();
}
