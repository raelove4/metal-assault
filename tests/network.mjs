// Node.js 24：在本机启动真实 Colyseus 服务端，两个独立进程使用项目的客户端模块。
// 无在线账号、数据库或公网请求；不需要浏览器/渲染。本测试用 SDK 0.15.28（开发依赖）。
import assert from 'node:assert/strict';
import { fork, spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { registerHooks } from 'node:module';
import { NETWORK_CONFIG as cfg, resolveMatchEndpoint } from '../js/config/networkConfig.js';

async function until(fn, msg, timeout = 6000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const val = await fn();
    if (val) return val;
    await sleep(25);
  }
  throw Error('等待超时：' + msg);
}
if (process.argv[2] === '--client') {
  const endpoint=process.argv[3], name=process.argv[4];
  // 用锁文件中的真实 SDK 替代原 CDN 的等版本入口。
  registerHooks({resolve(s,c,next){
    if (s==='https://esm.sh/colyseus.js@0.15') return {
      url:new URL('../server/node_modules/colyseus.js/build/esm/index.mjs',import.meta.url).href,shortCircuit:true
    };
    return next(s,c);
  }});
  const store=new Map([['ma_player_uid','task12-'+name]]);
  store.set('ma_h5_look_v1:guest',JSON.stringify(name==='甲'
    ? {preset:'ridge',pack:'radio',hairColor:'silver',pending:true}
    : {preset:'field',hat:'cap',mark:'paint'}));
  let lost=[];
  globalThis.window={location:{hostname:'localhost',protocol:'http:',port:'',search:'?server='+encodeURIComponent(endpoint)},dispatchEvent(e){
    if(e.type==='ma:room-disconnected'){
      lost.push(e.detail.code);
      state.isOnline=false; // 浏览器 UI 会回大厅，本测试只运行客户端状态机
    }
  }};
  globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
  globalThis.document={getElementById(){return null;}};
  globalThis.fetch=async()=>{throw Error('测试客户端不应请求公网账号 API');};
  const net=await import('../js/net/network.js');
  const {state}=await import('../js/state.js');
  const {initOnlineMatchState}=await import('../js/core/world.js');
  const {getProfile}=await import('../js/core/progression.js');
  getProfile().weaponKills={m4a1:10000};
  Object.assign(state.presets[0],{primaryId:'m4a1',attachments:{muzzle:'suppressor',underbarrel:'grip',magazine:'ext_mag'},perks:{slot1:'ghost'},gadgetId:'adrenaline'});
  let attached, first, booted=0,launchId=0;
  const snapshot=()=>{
    const room=attached;
    return {damage:state.floatTexts.map(t=>t.text),me:state.player?.id, sid:room?.sessionId, isOnline:state.isOnline,
      room:room?.roomId, connected:net.currentRoom===room, booted, first,
      result:state.matchResult?.winner, screenState:state.matchState, lost,
      rows:state.fighters.map(f=>({id:f.id,name:f.name,look:f.appearance,remote:f.isRemote,pose:f.castPose,flags:f.motionFlags,parts:f.visualParts,reveal:f.radarRevealTimer,recoil:f.recoilOffset,weapon:f.weapon?.id,x:f.x,y:f.y,netX:f.netX,netY:f.netY,team:f.team,alive:f.alive})),
      players:room&&net.currentRoom===room?[...(room.state.players||[])].map(([sid,p])=>({sid,appearance:p.appearance,x:p.x,y:p.y,name:p.name,team:p.team,ping:p.ping})):[]};
  };
  async function enter(type,args) {
    lost=[];booted=0;first=null;state.isOnline=false;
    const room=type==='public'?await net.quickMatch('tdm','port_s',false,name):
      type==='create'?await net.createPrivateRoom(args.mode??'tdm','port_s','',name):await net.joinRoomById(args.room,name);
    attached=room;
    const start=st=>{
      if(!['countdown','playing'].includes(st.matchState)||!st.players?.has(room.sessionId))return;
      if(booted) return;
      booted++;
      const expected=st.players.get(room.sessionId);
      const serverPos=[expected.x,expected.y];
      assert(initOnlineMatchState(room));
      first={server:serverPos,client:[state.player.x,state.player.y]};
      // 重复到达的开局事件不能创建新的角色或注册重复处理器。
      const me=state.player;
      assert(initOnlineMatchState(room));
      assert.equal(state.player,me);
    };
    room.onStateChange(start);
    room.onMessage('match_start',()=>start(room.state));
    room.onMessage('player_left',()=>{});
    if(room.state?.players?.has(room.sessionId))start(room.state);
    return {room:room.roomId, sid:room.sessionId};
  }
  process.on('message',async m=>{
    try {
      const {cmd,args}=m;
      let data;
      if(cmd==='enter')data=await enter(args.kind,args);
      else if(cmd==='stage'){
        await until(()=>state.matchState==='playing' && state.player?.stageKit &&
          !state.player.awaitingKit && state.player.alive && state.player.deaths===args.deaths &&
          state.player.weaponIdx===args.slot,'军备快照');
        const f=state.player,w=f.weapon;
        assert.equal(f.weapons.filter(Boolean).length,2);
        assert.equal(f.ammo[f.weaponIdx],w.mag);
        assert.equal(f.perkMods.activeNames.length,0);
        assert.equal(f.grenades,2);assert.equal(f.gadgetCharges,2);
        data={weapon:w.id,parts:w.visualParts,other:state.fighters.find(p=>p.isRemote)?.weapon?.id};
      }
      else if(cmd==='take'){
        const point=state.weaponPoints[0];assert(point);
        net.combatAction('take_weapon',{id:point.id,generation:point.generation,life:state.player.deaths});
        await until(()=>state.weaponPoints[0].until>0 && attached.combatSeq>0,'争抢冷却');
        await sleep(120);
        const f=state.player;
        assert.equal(f.weaponIdx,2);
        if(f.tempGuns[0]){
          assert.equal(f.weapons[0].id,'rpg');assert.deepEqual([f.ammo[0],f.reserveAmmo[0]],[1,1]);
          data=true;
        }else data=false;
      }
      else if(cmd==='usePickup'){
        const f=state.player;
        net.combatAction('switch_weapon',{slot:0});
        await until(()=>f.weaponIdx===0,'切换 RPG');
        await sleep(230);
        net.sendShootEvent({angle:-Math.PI/2,weaponId:'rpg',launchId:++launchId});
        await until(()=>f.ammo[0]===0,'发射一枚火箭弹');
        const prev=net.currentRoom;
        f.ammo[0]=9;f.reserveAmmo[0]=9;
        f.meleeCooldown=9;f.gadgetCd=9;f.grenadeCd=9;f.ap=-9;
        prev.connection.close();
        await until(()=>net.currentRoom&&net.currentRoom!==prev&&f.ammo[0]===0,'重连恢复已发射状态',8500);
        attached=net.currentRoom;
        attached.onMessage('player_left',()=>{});
        assert.equal(f.ap,attached.state.players.get(attached.sessionId).ap);
        assert.deepEqual([f.meleeCooldown,f.gadgetCd,f.grenadeCd],[0,0,0]);
        assert.equal(f.weapon.id,'rpg');assert.equal(f.reserveAmmo[0],1);
        net.combatAction('reload');
        await until(()=>f.ammo[0]===1 && f.reserveAmmo[0]===0,'装填剩余一发');
        console.log('PASS 临时 RPG 切换、射击扣弹、短断线恢复、装填');
      }
      else if(cmd==='refresh'){
        await until(()=>state.weaponPoints[0].generation===2&&!state.weaponPoints[0].until,'服务端刷新');
        assert.equal(state.weaponPoints[1].generation,1);
      }
      else if(cmd==='crossLife'){
        const prev=net.currentRoom;
        prev.send('fixture_stage_death',{advance:true});
        await until(()=>!state.player.alive,'跨生命断线');
        prev.connection.close();
        await until(()=>net.currentRoom&&net.currentRoom!==prev&&state.player.alive&&!state.player.awaitingKit,'跨生命重连',8500);
        attached=net.currentRoom;
        attached.onMessage('player_left',()=>{});
        const me=()=>state.arms?.players.find(p=>p.id===attached.sessionId);
        await until(()=>me()?.life===3&&me().alive,'重生阶段同步');
        assert.equal(me().assignedStage,2);assert.equal(me().pending,false);
        attached.send('grenade',{epoch:2,seq:99,angle:0,launchId:999});
        attached.send('resume_fields');
        await sleep(150);assert.equal(attached.combatSeq,0);assert.equal(state.player.grenades,2);
      }
      else if(cmd==='stageDeath')attached.send('fixture_stage_death',args);
      else if(cmd==='hitTest'){
        for(let i=0;i<14;i++){
          net.sendShootEvent({x:100,y:100,angle:0,launchId:++launchId,weaponId:'m4a1'});

          await sleep(150);
        }
      }
      else if(cmd==='start')net.sendStartPrivate();
      else if(cmd==='snapshot')data=snapshot();
      else if(cmd==='radar'){
        if(args.id==='deagle'){net.combatAction('switch_weapon',{slot:2});await sleep(170)}
        net.sendShootEvent({x:100,y:100,angle:-1.57,weaponId:args.id,launchId:++launchId,revealSec:99});
      }
      else if(cmd==='parts'){
        net.combatAction('switch_weapon',{slot:0});await sleep(220);
        state.player.weaponIdx=0;state.player.weapon.visualParts=11;state.player.gadgetCastTimer=.5;state.player.gadgetCastTotal=1;
        net.sendPlayerSync(state.player);
        net.combatAction('use_gadget',{facing:1});
      }
      else if(cmd==='move'){
        state.player.gadgetCastTimer=0;state.player.weaponIdx=3;state.player.meleeSlashTimer=.14;state.player.onLadder=true;state.player.onGround=false;state.player.reloadTimer=.4;
        state.player.x=args.x;state.player.y=args.y;
        state.player.vx=args.vx??0;state.player.vy=0;state.player.aimAngle=1.23456;
        net.sendPlayerSync(state.player,{moveX:1});
        await sleep(190);net.sendPlayerSync(state.player);await sleep(220);
      } else if(cmd==='interpolate'){
        const f=state.fighters.find(p=>p.id===args.sid);
        assert(f?.isRemote);
        const prev=f.x;
        for(let i=0;i<35;i++) f.update(1/60,{},[]);
        data={prev,v:f.x,target:f.netX};
      } else if(cmd==='ping')net.sendPing(Date.now()-30,73);
      else if(cmd==='leave'){
        if(['playing','countdown','round_end'].includes(net.currentRoom?.state?.matchState)){
          const {requestExit}=await import('../js/shared/recovery.js');
          globalThis.confirm=()=>true;
          assert(await requestExit(net.currentRoom));
        }
        await net.leaveRoom();state.isOnline=false;
      } else if(cmd==='recover'){
        const previous=net.currentRoom;
        const me=state.player;
        const ammo=me.ammo[0];
        assert.equal(ammo,me.weapons[0].mag-1);
        me.ammo[0]=0;
        previous.connection.close();
        await until(()=>net.currentRoom&&net.currentRoom!==previous,'恢复原房间',9000);
        attached=net.currentRoom;
        assert.equal(previous.sessionId,attached.sessionId);
        assert.equal(state.player,me);
        await until(()=>me.ammo[0]===ammo&&me.weaponIdx===0,'重连还原弹药和手持武器');
        data=snapshot();
      } else if(cmd==='disconnect'){
        const room=net.currentRoom;assert(room);
        room.connection.close(4001,'test-lost');
        await until(()=>net.currentRoom===null,'被动关闭后清除引用');
      } else if(cmd==='rapidRejoin'){
        const closing=net.leaveRoom();
        data=await enter('create',{});
        await closing;
        assert(net.currentRoom&&net.currentRoom.roomId===data.room);
      } else if(cmd==='uid')store.set('ma_player_uid',args.uid);
      else if(cmd==='exit'){
        await net.leaveRoom();
        process.send({id:m.id,data:true},()=>process.exit(0));return;
      } else throw Error(cmd);
      process.send({id:m.id,data});
    } catch (err) {process.send({id:m.id,error:err.stack||String(err)});}
  });
  process.send({ready:true});
} else {
  const {MatchRoom}=await import('../server/rooms/MatchRoom.js');
  // 覆盖值真正被房间消费，不只是配置表中的数字。
  const saved=structuredClone(cfg.sync);
  Object.assign(cfg.sync,{patchIntervalMs:81,simulationIntervalMs:47,maxSimulationStepSec:0.05});
  const record={};
  const dummy=Object.create(MatchRoom.prototype);
  Object.assign(dummy,{clients:[],setState(s){this.state=s;},setPatchRate(v){record.patch=v;},
    setSimulationInterval(fn,v){record.sim=v;record.tick=fn;},onMessage(){},clock:{}});
  dummy.onCreate({modeId:'solo'});
  assert.equal(record.patch,81);assert.equal(record.sim,47);
  assert.equal(dummy.seatReservationTime, Number(process.env.COLYSEUS_SEAT_RESERVATION_TIME || cfg.server.seatReservationSec));
  dummy.state.matchState='playing';
  dummy.botSim.step=dt=>{record.dt=dt;};
  record.tick(499);assert.equal(record.dt,0.05);
  Object.assign(cfg.sync,saved);
  assert.equal(resolveMatchEndpoint({hostname:'localhost',search:''}),cfg.endpoints.localMatchBase);
  assert.equal(resolveMatchEndpoint({hostname:'example.test',search:''}),cfg.endpoints.matchBase);
  assert.equal(resolveMatchEndpoint({hostname:'example.test',search:'?server=ws%3A%2F%2F127.0.0.1%3A2999'}),'ws://127.0.0.1:2999');
  // 在隔离测试服缩短交战距离，保留真实房间、射速、飞行与伤害判定。
  const server=spawn(process.execPath,['--input-type=module','-e',`
    // 仅缩短测试房间总保留时间。
    import {recoveryPolicy} from './js/shared/recovery.js';
    recoveryPolicy.hold.tdm=3;
    import {GAME_MODES} from './js/config/modes.js';
    GAME_MODES.tdm.teamSize=1;
    // 仅本机测试子进程启用，生产房间不注册测试消息。
    const {GAMEPLAY_CONFIG}=await import('./js/config/gameplay.js');
    const {MatchRoom}=await import('./server/rooms/MatchRoom.js');
    const create=MatchRoom.prototype.onCreate;
    MatchRoom.prototype.onCreate=function(options){
      if(options.modeId!=='arms_race')return create.call(this,options);
      // 双端测试夹具的首个点位覆盖两名出生玩家，缩短刷新时间。
      Object.assign(getMapData('port_s').weaponPickups[0],{x:30,y:510,w:230,h:80,respawnSec:1});
      GAMEPLAY_CONFIG.match.countdownSec=.3;
      GAMEPLAY_CONFIG.fighter.respawnTime=.12;
      const result=create.call(this,options);
      this.onMessage('fixture_stage_death',(cl,d)=>{
        const p=this.state.players.get(cl.sessionId);
        const enemy=[...this.state.players.values()].find(q=>p.team!==q.team);
        if(d.advance)this.state.matchTimeLeft=240;
        this.getMeta(p.id).invulnUntil=0;
        this.applyDamage(enemy,p,9999,'M4A1',false,1,false,null,'m4a1');
      });
      return result;
    };
    import {getMapData} from './js/config/maps.js';
    getMapData('port_s').spawns={blue:[{x:65,y:544}],red:[{x:190,y:544}]};
    await import('./server/index.js');`],
    {cwd:new URL('../',import.meta.url),env:{...process.env,BIND_HOST:'127.0.0.1',MA_ROOM_FIXTURE:'1',PORT:'0',DB_PROVIDER:'memory',MONGODB_URI:''},stdio:['ignore','pipe','inherit']});
  const stopped=once(server,'exit');
  const children=[];
  try {
    const url=await new Promise((res,rej)=>{
      const timer=setTimeout(()=>rej(Error('本机服务器启动超时')),10000);
      let log='';
      server.stdout.on('data',s=>{log+=s;const m=log.match(/ws:\/\/127\.0\.0\.1:(\d+)\s/);
        if(m){clearTimeout(timer);res(m[0].trim());}});
      server.once('exit',()=>{clearTimeout(timer);rej(Error(log));});
    });
    let sequence=0;
    function make(name){
      const child=fork(fileURLToPath(import.meta.url),['--client',url,name],{execArgv:[],stdio:['ignore','inherit','inherit','ipc']});
      children.push(child);
      const pending=new Map();
      const ready=new Promise((res,rej)=>{
        const timer=setTimeout(()=>rej(Error('客户端启动超时')),10000);
        child.on('message',m=>{
          if(m.ready){clearTimeout(timer);res();return;}
          const p=pending.get(m.id);if(!p)return;
          pending.delete(m.id);clearTimeout(p.timer);
          if(m.error)p.reject(Error(m.error));else p.resolve(m.data);
        });
      });
      child.on('exit',(code)=>{for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('客户端已退出 '+code));}pending.clear();});
      const call=async(cmd,args={})=>{
        await ready;
        return new Promise((resolve,reject)=>{
          const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error(name+': '+cmd+' 超时'));},10000);
          pending.set(id,{resolve,reject,timer});child.send({cmd,args,id});
        });
      };
      return {child,call,name};
    }
    const A=make('甲'),B=make('乙');
    const check=async(first,second,custom)=>{
      const f=await first.call('enter',{kind:custom?'create':'public'});
      const s=await second.call('enter',{kind:custom?'join':'public',room:f.room});
      assert.equal(f.room,s.room);assert.notEqual(f.sid,s.sid);
      if(custom){
        await until(async()=> (await second.call('snapshot')).players.some(p=>p.sid===f.sid && p.appearance),'后入房玩家收到房主搭配');
        await first.call('start');
      }
      const started=client=>until(async()=>{
        const snap=await client.call('snapshot');
        return snap.isOnline&&snap.booted===1&&snap.screenState==='playing'&&snap.rows.length===2?snap:null;
      },client.name+' 实际开局');
      const [left,right]=await Promise.all([started(first),started(second)]);
      for(const [snap,other] of [[left,right],[right,left]]){
        for(const row of snap.rows){
          const otherView=other.rows.find(r=>r.id===row.id);
          assert.deepEqual(row.look,otherView.look);
          assert.equal(row.look.preset,'field');
          assert.equal(row.look.pack,'none');
          assert.equal(row.look.hat,row.name==='甲'?'beret':'none');
          assert.equal(row.look.shirt,row.name==='甲'?'jacket':'tank');
          assert.equal('pending' in row.look,false);
        }
        assert.equal(snap.sid,snap.me);
        assert.equal(snap.booted,1);
        assert.equal(new Set(snap.rows.map(r=>r.id)).size,2);
        assert.deepEqual(snap.rows.filter(r=>!r.remote).map(r=>r.id),[snap.sid]);
        assert.deepEqual(snap.rows.filter(r=>r.remote).map(r=>r.id),[other.sid]);
        assert.deepEqual(snap.first.client,snap.first.server,'自身出生位置必须来自服务器快照');
      }
      // 两个方向都有真实 WebSocket 更新；不等待首个重生。
      for(const [send,receive,id] of [[first,second,f.sid],[second,first,s.sid]]){
        const snap=await receive.call('snapshot');
        const remote=snap.rows.find(r=>r.id===id);
        const target={x:Math.round(remote.x)+105,y:Math.round(remote.y),vx:0};
        await send.call('radar',{id:'m4a1'});
        await until(async()=> (await receive.call('snapshot')).rows.some(r=>r.id===id&&r.recoil===3.5&&r.reveal===0),'消音器不暴露');
        await send.call('radar',{id:'deagle'});
        await until(async()=> (await receive.call('snapshot')).rows.some(r=>r.id===id&&Math.abs(r.reveal-0.77)<1e-6),'幽灵天赋与不可装消音器的手枪');
        await send.call('parts');
        await until(async()=> (await receive.call('snapshot')).rows.some(r=>r.id===id&&r.pose>0&&r.parts===10),'远端配件');
        await send.call('move',target);
        await until(async()=> (await receive.call('snapshot')).rows.some(r=>r.id===id&&r.netX>remote.x+3&&r.netX<target.x-10&&r.netY===544&&r.flags===65&&r.parts===10&&r.weapon==='m4a1'),'远端移动和动作标记');
        const visual=await receive.call('interpolate',{sid:id});
        assert(Math.abs(visual.v-visual.target)<1.5,JSON.stringify(visual));
      }
      if(custom&&first===A){
        await sleep(1500);
        const victim=async()=> (await first.call('snapshot')).rows.find(r=>r.id===s.sid);
        const before=(await victim()).look;
        await first.call('hitTest',{id:s.sid});
        await until(async()=>!(await victim()).alive,'阵亡');
        await until(async()=>(await victim()).alive,'复活',8500);
        assert.deepEqual((await victim()).look,before);
        for(const client of [first,second]){
          const damage=(await client.call('snapshot')).damage.map(t=>t.replace(/^爆头 /,'')).filter(t=>t.startsWith('-'));
          assert.equal(damage.reduce((sum,t)=>sum+Math.round(-Number(t)*10),0),1000,'双方客户端只显示实际扣血量');
        }
        console.log('PASS 真人互打，双方飘字总和均与实际扣血一致');
        console.log('PASS 双端外观一致，后加入与复活保留搭配');
      }
      await first.call('ping');
      await until(async()=> (await second.call('snapshot')).players.some(p=>p.sid===f.sid&&p.ping===73),'RTT 上报');
      if(!custom&&first===A){
        const resumed=await second.call('recover');
        assert.equal(resumed.sid,s.sid);assert.equal(resumed.rows.length,2);
        assert.deepEqual(resumed.lost,[]);
        console.log('PASS 短断线返回原房间并保留角色');
      }
      // 不可恢复的异常退出等待服务器释放预留席位。
      if(!custom&&first===A){
        await second.call('disconnect');
        const lose=await second.call('snapshot');
        assert.equal(lose.connected,false);assert.deepEqual(lose.lost,[4001]);
      }else await second.call('leave');
      const end=await until(async()=>{const snap=await first.call('snapshot');
        return snap.screenState==='ended'&&snap.rows.length===1?snap:null;},'退出者移除和比赛结束',11000);
      assert.equal(end.result,left.rows.find(r=>r.id===left.sid).team);
      await first.call('leave');
      assert.deepEqual((await first.call('snapshot')).lost,[],'主动退出不触发被动断线提示');
      console.log('PASS',custom?'自定义':'匹配',first.name+'→'+second.name,'唯一角色、双向移动、出生位置、Ping、离线移除');
    };
    if(!process.argv.includes('--stage-only')){
    await check(A,B,false); await check(B,A,false);
    await check(A,B,true); await check(B,A,true);

    // 游客本机 UID 相同也不能顶掉另一连接。
    await A.call('uid',{uid:'duplicate-test'});
    await B.call('uid',{uid:'duplicate-test'});
    const old=await A.call('enter',{kind:'create'});
    const replacement=await B.call('enter',{kind:'join',room:old.room});
    assert.notEqual(old.sid,replacement.sid);
    await until(async()=> (await B.call('snapshot')).players.length===2,'两个独立游客');
    assert.deepEqual((await A.call('snapshot')).lost,[]);
    await A.call('leave');
    const fresh=await B.call('rapidRejoin');
    assert.notEqual(fresh.room,replacement.room);
    await until(async()=>{const s=await B.call('snapshot');return s.connected&&s.players.length===1&&s.players[0].sid===fresh.sid;},'快速重新入房仍绑定新连接');
    await B.call('leave');
    console.log('PASS 同本机 UID 的游客连接互不影响；连续离房/入房安全');
    }
    const ar=await A.call('enter',{kind:'create',mode:'arms_race'});
    await B.call('enter',{kind:'join',room:ar.room});
    await until(async()=> (await A.call('snapshot')).players.length===2,'军备双端入场');
    await A.call('start');
    const initial=await A.call('stage',{deaths:0,slot:2});
    assert(['g18','deagle'].includes(initial.weapon));
    await B.call('stage',{deaths:0,slot:2});
    const wins=await Promise.all([A.call('take'),B.call('take')]);
    assert.equal(wins.filter(Boolean).length,1);
    await Promise.all([A.call('refresh'),B.call('refresh')]);
    await (wins[0]?A:B).call('usePickup');
    if(wins[1]){
      await B.call('stageDeath',{advance:false});
      await B.call('stage',{deaths:1,slot:2});
    }
    console.log('PASS 双端武器点唯一领取、独立刷新与临时武器同步');
    await A.call('stageDeath',{advance:false});
    const same=await A.call('stage',{deaths:1,slot:2});
    assert.equal(initial.weapon,same.weapon);
    await A.call('crossLife');
    const upgraded=await A.call('stage',{deaths:2,slot:0});
    assert(['mp5','vector','m870'].includes(upgraded.weapon));
    await until(async()=> (await B.call('snapshot')).rows.some(p=>p.remote&&p.weapon===upgraded.weapon),'军备远端武器更新');
    console.log('PASS 军备双端副武器出生、原枪重生、跨阶段改主武器及远端同步');
    await Promise.all([A.call('exit'),B.call('exit')]);
  } finally {
    for(const child of children)if(child.exitCode===null)child.kill('SIGKILL');
    if(server.exitCode===null)server.kill('SIGKILL');
    await stopped;
  }
}
