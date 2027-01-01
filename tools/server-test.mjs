// The unpacked server must have only its production dependencies installed.
import {spawn} from 'node:child_process';
import path from 'node:path';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Client} from 'colyseus.js';
const dir=path.resolve(process.argv[2]);
const manifest=JSON.parse(readFileSync(path.join(dir,'manifest.json')));
const child=spawn(process.execPath,['index.js'],{cwd:path.join(dir,'server'),
 env:{...process.env,PORT:'0',BIND_HOST:'127.0.0.1',DB_PROVIDER:'memory',MONGODB_URI:''},stdio:['ignore','pipe','pipe']});
let log='';
child.stderr.on('data',buf=>log+=buf);
const timer=setTimeout(()=>child.kill('SIGKILL'),20000);
try{
 const base=await new Promise((resolve,reject)=>{
   child.on('exit',()=>reject(Error(log)));
   child.stdout.on('data',d=>{log+=d;const m=log.match(/ws:\/\/127\.0\.0\.1:\d+/);if(m)resolve(m[0])});
 });
 const health=await (await fetch(base.replace('ws:','http:')+'/health')).json();
 assert(health.ok&&health.protocol===manifest.PROTOCOL&&health.build===manifest.BUILD);
 const c=new Client(base);
 const room=await c.create('dispatch',{protocol:health.protocol,accountToken:''});
 await room.leave();
 await assert.rejects(c.create('dispatch',{protocol:health.protocol-1,accountToken:''}));
 console.log('PASS isolated deployment',health.build,health.protocol,'health + dispatch + legacy protocol rejection');
}finally{child.kill('SIGKILL');clearTimeout(timer)}
