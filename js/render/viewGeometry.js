// 同一逻辑视口：2D 底层、3D 正交投影、HUD、鼠标坐标均使用统一的世界尺度。
import { VIEW_CONFIG, VISUAL_CONFIG } from '../config/visualConfig.js';
const {width,height,zoom}=VIEW_CONFIG;
export const WORLD_VIEW = Object.freeze({ width:width/zoom, height:height/zoom });
export const toX = px => px * VISUAL_CONFIG.renderer.worldScale;
export const toY = px => -px * VISUAL_CONFIG.renderer.worldScale;
const clamp=(n,max)=>Math.max(0,Math.min(max,n));
export function cameraTarget(map, x, y, leadX=0, leadY=0) {
  return { x:clamp(x-WORLD_VIEW.width/2+leadX,map.width-WORLD_VIEW.width),
    y:clamp(y-WORLD_VIEW.height/2+leadY,map.height-WORLD_VIEW.height) };
}
export function screenToWorld(camera, x, y) {
  return {x:x/zoom+camera.x,y:y/zoom+camera.y};
}
export function visualOrigin(camera, screenShake=0, rng=Math.random) {
  // 每帧只计算一次视觉震动，HUD 与 3D 世界不分别随机。
  // 震屏在 HUD 逻辑像素中取整，两层共享同一偏移，避免静止表面反复亚像素采样。
  const offset=()=>screenShake>0 ? Math.round((rng()-.5)*screenShake)/zoom : 0;
  return {x:Math.round(camera.x)-offset(),y:Math.round(camera.y)-offset()};
}

// 125% / 150% 等缩放下，渲染缓冲区不一定是逻辑分辨率的整数倍。
export function roundedShift(delta,pixels,worldSpan) {
  return pixels>0 ? Math.round(delta*pixels/worldSpan)*worldSpan/pixels : delta;
}
