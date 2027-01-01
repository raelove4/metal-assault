// Run after npm ci in tools. Compare all bytes, including ZIP metadata and file ordering.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const id=fs.readFileSync('js/shared/version.js','utf8').match(/BUILD='([^']+)'/)[1];
const packages=['web','toy','server'].map(t=>'dist/findFlame-'+id+'-'+t+'.zip');
const run=()=>execFileSync(process.execPath,['tools/build.mjs'],{stdio:'inherit'});
run();
const first=packages.map(f=>fs.readFileSync(f));
run();
packages.forEach((f,i)=>assert(first[i].equals(fs.readFileSync(f)),f+' is not deterministic'));
execFileSync(process.platform==='win32'?'python':'python3',['tools/check.py',...packages],{stdio:'inherit'});
