import {TOY} from '../config/channel.js';
import {armsInfo} from './armsInfo.js';
import {AVATARS_DB} from '../core/progression.js';
import {hint} from '../core/preferences.js';
import {VIEW_W,VIEW_H} from '../state.js';
import {policy} from './performance.js';
const avatarImgCache = new Map();

export function drawCanvasAvatar(ctx, f, x, y, size) {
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
  if (!TOY && f.avatarUrl) {
    let img = avatarImgCache.get(f.avatarUrl);
    if (!img) {
      img = new Image();
      img.src = f.avatarUrl;
      if(avatarImgCache.size>=policy.avatars)avatarImgCache.delete(avatarImgCache.keys().next().value);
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

export function drawSpectate(ctx,state,mode){
  const player=state.player;
  if (state.matchState === 'playing' && !player.alive) {
    const spec = (state.spectateTarget && state.spectateTarget !== player && state.spectateTarget.team === player.team)
      ? state.spectateTarget
      : null;

    const boxW = 500;
    const boxH = spec ? 78 : 34;
    const bx = VIEW_W / 2 - boxW / 2;
    const by = mode.id==='hardpoint'?108:74;

    ctx.fillStyle = 'rgba(13, 17, 23, 0.88)';
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx, by, boxW, boxH);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#fca5a5';
    ctx.font = 'bold 13px sans-serif';
    const arms=armsInfo(state,mode);
    const topTip = mode.id==='arms_race' ? '阵亡 · '+player.respawnTimer.toFixed(1)+'s  /  '+(arms?.refresh||'同步军备中') : state.respawnLabel || (mode.isRoundBased
      ? `你已阵亡 · ${mode.short}观战中，等待本回合结束`
      : `☠ 你已阵亡 · ${player.respawnTimer.toFixed(1)} 秒后以 [配置 ${state.pendingPresetIdx + 1}] 重生`);
    ctx.fillText(topTip, VIEW_W / 2, by + 21);
    if(arms){
      ctx.fillStyle='#08131ef2';
      ctx.fillRect(bx,by+boxH+2,boxW,28);
      ctx.fillStyle='#e2e8f0';
      ctx.fillText(arms.gun+'    ·    '+arms.progress,VIEW_W/2,by+boxH+20,480);
    }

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
        ctx.fillText(`[${keyLabel}]`, x + 20, by + 66,38);
        ctx.font = 'bold 11.5px sans-serif';
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(desc, x + 58, by + 66);
      };

      drawKeyHint(VIEW_W / 2 - 96, hint('KeyA'), '上一个');
      drawKeyHint(VIEW_W / 2 + 10, hint('KeyD'), '下一个');
    }
  }

}
export function drawFeed(ctx,state,hud,radarBottom){
  const player=state.player;
  const feedRightX = VIEW_W - hud.minimap.right;
  let feedY = radarBottom + hud.killFeed.topGap;

  for (const k of state.killFeed) {
    const killerName = k.killer || '未知';
    const victimName = k.victim || '未知';
    const weaponText = k.weapon || '击杀';
    const hsText = k.isHeadshot ? ' 爆头' : '';
    const revText = k.isRevenge ? ' 复仇' : '';

    const killerColor = k.killerTeam === 'blue' ? '#60a5fa' : '#f87171';
    const victimColor = k.victimTeam === 'blue' ? '#60a5fa' : '#f87171';

    ctx.save();
    ctx.globalAlpha = Math.min(1, k.life / hud.killFeed.fadeSec);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
    const wKiller = Math.min(94,ctx.measureText(killerName).width);
    const wVictim = Math.min(94,ctx.measureText(victimName).width);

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
    ctx.fillText(killerName, curX, centerY,wKiller);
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
    ctx.fillText(victimName, curX, centerY,wVictim);

    ctx.restore();
    feedY += boxH + hud.killFeed.rowGap;
  }

}
