import {RELEASE} from '../config/channel.js';
import {SONAR_ENABLED} from '../config/perks.js';
import { GAMEPLAY_CONFIG } from '../config/gameplay.js';
import { WEAPONS_DB } from '../config/weapons.js';
import { state } from '../state.js';

const FIELD_META = {
  // 手雷
  'grenade.throwSpeed':         { label: '投掷初速度',     min: 200,  max: 1400, step: 10 },
  'grenade.liftVy':             { label: '向上抬升初速',   min: -500, max: 0,    step: 10 },
  'grenade.inheritVx':          { label: '移速惯性继承',   min: 0,    max: 1,    step: 0.02 },
  'grenade.gravityMult':        { label: '重力倍率',       min: 0.2,  max: 1.8,  step: 0.05 },
  'grenade.fuse':               { label: '引信时长(s)',    min: 0.4,  max: 4.0,  step: 0.05 },
  'grenade.cooldown':           { label: '投掷冷却(s)',    min: 0.1,  max: 3.0,  step: 0.1 },
  'grenade.bounceY':            { label: '垂直反弹系数',   min: -1,   max: 0,    step: 0.05 },
  'grenade.bounceFloorX':       { label: '落地水平保留',   min: 0.1,  max: 1,    step: 0.02 },
  'grenade.bounceWallX':        { label: '撞墙水平反弹',   min: -1,   max: 0,    step: 0.05 },
  'grenade.explosionRadius':    { label: '爆炸半径(px)',   min: 40,   max: 300,  step: 5 },
  'grenade.vehicleDmgMult':    { label: '载具伤害倍率', min: 0, max: 5, step: 0.1 },
  'grenade.explosionDmg':       { label: '中心最大伤害',   min: 10,   max: 200,  step: 5 },
  'grenade.explosionKnockback': { label: '爆炸击退力度',   min: 0,    max: 600,  step: 10 },
  'grenade.startCount':         { label: '初始携带数',     min: 0,    max: 10,   step: 1 },
  'grenade.maxCount':           { label: '最大携带上限',   min: 1,    max: 10,   step: 1 },
  'grenade.previewStepDt':      { label: '预览线步长',     min: 0.01, max: 0.08, step: 0.005 },

  // 角色
  'fighter.gravity':           { label: '重力(px/s²)', min: 200, max: 3200, step: 10 },
  'fighter.scopedMoveMult':    { label: '开镜移速倍率', min: 0, max: 1.5, step: 0.01 },
  'fighter.castingMoveMult':   { label: '使用道具移速倍率', min: 0, max: 1.5, step: 0.01 },
  'fighter.ladderDropSec':     { label: '下梯穿透时间(s)', min: 0, max: 1, step: 0.01 },
  'fighter.platformDropSec':   { label: '下跳穿透时间(s)', min: 0, max: 1, step: 0.01 },
  'fighter.width':              { label: '碰撞宽度',       min: 14,   max: 48,   step: 1 },
  'fighter.height.stand':       { label: '站立高度',       min: 28,   max: 70,   step: 1 },
  'fighter.height.crouch':      { label: '下蹲高度',       min: 20,   max: 50,   step: 1 },
  'fighter.height.prone':       { label: '趴下高度',       min: 12,   max: 32,   step: 1 },
  'fighter.speed.stand':        { label: '站立移速',       min: 80,   max: 450,  step: 5 },
  'fighter.speed.crouch':       { label: '下蹲移速',       min: 40,   max: 300,  step: 5 },
  'fighter.speed.prone':        { label: '趴下移速',       min: 20,   max: 200,  step: 5 },
  'fighter.speed.ladderX':      { label: '爬梯横向移速',   min: 40,   max: 260,  step: 5 },
  'fighter.speed.ladderY':      { label: '爬梯上下速度',   min: 60,   max: 350,  step: 5 },
  'fighter.jumpVy':             { label: '跳跃初速度',     min: -950, max: -250, step: 5 },
  'fighter.ladderJumpVy':       { label: '离梯跳跃初速',   min: -800, max: -200, step: 10 },
  'fighter.maxFallSpeed':       { label: '最大下落速度',   min: 400,  max: 1600, step: 20 },
  'fighter.accel.ground':       { label: '地面加速度',     min: 400,  max: 4000, step: 50 },
  'fighter.accel.air':          { label: '空中加速度',     min: 200,  max: 3000, step: 50 },
  'fighter.roll.duration':      { label: '翻滚时长(s)',    min: 0.1,  max: 0.6,  step: 0.01 },
  'fighter.roll.speed':         { label: '翻滚速度',       min: 180,  max: 650,  step: 10 },
  'fighter.stamina.max':        { label: '最大耐力',       min: 50,   max: 300,  step: 10 },
  'fighter.stamina.regenPerSec':{ label: '耐力恢复/秒',    min: 2,    max: 60,   step: 1 },
  'fighter.maxHp':              { label: '基础最大血量',   min: 20,   max: 500,  step: 5 },
  'fighter.respawnTime':        { label: '重生等待(s)',    min: 0.5,  max: 15,   step: 0.1 },
  'fighter.invulnTime':         { label: '重生无敌(s)',    min: 0,    max: 5,    step: 0.1 },
  'fighter.combatExitTime':     { label: '脱战计时(s)',    min: 0.5,  max: 10,   step: 0.5 },

  // 战斗
  'combat.headBox.stand.rise': { label: '站立头框上移(px)', min: 0, max: 40, step: 1 },
  'combat.headBox.stand.height': { label: '站立头框高度(px)', min: 1, max: 40, step: 1 },
  'combat.headBox.crouch.rise': { label: '蹲伏头框上移(px)', min: 0, max: 40, step: 1 },
  'combat.headBox.crouch.height': { label: '蹲伏头框高度(px)', min: 1, max: 40, step: 1 },
  'combat.headBox.prone.rise': { label: '卧倒头框上移(px)', min: 0, max: 40, step: 1 },
  'combat.headBox.prone.height': { label: '卧倒头框高度(px)', min: 1, max: 40, step: 1 },
  'combat.headBox.prone.width': { label: '卧倒头框宽度(px)', min: 1, max: 40, step: 1 },
  'combat.headBox.prone.overhang': { label: '卧倒头框外伸(px)', min: 0, max: 40, step: 1 },
  'combat.selfBlastRatio': { label: '爆炸自伤倍率', min: 0, max: 1, step: 0.05 },
  'combat.meleeApDmgMult': { label: '近战破甲倍率', min: 0.5, max: 3, step: 0.1 },
  'combat.maxHeadshotMult': { label: '爆头倍率上限', min: 1, max: 6, step: 0.1 },
  'combat.maxApDmgMult': { label: '破甲倍率上限', min: 1, max: 6, step: 0.1 },
  'combat.bulletApAbsorbRatio': { label: '护甲弹药吸收比', min: 0,    max: 0.9,  step: 0.05 },
  'combat.blastApAbsorbRatio':  { label: '护甲爆炸吸收比', min: 0,    max: 0.9,  step: 0.05 },
  'combat.blastFalloffRatio':   { label: '爆炸距离衰减比', min: 0,    max: 1.0,  step: 0.05 },
  'combat.maxBlastResist':      { label: '爆炸抗性上限',   min: 0,    max: 0.95, step: 0.05 },
  'combat.assistWindowMs':      { label: '助攻窗口(ms)',   min: 1000, max: 15000,step: 500 },
  'combat.multiKillWindow':     { label: '连杀窗口(s)',    min: 1,    max: 12,   step: 0.5 },

  // 交互
  'interactables.door.triggerDist':        { label: '自动门感应距',   min: 30,  max: 200, step: 2 },
  'interactables.door.holdTime':           { label: '开门保持(s)',    min: 0.2, max: 5,   step: 0.05 },
  'interactables.door.openSpeed':          { label: '开门速度',       min: 1,   max: 12,  step: 0.2 },
  'interactables.door.closeSpeed':         { label: '关门速度',       min: 0.5, max: 10,  step: 0.1 },
  'interactables.barrel.hp':               { label: '油桶耐久',       min: 5,   max: 200, step: 5 },
  'interactables.barrel.respawnTime':      { label: '油桶刷新(s)',    min: 2,   max: 60,  step: 1 },
  'interactables.barrel.explosionRadius':  { label: '油桶爆炸半径',   min: 40,  max: 300, step: 5 },
  'interactables.barrel.explosionDmg':     { label: '油桶爆炸伤害',   min: 10,  max: 200, step: 5 },
  'interactables.barrel.explosionKnockback':{ label: '油桶击退力度',  min: 0,   max: 600, step: 10 },
  'interactables.supply.respawnTime':      { label: '补给刷新(s)',    min: 2,   max: 60,  step: 1 },
  'interactables.supply.healHp':           { label: '补给回血量',     min: 10,  max: 200, step: 5 },

  // 道具
  'gadgets.stimHeal':           { label: '急救针回血',     min: 10,   max: 150,  step: 5 },
  'gadgets.armorPlateAp':       { label: '插板回护甲',     min: 10,   max: 150,  step: 5 },
  ...(SONAR_ENABLED?{
  'gadgets.sonarRadius':        { label: '声呐半径(px)',   min: 150,  max: 1500, step: 25 },
  'gadgets.sonarDuration':      { label: '声呐显形(s)',    min: 1,    max: 15,   step: 0.5 },
  }:{}),

  // 雷达信息规则保留 F8 现有本地可调/联机恢复机制
  'radar.nearbyEnemyDistance': { label: '雷达近距显示(px)', min: 0, max: 1000, step: 25 },
  'radar.firingRevealSec':      { label: '射击雷达显形(s)', min: 0, max: 8, step: 0.1 },

  // 相机与对局
  'camera.leadX':               { label: '普通水平前瞻',   min: 0,    max: 1.5,  step: 0.02 },
  'camera.leadY':               { label: '普通垂直前瞻',   min: 0,    max: 1.0,  step: 0.02 },
  'camera.scopedLeadX':         { label: '开镜水平前瞻',   min: 0,    max: 2.5,  step: 0.05 },
  'camera.scopedLeadY':         { label: '开镜垂直前瞻',   min: 0,    max: 1.5,  step: 0.05 },
  'camera.smooth':              { label: '普通跟随平滑',   min: 1,    max: 20,   step: 0.5 },
  'camera.scopedSmooth':        { label: '开镜跟随平滑',   min: 1,    max: 20,   step: 0.5 },
  'match.countdownSec':         { label: '开局倒计时(s)',  min: 0,    max: 10,   step: 0.5 },
  'match.roundCountdownSec':    { label: '回合倒计时(s)',  min: 0,    max: 10,   step: 0.5 },
  'match.roundEndDelaySec':     { label: '回合结束展示(s)',min: 0.5,  max: 8,    step: 0.1 }
};

