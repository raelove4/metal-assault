// One service, one operating channel. No request header or URL selects the policy.
import {createHash} from 'node:crypto';
export const toyOnline=process.env.TOY_ONLINE==='1';
export function configured(id,origin){
 return /^[A-Za-z0-9_-]{1,128}$/.test(id||'')&&process.env.DB_PROVIDER==='mongodb'&&
  !!process.env.MONGODB_URI&&/^https:\/\/[a-z0-9.-]+(?::[0-9]{1,5})?$/.test(origin||'');
}
export const approved=req=>req.headers.origin===process.env.TOY_ORIGIN;
export const digest=(...fields)=>createHash('sha256').update(JSON.stringify(fields)).digest('hex');
export function guardTransport(server,getSession){
 if(!toyOnline)return;
 if(!configured(process.env.TOY_ID,process.env.TOY_ORIGIN))throw Error('Toy online configuration missing');
 // Colyseus installs its own handler outside Express. Guard both listeners.
 const handlers=server.listeners('request');
 for(const listener of handlers)server.removeListener('request',listener);
 server.on('request',async(req,res)=>{
  if(req.url!=='/health'&&!approved(req)){res.writeHead(403);res.end();return}
  if(req.url.includes('/matchmake/')){
   res.setHeader('Access-Control-Allow-Origin',req.headers.origin);
   res.setHeader('Cache-Control','no-store');
   if(!['POST','OPTIONS'].includes(req.method)){res.writeHead(405);res.end();return}
   if(!/^\/matchmake\/(?:create|joinOrCreate|joinById|reconnect)\/[A-Za-z0-9_-]{1,64}$/.test(req.url)){
    res.writeHead(403);res.end();return;
   }
   if(req.method==='POST'){
    // Reject invalid sessions before Colyseus creates a room or allocates a seat.
    const token=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'')?.[1];
    try{
     if(!token||!await getSession(token,true)){res.writeHead(401);res.end();return}
    }catch{res.writeHead(503);res.end();return}
    if(res.destroyed)return;
   }
  }
  for(const handler of handlers)handler.call(server,req,res);
 });
}
