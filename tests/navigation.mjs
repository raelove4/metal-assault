import assert from 'node:assert/strict';
import {backKey} from '../js/ui/backKey.js';
import {displayMode,goalTag,refreshGoals} from '../js/ui/modeGoals.js';
import {GAME_MODES} from '../js/config/modes.js';
import {spawn} from 'node:child_process';
import {setTimeout as wait} from 'node:timers/promises';
let hits=[],garage=false,modal=false,privateRoom='yes';
const doc={
 querySelector(q){return q.startsWith('dialog')?modal:garage&&{querySelector:()=>this.getElementById('garage')}},
 getElementById(id){return {dataset:{private:privateRoom},click:()=>hits.push(id)}}
};
const esc={code:'Escape',preventDefault(){},stopImmediatePropagation(){}};
for(const name of ['mode','training','loadout','wait'])backKey(esc,name,doc);
garage=true;backKey(esc,'loadout',doc);
modal=true;backKey(esc,'mode',doc);
modal=garage=false;privateRoom='';
backKey(esc,'wait',doc);backKey({...esc,repeat:true},'training',doc);
backKey({...esc,code:'Enter'},'mode',doc);
assert.deepEqual(hits,['btn-mode-back','btn-mode-back','btn-loadout-back','btn-wait-leave','garage']);
const child=spawn(process.execPath,['--input-type=module','-e',`
 import {GAME_MODES as modes} from './js/config/modes.js';
 import {rules} from './js/config/vehicles.js';
 modes.hardpoint.targetScore=158;modes.tdm.targetKills=61;modes.arms_race.targetKills=67;
 modes.solo.targetWins=9;modes.elimination.targetWins=7;rules.score=34;
 await import('./server/index.js');
`],{env:{...process.env,PORT:'0',BIND_HOST:'127.0.0.1',DB_PROVIDER:'memory',MONGODB_URI:''},stdio:['ignore','pipe','inherit']});
try{
 let url;
 child.stdout.on('data',b=>url=String(b).match(/ws:\/\/127\.0\.0\.1:\d+/)?.[0]||url);
 for(let i=0;i<200&&!url;i++)await wait(50);
 assert(url);
 globalThis.window={location:{search:'?server='+url}};
 const nodes=['tdm','arms_race','elimination','solo','armor','combined','hardpoint'].map(goal=>({dataset:{goal}}));
 globalThis.document={querySelectorAll:()=>nodes};
 await refreshGoals();
 assert.deepEqual(nodes.map(n=>n.textContent),['目标 61 杀','目标 67 杀','先得 7 分','先得 9 分','目标 34 杀','目标 34 杀','目标 158 分']);
 assert.match(goalTag('arms_race'),/67 杀/);
 assert.equal(displayMode(GAME_MODES.tdm,true).targetKills,61);
 assert.equal(displayMode(GAME_MODES.tdm,false).targetKills,50);
 assert.equal(displayMode(GAME_MODES.solo,true).targetWins,9);
 console.log('PASS 五页 Esc、弹窗保护、七模式异值服务器读取及离线隔离');
}finally{child.kill()}
