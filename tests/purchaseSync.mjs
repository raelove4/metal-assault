import assert from 'node:assert/strict';
process.env.DB_PROVIDER='memory';process.env.MONGODB_URI='';
const store=new Map();
globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)};
globalThis.window={location:{hostname:'localhost',search:''},dispatchEvent(){}};
globalThis.document={getElementById:()=>null};
const api=await import('../server/services/auth.js');
const {loadProfile,saveProfile}=await import('../server/services/db.js');
const client=await import('../js/core/authClient.js');
const game=await import('../js/core/progression.js');
const {state}=await import('../js/state.js');
let uid,drop=0,hold,started;
const orders=[];
globalThis.fetch=async(url,opts)=>{
 if(url.includes('/api/matches/')){
  const profile=await loadProfile(uid);
  return {ok:true,json:async()=>({profile,entry:profile.matchHistory.find(r=>url.endsWith(r.id))})};
 }
 const body=JSON.parse(opts.body);
 let data;
 if(url.endsWith('/register')){
  data=await api.registerAccount(body);
  uid=data.account.uid;
  data.profile.credits=1400;
  await saveProfile(uid,data.profile,0);
 }else if(url.endsWith('/login'))data=await api.loginAccount(body);
 else if(url.endsWith('/purchases')){
  orders.push(body);
  data={ok:true,...await api.purchaseForAccount(uid,body)};
  if(drop>0){drop--;throw Error('响应丢失')}
  if(hold){started.resolve();await hold.promise}
 }else{
  assert(url.endsWith('/sync'));
  assert(!('unlockedWeapons' in body));
  data={ok:true,profile:await api.syncAccountProfile(uid,body)};
 }
 return {ok:true,json:async()=>structuredClone(data)};
};
const p=game.getProfile(),buy=client.purchaseItem;
const credentials=['coin_client','test-local'];
const write=localStorage.setItem;
localStorage.setItem=()=>{throw Error('quota')};
assert(!(await buy('visors:cyan',150)).ok);
assert.equal(p.credits,150);
assert(!game.isCosmeticUnlocked('visors','cyan'));
localStorage.setItem=write;
await client.registerAccountClient(...credentials,'测试');
assert(!game.buyWeapon('mp5'));
assert.equal(p.credits,1400);
drop=2;
assert(!(await buy('visors:violet',250)).ok);
assert.equal(p.credits,1400);
assert.equal((await loadProfile(uid)).credits,1150);
assert.deepEqual(orders[0],orders[1]);
assert((await buy('visors:violet',250)).ok);
assert.deepEqual(orders[0],orders[2]);
assert.equal(p.credits,1150);
assert.equal(p.purchases.length,1);
const {startGame,finalGame,settleGame}=await import('../server/services/matchResults.js');
async function win(){
 const room={botMatch:true,clients:[{sessionId:'a',auth:{identity:{uid}}}],getMeta:()=>({}),
  state:{modeId:'tdm',resolvedMapId:'port_s',blueScore:25,redScore:0,players:new Map([['a',{team:'blue',kills:0}]])}};
 startGame(room);
 await settleGame(finalGame(room,'blue'));
 return new Promise(resolve=>client.readSettlement(room.matchId,result=>resolve(!result.pending)));
}
hold=Promise.withResolvers();started=Promise.withResolvers();
const request=buy('visors:gold',320);
await started.promise;
const sync=win();
hold.resolve();hold=null;
assert((await request).ok);
assert(await sync);
assert.equal(p.credits,1150-320+120);
assert.equal((await loadProfile(uid)).credits,p.credits);
assert(await win());
const after=await buy('avatar:compass',600);
assert(after.ok);
assert.equal(p.credits,950+120+100-600);
assert.equal(p.credits,(await loadProfile(uid)).credits);
drop=2;
assert(!(await buy('visors:crimson',200)).ok);
assert(await client.syncAccountProfileToCloud({immediate:true}));
assert.equal(p.credits,370);
assert.equal(p.purchases.length,4);
hold=Promise.withResolvers();started=Promise.withResolvers();
const delayed=buy('visors:cyan',150);
await started.promise;
client.continueAsGuest();
hold.resolve();
assert(!(await delayed).ok);
assert.equal(p.credits,150);
assert(!game.isCosmeticUnlocked('visors','cyan'));
await client.loginAccountClient(...credentials);
assert.equal(p.credits,220);
assert(game.isCosmeticUnlocked('visors','cyan'));
assert.equal(p.purchases.length,5);
console.log('PASS 游客写失败、两次丢包、同号补查、购买在途战报与升级、切换账号和重登');
