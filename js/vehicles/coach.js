// 每次训练独立计数。按有效弹体计，溅射多个目标只记一次。
export function hit(s,b){
 if(!s.course||!b.practice||b.counted)return;
 b.counted=true;s.course.hits++;
}
export function metrics(s){
 const {hits,rounds}=s.course;
 return [s.time.toFixed(1)+' 秒',hits+' / '+rounds,rounds?Math.round(100*hits/rounds)+'%':'—'];
}
export function failure(s){
 const q=s.course,p=s.people.me;
 if(q.done)return '';
 if(!p.hp)return '驾驶员阵亡';
 if(s.cars.some(v=>v.team==='blue'&&!v.hp))return '训练载具损毁';
 if(q.i===3&&!s.people.ally.hp)return '友军阵亡';
 if(q.i===2&&q.step===3&&s.time-q.since>4)return '未及时撤离炮位';
 if(q.i===4&&q.step===6&&!s.cars[2]?.crew.includes('me'))return '规避演练中途离车';
 if(s.time-(q.since||0)>100)return '本步骤超时';
 return '';
}
// 返回演示按键、操作短句与当前目标。坐标来自实时训练场。
export function cue(s){
 const {i,step:k}=s.course,p=s.people.me,a=s.cars;
 const use=t=>['KeyE','靠近后按下',t];
 const drive=t=>['KeyD','持续向右行驶',t];
 const jump=['KeyE','按下脱离'];
 const fire=t=>['Mouse0','瞄准后开火',t];
 const air=t=>['KeyW','升空后向右飞行',t];
 if(i===0){
  if(k<4&&p.car<0)return use(a[0]);
  if(k===2)return drive();
  if(k===3)return s.walls[0].hp?fire({x:746,y:676}):['Mouse2','按住机枪扫射',a[1]];
  if(k===4)return jump;
  if(k===5)return p.car<0?use(a[2]):drive();
  if(k===6)return p.car===2?jump:p.car<0?use(a[3]):fire(a[4]);
 }
 if(i===1){
  if(k<5&&p.car<0)return use(a[0]);
  if(k===1)return air();
  if(k===2)return ['KeyD','调整高度穿环'];
  if(k===3)return a[1].hp?fire(a[1]):['Mouse2','火箭对地射击',a[2]];
  if(k===4)return Math.abs(p.x-1290)<135&&p.y<597?jump:air();
  if(k===5)return p.car<0?use(a[3]):p.x>1750&&p.y<597?jump:air();
 }
 if(i===2)return k===3?jump:p.car<0?use(a[0]):['Mouse0','沿虚线方向瞄准',{x:465,y:438}];
 if(i===3)return p.car<0?use(a[0]):Math.abs(p.x-s.people.ally.x)<145?['Space','停稳等待补给',s.people.ally]:drive(s.people.ally);
 if(i===4){
  const station={x:190,y:678};
  const wait=Math.ceil((p.depots?.[0]||0)-s.time-1e-7);
  if((k===1||k===3)&&wait>0)return [k===1?'Digit3':'Digit4','补给冷却 '+wait+'S · 就绪后领取',station];
  if(k===1||k===3)return [k===1?'Digit3':'Digit4','靠近补给台领取',station];
  if(k===2)return ['Mouse2','按住并跟随目标',a[0]];
  if(k===4)return ['Mouse0','锁定后发射',a[1]];
  if(k===5)return use(a[2]);
  return ['KeyF',a[2].warning===2?'现在释放干扰':'等待来袭告警'];
 }
 return use(a[0]);
}
