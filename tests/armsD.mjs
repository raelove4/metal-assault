import test from 'node:test';
import assert from 'node:assert/strict';
import {GAME_MODES} from '../js/config/modes.js';
import {PROTOCOL} from '../js/shared/version.js';
import {MatchRoom} from '../server/rooms/MatchRoom.js';
import {fight,prepare} from '../server/game/armsBot.js';
import {GADGETS_DB} from '../js/config/perks.js';
function scene(){
  const r=Object.create(MatchRoom.prototype),events={},out=[];
  const clock={setInterval(fn){return {fn,clear(){}}},setTimeout(fn){r.next=fn}};
  Object.assign(r,{clients:[],clock,setState(s){this.state=s},setPatchRate(){},onMessage(k,h){events[k]=h},
    lock(){},broadcast(){},broadcastPatch(){},setSimulationInterval(fn){r.tick=fn}});
  assert(GAME_MODES.arms_race.enabled);
  r.onCreate({modeId:'arms_race',mapId:'port_s',isPrivate:true});
  const cl={sessionId:'a',send(k,d){if(k==='combat_state')out.push(structuredClone(d))}};
  r.onJoin(cl,{},r.onAuth(cl,{protocol:PROTOCOL}));r.clients.push(cl);
  events.add_bot(cl,{team:'red'});events.start_private(cl);
  const a=r.state.players.get('a'),m=r.getMeta('a');
  const fake={primaryId:'rpg',armorId:'heavy',perks:{slot1:'ghost'},gadgetId:'repair',throwableId:'antiTank'};
  events.set_loadout(cl,fake);assert(!m.combat);
  while(r.state.matchState==='countdown')r.gameTickTimer.fn();
  const c=m.combat,b=[...r.botSim.bots.values()][0];
  r.tick(20);
  const p=r.state.players.get(b.id),meta=r.getMeta(p.id),kit=meta.combat;
  return {r,p,b,a,m,c,events,out,cl,meta,kit};
}
test('协议和生命校验，重发不扣弹，旧移动和武器包不推进确认号',()=>{
  const {r,c,m,events,cl,out}=scene();
  assert.throws(()=>r.onAuth(cl,{protocol:PROTOCOL-1}),/版本/);
  for(const epoch of [undefined,0,2]){
    for(const k of ['switch_weapon','take_weapon','shoot','roll','reload','use_gadget','grenade','sync'])
      events[k](cl,{epoch,angle:0,moveX:1,seq:100,launchId:100,weaponId:c.guns[2].id});
  }
  assert.equal(c.ack,0);assert(!m.input);assert.equal(c.grenades,2);
  m.throwableId='frag';const d={epoch:1,seq:1,angle:0,launchId:1};
  events.grenade(cl,d);c.throwAt=0;
  events.grenade(cl,{...d,launchId:2});assert.equal(c.grenades,1);
  c.ready=Date.now()+5000;c.throwAt=c.ready;c.reload=c.ready;
  events.resume_fields(cl);events.resume_fields(cl);
  const x=out.at(-1);
  assert(x.version>out.at(-2).version&&x.gadgetCd>4&&x.grenadeCd>4&&x.reload>4);
  assert.equal(x.melee,0);assert.equal(x.swap,0);assert.equal(x.epoch,1);assert.equal(c,m.combat);
});
test('双端同一阶段版本，私有弹药不外发，失联真实重生幂等',()=>{
  const {r,c,m,a,p,events,cl}=scene();
  const rows=[];r.broadcast=(k,d)=>{if(k==='arms_state')rows.push(d)};
  for(let i=0;i<4;i++)r.arms.credit(a.id,290);
  r.arms.sync(r);r.arms.sync(r);assert.equal(rows.length,1);
  r.arms.sync(r,{send:(k,d)=>rows.push(d)});
  assert.deepEqual(rows[1],rows[0]);const me=rows[0].players.find(x=>x.id===a.id);
  assert(me.pending&&me.progress===1&&me.effective===2&&me.assignedStage===1&&!('ammo' in me));
  r.clients.length=0;m.invulnUntil=0;
  r.applyDamage(p,a,9999,'M4A1',false,1,false,null,'m4a1');
  assert(!a.alive);r.next();const next=m.combat;r.next();events.resume_fields(cl);
  assert(a.alive&&next===m.combat&&c!==next&&next.epoch===2);
  assert.equal(r.arms.players.get(a.id).progress,1);assert(!r.arms.players.get(a.id).pending);
});
test('Bot 顺路拾取，近墙拒射、远距 RPG、有限装填、近战与死亡清理',()=>{
  const {r,p,b,a,kit:c,meta}=scene();
  const q=r.weaponPoints.points[0];
  Object.assign(p,{x:q.x,y:q.y});Object.assign(b,{x:p.x,y:p.y,onGround:true,aimAngle:0});
  a.x=p.x+320;a.y=p.y;c.thinkAt=Infinity;
  const step=(distance,wall=500)=>fight(r,b,p,{targetDistance:distance,shoot:true},()=>({dist:wall}));
  step(320,65);assert(q.readyAt&&c.slot===2&&c.ammo[0]===1);
  step(320);assert.equal(c.slot,0);c.swap=0;step(320);
  assert.equal(c.ammo[0],0);assert(r.floor.bullets.some(x=>x.w.id==='rpg'));
  step(320);assert(c.reload);c.reload=1;prepare(r,b,p);
  assert.equal(c.ammo[0],1);assert.equal(c.reserve[0],0);
  c.fire=0;step(320);step(320);assert.equal(c.slot,2);assert.equal(c.ammo[0],0);
  step(20);assert(c.melee);
  meta.invulnUntil=0;r.applyDamage(a,p,9999,'M4A1',false,1,false,null,'m4a1');
  r.next();assert(!meta.combat.temporary&&meta.combat.epoch===2&&b.weaponIdx===2);
});
test('Bot 投掷扣量、施法完成与冷却，正常模拟走同一处理器',()=>{
  const {r,p,b,kit:c,meta}=scene();
  meta.throwableId='frag';c.g=GADGETS_DB.stim;c.thinkAt=0;p.hp=50;
  const step=()=>fight(r,b,p,{targetDistance:300},()=>({dist:300}));
  step();assert(c.cast);c.cast=1;prepare(r,b,p);assert(p.hp>50&&c.charges===1&&c.ready>Date.now());
  c.thinkAt=0;step();assert.equal(c.grenades,1);assert(r.floor.grenades.length);
  for(let i=0;i<60;i++)r.tick(16);
  assert.equal(c.grenades,1);
});
test('烟团试射不切火箭筒、不投雷或挥刀',()=>{
 const {r,p,b,a,kit:c,meta}=scene(),q=r.weaponPoints.points[0];
 Object.assign(p,{x:q.x,y:q.y});Object.assign(b,{x:p.x,y:p.y,onGround:true,aimAngle:0});
 a.x=p.x+320;a.y=p.y;meta.throwableId='frag';c.thinkAt=0;
 const grenades=c.grenades;
 for(const d of [320,40]){
  fight(r,b,p,{targetDistance:d,shoot:true,smokeProbe:true},()=>({dist:500}));
  assert(q.readyAt&&c.slot===2&&c.ammo[0]===1);
  assert.equal(c.grenades,grenades);assert(!(c.slashUntil>Date.now()));
 }
});
