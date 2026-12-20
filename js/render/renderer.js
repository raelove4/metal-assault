import { getMapData } from '../config/maps.js';
import { GAME_MODES } from '../config/modes.js';
import { state, VIEW_W, VIEW_H, ZOOM, WORLD_VIEW_W, WORLD_VIEW_H } from '../state.js';

export function render(ctx) {
  ctx.fillStyle = '#0f131a';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const { player, camera, mouse } = state;
  if (!player) return;

  const map = getMapData(state.currentMapId);

  // ==================== 1. 世界空间渲染 ====================
  ctx.save();
  ctx.scale(ZOOM, ZOOM);
  const shakeX = state.screenShake > 0 ? (Math.random() - 0.5) * state.screenShake / ZOOM : 0;
  const shakeY = state.screenShake > 0 ? (Math.random() - 0.5) * state.screenShake / ZOOM : 0;
  ctx.translate(-Math.round(camera.x) + shakeX, -Math.round(camera.y) + shakeY);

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
  if (state.supply.active) {
    ctx.fillStyle = '#16a34a'; ctx.fillRect(state.supply.x, state.supply.y, state.supply.w, state.supply.h);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(state.supply.x + 14, state.supply.y + 7, 8, 20);
    ctx.fillRect(state.supply.x + 8, state.supply.y + 13, 20, 8);
    ctx.strokeStyle = '#0d1117'; ctx.strokeRect(state.supply.x, state.supply.y, state.supply.w, state.supply.h);
  }

  ctx.fillStyle = '#eab308';
  for (const s of state.shells) {
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.rot);
    ctx.fillRect(-2.5, -1.2, 5, 2.4); ctx.restore();
  }
  for (const f of state.fighters) f.draw(ctx);

  // for (const sw of state.soundWaves) {
  //   ctx.save(); ctx.globalAlpha = Math.max(0, sw.alpha);
  //   ctx.strokeStyle = sw.color; ctx.lineWidth = 2;
  //   ctx.beginPath(); ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2); ctx.stroke();
  //   ctx.restore();
  // }
  for (const g of state.grenades) {
    ctx.fillStyle = '#22c55e';
    ctx.beginPath(); ctx.arc(g.x, g.y, 5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 1.8; ctx.stroke();
  }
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
  for (const p of state.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
  }
  ctx.globalAlpha = 1;

  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  for (const ft of state.floatTexts) {
    ctx.globalAlpha = Math.min(1, ft.life * 1.8);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  // ==================== 2. 狙击开镜暗角 ====================
  if (player.isScoped) {
    const grad = ctx.createRadialGradient(mouse.screenX, mouse.screenY, 120, mouse.screenX, mouse.screenY, VIEW_W * 0.65);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,8,18,0.54)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  // ==================== 3. 顶部比分 + 剩余时间 + 目标击杀 ====================
  const mode = GAME_MODES[state.currentModeId] || GAME_MODES.tdm;
  const mins = String(Math.floor(state.matchTimeLeft / 60)).padStart(2, '0');
  const secs = String(Math.floor(state.matchTimeLeft % 60)).padStart(2, '0');

  ctx.fillStyle = 'rgba(13, 17, 23, 0.86)';
  ctx.fillRect(VIEW_W / 2 - 145, 8, 290, 56);
  ctx.textAlign = 'center';
  ctx.font = 'bold 20px monospace';
  ctx.fillStyle = '#3b82f6';
  ctx.fillText(`蓝队 ${state.teamScore.blue}`, VIEW_W / 2 - 78, 34);
  ctx.fillStyle = state.matchTimeLeft <= 30 ? '#ff4d6d' : '#facc15';
  ctx.font = 'bold 17px monospace';
  ctx.fillText(`${mins}:${secs}`, VIEW_W / 2, 33);
  ctx.font = 'bold 20px monospace';
  ctx.fillStyle = '#ef4444';
  ctx.fillText(`${state.teamScore.red} 红队`, VIEW_W / 2 + 78, 34);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '11px sans-serif';
  ctx.fillText(`${mode.short} · 目标 ${mode.targetKills} 杀 · 配置 ${state.activePresetIdx + 1}`, VIEW_W / 2, 54);

  // ==================== 4. 右上角雷达小地图 & 击杀播报 ====================
  const mw = 240, mh = 64, mx = VIEW_W - mw - 14, my = 12;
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
    if (f.team !== player.team && f.radarRevealTimer <= 0 && Math.hypot(f.cx - player.cx, f.cy - player.cy) > 350) continue;
    ctx.fillStyle = f === player ? '#facc15' : (f.team === 'blue' ? '#38bdf8' : '#ef4444');
    ctx.beginPath(); ctx.arc(mx + f.cx * sx, my + f.cy * sy, f === player ? 3 : 2.2, 0, Math.PI * 2); ctx.fill();
  }

  // 右上角击杀播报（自适应宽度 + 阵营双色 + 击杀方式徽章）
  const feedRightX = VIEW_W - 14;
  let feedY = my + mh + 10;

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
    ctx.globalAlpha = Math.min(1, k.life / 0.8);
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
    const boxH = 26;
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
    feedY += boxH + 6;
  }

  // ==================== 5. 左下角状态 + 激活天赋徽章 ====================
  ctx.fillStyle = 'rgba(13, 17, 23, 0.85)';
  ctx.fillRect(14, VIEW_H - 96, 275, 82);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 12px sans-serif';
  const stanceLabel = player.onLadder ? '爬梯' : { stand: '站立', crouch: '静音蹲', prone: '静音趴' }[player.stance];
  ctx.fillText(`HP ${Math.ceil(player.hp)}  |  AP ${Math.ceil(player.ap)}  |  姿态: ${stanceLabel}`, 24, VIEW_H - 76);

  ctx.fillStyle = '#1e293b'; ctx.fillRect(24, VIEW_H - 68, 255, 10);
  ctx.fillStyle = player.hp > 35 ? '#22c55e' : '#ef4444';
  ctx.fillRect(24, VIEW_H - 68, 255 * (player.hp / player.maxHp), 10);

  ctx.fillStyle = '#1e293b'; ctx.fillRect(24, VIEW_H - 54, 255, 7);
  ctx.fillStyle = '#93c5fd';
  ctx.fillRect(24, VIEW_H - 54, 255 * (player.maxAp ? player.ap / player.maxAp : 0), 7);

  ctx.fillStyle = '#1e293b'; ctx.fillRect(24, VIEW_H - 43, 255, 5);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(24, VIEW_H - 43, 255 * (player.stamina / 100), 5);

  let px = 24;
  ctx.font = 'bold 10px sans-serif';
  for (const pk of player.perkMods.activeNames) {
    ctx.fillStyle = pk.color;
    ctx.fillText(`◆${pk.name}`, px, VIEW_H - 22);
    px += 68;
  }

  // ==================== 6. 右下角：[G] 手雷 + [Q] 战术道具 + [1][2][3] 武器栏 ====================
  const slotW = 100;
  const gap = 8;
  const totalSlots = player.weapons.length + 2;

  const grenX = VIEW_W - 14 - totalSlots * (slotW + gap) + gap;
  const grenReady = player.grenades > 0 && player.grenadeCd <= 0;
  ctx.fillStyle = grenReady ? 'rgba(245, 158, 11, 0.2)' : 'rgba(13, 17, 23, 0.82)';
  ctx.strokeStyle = grenReady ? '#f59e0b' : '#334155';
  ctx.lineWidth = grenReady ? 2 : 1;
  ctx.fillRect(grenX, VIEW_H - 64, slotW, 50);
  ctx.strokeRect(grenX, VIEW_H - 64, slotW, 50);
  ctx.textAlign = 'left';
  ctx.fillStyle = grenReady ? '#ffffff' : '#64748b';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText('[G] 破片雷', grenX + 8, VIEW_H - 44);
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 13px monospace';
  const grenText = player.grenadeCd > 0 ? `CD ${player.grenadeCd.toFixed(1)}s` : `可用 ×${player.grenades}`;
  ctx.fillText(grenText, grenX + 8, VIEW_H - 22);

  const gx = VIEW_W - 14 - (totalSlots - 1) * (slotW + gap) + gap;
  const gReady = player.gadgetCharges > 0 && player.gadgetCd <= 0;
  ctx.fillStyle = gReady ? 'rgba(16, 185, 129, 0.22)' : 'rgba(13, 17, 23, 0.82)';
  ctx.strokeStyle = gReady ? player.gadget.color : '#334155';
  ctx.lineWidth = gReady ? 2 : 1;
  ctx.fillRect(gx, VIEW_H - 64, slotW, 50);
  ctx.strokeRect(gx, VIEW_H - 64, slotW, 50);
  ctx.fillStyle = gReady ? '#ffffff' : '#64748b';
  ctx.font = 'bold 12px sans-serif';
  ctx.fillText(`[Q] ${player.gadget.short}`, gx + 8, VIEW_H - 44);
  ctx.fillStyle = player.gadget.color;
  ctx.font = 'bold 13px monospace';
  const gText = player.gadgetCd > 0 ? `CD ${player.gadgetCd.toFixed(1)}s` : `可用 ×${player.gadgetCharges}`;
  ctx.fillText(gText, gx + 8, VIEW_H - 22);

  player.weapons.forEach((w, idx) => {
    const swx = VIEW_W - 14 - (player.weapons.length - idx) * (slotW + gap) + gap;
    const active = idx === player.weaponIdx;
    ctx.fillStyle = active ? 'rgba(59, 130, 246, 0.35)' : 'rgba(13, 17, 23, 0.8)';
    ctx.strokeStyle = active ? '#60a5fa' : '#334155';
    ctx.lineWidth = active ? 2 : 1;
    ctx.fillRect(swx, VIEW_H - 64, slotW, 50);
    ctx.strokeRect(swx, VIEW_H - 64, slotW, 50);
    ctx.fillStyle = active ? '#ffffff' : '#94a3b8';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText(`[${idx + 1}] ${w.short}`, swx + 8, VIEW_H - 44);
    ctx.fillStyle = w.color;
    ctx.font = 'bold 13px monospace';
    const ammoText = w.isMelee ? '近战(+15%)' : ((active && player.reloadTimer > 0) ? '换弹中...' : `${player.ammo[idx]} / ${w.mag}`);
    ctx.fillText(ammoText, swx + 8, VIEW_H - 22);
  });

  // ==================== 7. 倒计时 / 阵亡 / 结算遮罩 ====================
  if (state.matchState === 'countdown') {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8'; ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`${map.name} — 准备出击`, VIEW_W / 2, VIEW_H / 2 - 70);
    ctx.fillStyle = '#facc15'; ctx.font = 'bold 90px monospace';
    ctx.fillText(`${Math.ceil(state.countdownTimer)}`, VIEW_W / 2, VIEW_H / 2 + 15);
  } else if (state.goBannerTimer > 0) {
    ctx.save(); ctx.globalAlpha = Math.min(1, state.goBannerTimer * 2);
    ctx.textAlign = 'center'; ctx.fillStyle = '#4ade80'; ctx.font = 'bold 64px sans-serif';
    ctx.fillText('FIGHT!', VIEW_W / 2, VIEW_H / 2);
    ctx.restore();
  }

