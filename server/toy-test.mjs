// Standalone integration test. Only a throwaway local MongoDB on port 27179.
import assert from 'node:assert/strict';
import express from 'express';
import {createLocalJWKSet,generateKeyPair,exportJWK,SignJWT} from 'jose';
import {presets} from '../js/config/outfits.js';
import {randomUUID} from 'node:crypto';
const online=process.argv.includes('--online');
process.env.TOY_ONLINE=online?'1':'0';
const origin='https://example.test';
Object.assign(process.env,{DB_PROVIDER:'mongodb',MONGODB_URI:'mongodb://127.0.0.1:27179',
 MONGODB_DB:'toy_test_'+randomUUID().replaceAll('-',''),TOY_ORIGIN:origin,TOY_ID:'demo'});
const {mountToyIdentity}=await import('./services/toyIdentity.js');
const {accountDatabase,getSessionByToken,loginAccount}=await import('./services/auth.js');
const {privateKey,publicKey}=await generateKeyPair('ES256');
const keys=createLocalJWKSet({keys:[await exportJWK(publicKey)]});
const now=Math.floor(Date.now()/1000);
const sign=(patch={},key=privateKey)=>new SignJWT({iss:'https://api.bilibili.com/x/toy',
 aud:'toy:demo',sub:'private-test-subject',iat:now,exp:now+600,jti:randomUUID(),...patch})
 .setProtectedHeader({alg:'ES256'}).sign(key);
const app=express();
app.use(express.json());
for(const id of ['demo','other','']){
 process.env.TOY_ID=id;
 const router=express.Router();mountToyIdentity(router,keys);app.use('/'+(id||'disabled'),router);
}
process.env.TOY_ID='demo';
const server=app.listen(0,'127.0.0.1');
await new Promise(r=>server.once('listening',r));
const db=await accountDatabase(),accounts=db.collection('accounts');
const post=async(path,body={},token='',status=200,id='demo',source=origin,method='POST')=>{
 const res=await fetch('http://127.0.0.1:'+server.address().port+'/'+id+'/api/toy/'+path,
  {method,headers:{origin:source,'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify(body)});
 const text=await res.text();
 assert.equal(res.status,status,path+' '+text.slice(0,65));
 if(status===403&&source!==origin)assert(!res.headers.has('access-control-allow-origin'));
 if(status===204)assert.equal(res.headers.get('access-control-allow-origin'),origin);
 return text?JSON.parse(text):null;
};
try{
 await post('login',{},'',503,'disabled');
 await post('login',{},'',403,'demo',origin+'.invalid');
 await post('login',{},'',204,'demo',origin,'OPTIONS');
 await post('login',{uid:'fake',token:await sign()},'',400);
 for(const patch of [{exp:now-1},{exp:undefined},{sub:''},{sub:4},{aud:'toy:else'},{aud:['toy:demo']},{iss:'wrong'},{iat:now+80},{nbf:now+100},{exp:now+9999},{jti:null}])
  await post('login',{token:await sign(patch)},'',401);
 for(const token of ['a.b.c','',await sign({},(await generateKeyPair('ES256')).privateKey),
   await new SignJWT({}).setProtectedHeader({alg:'HS256'}).sign(new Uint8Array(32))])
  await post('login',{token},'',401);
 assert.equal(await accounts.countDocuments(),0);
 const jwt=await sign(),a=await post('login',{token:jwt}),uid=a.account.uid;
 assert.equal(a.profile.uid,uid);assert.equal(a.account.appearance,null);
 assert(!JSON.stringify(a).includes('private-test-subject'));
 await post('login',{token:jwt},'',409);
 const doc=await accounts.findOne({uid});
 assert(!doc.passwordHash&&!doc.token&&!JSON.stringify(doc).includes(a.token)&&!JSON.stringify(doc).includes('private-test-subject'));
 assert(!(await loginAccount({username:doc.username,password:'test'})).ok);
 assert.equal(a.online,online);
 assert.equal((await getSessionByToken(a.token))?.account.uid,online?uid:undefined);
 await post('session',{},jwt,401);
 await post('appearance',{uid,appearance:{}},a.token,400);
 await post('avatar',{uid,avatarId:'vanguard',avatarUrl:'https://invalid.test'},a.token,400);
 await post('avatar',{uid,avatarId:'vanguard'},a.token);
 const look=(await post('appearance',{uid,appearance:presets.field,credits:999},a.token)).appearance;
 await post('purchase',{uid},a.token,403);
 const other=await post('login',{token:await sign({sub:'different'})});
 assert.notEqual(other.account.uid,uid);
 await post('appearance',{uid,appearance:look},other.token,409);
 await db.collection('profiles').updateOne({uid},{$set:{credits:4321}});
 const fresh=await sign({jti:undefined}),b=await post('login',{token:fresh});
 await post('login',{token:fresh},'',409);
 assert.equal(b.account.uid,uid);assert.equal(b.profile.credits,4321);assert.deepEqual(b.account.appearance,look);
 await post('session',{},a.token,401);await post('logout',{},a.token,401);
 await post('session',{},b.token);
 await post('session',{},b.token,401,'other');
 const second=await post('login',{token:await sign({aud:'toy:other'})},'',200,'other');
 assert.notEqual(second.account.uid,uid);
 await post('logout',{},b.token);await post('session',{},b.token,401);
 const pair=await Promise.all([1,2].map(async()=>post('login',{token:await sign({sub:'race'})})));
 assert.equal(pair[0].account.uid,pair[1].account.uid);
 assert.equal(await accounts.countDocuments(),4);
 assert.equal(await db.collection('profiles').countDocuments(),4);
 await accounts.updateOne({uid:other.account.uid},{$set:{toyUntil:new Date(0)}});
 await post('session',{},other.token,401);
 console.log('PASS ES256, claims, CORS, replay, Mongo ownership, concurrent login, session rotation, logout, expiry');
 if(online)await import('./toy-online-test.mjs').then(m=>m.test({sign,post,db,origin,loginPort:server.address().port}));
 else if(process.argv.includes('--browser'))await import('../tools/toy-browser.mjs').then(m=>m.test(sign,'http://127.0.0.1:'+server.address().port+'/demo'));
}catch(e){console.error(e);process.exitCode=1}
finally{await db.dropDatabase();server.close();process.exit(process.exitCode||0)}
