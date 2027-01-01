import {tracksGun} from './gunCredit.js';
import {WEAPONS_DB} from '../config/weapons.js';
import {gunProgress,skinOwned} from '../config/weaponLevels.js';
import {PROGRESSION_CONFIG} from '../config/progressionConfig.js';

const known=id=>Object.hasOwn(WEAPONS_DB,id)||id==='beam'||id==='seeker';
function check(ok){
 if(!ok)throw Object.assign(new Error('枪械战报或皮肤权限无效'),{status:400});
}
export function setGunSkin(p,id,key){
 check(typeof id==='string'&&known(id)&&!WEAPONS_DB[id]?.isMelee&&typeof key==='string'&&skinOwned(p,id,key));
 (p.gunSkins??={})[id]=key;
}
// 调用方先完成战报去重。仅向已保存的分枪记录累加本局实际归属，不采纳上报的总数。
export function addGunRecord(p,r){
 if(r.gunStats==null)return;
 const xp=PROGRESSION_CONFIG.settlement.xp;
 const heads=r.mode==='hardpoint'&&r.hot?r.headshots:xp.headshot?(r.xpGained-xp[r.result]-r.kills*xp.kill-r.assists*xp.assist)/xp.headshot:r.headshots;
 let kills=0,hs=0;
 check(typeof r.gunStats==='object'&&!Array.isArray(r.gunStats));
 for(const [id,row] of Object.entries(r.gunStats)){
  check(known(id)&&row&&Number.isSafeInteger(row.kills)&&row.kills>=0&&Number.isSafeInteger(row.headshots)&&row.headshots>=0&&row.headshots<=row.kills);
  if(id==='beam'||id==='seeker')check(['联合战场','纯载具'].includes(r.mode));
  if(!row.kills)continue;
  kills+=row.kills;hs+=row.headshots;
  check(kills<=r.kills&&hs<=heads);
  if(!tracksGun(p,r,id))continue;
  const before=gunProgress(p,id);
  const matches=Math.max(before.wins,p.weaponStats?.[id]?.matches||0);
  (p.weaponStats??={})[id]={kills:before.kills+row.kills,headshots:before.headshots+row.headshots,
    matches:matches+1,wins:before.wins+Number(r.result==='win')};
  (p.weaponKills??={})[id]=p.weaponStats[id].kills;
 }
}
