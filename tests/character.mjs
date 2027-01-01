import assert from 'node:assert/strict';
import {normalizeLook} from '../js/render/assets/wardrobe.js';
process.env.DB_PROVIDER='memory';
const {registerAccount,loginAccount,updateAccountAppearance,getSessionByToken,syncAccountProfile}=await import('../server/services/auth.js');
const user={username:'test-operator',password:'test-game-01'};
const a=await registerAccount(user),b=await registerAccount({...user,username:'other-operator'});
const uid=a.account.uid;
assert.equal(a.account.appearance,null);
const look=normalizeLook({preset:'ridge',hairColor:'silver'});
assert.deepEqual((await updateAccountAppearance(uid,{...look,hp:999,team:'red',model:'bot'})).appearance,look);
for(const invalid of [null,{}, {...look,hat:'x'}, {...look,preset:'constructor'}]){
  assert.equal((await updateAccountAppearance(uid,invalid)).ok,false);
}
await syncAccountProfile(uid,{revision:a.profile.revision,appearance:null});
assert.deepEqual((await getSessionByToken(a.token)).account.appearance,look);
assert.equal((await getSessionByToken(b.token)).account.appearance,null);
const login=await loginAccount(user);
assert.deepEqual(login.account.appearance,look);
assert.equal(login.profile.credits,a.profile.credits);
assert.equal((await updateAccountAppearance(uid,normalizeLook())).ok,true);
assert.deepEqual((await getSessionByToken(login.token)).account.appearance,normalizeLook());
console.log('PASS 注册、外观白名单、账号隔离、战绩同步、重新登录和换装');
const {mask,...v1}=look;
assert.deepEqual((await updateAccountAppearance(uid,v1)).appearance,look);
assert.equal((await updateAccountAppearance(uid,{...look,mask:'unknown'})).ok,false);
for(const preset of ['dune','polar','tide']){
 const next=normalizeLook({preset,hat:'watch',mark:'tape',mask:'filter'});
 assert.equal((await updateAccountAppearance(uid,next)).ok,false);
 assert.deepEqual((await loginAccount(user)).account.appearance,look);
}