const WEAPON_FIELD_META = {
  len:          { label: '枪管长度(px)', min: 4, max: 80, step: 1 },
  dmg:          { label: '单发伤害',     min: 1,    max: 200,  step: 0.5 },
  fireRate:     { label: '射击间隔(s)',  min: 0.03, max: 2.0,  step: 0.005 },
  mag:          { label: '弹匣容量',     min: 1,    max: 150,  step: 1 },
  maxReserve:   { label: '最大备弹',     min: 0,    max: 600,  step: 1 },
  reload:       { label: '换弹时间(s)',  min: 0.2,  max: 5.0,  step: 0.05 },
  shellReload:  { label: '单发装填(s)',  min: 0.1,  max: 1.5,  step: 0.02 },
  speed:        { label: '子弹初速',     min: 200,  max: 2600, step: 10 },
  maxRange:     { label: '最大射程(px)', min: 150,  max: 2500, step: 5 },
  bulletLife:   { label: '子弹存活(s)',  min: 0.2,  max: 4.0,  step: 0.005 },
  baseSpread:   { label: '基础散布',     min: 0,    max: 0.3,  step: 0.001 },
  maxSpread:    { label: '最大散布',     min: 0,    max: 0.5,  step: 0.005 },
  bloomPerShot: { label: '单发扩散',     min: 0,    max: 0.1,  step: 0.001 },
  recoil:       { label: '视觉后坐力',   min: 0,    max: 20,   step: 0.1 },
  shake:        { label: '屏幕震动',     min: 0,    max: 15,   step: 0.05 },
  knockback:    { label: '命中击退',     min: 0,    max: 500,  step: 1 },
  moveMult:     { label: '持枪移速倍率', min: 0.4,  max: 1.4,  step: 0.01 },
  apDmgMult:    { label: '破甲倍率',     min: 0.5,  max: 3.0,  step: 0.1 },
  pellets:      { label: '单发弹丸数',   min: 1,    max: 16,   step: 1 },
  splashRadius: { label: '爆炸溅射半径', min: 20,   max: 300,  step: 5 },
  meleeRange:   { label: '近战攻击距离', min: 20,   max: 120,  step: 2 },
  headshotMult: { label: '爆头伤害倍率', min: 1.0,  max: 3.5,  step: 0.05 },
};

