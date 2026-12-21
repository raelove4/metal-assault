import { state, VIEW_W, VIEW_H } from '../state.js';
import { MAPS_DB } from '../config/maps.js';
import { GAME_MODES } from '../config/modes.js';

export function drawTacticalMap(ctx) {
  const mapCfg = MAPS_DB[state.currentMapId] || state.map || {};
  const mapW = mapCfg.width || mapCfg.w || state.worldW || 2400;
  const mapH = mapCfg.height || mapCfg.h || state.worldH || 1000;
  const modeCfg = GAME_MODES[state.currentModeId] || {};

  const panelW = 860;
  const panelH = 440;
  const panelX = (VIEW_W - panelW) / 2;
  const panelY = (VIEW_H - panelH) / 2;

  ctx.save();

  ctx.fillStyle = 'rgba(5, 9, 16, 0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.96)';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.fillRect(panelX, panelY, panelW, panelH);
  ctx.strokeRect(panelX, panelY, panelW, panelH);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 16px "Segoe UI", "PingFang SC", sans-serif';
  ctx.fillText(`战术地图 · ${mapCfg.name || state.currentMapId || '未知地图'} (${modeCfg.name || state.currentModeId || ''})`, panelX + 18, panelY + 28);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px "Segoe UI", "PingFang SC", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('按 M 或 ESC 关闭', panelX + panelW - 18, panelY + 27);
  ctx.textAlign = 'left';

  const padX = 24;
  const padTop = 44;
  const padBottom = 38;
  const areaW = panelW - padX * 2;
  const areaH = panelH - padTop - padBottom;
  const scale = Math.min(areaW / mapW, areaH / mapH);
  const drawW = mapW * scale;
  const drawH = mapH * scale;
  const ox = panelX + padX + (areaW - drawW) / 2;
  const oy = panelY + padTop + (areaH - drawH) / 2;

  ctx.fillStyle = '#0b1220';
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1;
  ctx.fillRect(ox, oy, drawW, drawH);
  ctx.strokeRect(ox, oy, drawW, drawH);

  const solids = state.platforms || mapCfg.platforms || mapCfg.solids || [];
  for (const p of solids) {
    const x = ox + (p.x || 0) * scale;
    const y = oy + (p.y || 0) * scale;
    const w = (p.w || 0) * scale;
    const h = Math.max(2, (p.h || 0) * scale);
    ctx.fillStyle = p.oneWay ? 'rgba(148, 163, 184, 0.55)' : '#475569';
    ctx.fillRect(x, y, w, h);
  }

  const ladders = state.ladders || mapCfg.ladders || [];
  ctx.fillStyle = 'rgba(250, 204, 21, 0.55)';
  for (const l of ladders) {
    ctx.fillRect(
      ox + (l.x || 0) * scale,
      oy + (l.y || 0) * scale,
      Math.max(2, (l.w || 20) * scale),
      (l.h || 0) * scale
    );
  }

  const sites = state.bombSites || mapCfg.bombSites || [];
  for (const s of sites) {
    const sx = ox + (s.x || 0) * scale;
    const sy = oy + (s.y || 0) * scale;
    const sw = Math.max(14, (s.w || 80) * scale);
    const sh = Math.max(14, (s.h || 60) * scale);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
    ctx.strokeStyle = '#f87171';
    ctx.fillRect(sx, sy, sw, sh);
    ctx.strokeRect(sx, sy, sw, sh);
    ctx.fillStyle = '#fca5a5';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(s.label || s.id || 'B', sx + 4, sy + 12);
  }

  const myTeam = state.player?.team;
  const fighters = state.fighters || [];
  for (const f of fighters) {
    if (!f || !f.alive) continue;
    const isMe = f === state.player;
    const isAlly = f.team === myTeam;
    if (!isMe && !isAlly) continue;

    const fx = ox + (f.x + (f.w || 0) / 2) * scale;
    const fy = oy + (f.y + (f.h || 0) / 2) * scale;

    ctx.beginPath();
    ctx.arc(fx, fy, isMe ? 5.5 : 4, 0, Math.PI * 2);
    ctx.fillStyle = isMe ? '#facc15' : '#38bdf8';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (isMe) {
      const dir = f.facing || 1;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + dir * 12, fy);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  const legendY = panelY + panelH - 14;
  ctx.font = '12px "Segoe UI", "PingFang SC", sans-serif';
  ctx.fillStyle = '#facc15';
  ctx.fillText('● 自己', panelX + 24, legendY);
  ctx.fillStyle = '#38bdf8';
  ctx.fillText('● 队友', panelX + 88, legendY);
  ctx.fillStyle = '#facc15';
  ctx.fillText('▮ 梯子', panelX + 152, legendY);
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('▬ 掩体/平台', panelX + 216, legendY);

  ctx.restore();
}