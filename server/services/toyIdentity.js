// Identity only. No game reward, session token, subject or public profile supplied by a
// browser can establish ownership. The verification endpoint and algorithm are fixed.
import {createRemoteJWKSet,jwtVerify} from 'jose';
import {createHash,randomBytes} from 'node:crypto';
import {accountDatabase,checkAppearance,initialProfile,createToken} from './auth.js';
import {loadProfile} from './db.js';
import {advanceSession,rotateLogin} from './sessions.js';
import {canUseAvatar} from '../../js/config/ranks.js';

const issuer='https://api.bilibili.com/x/toy';
const official=createRemoteJWKSet(new URL(issuer+'/open/identity/jwks'),{
  timeoutDuration:5000,cooldownDuration:30000,cacheMaxAge:600000
});
const digest=(...fields)=>createHash('sha256').update(JSON.stringify(fields)).digest('hex');
const text=x=>typeof x==='string'&&x.length<=512&&!!x.trim();
const deny=(status,code)=>{throw Object.assign(Error(code),{toyStatus:status,code})};
export async function verifyIdentity(token,id,keys=official){
  if(typeof token!=='string'||token.length>8192||!token)deny(401,'invalid_identity');
  const audience='toy:'+id;
  let claims;
  try{
    ({payload:claims}=await jwtVerify(token,keys,{algorithms:['ES256'],issuer,audience,
      requiredClaims:['sub','exp'],clockTolerance:0}));
  }catch(e){
    if(e.code==='ERR_JWKS_TIMEOUT'||e.code==='ERR_JWKS_INVALID'||e instanceof TypeError)
      deny(503,'verification_unavailable');
    deny(401,'invalid_identity');
  }
  const {sub,aud,exp,iat,jti}=claims;
  if(!text(sub)||aud!==audience||!Number.isSafeInteger(exp)||exp>Math.floor(Date.now()/1000)+900||
     (iat!==undefined&&(!Number.isSafeInteger(iat)||iat>Math.floor(Date.now()/1000)+30||iat>=exp))||
     (jti!==undefined&&!text(jti)))deny(401,'invalid_identity');
  // Without jti deduplicate the signed input, independent of signature encoding.
  const once=jti===undefined?digest(audience,'jwt',token.slice(0,token.lastIndexOf('.'))):digest(audience,'jti',jti);
  return {key:digest(issuer,audience,sub),once,expires:new Date(exp*1000)};
}

async function collections(){
  const db=await accountDatabase();
  const accounts=db.collection('accounts'),profiles=db.collection('profiles'),seen=db.collection('toyIdentityUses');
  await Promise.all([
    accounts.createIndex({toyKey:1},{unique:true,partialFilterExpression:{toyKey:{$type:'string'}}}),
    accounts.createIndex({toySession:1},{unique:true,sparse:true}),
    profiles.createIndex({uid:1},{unique:true}),
    seen.createIndex({expires:1},{expireAfterSeconds:0})
  ]);
  return {accounts,profiles,seen};
}
function view(a){
  return {uid:a.uid,provider:'toy',nickname:a.nickname,avatarId:a.avatarId,
    appearance:a.appearance??null,avatarUrl:'',vehicleCourses:a.vehicleCourses??{}};
}
async function exchange({accounts,profiles,seen},{key,once,expires},id){
  if(+expires<=Date.now())deny(401,'invalid_identity');
  try{await seen.insertOne({_id:once,expires})}
  catch(e){if(e.code===11000)deny(409,'token_used');throw e}
  const now=Date.now(),uid='acc_'+randomBytes(8).toString('hex');
  // A partial unique index is independent of web usernames and legacy empty bindings.
  try{
    await accounts.updateOne({toyKey:key},{$setOnInsert:{toyKey:key,toyScope:id,uid,
      username:'toy_'+uid,nickname:'焰兵'+uid.slice(-6),avatarId:'vanguard',
      initializing:true,sessionVersion:0,createdAt:now}},{upsert:true});
  }catch(e){if(e.code!==11000)throw e}
  const a=await accounts.findOne({toyKey:key,toyScope:id});
  if(!a)deny(503,'account_unavailable');
  const result=await rotateLogin(a.uid,async()=>{
    if(a.initializing){
      // A crash between account creation and profile initialization is retryable.
      await profiles.updateOne({uid:a.uid},{$setOnInsert:initialProfile(a.uid,now)},{upsert:true});
    }
    const profile=await loadProfile(a.uid);
    if(!profile||profile.uid!==a.uid)deny(503,'profile_unavailable');
    const token=createToken(),expiresAt=Date.now()+3600000;
    const saved=await accounts.findOneAndUpdate({uid:a.uid,toyKey:key},
      {$unset:{initializing:1},$inc:{sessionVersion:1},$set:{
        toySession:digest(token),toyUntil:new Date(expiresAt),lastLoginAt:Date.now()}},{returnDocument:'after'});
    if(!saved)deny(503,'account_unavailable');
    advanceSession(a.uid,saved.sessionVersion);
    return {ok:true,token,expiresAt,account:view(saved),profile};
  });
  if(!result)deny(409,'account_busy');
  return result;
}

