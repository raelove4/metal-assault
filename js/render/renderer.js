import {drawZones,drawGuidance} from './hardpointHud.js';
import {advanceFire} from '../shared/tactical.js';
import {drawWeaponPoints} from './weaponPoints.js';
import {drawFields,tacticalOverlay} from './tacticalFx.js';
import {panorama} from './assets/frontlineArt.js';
import {hint,prefs} from '../core/preferences.js';
import {drawWorldFx,drawKill} from './combatFx.js';
import {drawReport,reportVisible} from './afterAction.js';
import { drawProjectiles } from './projectileFx.js';
import { reportRenderIssue } from './renderIssues.js';
import { getMapData } from '../config/maps.js';
import {drawCourseMarker,drawFriendlyMarkers,drawCountdown,drawMatch,drawBoard,drawRadar,drawLoadout} from './combatHud.js';
import {boardOpen} from './combatInfo.js';
import { GAME_MODES } from '../config/modes.js';
import { state, VIEW_W, VIEW_H, ZOOM } from '../state.js';
import {tier} from './performance.js';
import { renderConfig } from './renderConfig.js';
import { world3d, getWorld3D } from './world3d.js';
import { VISUAL_CONFIG as visual } from '../config/visualConfig.js';
import { visualOrigin } from './viewGeometry.js';
import { GAMEPLAY_CONFIG } from '../config/gameplay.js';