// 仅注册可调数值，原始值在模块加载时逐项保存。配置对象保持引用不变。
const fields = new Map();
const edited = new Set();
const meleeKeys = new Set(['dmg', 'fireRate', 'knockback', 'meleeRange', 'moveMult']);
function register(obj, prefix, weaponId = null) {
  for (const [key, value] of Object.entries(obj)) {
    const path = prefix + '.' + key;
    if (typeof value === 'number') {
      if (obj.isMelee && !meleeKeys.has(key)) continue;
      if (obj.explosive && key === 'headshotMult') continue;
      if (obj.reloadType === 'shell' && key === 'reload') continue;
      const meta = weaponId ? WEAPON_FIELD_META[key] : FIELD_META[path];
      if (!meta) continue;
      fields.set(path, { ...meta, path, weaponId, initial: value,
        get value() { return obj[key]; }, write(v) { obj[key] = v; } });
    } else if (value && typeof value === 'object') register(value, path, weaponId);
  }
}
for (const [key, obj] of Object.entries(GAMEPLAY_CONFIG)) register(obj, key);
for (const [id, obj] of Object.entries(WEAPONS_DB)) register(obj, 'weapons.' + id, id);

export function tuningFields(prefix = '') {
  return [...fields.values()].filter(f => !prefix || f.path.startsWith(prefix + '.'))
    .map(({write, ...data}) => data);
}

