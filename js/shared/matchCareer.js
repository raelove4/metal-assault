import {eligibility} from './matchEligibility.js';
import {tracksGun,uncredited} from './gunCredit.js';
import {gunProgress,skinCatalog,skinOwned} from '../config/weaponLevels.js';
import {launchers} from '../config/antiArmor.js';
import {WEAPONS_DB,ATTACHMENT_SLOTS,getWeaponAttachments} from '../config/weapons.js';

// 旧总数可能含无法归类的历史战绩，只追加本局差值。
export function countMatches(p,records){
 const counts=p.participation={completed:0,quit:0,disconnect:0,reconnects:0,...p.participation};
 let changed=false;
 const stats=structuredClone(p.statsByMode||{});
 for(const mode of ['match','bot','pve']){
  stats[mode]={matches:0,wins:0,losses:0,draws:0,kills:0,deaths:0,assists:0,headshots:0,...stats[mode]};
 }
 for(const r of records){
  const a=eligibility(r);
  if(!a.history)continue;
  counts.reconnects+=r.reconnects||0;
  if(a.exit)counts[a.exit]++;
  if(!a.stats&&!a.winRate)continue;
  changed=true;
  const b=stats[r.queueType];
  if(a.winRate){
   b.rateMatches=(b.rateMatches??b.matches)+1;
   b.rateWins=(b.rateWins??b.wins)+Number(r.result==='win');
  }
  if(!a.stats)continue;
  counts.completed++;
  b.matches++;
  b[{win:'wins',loss:'losses',draw:'draws'}[r.result]]++;
  for(const k of ['kills','deaths','assists','headshots'])b[k]+=r[k]||0;
  for(const k of ['matches','wins','kills','deaths','assists']){
   const key='total'+k[0].toUpperCase()+k.slice(1);
   const delta=k==='matches'?1:k==='wins'?Number(r.result==='win'):r[k];
   p[key]=Math.max((p[key]||0)+delta,stats.match[k]+stats.bot[k]);
  }
 }
 if(changed)p.statsByMode=stats;
}

export function unlockSummary(before,after,record){
 const newlyUnlockedAtts=[],gunRewards=[];
 if(!eligibility(record).weapons)return {newlyUnlockedAtts,gunRewards,uncreditedGuns:Object.keys(record.gunStats||{})};
 for(const [id,row] of Object.entries(record.gunStats||{})){
  if(!row.kills||WEAPONS_DB[id]?.isMelee||!tracksGun(before,record,id))continue;
  const old=gunProgress(before,id).level,level=gunProgress(after,id).level;
  const name=WEAPONS_DB[id]?.name||launchers[id]?.title||id;
  if(level>old)gunRewards.push(name+' Lv.'+level);
  for(const [key,skin] of Object.entries(skinCatalog(id))){
   if(!skinOwned(before,id,key)&&skinOwned(after,id,key))gunRewards.push(name+' · '+skin.name);
  }
  for(const mod of Object.values(launchers[id]?.mods||{})){
   if(old<mod.level&&level>=mod.level)newlyUnlockedAtts.push(name+' · '+mod.name);
  }
  const pool=getWeaponAttachments(id);
  for(const slot of ATTACHMENT_SLOTS)if(slot.active)for(const part of pool[slot.key]||[]){
   if(old<part.unlock?.level&&level>=part.unlock.level)newlyUnlockedAtts.push((WEAPONS_DB[id]?.short||id)+'·'+part.name);
  }
 }
 return {newlyUnlockedAtts,gunRewards,...uncredited(before,record)};
}