import {drawFeed,drawCanvasAvatar,drawSpectate} from './pvpHud.js';
export function render(ctx) {
  const { player, camera, mouse } = state;
  if (!player) return;

  const map = getMapData(state.currentMapId);
  let use3D = renderConfig.get('renderBackend') === '3d';
  const hud = visual.hud;
  const origin = visualOrigin(camera, state.screenShake*prefs.shake/100);
  if (use3D) {
    // WebGL 延迟创建；设备不支持时仍能进入原版 2D 与 HUD。
    try {
      ctx.clearRect(0, 0, VIEW_W, VIEW_H);
      getWorld3D().syncAndRender(ctx.canvas, state, map, origin);
    } catch (error) {
      reportRenderIssue(world3d?.stage || '3D 初始化',error,'已切换到 2D');
      renderConfig.set('renderBackend','2d');
      use3D = false;
    }
  }
  if (!use3D) {
    world3d?.setVisible(false);
    ctx.fillStyle = '#0f131a';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  // ==================== 1. 世界空间渲染 ====================
  ctx.save();
  ctx.scale(ZOOM, ZOOM);
  ctx.translate(-origin.x, -origin.y);

  if (!use3D) {
    if(map.backdrop)ctx.drawImage(panorama(map),0,0);
    for (const r of map.rooms) {
      if(map.backdrop&&r.type==='sky')continue;
      const bgMap = {
        blueBase: '#131d2e', redBase: '#261419', stairwell: '#181c24',
        cargo1F: '#141820', corridor2F: '#19202b', atrium: '#111927',
        bunker3F: '#1b222e', sky: '#0c1629'
      };
      ctx.fillStyle = bgMap[r.type] || '#161b22';
      ctx.fillRect(r.x, r.y, r.w, r.h);

      ctx.strokeStyle = 'rgba(255,255,255,0.035)';
      ctx.lineWidth = 1;
      for (let gx = r.x; gx <= r.x + r.w; gx += 60) {
        ctx.beginPath(); ctx.moveTo(gx, r.y); ctx.lineTo(gx, r.y + r.h); ctx.stroke();
      }
      if (r.type === 'atrium') {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.05)';
        ctx.fillRect(r.x + 30, r.y + 20, r.w - 60, 140);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
        ctx.lineWidth = 2;
        ctx.strokeRect(r.x + 30, r.y + 20, r.w - 60, 140);
      }
    }

    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.font = 'bold 26px monospace';
    ctx.textAlign = 'center';
    for (const lb of (map.labels || [])) ctx.fillText(lb.text, lb.x, lb.y);

    for (const l of map.ladders) {
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(l.x + 4, l.y); ctx.lineTo(l.x + 4, l.y + l.h);
      ctx.moveTo(l.x + l.w - 4, l.y); ctx.lineTo(l.x + l.w - 4, l.y + l.h);
      for (let ry = l.y + 12; ry < l.y + l.h; ry += 16) {
        ctx.moveTo(l.x + 4, ry); ctx.lineTo(l.x + l.w - 4, ry);
      }
      ctx.stroke();
    }

    for (const p of map.platforms) {
      if (p.type === 'solid') {
        ctx.fillStyle = '#2b3445'; ctx.fillRect(p.x, p.y, p.w, p.h);
        ctx.strokeStyle = '#475569'; ctx.lineWidth = 1.5; ctx.strokeRect(p.x, p.y, p.w, p.h);
        ctx.fillStyle = '#64748b'; ctx.fillRect(p.x, p.y, p.w, 2.5);
      } else {
        ctx.fillStyle = '#475569'; ctx.fillRect(p.x, p.y, p.w, p.h);
        ctx.fillStyle = '#f59e0b'; ctx.fillRect(p.x, p.y, p.w, 2.5);
      }
    }

    for (const d of state.doors) {
      ctx.fillStyle = '#1e293b'; ctx.fillRect(d.x - 2, d.y, d.w + 4, d.h);
      const closedH = d.h * (1 - d.openAmount);
      if (closedH > 2) {
        ctx.fillStyle = '#64748b'; ctx.fillRect(d.x, d.y, d.w, closedH);
        ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 1.5; ctx.strokeRect(d.x, d.y, d.w, closedH);
        ctx.fillStyle = '#eab308'; ctx.fillRect(d.x + 2, d.y + closedH - 7, d.w - 4, 5);
      }
      ctx.fillStyle = d.openAmount > 0.5 ? '#22c55e' : '#ef4444';
      ctx.fillRect(d.x + 3, d.y - 6, d.w - 6, 4);
    }

    for (const br of state.barrels) {
      if (!br.alive) continue;
      ctx.fillStyle = '#dc2626'; ctx.fillRect(br.x, br.y, br.w, br.h);
      ctx.fillStyle = '#facc15'; ctx.fillRect(br.x, br.y + 15, br.w, 10);
      ctx.strokeStyle = '#0d1117'; ctx.lineWidth = 1.5; ctx.strokeRect(br.x, br.y, br.w, br.h);
    }
    for (const supply of (state.supplies || [state.supply])) {
      if (!supply?.active) continue;
      ctx.fillStyle = '#16a34a'; ctx.fillRect(supply.x, supply.y, supply.w, supply.h);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(supply.x + 14, supply.y + 7, 8, 20);
      ctx.fillRect(supply.x + 8, supply.y + 13, 20, 8);
      ctx.strokeStyle = '#0d1117'; ctx.strokeRect(supply.x, supply.y, supply.w, supply.h);
    }

    ctx.fillStyle = '#eab308';
    for (const s of state.shells) {
      ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.rot);
      ctx.fillRect(-2.5, -1.2, 5, 2.4); ctx.restore();
    }
    drawZones(ctx,state,map);
    for (const f of state.fighters) f.draw(ctx);

  }

  if(use3D)drawZones(ctx,state,map);
  drawWeaponPoints(ctx,state);
  if(use3D)drawFriendlyMarkers(ctx,state);
  if(state.tutorial)drawCourseMarker(ctx,state,origin);
  // 手雷预备投掷虚线抛物线（2D/3D 模式均叠加在顶层显示）
  if (player.alive && player.isAimingGrenade && state.matchState === 'playing') {
    const gc = GAMEPLAY_CONFIG.grenade;
    let px = player.cx;
    let py = player.cy;
    let pvx = Math.cos(player.aimAngle) * gc.throwSpeed + player.vx * gc.inheritVx;
    let pvy = Math.sin(player.aimAngle) * gc.throwSpeed + gc.liftVy;
    const stepDt = gc.previewStepDt;

    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(px, py);

    if(player.throwableId==='fire'){
      const probe={x:px,y:py,vx:pvx,vy:pvy,owner:player.id};
      // 只预估静态地形，不用瞄准线暴露视野外敌人。
      for(let t=0;t<4.5;t+=stepDt){
        const hit=advanceFire(probe,stepDt,map.platforms,[]);
        px=probe.x;py=probe.y;ctx.lineTo(px,py);
        if(hit||py>map.height)break;
      }
    }else for (let t = 0; t < gc.fuse; t += stepDt) {
      pvy += GAMEPLAY_CONFIG.fighter.gravity * gc.gravityMult * stepDt;
      px += pvx * stepDt;
      py += pvy * stepDt;
      let bounced = false;
      for (const p of map.platforms) {
        if (p.type === 'solid' && px > p.x && px < p.x + p.w && py > p.y && py < p.y + p.h) {
          if (py - pvy * stepDt <= p.y) { py = p.y; pvy *= gc.bounceY; pvx *= gc.bounceFloorX; }
          else if (py - pvy * stepDt >= p.y + p.h) { py = p.y + p.h; pvy *= gc.bounceY; }
          else pvx *= gc.bounceWallX;
          bounced = true;
          break;
        }
        if (p.type === 'oneWay' && pvy > 0 && px > p.x && px < p.x + p.w && py > p.y && py - pvy * stepDt <= p.y + 4) {
          py = p.y; pvy *= gc.bounceY; pvx *= gc.bounceFloorX;
          bounced = true;
          break;
        }
      }
      ctx.lineTo(px, py);
      if (bounced && Math.hypot(pvx, pvy) < 40) break;
    }
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.strokeStyle = 'rgba(239, 68, 68, 0.75)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawProjectiles(ctx, state.bullets, state.bulletTrails);
  drawWorldFx(ctx,state,use3D);

  // 粒子与浮空伤害字保留在顶层（2D/3D 共用）
 let decorative=tier().particles;
 for (const p of state.particles) {
    if(p.type!=='blastRing'&&decorative--<=0)continue;
    if (p.type === 'blastRing') {
      const t = Math.max(0, p.life / (p.maxLife || visual.fx.blastRingSec)); // 1 -> 0 淡出
      const progress = 1 - t;                              // 0 -> 1 扩散

      ctx.save();
      ctx.globalAlpha = 1;

      // 1. 半透明填充，直观看出覆盖区域
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(251, 146, 60, ${(t * visual.fx.blastFillOpacity).toFixed(3)})`;
      ctx.fill();

      // 2. 精确判定外圈（真实 radius 边界）
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = `rgba(255, 237, 213, ${(t * visual.fx.blastEdgeOpacity).toFixed(3)})`;
      ctx.stroke();

      // 3. 快速扩散的内圈冲击波
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * (0.25 + 0.75 * progress), 0, Math.PI * 2);
      ctx.lineWidth = 2.5 * t;
      ctx.strokeStyle = `rgba(249, 115, 22, ${(t * visual.fx.blastWaveOpacity).toFixed(3)})`;
      ctx.stroke();
      ctx.restore();
      continue;
    }
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;

  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  for (const ft of state.floatTexts) {
    ctx.font = ft.damageTarget != null ? '900 14px "Microsoft YaHei", sans-serif' : 'bold 12px sans-serif';
    ctx.globalAlpha = Math.min(1, ft.life * visual.fx.floatTextFadeRate);
    ctx.strokeStyle = 'rgba(8,12,20,.92)';
    ctx.lineWidth = ft.damageTarget != null ? 3.5 : 2.5;
    ctx.strokeText(ft.text, ft.x, ft.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
  }
  ctx.globalAlpha = 1;
  drawFields(ctx,state.fields,state.spectateTarget||player);
  ctx.restore();
  tacticalOverlay(ctx,state.fields,player,VIEW_W,VIEW_H);

  // ==================== 2. 狙击开镜暗角 ====================
  if (player.isScoped) {
    const grad = ctx.createRadialGradient(mouse.screenX, mouse.screenY, hud.scope.innerRadius, mouse.screenX, mouse.screenY, VIEW_W * hud.scope.outerWidthRatio);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,8,18,${hud.scope.opacity})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  // ==================== 3. 顶部比分 + 剩余时间 + 目标 ====================
  const mode = GAME_MODES[state.currentModeId] || GAME_MODES.tdm;
  drawGuidance(ctx,state,map,origin);
  drawMatch(ctx,state,mode,map);
  const radarBottom=drawRadar(ctx,state,map);
  drawFeed(ctx,state,hud,radarBottom);
  if(player.alive)drawLoadout(ctx,player);

  // ==================== 7. 倒计时 / 回合结束 / 阵亡 / 结算遮罩 ====================
  if (state.matchState === 'countdown') {
    drawCountdown(ctx,state,map,mode);
  } else if (state.matchState === 'round_end') {
    ctx.save();
    ctx.fillStyle = 'rgba(9, 12, 16, 0.56)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    const rr = state.roundResult || {};
    const winner = rr.winner || 'draw';
    const isWin = winner === player.team;
    const title = winner === 'draw' ? '本 回 合 平 局' : (isWin ? '回 合 胜 利' : '回 合 失 败');
    const titleColor = winner === 'draw' ? '#facc15' : (isWin ? '#4ade80' : '#ff4d6d');

    const bannerW = 480, bannerH = 152;
    const bx = VIEW_W / 2 - bannerW / 2;
    const by = VIEW_H / 2 - bannerH / 2;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fillRect(bx, by, bannerW, bannerH);
    ctx.strokeStyle = titleColor;
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, bannerW, bannerH);

    ctx.textAlign = 'center';
    ctx.fillStyle = titleColor;
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText(title, VIEW_W / 2, by + 54);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText(rr.reason || '本回合已结束', VIEW_W / 2, by + 90);

    const leftSec = Math.max(0, state.roundEndTimer ?? 0);
    const cdText = leftSec > 0
      ? `${leftSec.toFixed(1)} 秒后开始下一回合...`
      : '即将开始下一回合...';
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 14px monospace';
    ctx.fillText(cdText, VIEW_W / 2, by + 126);
    ctx.restore();
  } else if (state.goBannerTimer > 0) {
    ctx.save(); ctx.globalAlpha = Math.min(1, state.goBannerTimer * 2);
    ctx.fillStyle='#0b1927ee';
    if(mode.id==='arms_race'||mode.id==='hardpoint')ctx.translate(0,8);ctx.fillRect(VIEW_W/2-90,95,180,36);
    ctx.textAlign='center';ctx.fillStyle='#ffca67';ctx.font='bold 17px sans-serif';
    ctx.fillText('战 斗 开 始',VIEW_W/2,119);
    ctx.restore();
  }

  drawSpectate(ctx,state,mode);
  if(state.matchState==='ended'&&state.matchResult){
    const h=state.highlights;
    if(!reportVisible(h))drawKill(ctx,h,VIEW_W/2,112);
    else drawReport(ctx,state,mode,map);
  }
  else if(state.matchState==='playing'||state.matchState==='round_end')drawKill(ctx,state.highlights,VIEW_W/2,mode.id==='arms_race'?(player.alive?126:210):mode.id==='hardpoint'?(player.alive?134:216):112);

  if(boardOpen(state)){
    drawBoard(ctx,state,mode,map,drawCanvasAvatar);
    return;
  }

  // ==================== 8. 动态准星 / 换弹环 / 轻量浮窗 & 命中反馈 ====================
  if (state.matchState === 'playing' && player.alive && !state.isPaused) {
    const cx = mouse.screenX, cy = mouse.screenY;
    if (player.isScoped) {
      ctx.strokeStyle = 'rgba(76, 201, 240, 0.85)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, 26, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      const {scopeLength:arm,scopeGap:gap}=hud.crosshair;
      ctx.moveTo(cx - arm, cy); ctx.lineTo(cx - gap, cy);
      ctx.moveTo(cx + gap, cy); ctx.lineTo(cx + arm, cy);
      ctx.moveTo(cx, cy - arm); ctx.lineTo(cx, cy - gap);
      ctx.moveTo(cx, cy + gap); ctx.lineTo(cx, cy + arm);
      ctx.stroke();
      ctx.fillStyle = '#ff2a5f';
      ctx.beginPath(); ctx.arc(cx, cy, hud.crosshair.scopeDot, 0, Math.PI * 2); ctx.fill();
    } else {
      const gap = hud.crosshair.gapBase + player.getCurrentSpread() * hud.crosshair.spreadScale;
      ctx.strokeStyle = prefs.color; ctx.lineWidth = 2*prefs.size/100;
      ctx.beginPath();
      const arm = hud.crosshair.armLength*prefs.size/100;
      ctx.moveTo(cx - gap - arm, cy); ctx.lineTo(cx - gap, cy);
      ctx.moveTo(cx + gap, cy); ctx.lineTo(cx + gap + arm, cy);
      ctx.moveTo(cx, cy - gap - arm); ctx.lineTo(cx, cy - gap);
      ctx.moveTo(cx, cy + gap); ctx.lineTo(cx, cy + gap + arm);
      ctx.stroke();
    }

    if (player.reloadTimer > 0) {
      const curW = player.weapon;
      const total = player.reloadTotal || (curW.reload * player.perkMods.reloadMult);
      const pct = Math.max(0, Math.min(1, 1 - player.reloadTimer / total));
      const radius = 20;

      ctx.save();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      const canInterrupt = curW.reloadType === 'shell' && player.ammo[player.weaponIdx] > 0;
      ctx.strokeStyle = canInterrupt ? '#4ade80' : '#facc15';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
      ctx.stroke();

      if (curW.reloadType === 'shell' && curW.mag > 0) {
        const bw = 36, bh = 4, bx = cx - bw / 2, by = cy + radius + 8;
        const gapP = 2;
        const pw = (bw - (curW.mag - 1) * gapP) / curW.mag;
        const curA = player.ammo[player.weaponIdx];
        for (let i = 0; i < curW.mag; i++) {
          ctx.fillStyle = i < curA ? '#4ade80' : '#334155';
          ctx.fillRect(bx + i * (pw + gapP), by, pw, bh);
        }
      }
      ctx.restore();
    }

    if (player.swapToastTimer > 0 && player.swapToastText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, player.swapToastTimer * 2.2);
      ctx.textAlign = 'center';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillStyle = player.swapToastColor || '#facc15';
      ctx.fillText(player.swapToastText, cx, cy - 28);
      ctx.restore();
    }

    if (state.hitmarker.timer > 0) {
      ctx.strokeStyle = state.hitmarker.isHeadshot ? '#ff2a5f' : '#ffffff';
      ctx.lineWidth = state.hitmarker.isHeadshot ? 3 : 2;
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy - 8); ctx.lineTo(cx - 3, cy - 3);
      ctx.moveTo(cx + 8, cy - 8); ctx.lineTo(cx + 3, cy - 3);
      ctx.moveTo(cx - 8, cy + 8); ctx.lineTo(cx - 3, cy + 3);
      ctx.moveTo(cx + 8, cy + 8); ctx.lineTo(cx + 3, cy + 3);
      ctx.stroke();
    }
  }
}