export function tuningValue(path) { return fields.get(path)?.value; }
export function tuningChanges() { return [...edited]; }

let vehicleOnline=false;
export function setVehicleOnline(active){
  if(active===vehicleOnline)return;
  vehicleOnline=active;
  refreshTuningScope();
}
export function tuningScope() {
  if (vehicleOnline || state.isOnline || state.currentScreen === 'wait') return 'online';
  if (state.currentScreen === 'game' && state.currentModeId === 'practice') return 'practice';
  if(RELEASE)return 'locked';
  if (['localhost', '127.0.0.1', '[::1]'].includes(globalThis.location?.hostname)) return 'dev';
  return 'locked';
}
export function canTune() {
  return ['practice', 'dev'].includes(tuningScope());
}

function sync(paths) {
  const { fighter: fc, grenade, interactables } = GAMEPLAY_CONFIG;
  const ids = new Set(paths.map(path => fields.get(path).weaponId).filter(Boolean));
  for (const f of state.fighters) {
    if (f.isRemote) continue;
    for (let i = 0; i < f.weapons?.length; i++) {
      const w = f.weapons[i];
      if (w && ids.has(w.id)) f.equipSlot(i, w.id, f.weaponAttachments[i], true);
    }
    if (paths.includes('fighter.width')) f.w = fc.width;
    if (paths.includes('fighter.height.' + f.stance)) {
      const height = fc.height[f.stance];
      f.y += f.h - height;
      f.h = height;
    }
    if (paths.includes('fighter.maxHp')) {
      const ratio = f.hp / f.maxHp;
      f.maxHp = fc.maxHp;
      if (f.alive) f.hp = Math.min(f.maxHp, Math.max(1, f.maxHp * ratio));
    }
    if (paths.includes('fighter.stamina.max')) f.stamina = Math.min(fc.stamina.max, f.stamina);
    if (paths.includes('grenade.maxCount')) {
      f.maxGrenades = grenade.maxCount + (f.perkMods?.bonusGrenade || 0);
      f.grenades = Math.min(f.maxGrenades, f.grenades);
    }
  }
  if (paths.includes('interactables.barrel.hp')) {
    for (const br of state.barrels) if (br.alive) br.hp = interactables.barrel.hp;
  }
}

export function setTuning(path, raw) {
  const f = fields.get(path);
  if (!canTune() || !f || !['number','string'].includes(typeof raw) ||
      !String(raw).trim() || !Number.isFinite(Number(raw))) return false;
  let { min, max, step } = f;
  const { grenade, fighter: {height} } = GAMEPLAY_CONFIG;
  if (path === 'grenade.startCount') max = Math.min(max, grenade.maxCount);
  if (path === 'grenade.maxCount') min = Math.max(min, grenade.startCount);
  if (path === 'fighter.height.stand') min = Math.max(min, height.crouch);
  if (path === 'fighter.height.prone') max = Math.min(max, height.crouch);
  if (path === 'fighter.height.crouch') {
    min = Math.max(min, height.prone);
    max = Math.min(max, height.stand);
  }
  const clamped = Math.max(min, Math.min(max, Number(raw)));
  const value = Number((min + Math.round((clamped-min)/step + 1e-9)*step).toFixed(6));
  if (value !== f.value) {
    f.write(value);
    if (value === f.initial) edited.delete(path); else edited.add(path);
    sync([path]);
  }
  return true;
}

function restore(prefix) {
  const changed = [];
  for (const f of fields.values()) {
    if (prefix && f.path !== prefix && !f.path.startsWith(prefix + '.')) continue;
    if (!edited.delete(f.path)) continue;
    f.write(f.initial);
    changed.push(f.path);
  }
  if (changed.length) sync(changed);
}
export function resetTuning(prefix = '') {
  if (canTune()) restore(prefix);
}

// 在建房、创建角色前同步执行。即使关闭面板也不能把本地修改带进联机。
const listeners = new Set();
export function onTuningScopeChange(callback) { listeners.add(callback); }
export function refreshTuningScope() {
  if (!canTune()) restore('');
  for (const notify of listeners) notify();
}