export function mountToyIdentity(app,keys=official){
  const id=process.env.TOY_ID,origin=process.env.TOY_ORIGIN;
  const enabled=/^[A-Za-z0-9_-]{1,128}$/.test(id||'')&&process.env.DB_PROVIDER==='mongodb'&&
    !!process.env.MONGODB_URI&&/^https:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?$/.test(origin||'');
  let ready;
  app.use('/api/toy',async(req,res)=>{
    res.set('Cache-Control','no-store').vary('Origin');
    if(!enabled)return res.status(503).json({ok:false,code:'not_configured'});
    if(req.headers.origin!==origin)return res.status(403).json({ok:false,code:'origin_denied'});
    res.set({'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'Authorization, Content-Type',
      'Access-Control-Allow-Methods':'POST, OPTIONS'});
    if(req.method==='OPTIONS')return res.sendStatus(204);
    try{
      if(req.method!=='POST'||!req.is('application/json'))deny(400,'invalid_request');
      const body=req.body;
      if(!body||Array.isArray(body)||typeof body!=='object')deny(400,'invalid_request');
      const store=()=>ready??=collections().catch(e=>{ready=null;throw e});
      if(req.path==='/login'){
        if(Object.keys(body).some(k=>k!=='token'))deny(400,'invalid_request');
        const identity=await verifyIdentity(body.token,id,keys);
        return res.json(await exchange(await store(),identity,id));
      }
      const raw=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'')?.[1];
      if(!raw)deny(401,'session_changed');
      const {accounts}=await store();
      const filter={toyScope:id,toySession:digest(raw),toyUntil:{$gt:new Date()}};
      const a=await accounts.findOne(filter);
      if(!a)deny(401,'session_changed');
      if(req.path==='/logout'){
        const row=await accounts.findOneAndUpdate(filter,{$unset:{toySession:1,toyUntil:1},
          $inc:{sessionVersion:1}},{returnDocument:'after'});
        if(row)advanceSession(row.uid,row.sessionVersion);
        return res.json({ok:true});
      }
      if(req.path==='/session')return res.json({ok:true,uid:a.uid});
      if(!['/appearance','/avatar'].includes(req.path))deny(403,'scope_denied');
      if(body.uid!==a.uid)deny(409,'account_changed');
      const profile=await loadProfile(a.uid);
      if(!profile)deny(503,'profile_unavailable');
      let update;
      if(req.path==='/appearance'){
        const checked=checkAppearance(profile,body.appearance);
        if(!checked.ok)deny(400,'invalid_appearance');
        update={appearance:checked.appearance};
      }else{
        if(body.avatarUrl||typeof body.avatarId!=='string'||!canUseAvatar(body.avatarId,profile.level,profile.rewardBook))
          deny(400,'invalid_avatar');
        update={avatarId:body.avatarId};
      }
      // Recheck the exact session in the write, even if the account rotated during I/O.
      const saved=await accounts.findOneAndUpdate({...filter,toyUntil:{$gt:new Date()}},{$set:update},{returnDocument:'after'});
      if(!saved)deny(401,'session_changed');
      res.json({ok:true,account:view(saved),...update});
    }catch(e){
      res.status(e.toyStatus||503).json({ok:false,code:e.toyStatus?e.code:'service_unavailable'});
    }
  });
}