if (state.matchState === 'playing' && !player.alive) {
    ctx.fillStyle = 'rgba(13, 17, 23, 0.78)';
    ctx.fillRect(VIEW_W / 2 - 210, 74, 420, 34);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(VIEW_W / 2 - 210, 74, 420, 34);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#fca5a5';
    ctx.font = 'bold 14px sans-serif';
    const subTip = mode.isRoundBased
      ? '☠ 你已阵亡 · 歼灭模式观战中（等待本回合结束）'
      : `☠ 你已阵亡 · ${player.respawnTimer.toFixed(1)} 秒后以 [配置 ${state.pendingPresetIdx + 1}] 重生`;
    ctx.fillText(subTip, VIEW_W / 2, 96);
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

    ctx.fillStyle = '#facc15';
    ctx.font = '15px sans-serif';
    ctx.fillText('按 [Enter] 再来一局   |   按 [ESC] 返回大厅', VIEW_W / 2, VIEW_H / 2 + 158);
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

    const rowH = 28;
    const blueBlockH = 30 + blueList.length * rowH;
    const redBlockH = 30 + redList.length * rowH;
    const bw = 620;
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
      ctx.fillText('K', bx + bw - 140, startY + 18);
      ctx.fillText('D', bx + bw - 90, startY + 18);
      ctx.fillText('A', bx + bw - 40, startY + 18);

      list.forEach((f, idx) => {
        const ry = startY + 30 + idx * rowH;
        const isMe = f === state.player;
        ctx.fillStyle = isMe ? 'rgba(250, 204, 21, 0.14)' : 'rgba(15, 23, 42, 0.65)';
        ctx.fillRect(bx + 16, ry, bw - 32, 24);

        ctx.textAlign = 'left';
        ctx.fillStyle = isMe ? '#facc15' : (f.alive ? '#e2e8f0' : '#64748b');
        ctx.font = isMe ? 'bold 13px sans-serif' : '13px sans-serif';
        const statusTag = f.disconnected ? ' [掉线]' : (!f.alive ? ' [阵亡]' : '');
        ctx.fillText(f.name + statusTag, bx + 26, ry + 16);

        ctx.textAlign = 'center'; ctx.font = 'bold 13px monospace';
        ctx.fillStyle = '#e2e8f0'; ctx.fillText(`${f.kills}`, bx + bw - 140, ry + 16);
        ctx.fillStyle = '#94a3b8'; ctx.fillText(`${f.deaths}`, bx + bw - 90, ry + 16);
        ctx.fillStyle = '#38bdf8'; ctx.fillText(`${f.assists}`, bx + bw - 40, ry + 16);
      });
    };

    drawTeamTable(blueList, `蓝队 (BLUE · ${blueList.length}人)`, '#60a5fa', by + 54);
    drawTeamTable(redList, `红队 (RED · ${redList.length}人)`, '#f87171', by + 54 + blueBlockH + 14);
  }

  // ==================== 8. 动态准星 / 狙击镜 & 命中反馈 ====================
  if (state.matchState === 'playing' && player.alive && !state.isPaused) {
    const cx = mouse.screenX, cy = mouse.screenY;
    if (player.isScoped) {
      ctx.strokeStyle = 'rgba(76, 201, 240, 0.85)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, 26, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 42, cy); ctx.lineTo(cx - 6, cy);
      ctx.moveTo(cx + 6, cy); ctx.lineTo(cx + 42, cy);
      ctx.moveTo(cx, cy - 42); ctx.lineTo(cx, cy - 6);
      ctx.moveTo(cx, cy + 6); ctx.lineTo(cx, cy + 42);
      ctx.stroke();
      ctx.fillStyle = '#ff2a5f';
      ctx.beginPath(); ctx.arc(cx, cy, 2.2, 0, Math.PI * 2); ctx.fill();
    } else {
      const gap = 6 + player.getCurrentSpread() * 140;
      ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - gap - 8, cy); ctx.lineTo(cx - gap, cy);
      ctx.moveTo(cx + gap, cy); ctx.lineTo(cx + gap + 8, cy);
      ctx.moveTo(cx, cy - gap - 8); ctx.lineTo(cx, cy - gap);
      ctx.moveTo(cx, cy + gap); ctx.lineTo(cx, cy + gap + 8);
      ctx.stroke();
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