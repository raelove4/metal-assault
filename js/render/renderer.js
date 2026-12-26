import { reportRenderIssue } from './renderIssues.js';
import { getMapData } from '../config/maps.js';
import { GAME_MODES, modeGoal } from '../config/modes.js';
import { state, VIEW_W, VIEW_H, ZOOM, WORLD_VIEW_W, WORLD_VIEW_H } from '../state.js';
import { AVATARS_DB } from '../core/progression.js';
import { renderConfig } from './renderConfig.js';
import { world3d, getWorld3D } from './world3d.js';
import { VISUAL_CONFIG as visual } from '../config/visualConfig.js';
import { visualOrigin } from './viewGeometry.js';
import { GAMEPLAY_CONFIG } from '../config/gameplay.js';

const avatarImgCache = new Map();

function drawCanvasAvatar(ctx, f, x, y, size) {
  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(x, y, size, size);

  if (f.isBot) {
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, y, size, size);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('AI', x + size / 2, y + size / 2 + 0.5);
    ctx.restore();
    return;
  }

  const av = AVATARS_DB.find(a => a.id === (f.avatarId || 'vanguard')) || AVATARS_DB[0];
  let drewImg = false;
  if (f.avatarUrl) {
    let img = avatarImgCache.get(f.avatarUrl);
    if (!img) {
      img = new Image();
      img.src = f.avatarUrl;
      avatarImgCache.set(f.avatarUrl, img);
    }
    if (img.complete && img.naturalWidth > 0) {
      ctx.beginPath();
      ctx.rect(x, y, size, size);
      ctx.clip();
      ctx.drawImage(img, x, y, size, size);
      drewImg = true;
    }
  }

  if (!drewImg) {
    ctx.fillStyle = av.color;
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(av.name.slice(0, 2), x + size / 2, y + size / 2 + 0.5);
  }

  ctx.strokeStyle = av.color;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(x, y, size, size);
  ctx.restore();
}

