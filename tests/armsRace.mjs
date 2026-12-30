import test from 'node:test';
import assert from 'node:assert/strict';
import {ArmsRace} from '../server/game/armsRace.js';
import {ARMS_RACE as cfg} from '../js/config/armsRace.js';
const ok=()=>true;
function setup(rules=cfg) {
  const r=new ArmsRace(300,rules);
  r.spawn('a',0,300,ok);
  const p=r.players.get('a');
  return {r,p,kill:(n,left=290)=>{while(n--) r.credit('a',left)},
    respawn:(left,assign=ok)=>r.spawn('a',r.die('a'),left,assign)};
}
test('等分边界、跨节点、乱序及终局',()=>{
  for(const duration of [1,101,300,601.7]) for(const n of [1,2,3,6,7,13]){
    const r=new ArmsRace(duration,{...cfg,stages:Array(n).fill(cfg.stages[0])});
    const ms=Math.round(duration*1000);
    for(let i=1;i<n;i++){
      const node=Math.ceil(i*ms/n);
      r.advance((ms-node+1)/1000);assert.equal(r.globalStage,i);
      r.advance((ms-node)/1000);assert.equal(r.globalStage,i+1);
    }
    r.advance(duration);assert.equal(r.globalStage,n);
    r.advance(0);assert(r.ended);assert(!r.spawn('x',0,1,ok));
  }
});
test('例一 时间推进与重复死亡',()=>{
  const {p,r,respawn}=setup();
  r.advance(250);assert(p.pending);assert.equal(p.assignedStage,1);
  respawn(230);assert.equal(p.assignedStage,2);assert(!p.pending);
  respawn(220,()=>assert.fail());assert.equal(p.assignedStage,2);
});
test('例二 提前推进，追平不发资格、不清计数',()=>{
  const {p,r,kill,respawn}=setup();
  kill(3,270);respawn(260);kill(2,255);
  for(const left of [250,250,251])r.advance(left);
  assert.equal(p.progress,2);assert(!p.pending);assert.equal(p.personal,2);
});
test('例三 跨段只消费最新一次，超额击杀结转',()=>{
  const {p,r,kill,respawn}=setup();
  kill(10);assert.equal(p.progress,1);assert.equal(p.assignedStage,1);
  respawn(280);assert.equal(p.assignedStage,4);assert(!p.pending);
  respawn(270,()=>assert.fail());assert.equal(p.progress,1);
  r.advance(150);assert.equal(p.progress,1);assert(!p.pending);
});
test('例四 全局超过个人，同刻击杀计入新阶段',()=>{
  const {p,r,kill,respawn}=setup();
  kill(8);kill(1,150);assert.equal(p.progress,1);assert.equal(r.effective(p),4);
  respawn(149);assert.equal(p.assignedStage,4);kill(2,145);assert.equal(p.personal,5);
});
test('例五 整局存活、最高阶段循环和清理',()=>{
  const {p,r,kill}=setup();
  kill(15);assert.equal(p.personal,6);
  kill(10,50);assert.equal(p.progress,0);assert.equal(p.pending,true);
  assert.equal(p.assignedStage,1);r.advance(0);assert.equal(r.players.size,0);
});
test('最高段反复达标，多人独立、死后延迟击杀、旧回调',()=>{
  const {p,r,kill,respawn}=setup();
  r.advance(50);r.spawn('b',0,50,ok);respawn(49);
  const dead=r.die('a');kill(10,48);
  assert(p.pending);assert(!r.players.get('b').pending);
  assert(r.spawn('a',dead,47,ok));assert(!p.pending);
  assert(!r.spawn('a',dead,47,()=>assert.fail()));
  r.die('a');assert(!r.spawn('a',dead,46,()=>assert.fail()));
  assert(r.spawn('a',p.life,45,()=>assert.fail()));
  assert.equal(p.assignedStage,6);assert.equal(p.progress,0);
});
test('分配失败不丢资格，单段自定义阈值和非默认初始编号',()=>{
  const {p,r,kill,respawn}=setup({...cfg,initialStage:2,stages:[cfg.stages[0]],maxStageKillsRequired:2});
  kill(2);respawn(280,()=>false);assert(p.pending);
  respawn(270);assert(!p.pending);assert.equal(r.effective(p),2);
  const z=new ArmsRace(10);z.spawn('z',0,10,()=>false);
  assert(z.players.get('z').pending);assert.equal(z.players.get('z').assignedStage,null);
});
test('非法时长、空池、非远程、重复和无效阈值拒绝',()=>{
  for(const value of [0,-1,Infinity,NaN])assert.throws(()=>new ArmsRace(value));
  for(const row of [{weaponPool:[]},{weaponPool:['knife']},{weaponPool:['beam']},
    {weaponPool:['g18','g18']},{killsRequired:0},{attachmentCount:-1}])
    assert.throws(()=>new ArmsRace(300,{...cfg,stages:[{...cfg.stages[0],...row}]}));
});
