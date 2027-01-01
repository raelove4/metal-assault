import {budget} from './budget.mjs';
import {build} from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import limits from './release.json' with {type:'json'};

const tools=fileURLToPath(new URL('.',import.meta.url));
process.chdir(path.resolve(tools,'..'));
const read=f=>fs.readFileSync(f,'utf8'), hash=b=>createHash('sha256').update(b).digest('hex');
const [,,requested='all']=process.argv;
const targets=['web','toy','server'];
assert(requested==='all'||targets.includes(requested),'Expected web, toy, server or all');
const version=read('js/shared/version.js');
const BUILD=version.match(/BUILD='([A-Z0-9-]+)'/)[1], PROTOCOL=Number(version.match(/PROTOCOL=(\d+)/)[1]);
const output='dist';
fs.mkdirSync(output,{recursive:true});
const stage=fs.mkdtempSync('dist/.stage-');
const posix=f=>f.split(path.sep).join('/');
function tree(root){
  const result=[];
  for(const name of fs.readdirSync(root,{recursive:true})){
    const entry=fs.lstatSync(path.join(root,name));
    assert(!entry.isSymbolicLink(),'Symbolic link: '+name);
    if(entry.isFile())result.push(posix(name));
  }
  return result.sort();
}
function put(dir,name,data){
  assert(!path.isAbsolute(name)&&!name.split('/').includes('..'));
  const f=path.join(dir,name);
  fs.mkdirSync(path.dirname(f),{recursive:true});
  fs.writeFileSync(f,data);
}
function copy(dir,name){put(dir,name,fs.readFileSync(name))}
function libraryNotes(meta){
  const deps=new Set();
  for(const f of Object.keys(meta.inputs)){
    const m=f.match(/^tools\/node_modules\/((?:@[^/]+\/)?[^/]+)\//);
    if(m)deps.add(m[1]);
  }
  return [...deps].sort().map(dep=>{
    const d='tools/node_modules/'+dep+'/';
    const p=JSON.parse(read(d+'package.json'));
    const license=fs.readdirSync(d).find(n=>/^license(\..+)?$/i.test(n));
    assert(license,dep+' missing license');
    return [dep+' '+p.version+' '+p.license,read(d+license)].join('\n');
  }).join('\n\n');
}
async function browser(dir,target){
  const toy=target==='toy';
  // The development source keeps native imports. Both shipping builds omit authoring tools.
  const channels={name:'release',setup(api){
    api.onResolve({filter:/\/(devGraphicsPanel|devGameplayPanel|mapEditor)\.js$/},a=>({path:a.path,namespace:'removed'}));
    api.onLoad({filter:/.*/,namespace:'removed'},()=>({contents:
      'export const EDITOR_CONFIG={enabled:false};export function editorVisible(){return false}export function loadSavedCustomMaps(){} export function openMapEditor(){} export function initDevGraphicsPanel(){} export function initDevGameplayPanel(){}'}));
    api.onResolve({filter:/^https?:/},a=>{
      assert.equal(a.path,'https://esm.sh/colyseus.js@0.15');
      return {path:path.resolve(tools,toy?'toyClient.js':'node_modules/colyseus.js/build/esm/index.mjs')};
    });
    // Toy has its own identity provider and no development or Discord fallback.
    if(toy)api.onLoad({filter:/colyseus\.js[\\/]build[\\/]esm[\\/]Client\.mjs$/},({path:file})=>{
      const source=read(file).replace('import { Auth } from \'./Auth.mjs\';','class Auth {}')
        .replace("import { discordURLBuilder } from './3rd_party/discord.mjs';",
          "function discordURLBuilder(){throw Error('平台禁止切换地址')}")
        .replace('ws://127.0.0.1:2567','');
      assert(!/Auth\.mjs|discord\.mjs|127\.0\.0\.1/.test(source));
      return {contents:source,loader:'js'};
    });
    if(toy)api.onResolve({filter:/\/authAdapter\.js$/},()=>({path:path.resolve(tools,'toyGuest.js')}));
  }};
  const result=await build({entryPoints:['tools/boot.js'],bundle:true,format:'esm',platform:'browser',
    target:'es2022',charset:'utf8',minify:true,metafile:true,legalComments:'eof',write:false,
    splitting:true,outdir:'release',entryNames:'app/[name]-[hash]',chunkNames:'app/[name]-[hash]',
    nodePaths:[path.resolve(tools,'node_modules')],plugins:[channels],
    define:{__FF_TARGET__:JSON.stringify(target)},inject:toy?['tools/toyRuntime.js']:[]});
  const meta=result.metafile;
  for(const f of Object.keys(meta.inputs))assert(!/^js\/.*(?:[eE]ditor|devGraphicsPanel|devGameplayPanel)\.js$/.test(f),f);
  for(const f of result.outputFiles)put(dir,posix(path.relative('release',f.path)),f.contents);
  const entry=Object.keys(meta.outputs).find(f=>meta.outputs[f].entryPoint==='tools/boot.js');
  assert(entry);
  for(const f of Object.values(meta.outputs))for(const ref of f.imports)
    assert(!ref.external&&meta.outputs[ref.path],ref.path);
  let html=read('index.html').replace(/<script type="importmap">[\s\S]*?<\/script>/,'')
    .replace(/<script type="module" src="\.\/js\/main\.js[^"]*"><\/script>/,
      '<script type="module" src="./'+entry.slice('release/'.length)+'"></script>')
    .replace('<html lang="zh-CN">','<html lang="zh-CN" data-channel="'+target+'" data-build="'+BUILD+'">');
  assert(html.includes(entry.slice(8)));
  html=html.replace('<div id="cloud-status"', 
    '<div id="ff-start" role="status" style="position:fixed;inset:0;z-index:999999;display:grid;place-content:center;text-align:center;background:#11171d;color:#eff4f6;font:16px sans-serif"><strong>findFlame · 寻焰战区</strong><p>正在载入游戏…</p><button hidden type="button">重新载入</button></div><div id="cloud-status"');
  if(toy){
    html=html.replace(/<!-- web-account:start -->[\s\S]*?<!-- web-account:end -->/,'')

      .replace('<button id="btn-open-modes" data-play="pvp_match"','<button id="btn-open-modes" data-play="bot_practice"')
      .replace('开始游戏<small>PLAY ONLINE','本机练习<small>访客或联机未开放')
      .replace('</head>','<style>#chat-open,#btn-wait-copy,html:not(.toy-online) :is(#lobby-friends,[data-tab="pvp_match"],[data-tab="custom_room"]){display:none!important}</style></head>');
    assert(!/auth-password|auth-username/.test(html));
  }
  html=html.replace(/href="\.\/(css\/[^"?]+)(?:\?[^"]*)?"/g,(_,name)=>{
    const css=read(name);
    for(const m of css.matchAll(/url\(['"]?([^'")]+)/g)){
      if(m[1].startsWith('data:'))continue;
      const f=posix(path.join('css',m[1]));
      assert(f.startsWith('assets/')&&fs.existsSync(f),m[1]);
    }
    copy(dir,name);return 'href="./'+name+'?v='+hash(css).slice(0,12)+'"';
  });
  for(const f of tree('assets'))copy(dir,'assets/'+f);
  put(dir,'index.html',html);
  put(dir,'licenses.txt',libraryNotes(meta));
  assert(Buffer.byteLength(html)<limits.entryBytes);
  const scripts=result.outputFiles.map(f=>f.text).join('\n');
  assert(!/drawer-avatar-file|drawer-nick-input|输入消息 · Enter 发送/.test(toy?scripts:''),'Toy UGC');
  assert(!/map-editor-overlay|dev-graphics-panel|https:\/\/(?:esm.sh|cdn.jsdelivr.net)\//.test(scripts),'dev/CDN residue');
  if(toy)assert(!/\/api\/auth\/(?:login|register)/.test(scripts),'Toy endpoint');
}
async function backend(dir){
  // Resolve only. Ship original ESM files, lockfile and shared modules with exact paths.
  const {metafile}=await build({entryPoints:['server/index.js'],bundle:true,platform:'node',
    packages:'external',format:'esm',write:false,metafile:true});
  for(const f of Object.keys(metafile.inputs)){
    assert(/^(server|js)\/.*\.js$/.test(f),f);copy(dir,f);
  }
  for(const f of ['server/package.json','server/package-lock.json'])copy(dir,f);
}
async function pack(target){
  const dir=stage+'/'+target;
  if(target==='server')await backend(dir);else await browser(dir,target);
  const files=tree(dir).map(name=>{
    assert(!/(^|\/)(node_modules|tests|docs|\.git|\.env)(\/|$)/.test(name));
    if(target!=='server')assert(limits.extensions.includes(name.split('.').pop()),name);
    const b=fs.readFileSync(dir+'/'+name);
    return {name,bytes:b.length,sha256:hash(b)};
  });
  const resources=target==='server'?undefined:budget(files,limits);
  if(resources){
    console.log(target,JSON.stringify(resources));
    assert(resources.startup<=limits.startupBytes,'Startup budget exceeded');
    if(resources.over.length)console.warn('Review asset buckets',resources.over);
  }
  put(dir,'manifest.json',JSON.stringify({target,BUILD,PROTOCOL,resources,files},null,2)+'\n');
  const bytes=files.reduce((n,f)=>n+f.bytes,fs.statSync(dir+'/manifest.json').size);
  const name='findFlame-'+BUILD+'-'+target+'.zip';
  execFileSync(process.platform==='win32'?'python':'python3',['tools/zip.py',dir,stage+'/'+name]);
  const zip=fs.readFileSync(stage+'/'+name);
  if(target==='toy'){
    assert(files.length+1<=limits.fileLimit&&files.length+1<=10000);
    assert(Math.max(bytes,zip.length)<=limits.maxBytes&&zip.length<=50000000,'Toy budget exceeded');
    if(Math.max(bytes,zip.length)>=limits.warnBytes)console.warn('Toy budget warning');
  }
  console.log(name,files.length+1,bytes,zip.length,hash(zip));
  return name;
}
try{
  const names=[];
  for(const t of requested==='all'?targets:[requested])names.push(await pack(t));
  for(const name of names)fs.renameSync(stage+'/'+name,output+'/'+name);
}finally{fs.rmSync(stage,{recursive:true,force:true})}