export function render(ctx) {
  const { player, camera, mouse } = state;
  if (!player) return;

  const map = getMapData(state.currentMapId);
  let use3D = renderConfig.get('renderBackend') === '3d';
  const hud = visual.hud;
  const origin = visualOrigin(camera, state.screenShake);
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
    for (const r of map.rooms) {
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
    for (const f of state.fighters) f.draw(ctx);

    for (const g of state.grenades) {
      ctx.fillStyle = '#22c55e';
      ctx.beginPath(); ctx.arc(g.x, g.y, 5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 1.8; ctx.stroke();
    }
  }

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

    for (let t = 0; t < gc.fuse; t += stepDt) {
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

  if (!use3D) {
    for (const b of state.bullets) {
      ctx.save();
      if (b.isCustomTracer) { ctx.shadowColor = b.color; ctx.shadowBlur = 8; }
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.explosive ? 4.5 : (b.isCustomTracer ? 3.0 : (b.pierce ? 2.8 : 2.2));
      ctx.beginPath(); ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * (b.isCustomTracer ? 0.032 : 0.02), b.y - b.vy * (b.isCustomTracer ? 0.032 : 0.02));
      ctx.stroke();
      ctx.restore();
    }
  }

  // 粒子与浮空伤害字保留在顶层（2D/3D 共用）
 for (const p of state.particles) {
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
  ctx.restore();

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
  const mins = String(Math.floor(state.matchTimeLeft / 60)).padStart(2, '0');
  const secs = String(Math.floor(state.matchTimeLeft % 60)).padStart(2, '0');

  ctx.fillStyle = 'rgba(13, 17, 23, 0.86)';
  ctx.fillRect(VIEW_W / 2 - hud.score.width/2, hud.score.top, hud.score.width, hud.score.height);
  ctx.textAlign = 'center';
  ctx.font = 'bold 20px monospace';
  ctx.fillStyle = '#3b82f6';
  ctx.fillText(`蓝队 ${state.teamScore.blue}`, VIEW_W / 2 - hud.score.teamOffset, 34);
  ctx.fillStyle = state.matchTimeLeft <= hud.timerWarningSec ? '#ff4d6d' : '#facc15';
  ctx.font = 'bold 17px monospace';
  ctx.fillText(`${mins}:${secs}`, VIEW_W / 2, 33);
  ctx.font = 'bold 20px monospace';
  ctx.fillStyle = '#ef4444';
  ctx.fillText(`${state.teamScore.red} 红队`, VIEW_W / 2 + hud.score.teamOffset, 34);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '11px sans-serif';
  const goalText = modeGoal(mode);
  ctx.fillText(`${mode.short} · ${goalText} · 配置 ${state.activePresetIdx + 1}`, VIEW_W / 2, 54);

  // ==================== 4. 右上角雷达小地图 & 击杀播报 ====================
  const mw = hud.minimap.width, mh = hud.minimap.height, mx = VIEW_W - mw - hud.minimap.right, my = hud.minimap.top;
  const sx = mw / map.width, sy = mh / map.height;
  ctx.fillStyle = 'rgba(13, 17, 23, 0.88)';
  ctx.fillRect(mx, my, mw, mh);
  ctx.strokeStyle = '#334155'; ctx.lineWidth = 1.5;
  ctx.strokeRect(mx, my, mw, mh);

  ctx.fillStyle = '#475569';
  for (const p of map.platforms) {
    ctx.fillRect(mx + p.x * sx, my + p.y * sy, Math.max(1.5, p.w * sx), Math.max(1.5, p.h * sy));
  }
  for (const d of state.doors) {
    ctx.fillStyle = d.openAmount > 0.5 ? '#22c55e' : '#eab308';
    ctx.fillRect(mx + d.x * sx, my + d.y * sy, 2, d.h * sy);
  }
  ctx.strokeStyle = player.isScoped ? 'rgba(76, 201, 240, 0.8)' : 'rgba(250, 204, 21, 0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(mx + camera.x * sx, my + camera.y * sy, WORLD_VIEW_W * sx, WORLD_VIEW_H * sy);

  for (const f of state.fighters) {
    if (!f.alive || f.disconnected) continue;
    if (f.team !== player.team && f.radarRevealTimer <= 0 && Math.hypot(f.cx - player.cx, f.cy - player.cy) > GAMEPLAY_CONFIG.radar.nearbyEnemyDistance) continue;
    ctx.fillStyle = f === player ? '#facc15' : (f.team === 'blue' ? '#38bdf8' : '#ef4444');
    ctx.beginPath(); ctx.arc(mx + f.cx * sx, my + f.cy * sy, f === player ? hud.minimap.selfDot : hud.minimap.otherDot, 0, Math.PI * 2); ctx.fill();
  }

  const feedRightX = VIEW_W - hud.minimap.right;
  let feedY = my + mh + hud.killFeed.topGap;

  const getWeaponBadge = (w) => {
    if (!w) return '🔫 击杀';
    if (w.includes('爆炸') || w.includes('雷')) return `💥 ${w}`;
    if (w.includes('刀') || w.includes('近战')) return `🔪 ${w}`;
    if (w.includes('狙')) return `🎯 ${w}`;
    return `🔫 ${w}`;
  };

  for (const k of state.killFeed) {
    const killerName = k.killer || '未知';
    const victimName = k.victim || '未知';
    const weaponText = getWeaponBadge(k.weapon);
    const hsText = k.isHeadshot ? ' 💀爆头' : '';
    const revText = k.isRevenge ? ' 🔥复仇' : '';

    const killerColor = k.killerTeam === 'blue' ? '#60a5fa' : '#f87171';
    const victimColor = k.victimTeam === 'blue' ? '#60a5fa' : '#f87171';

    ctx.save();
    ctx.globalAlpha = Math.min(1, k.life / hud.killFeed.fadeSec);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
    const wKiller = ctx.measureText(killerName).width;
    const wVictim = ctx.measureText(victimName).width;

    ctx.font = 'bold 11.5px "Microsoft YaHei", sans-serif';
    const wWeapon = ctx.measureText(weaponText).width;
    const wExtra = (hsText || revText) ? ctx.measureText(hsText + revText).width + 6 : 0;

    const padX = 10;
    const gap = 8;
    const badgePadX = 6;
    const badgeW = wWeapon + badgePadX * 2;
    const totalW = padX * 2 + wKiller + gap + badgeW + wExtra + gap + wVictim;
    const boxH = hud.killFeed.rowHeight;
    const boxX = feedRightX - totalW;

    const isMeInvolved = player && (killerName === player.name || victimName === player.name);

    ctx.fillStyle = isMeInvolved ? 'rgba(15, 23, 42, 0.9)' : 'rgba(15, 23, 42, 0.72)';
    ctx.beginPath();
    ctx.roundRect(boxX, feedY, totalW, boxH, 4);
    ctx.fill();

    ctx.strokeStyle = isMeInvolved ? 'rgba(250, 204, 21, 0.8)' : 'rgba(148, 163, 184, 0.28)';
    ctx.lineWidth = isMeInvolved ? 1.5 : 1;
    ctx.stroke();

    let curX = boxX + padX;
    const centerY = feedY + boxH / 2;

    ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = killerColor;
    ctx.fillText(killerName, curX, centerY);
    curX += wKiller + gap;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.beginPath();
    ctx.roundRect(curX, feedY + 4, badgeW, boxH - 8, 3);
    ctx.fill();

    ctx.font = 'bold 11.5px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = '#fde047';
    ctx.fillText(weaponText, curX + badgePadX, centerY);
    curX += badgeW;

    if (hsText || revText) {
      curX += 4;
      ctx.fillStyle = '#fb923c';
      ctx.fillText(hsText + revText, curX, centerY);
      curX += wExtra - 4;
    }

    curX += gap;

    ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = victimColor;
    ctx.fillText(victimName, curX, centerY);

    ctx.restore();
    feedY += boxH + hud.killFeed.rowGap;
  }

  // ==================== 5 & 6. 弹头奇兵风格一体化底部 HUD ====================
  if (player.alive) {
    const hudH = hud.bottom.height;
    const hudY = VIEW_H - hudH - hud.bottom.bottom;
    const hudX = hud.bottom.marginX;
    const hudW = VIEW_W - 2*hudX;

    ctx.fillStyle = 'rgba(13, 18, 28, 0.92)';
    ctx.fillRect(hudX, hudY, hudW, hudH);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(hudX, hudY, hudW, hudH);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.fillRect(hudX, hudY, hudW, 2);

    // ---------- 左侧：全武器 + 投掷物 + 战术道具 略缩快捷槽 ----------
    const slotS = hud.bottom.slotSize;
    const slotGap = hud.bottom.slotGap;
    const slotBaseX = hudX + 10;
    const slotBaseY = hudY + 8;

    const slotKeys = ['1', '2', '3', '4'];
    for (let i = 0; i < 4; i++) {
      const sxSlot = slotBaseX + i * (slotS + slotGap);
      const w = player.weapons[i];
      const isActive = i === player.weaponIdx;

      ctx.fillStyle = isActive ? 'rgba(37, 99, 235, 0.38)' : 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = isActive ? '#38bdf8' : '#334155';
      ctx.lineWidth = isActive ? 2 : 1;
      ctx.fillRect(sxSlot, slotBaseY, slotS, slotS);
      ctx.strokeRect(sxSlot, slotBaseY, slotS, slotS);

      ctx.textAlign = 'left';
      ctx.fillStyle = isActive ? '#38bdf8' : '#64748b';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(slotKeys[i], sxSlot + 4, slotBaseY + 11);

      if (!w) {
        ctx.textAlign = 'center';
        ctx.fillStyle = '#475569';
        ctx.font = '11px sans-serif';
        ctx.fillText('空槽', sxSlot + slotS / 2, slotBaseY + 32);
        continue;
      }

      ctx.save();
      ctx.translate(sxSlot + slotS / 2, slotBaseY + 25);
      if (w.isMelee) {
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath(); ctx.moveTo(-12, 3); ctx.lineTo(12, -4); ctx.lineTo(10, 2); ctx.lineTo(-10, 6); ctx.closePath(); ctx.fill();
      } else {
        const iconLen = Math.min(34, Math.max(18, w.len * 0.95));
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(-iconLen / 2, -4, iconLen, 7);
        ctx.fillStyle = w.color;
        ctx.fillRect(iconLen / 2 - 6, -3, 6, 5);
        ctx.fillStyle = '#475569';
        ctx.fillRect(-iconLen / 2 + 4, 3, 5, 5);
      }
      ctx.restore();

      ctx.textAlign = 'center';
      ctx.fillStyle = isActive ? '#ffffff' : '#94a3b8';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(w.short, sxSlot + slotS / 2, slotBaseY + 46);
    }

    // [G] 投掷物略缩槽
    const gSlotX = slotBaseX + 4 * (slotS + slotGap) + 6;
    const grenReady = player.grenades > 0 && player.grenadeCd <= 0;
    ctx.fillStyle = grenReady ? 'rgba(245, 158, 11, 0.2)' : 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = grenReady ? '#f59e0b' : '#334155';
    ctx.lineWidth = grenReady ? 1.5 : 1;
    ctx.fillRect(gSlotX, slotBaseY, slotS, slotS);
    ctx.strokeRect(gSlotX, slotBaseY, slotS, slotS);
    ctx.textAlign = 'left'; ctx.fillStyle = '#f59e0b'; ctx.font = 'bold 10px monospace';
    ctx.fillText('G', gSlotX + 4, slotBaseY + 11);
    ctx.textAlign = 'center'; ctx.fillStyle = grenReady ? '#fef08a' : '#64748b'; ctx.font = 'bold 11px sans-serif';
    ctx.fillText('破片雷', gSlotX + slotS / 2, slotBaseY + 29);
    ctx.fillStyle = '#f59e0b'; ctx.font = 'bold 11px monospace';
    ctx.fillText(player.grenadeCd > 0 ? `${player.grenadeCd.toFixed(1)}s` : `×${player.grenades}`, gSlotX + slotS / 2, slotBaseY + 46);

    // [Q] 战术道具/回复品略缩槽
    const qSlotX = gSlotX + slotS + slotGap;
    const gadReady = player.gadgetCharges > 0 && player.gadgetCd <= 0;
    ctx.fillStyle = gadReady ? 'rgba(16, 185, 129, 0.2)' : 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = gadReady ? player.gadget.color : '#334155';
    ctx.lineWidth = gadReady ? 1.5 : 1;
    ctx.fillRect(qSlotX, slotBaseY, slotS, slotS);
    ctx.strokeRect(qSlotX, slotBaseY, slotS, slotS);
    ctx.textAlign = 'left'; ctx.fillStyle = player.gadget.color; ctx.font = 'bold 10px monospace';
    ctx.fillText('Q', qSlotX + 4, slotBaseY + 11);
    ctx.textAlign = 'center'; ctx.fillStyle = gadReady ? '#ffffff' : '#64748b'; ctx.font = 'bold 11px sans-serif';
    ctx.fillText(player.gadget.short, qSlotX + slotS / 2, slotBaseY + 29);
    ctx.fillStyle = player.gadget.color; ctx.font = 'bold 11px monospace';
    ctx.fillText(player.gadgetCd > 0 ? `${player.gadgetCd.toFixed(1)}s` : `×${player.gadgetCharges}`, qSlotX + slotS / 2, slotBaseY + 46);

    // ---------- 中间：生命 / 护甲 / 耐力 三联条 + 姿态与天赋 ----------
    const midX = qSlotX + slotS + 18;
    const midW = hud.bottom.middleWidth;
    const barW3 = hud.bottom.statWidth;
    const barGap3 = hud.bottom.statGap;

    const drawStatBar = (bx, label, val, maxVal, color) => {
      const pct = maxVal > 0 ? Math.max(0, Math.min(1, val / maxVal)) : 0;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(bx, hudY + 22, barW3, 18);
      ctx.fillStyle = color;
      ctx.fillRect(bx, hudY + 22, barW3 * pct, 18);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, hudY + 22, barW3, 18);

      ctx.textAlign = 'left'; ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 11px sans-serif';
      ctx.fillText(label, bx + 2, hudY + 17);
      ctx.textAlign = 'right'; ctx.fillStyle = '#ffffff'; ctx.font = 'bold 11px monospace';
      ctx.fillText(`${Math.ceil(val)}`, bx + barW3 - 2, hudY + 17);
    };

    drawStatBar(midX, '生命 HP', player.hp, player.maxHp, player.hp > 35 ? '#ef4444' : '#dc2626');
    drawStatBar(midX + barW3 + barGap3, '护甲 AP', player.ap, player.maxAp, '#3b82f6');
    drawStatBar(midX + (barW3 + barGap3) * 2, '耐力 SP', player.stamina, GAMEPLAY_CONFIG.fighter.stamina.max, '#eab308');

    const stanceLabel = player.onLadder ? '爬梯' : { stand: '站立', crouch: '静音蹲', prone: '静音趴' }[player.stance];
    ctx.textAlign = 'left'; ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 11px sans-serif';
    ctx.fillText(`姿态: ${stanceLabel}`, midX, hudY + 57);
    let perkX = midX + 86;
    for (const pk of player.perkMods.activeNames) {
      ctx.fillStyle = pk.color;
      ctx.fillText(`◆${pk.name}`, perkX, hudY + 57);
      perkX += 76;
    }

    // ---------- 右侧：当前手持武器主 HUD（弹粒条 + 大号弹药） ----------
    const rightX = midX + midW + 16;
    const rightW = hudX + hudW - rightX - 8;
    const curW = player.weapon;
    const curAmmo = player.ammo[player.weaponIdx] ?? 0;
    const curRes = player.reserveAmmo?.[player.weaponIdx] ?? 0;
    const isLowAmmo = !curW.isMelee && curW.mag > 0 && curAmmo <= Math.max(1, Math.floor(curW.mag * hud.lowAmmoRatio));

    ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
    ctx.fillRect(rightX, hudY + 6, rightW, hudH - 12);
    ctx.strokeStyle = isLowAmmo ? '#ef4444' : '#475569';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(rightX, hudY + 6, rightW, hudH - 12);

    const pipAreaX = rightX + 10;
    const pipAreaY = hudY + 12;
    const pipAreaW = rightW - 20;
    if (!curW.isMelee && curW.mag > 0) {
      const pipCount = curW.mag <= 12 ? curW.mag : 20;
      const filledPips = curW.mag <= 12 ? curAmmo : Math.ceil((curAmmo / curW.mag) * pipCount);
      const pipGap = 3;
      const pipW = (pipAreaW - (pipCount - 1) * pipGap) / pipCount;
      for (let i = 0; i < pipCount; i++) {
        ctx.fillStyle = i < filledPips ? (isLowAmmo ? '#ef4444' : '#facc15') : '#1e293b';
        ctx.fillRect(pipAreaX + i * (pipW + pipGap), pipAreaY, pipW, 6);
      }
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText(curW.name, rightX + 10, hudY + 37);

    ctx.fillStyle = player.reloadTimer > 0 ? '#facc15' : '#64748b';
    ctx.font = 'bold 11px sans-serif';
    const subStatus = player.reloadTimer > 0
      ? (curW.reloadType === 'shell' && curAmmo > 0 ? '逐发装填中 (左键可打断)' : '换弹中...')
      : (curW.reloadType === 'shell' ? '单发装填' : (curW.isMelee ? '近战机动 +15%' : '整匣换弹'));
    ctx.fillText(subStatus, rightX + 10, hudY + 54);

    ctx.textAlign = 'right';
    if (curW.isMelee) {
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 24px monospace';
      ctx.fillText('MELEE', rightX + rightW - 12, hudY + 48);
    } else {
      const flashRed = isLowAmmo && Math.floor(performance.now() / 220) % 2 === 0;
      ctx.fillStyle = flashRed ? '#ef4444' : '#ffffff';
      ctx.font = 'bold 28px monospace';
      const ammoStr = String(curAmmo).padStart(2, '0');
      ctx.fillText(ammoStr, rightX + rightW - 58, hudY + 50);

      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 15px monospace';
      ctx.fillText(`/${String(curRes).padStart(2, '0')}`, rightX + rightW - 12, hudY + 50);
    }
  }

  // ==================== 7. 倒计时 / 回合结束 / 阵亡 / 结算遮罩 ====================
  if (state.matchState === 'countdown') {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`${map.name} — 准备出击`, VIEW_W / 2, VIEW_H / 2 - 70);
    ctx.fillStyle = '#facc15'; ctx.font = 'bold 90px monospace';
    ctx.fillText(`${Math.ceil(state.countdownTimer)}`, VIEW_W / 2, VIEW_H / 2 + 15);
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
    ctx.textAlign = 'center'; ctx.fillStyle = '#4ade80'; ctx.font = 'bold 64px sans-serif';
    ctx.fillText('FIGHT!', VIEW_W / 2, VIEW_H / 2);
    ctx.restore();
  }

  if (state.matchState === 'playing' && !player.alive) {
    const spec = (state.spectateTarget && state.spectateTarget !== player && state.spectateTarget.team === player.team)
      ? state.spectateTarget
      : null;

    const boxW = 500;
    const boxH = spec ? 78 : 34;
    const bx = VIEW_W / 2 - boxW / 2;
    const by = 74;

    ctx.fillStyle = 'rgba(13, 17, 23, 0.88)';
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, by, boxW, boxH);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#fca5a5';
    ctx.font = 'bold 13px sans-serif';
    const topTip = mode.isRoundBased
      ? '☠ 你已阵亡 · 歼灭模式观战中（等待本回合结束）'
      : `☠ 你已阵亡 · ${player.respawnTimer.toFixed(1)} 秒后以 [配置 ${state.pendingPresetIdx + 1}] 重生`;
    ctx.fillText(topTip, VIEW_W / 2, by + 21);

    if (spec) {
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText(
        `👁 正在观战: ${spec.name}  (HP ${Math.ceil(spec.hp)} / AP ${Math.ceil(spec.ap)})`,
        VIEW_W / 2,
        by + 43
      );

      const drawKeyHint = (x, keyLabel, desc) => {
        ctx.fillStyle = 'rgba(30, 41, 59, 0.95)';
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1;
        ctx.fillRect(x, by + 52, 86, 20);
        ctx.strokeRect(x, by + 52, 86, 20);

        ctx.textAlign = 'center';
        ctx.font = 'bold 11.5px monospace';
        ctx.fillStyle = '#facc15';
        ctx.fillText(`[${keyLabel}]`, x + 20, by + 66);
        ctx.font = 'bold 11.5px sans-serif';
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(desc, x + 58, by + 66);
      };

      drawKeyHint(VIEW_W / 2 - 96, 'A', '上一个');
      drawKeyHint(VIEW_W / 2 + 10, 'D', '下一个');
    }
  }

  if (state.matchState === 'ended' && state.matchResult) {
    ctx.save();
    ctx.fillStyle = 'rgba(9, 12, 16, 0.82)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';

    const { winner, reason } = state.matchResult;
    const isWin = winner === state.player.team;
    const title = winner === 'draw' ? '平 局' : (isWin ? '胜 利' : '失 败');
    const titleColor = winner === 'draw' ? '#facc15' : (isWin ? '#4ade80' : '#ff4d6d');

    ctx.fillStyle = titleColor;
    ctx.font = 'bold 58px sans-serif';
    ctx.fillText(title, VIEW_W / 2, VIEW_H / 2 - 68);

    ctx.fillStyle = '#e2e8f0';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(reason, VIEW_W / 2, VIEW_H / 2 - 24);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 22px monospace';
    ctx.fillText(`最终比分  蓝队 ${state.teamScore.blue} : ${state.teamScore.red} 红队`, VIEW_W / 2, VIEW_H / 2 + 16);

    if (state.matchSettlement) {
      const s = state.matchSettlement;
      const boxW = 540, boxH = 86;
      const boxX = VIEW_W / 2 - boxW / 2;
      const boxY = VIEW_H / 2 + 38;

      ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
      ctx.fillRect(boxX, boxY, boxW, boxH);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(boxX, boxY, boxW, boxH);

      if (s.isCustomRoom) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = 'bold 16px sans-serif';
        ctx.fillText('自定义房间 · 无经验与金币奖励', VIEW_W / 2, boxY + 34);

        ctx.fillStyle = '#64748b';
        ctx.font = '13px sans-serif';
        ctx.fillText('自定义对局不计入匹配/人机战绩与任务进度', VIEW_W / 2, boxY + 64);
      } else {
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 16px monospace';
        const rewardLine = `+${s.xpGained} XP   |   +💰 ${s.creditsGained} 金币` + (s.levelsGained > 0 ? `   🎉 升至 Lv.${s.newLevel}!` : '');
        ctx.fillText(rewardLine, VIEW_W / 2, boxY + 32);

        ctx.fillStyle = '#4ade80';
        ctx.font = '13px sans-serif';
        const unlockLine = s.newlyUnlockedAtts.length > 0
          ? `新解锁配件：${s.newlyUnlockedAtts.join('、')}`
          : (s.missionsCompletedNow > 0 ? `✨ 完成 ${s.missionsCompletedNow} 个悬赏任务（返回大厅领取）` : '武器熟练度与任务进度已保存');
        ctx.fillText(unlockLine, VIEW_W / 2, boxY + 64);
      }
    }

    ctx.fillStyle = '#facc15';
    ctx.font = '15px sans-serif';
    const endTip = state.isOnline
      ? '按 [Enter] 或 [ESC] 返回大厅'
      : '按 [Enter] 再来一局   |   按 [ESC] 返回大厅';
    ctx.fillText(endTip, VIEW_W / 2, VIEW_H / 2 + 158);
    ctx.restore();
  }

  // ==================== 7.5 Tab 计分板（自适应 1v1 / 5v5） ====================
  if (state.keys['Tab']) {
    const blueList = state.fighters
      .filter(f => f.team === 'blue')
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    const redList = state.fighters
      .filter(f => f.team === 'red')
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);

    const rowH = hud.scoreboard.rowHeight;
    const blueBlockH = 30 + blueList.length * rowH;
    const redBlockH = 30 + redList.length * rowH;
    const bw = hud.scoreboard.width;
    const bh = 42 + 12 + blueBlockH + 14 + redBlockH + 14;
    const bx = (VIEW_W - bw) / 2;
    const by = (VIEW_H - bh) / 2;

    ctx.fillStyle = 'rgba(11, 15, 23, 0.92)';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, bw, bh);

    ctx.fillStyle = '#1e293b'; ctx.fillRect(bx, by, bw, 42);
    ctx.textAlign = 'left'; ctx.fillStyle = '#facc15'; ctx.font = 'bold 16px sans-serif';
    ctx.fillText(`战局计分板 — ${map.name} (${mode.short})`, bx + 18, by + 27);
    ctx.textAlign = 'right'; ctx.fillStyle = '#94a3b8'; ctx.font = '12px sans-serif';
    ctx.fillText(`蓝队 ${state.teamScore.blue} : ${state.teamScore.red} 红队`, bx + bw - 18, by + 26);

    const drawTeamTable = (list, title, color, startY) => {
      ctx.fillStyle = 'rgba(30, 41, 59, 0.7)'; ctx.fillRect(bx + 16, startY, bw - 32, 26);
      ctx.textAlign = 'left'; ctx.fillStyle = color; ctx.font = 'bold 13px sans-serif';
      ctx.fillText(title, bx + 26, startY + 18);

      ctx.textAlign = 'center'; ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 12px monospace';
      ctx.fillText('K', bx + bw - 200, startY + 18);
      ctx.fillText('D', bx + bw - 155, startY + 18);
      ctx.fillText('A', bx + bw - 110, startY + 18);
      ctx.fillText('PING', bx + bw - 48, startY + 18);

      list.forEach((f, idx) => {
        const ry = startY + 30 + idx * rowH;
        const isMe = f === state.player;
        ctx.fillStyle = isMe ? 'rgba(250, 204, 21, 0.14)' : 'rgba(15, 23, 42, 0.65)';
        ctx.fillRect(bx + 16, ry, bw - 32, 24);

        drawCanvasAvatar(ctx, f, bx + 22, ry + 2, 20);

        ctx.textAlign = 'left';
        ctx.fillStyle = isMe ? '#facc15' : (f.alive ? '#e2e8f0' : '#64748b');
        ctx.font = isMe ? 'bold 13px sans-serif' : '13px sans-serif';
        const statusTag = f.disconnected ? ' [掉线]' : (!f.alive ? ' [阵亡]' : '');
        ctx.fillText(f.name + statusTag, bx + 50, ry + 16);

        ctx.textAlign = 'center'; ctx.font = 'bold 13px monospace';
        ctx.fillStyle = '#e2e8f0'; ctx.fillText(`${f.kills}`, bx + bw - 200, ry + 16);
        ctx.fillStyle = '#94a3b8'; ctx.fillText(`${f.deaths}`, bx + bw - 155, ry + 16);
        ctx.fillStyle = '#38bdf8'; ctx.fillText(`${f.assists}`, bx + bw - 110, ry + 16);

        if (!state.isOnline || f.isBot) {
          ctx.fillStyle = '#64748b';
          ctx.fillText(f.isBot ? 'BOT' : '-', bx + bw - 48, ry + 16);
        } else {
          const ms = Math.max(0, Math.round(f.ping || 0));
          ctx.fillStyle = ms < 80 ? '#4ade80' : (ms < 150 ? '#facc15' : '#f87171');
          ctx.fillText(`${ms}ms`, bx + bw - 48, ry + 16);
        }
      });
    };

    drawTeamTable(blueList, `蓝队 (BLUE · ${blueList.length}人)`, '#60a5fa', by + 54);
    drawTeamTable(redList, `红队 (RED · ${redList.length}人)`, '#f87171', by + 54 + blueBlockH + 14);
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
      ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 2;
      ctx.beginPath();
      const arm = hud.crosshair.armLength;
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