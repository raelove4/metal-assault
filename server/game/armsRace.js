import { ARMS_RACE } from '../../js/config/armsRace.js';
import { validateKitRules, issueLife } from './stageKit.js';
import { WEAPONS_DB } from '../../js/config/weapons.js';

const positive = n => Number.isSafeInteger(n) && n > 0;

// 仅由房间调用。外部时钟为剩余秒数，内部以整数毫秒比较边界。
export class ArmsRace {
  constructor(seconds, rules = ARMS_RACE) {
    const {initialStage, stages, maxStageKillsRequired, timeDivision} = rules;
    const duration = Math.round(seconds * 1000);
    if (!Array.isArray(stages) || !stages.length || !positive(initialStage) ||
        !positive(initialStage + stages.length - 1) || timeDivision !== 'equal' ||
        !positive(maxStageKillsRequired) || !positive(duration * stages.length) ||
        duration < stages.length) throw Error('INVALID_ARMS_RULES');
    for (const row of stages) {
      const pool = row?.weaponPool;
      if (!positive(row?.killsRequired) || !Array.isArray(pool) || !pool.length ||
          new Set(pool).size !== pool.length || pool.some(id => typeof id !== 'string' ||
            !Object.hasOwn(WEAPONS_DB,id) || !['primary','secondary'].includes(WEAPONS_DB[id].slot)) ||
          typeof row.randomAttachments !== 'boolean' ||
          !Number.isSafeInteger(row.attachmentCount) || row.attachmentCount < 0)
        throw Error('INVALID_ARMS_STAGE');
    }
    validateKitRules(rules);
    this.rules = structuredClone(rules);
    this.duration = duration;
    this.globalStage = initialStage;
    this.maxStage = initialStage + stages.length - 1;
    this.players = new Map();
    this.ended = false;
  }

  effective(p) { return Math.max(this.globalStage, p.personal); }

  advance(left) {
    if (this.ended || !Number.isFinite(left)) return;
    if (left <= 0) return this.finish();
    const elapsed = this.duration - Math.round(left * 1000);
    const next = Math.min(this.maxStage, this.rules.initialStage +
      Math.floor(elapsed * this.rules.stages.length / this.duration));
    if (next <= this.globalStage) return;
    for (const p of this.players.values()) {
      if (next > this.effective(p)) {
        p.progress = 0;
        p.pending = true;
      }
    }
    this.globalStage = next;
  }

  // 仅在 MatchRoom 确认一名敌人由存活变为死亡且记分后调用。
  credit(id, left) {
    this.advance(left);
    const p = this.players.get(id);
    if (!p) return;
    const current = this.effective(p);
    const target = current === this.maxStage ? this.rules.maxStageKillsRequired :
      this.rules.stages[current - this.rules.initialStage].killsRequired;
    if (++p.progress < target) return;
    p.progress = 0;
    p.personal = Math.min(this.maxStage, current + 1);
    p.pending = true;
  }

  die(id) {
    const p = this.players.get(id);
    if (!p?.alive) return;
    p.alive = false;
    return p.life;
  }

  // 首生传 0，重生回调必须携带死亡时捕获的生命序号。重连不调用此方法。
  // 分配器仅在资格有效时执行。
  spawn(id, previousLife, left, assign) {
    this.advance(left);
    if (this.ended) return false;
    const p = this.players.get(id) ?? {
      personal:this.rules.initialStage, progress:0, pending:true, life:0, assignedStage:null
    };
    if (p.alive || p.life !== previousLife) return false;
    p.life++;
    p.alive = true;
    this.players.set(id,p);
    const stage = this.effective(p);
    if (p.pending && assign?.(stage, p.life) === true) {
      p.assignedStage = stage;
      p.pending = false;
    }
    return true;
  }

  deploy(player, meta, previousLife, left, random=Math.random) {
    let issued=false;
    const accepted=this.spawn(player.id, previousLife, left, stage=>{
      const p=this.players.get(player.id);
      const success=issueLife(player,meta,p,this.rules,stage,random);
      issued=true;
      return success;
    });
    if (accepted && !issued)
      issueLife(player,meta,this.players.get(player.id),this.rules,null,random);
    if(accepted)meta.combat.epoch=this.players.get(player.id).life;
    return accepted;
  }

  sync(room,client) {
    if(this.ended)return;
    const players=Array.from(this.players,([id,p])=>({
      id,life:p.life,alive:p.alive,personal:p.personal,effective:this.effective(p),
      progress:p.progress,pending:p.pending,assignedStage:p.assignedStage
    }));
    const state={globalStage:this.globalStage,maxStage:this.maxStage,players};
    const key=JSON.stringify(state);
    if(key!==this.last){
      this.last=key;
      this.revision=(this.revision||0)+1;
      room.broadcast('arms_state',{...state,revision:this.revision});
    }else if(client)client.send('arms_state',{...state,revision:this.revision});
  }

  finish() {
    this.last=null;
    this.ended = true;
    this.players.clear();
  }
}
