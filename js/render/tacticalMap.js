import {drawZones,objective} from './hardpointHud.js';
import {drawPointMap} from './weaponPoints.js';
import {hint} from '../core/preferences.js';
import { state as globalState, VIEW_W, VIEW_H, WORLD_VIEW_W, WORLD_VIEW_H } from '../state.js';
import { getMapData } from '../config/maps.js';
import { VISUAL_CONFIG } from '../config/visualConfig.js';
import {onRadar} from './combatInfo.js';
import { GAME_MODES } from '../config/modes.js';

export function drawTacticalMap(ctx,state=globalState,customMap,customMode) {
  const mapCfg = customMap || getMapData(state.currentMapId) || state.map || {};
  const mapW = mapCfg.width || mapCfg.w || state.worldW || 2400;
  const mapH = mapCfg.height || mapCfg.h || state.worldH || 1000;
  const modeCfg = customMode || GAME_MODES[state.currentModeId] || {};

  const cfg = VISUAL_CONFIG.hud.tacticalMap;
  const panelW = cfg.width;
  const panelH = cfg.height;
  const panelX = (VIEW_W - panelW) / 2;
  const panelY = (VIEW_H - panelH) / 2;

  ctx.save();

  ctx.textAlign='left';ctx.textBaseline='alphabetic';
  ctx.fillStyle = 'rgba(5, 9, 16, 0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.96)';
  ctx.strokeStyle = '#51697d';
  ctx.lineWidth = 2;
  ctx.fillRect(panelX, panelY, panelW, panelH);
  ctx.strokeRect(panelX, panelY, panelW, panelH);

  ctx.fillStyle='#ffca67';ctx.fillRect(panelX+12,panelY+13,3,17);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 16px "Segoe UI", "PingFang SC", sans-serif';
  ctx.fillText(`战术地图 · ${mapCfg.name || state.currentMapId || '未知地图'} (${modeCfg.name || state.currentModeId || ''})`, panelX + 18, panelY + 28);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '12px "Segoe UI", "PingFang SC", sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('按 '+hint('KeyM')+' 或 ESC 关闭', panelX + panelW - 18, panelY + 27);
  ctx.textAlign = 'left';

  const {padX,padTop,padBottom} = cfg;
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

  // 平台与掩体
  const solids = mapCfg.platforms || mapCfg.solids || [];
  for (const p of solids) {
    const x = ox + (p.x || 0) * scale;
    const y = oy + (p.y || 0) * scale;
    const w = (p.w || 0) * scale;
    const h = Math.max(2, (p.h || 0) * scale);
    ctx.fillStyle = (p.type === 'oneWay' || p.oneWay) ? 'rgba(148, 163, 184, 0.55)' : '#475569';
    ctx.fillRect(x, y, w, h);
  }

  // 梯子
  const ladders = mapCfg.ladders || [];
  ctx.fillStyle = 'rgba(250, 204, 21, 0.55)';
  for (const l of ladders) {
    ctx.fillRect(
      ox + (l.x || 0) * scale,
      oy + (l.y || 0) * scale,
      Math.max(2, (l.w || 20) * scale),
      (l.h || 0) * scale
    );
  }

  // 互动门（绿=开，黄=关）
  for (const d of (state.doors || [])) {
    ctx.fillStyle = d.openAmount > 0.5 ? '#22c55e' : '#eab308';
    ctx.fillRect(
      ox + d.x * scale,
      oy + d.y * scale,
      Math.max(3, d.w * scale),
      Math.max(4, d.h * scale)
    );
  }

  // 补给点
  for (const supply of (state.supplies || [state.supply])) {
    if (!supply?.active) continue;
    const sx = ox + (supply.x + supply.w / 2) * scale;
    const sy = oy + (supply.y + supply.h / 2) * scale;
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(sx - 4, sy - 4, 8, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx - 1, sy - 3, 2, 6);
    ctx.fillRect(sx - 3, sy - 1, 6, 2);
  }

  // 油桶
  for (const br of (state.barrels || [])) {
    if (!br.alive) continue;
    ctx.fillStyle = '#f97316';
    ctx.fillRect(ox + br.x * scale, oy + br.y * scale, Math.max(4, br.w * scale), Math.max(4, br.h * scale));
  }

  // 包点（预留）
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

  // 当前镜头视野框
  if (state.camera) {
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(
      ox + state.camera.x * scale,
      oy + state.camera.y * scale,
      (state.camera.width||WORLD_VIEW_W) * scale,
      (state.camera.height||WORLD_VIEW_H) * scale
    );
  }

  // 玩家、队友与暴露的敌人
  state.drawMapExtras?.(ctx,ox,oy,scale,scale,true);
  drawPointMap(ctx,state,ox,oy,scale,scale,true);
  drawZones(ctx,state,mapCfg,ox,oy,scale,scale,'map');
  const me = state.player;
  const myTeam = me?.team;
  const fighters = state.fighters || [];
  for (const f of fighters) {
    if (!onRadar(me,f)) continue;
    const isMe=f===me;
    const isAlly=f.team===myTeam;

    const fx = ox + (f.x + (f.w || 0) / 2) * scale;
    const fy = oy + (f.y + (f.h || 0) / 2) * scale;

    // 瞄准朝向线（自己与队友）
    if (isMe || isAlly) {
      const ang = typeof f.aimAngle === 'number' ? f.aimAngle : (f.facing < 0 ? Math.PI : 0);
      const len = isMe ? 15 : 10;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len);
      ctx.strokeStyle = isMe ? '#facc15' : 'rgba(56, 189, 248, 0.8)';
      ctx.lineWidth = isMe ? 2 : 1.5;
      ctx.stroke();
    }

    ctx.beginPath();
    if(isAlly)ctx.arc(fx,fy,isMe?5.5:4.2,0,Math.PI*2);
    else ctx.rect(fx-4,fy-4,8,8);
    ctx.fillStyle = isMe ? '#facc15' : (isAlly ? '#38bdf8' : '#ef4444');
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // 名字标签（自己与队友显示简称）
    if (isMe || isAlly) {
      const shortName = String(f.name || '').slice(0, 6);
      ctx.font = isMe ? 'bold 10px "Segoe UI", sans-serif' : '10px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = isMe ? '#fef08a' : '#bae6fd';
      ctx.fillText(shortName, fx, fy - 8);
      ctx.textAlign = 'left';
    }
  }

  // 底部图例
  const legendY = panelY + panelH - 14;
  ctx.font = '12px "Segoe UI", "PingFang SC", sans-serif';
  ctx.fillStyle = '#facc15'; ctx.fillText('● 自己', panelX + 24, legendY);
  ctx.fillStyle = '#38bdf8'; ctx.fillText('● 队友', panelX + 86, legendY);
  ctx.fillStyle = '#ef4444'; ctx.fillText('■ 暴露敌人', panelX + 148, legendY);
  ctx.fillStyle = '#22c55e'; ctx.fillText('✚ 补给点', panelX + 236, legendY);
  ctx.fillStyle = '#f97316'; ctx.fillText('■ 油桶', panelX + 312, legendY);
  ctx.fillStyle = '#facc15'; ctx.fillText('▮ 梯子', panelX + 374, legendY);
  ctx.fillStyle = '#94a3b8'; ctx.fillText('▬ 掩体/平台', panelX + 436, legendY);
  const point=objective(state,mapCfg);
  if(point){
    ctx.fillStyle=point.accent;ctx.font='bold 12px sans-serif';
    ctx.fillText(point.summary,panelX+536,legendY,panelW-552);
  }else if(state.weaponPoints?.length){
    ctx.fillStyle='#ffc258';ctx.fillText('◆ 武器点',panelX+538,legendY);
    ctx.fillStyle='#a7bbcd';ctx.fillText('◆ 刷新中',panelX+620,legendY);
  }

  ctx.restore();
}