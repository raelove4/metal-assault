import assert from 'node:assert/strict';
import {BotSimulation} from '../server/game/botSim.js';
import {GAME_MODES,getMapPool} from '../js/config/modes.js';
import {MAPS_DB} from '../js/config/maps.js';

const original=Math.random;
try {
  for(const id of ['dust_relay','neon_cross','iron_works']){
    const m=MAPS_DB[id];
    for(const mode of ['tdm','elimination','solo'])assert.ok(getMapPool(GAME_MODES[mode]).includes(id));
    const floor=(x,y)=>m.platforms.some(p=>p.y===y&&p.x<=x&&x<=p.x+p.w);
    assert.equal(m.spawns.blue.length,5);
    m.spawns.blue.forEach(({x,y},i)=>assert.deepEqual(m.spawns.red[i],{x:m.width-x-26,y}));
    for(const {x,y} of [...m.spawns.blue,...m.spawns.red]){
      assert.ok(floor(x+13,y+46));
      assert.ok(!m.platforms.some(p=>p.type==='solid'&&x<p.x+p.w&&x+26>p.x&&y<p.y+p.h&&y+46>p.y));
    }
    for(const p of [...m.barrels,m.supplyPoint,...m.doors,...m.ladders]){
      assert.ok(floor(p.x+p.w/2,p.y+p.h),id+JSON.stringify(p));
    }
    for(const l of m.ladders)assert.ok(floor(l.x+l.w/2,l.y));
    let seed=31,shots=0;
    Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
    const sim=new BotSimulation(),players=new Map();
    for(let i=0;i<10;i++)players.set(String(i),{id:String(i),team:i<5?'blue':'red',difficulty:'normal',isBot:true,alive:true,hp:100});
    sim.initForMatch(id,players);
    for(let i=0;i<900&&!shots;i++)sim.step(1/30,'playing',players,'elimination',{onShoot(){shots++},onHit(){},onBlast(){}});
    assert.ok(shots,id+' 未发生交火');
    for(const b of sim.bots.values())assert.ok(Number.isFinite(b.x+b.y));
  }
} finally {Math.random=original}
