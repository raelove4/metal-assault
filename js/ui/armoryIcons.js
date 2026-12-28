import {kitSVG} from '../render/kitArt.js';
// 小尺寸配件侧视图与天赋徽章。配件的整枪外观由 weaponModels 驱动。
const parts={
  muzzle:'<path fill="#465767" d="M9 21h60v10H9z"/><rect x="50" y="16" width="28" height="20" rx="3" fill="#899bad"/><path d="M57 18v16m6-16v16m6-16v16"/>',
  comp:'<rect x="9" y="18" width="24" height="16" rx="2" fill="#607788"/><rect x="26" y="12" width="53" height="28" rx="4" fill="#a5b5c0"/><path stroke-width="5" d="M43 17l-4 18m16-18-4 18m16-18-4 18"/><path stroke="#ffd182" stroke-width="3" d="M30 16v20"/>',
  suppressor:'<rect x="5" y="16" width="79" height="20" rx="5" fill="#455463"/><path stroke="#98acb9" d="M12 20h66"/><path d="M11 17v18m5-18v18m5-18v18m5-18v18m50-18v18"/><ellipse cx="82" cy="26" rx="4" ry="9" fill="#182530"/>',
  underbarrel:'<rect x="9" y="16" width="72" height="20" rx="4" fill="#657b87"/><path stroke-width="4" d="M20 21v10m10-10v10m10-10v10m10-10v10m10-10v10m10-10v10"/>',
  laser:'<rect x="14" y="16" width="55" height="22" rx="4" fill="#5b6c7c"/><path fill="#92a2ad" d="M19 10h40v7H19z"/><path d="M22 21v12m6-12v12m6-12v12"/><path stroke="#65ffc4" d="M65 26h23"/><rect x="57" y="20" width="10" height="12" fill="#57e3b4"/>',
  grip:'<path fill="#586a7b" d="M33 13h23l-5 33H28z"/><rect x="22" y="6" width="45" height="11" rx="3" fill="#a0aeba"/><path d="M34 22h18m-19 6h18m-19 6h18m-19 6h18"/>',
  magazine:'<path fill="#607183" d="M27 7h29l5 37H31z"/><path d="M35 12l3 25m5-25 3 25m5-25 3 25M30 40h30"/>',
  fast_mag:'<path fill="#62788a" d="M27 5h29l4 33H31z"/><path d="M34 9l2 19m6-19 2 19m6-19 2 19"/><path fill="#e1a74e" d="M27 29h36v10H27z"/><path fill="none" stroke-width="4" stroke="#deb46d" d="M35 40v5h20v-5"/>',
  ext_mag:'<path fill="#7c8e9c" d="M20 4h29q0 25 19 35l-11 9Q27 43 20 4z"/><path fill="none" d="M29 9q4 24 26 33M38 8q2 20 20 30"/><path stroke="#ffbf5a" stroke-width="4" d="M54 46l10-10"/>',
  ammo:'',ap_rounds:''
};
export function partIcon(key,id,weapon){
  const kind=id==='none'?key:id;
  let body=parts[kind];
  if(!body)body=[22,40,58].map(x=>'<g transform="translate('+x+',0)"><path fill="#d89a46" d="M0 18h11v26H0z"/><path fill="'+(({ammo:'#c8d6dd',breaker:'#ffca52',compact:'#5eefd5',match_grade:'#93bfff'})[kind]||'#ff714e')+'" d="M1 18V11L5 4l5 7v7z"/><path d="M0 40h11"/></g>').join('');
  if(weapon==='rpg')body='<path fill="#80945a" d="M8 21h38l10-9 16 6 12 8-12 8-16 6-10-9H8z"/><path stroke="#ffd072" stroke-width="5" d="M56 15v22"/>'+(id==='none'?'':'<rect x="31" y="12" width="11" height="28" fill="#e2a344"/>');
  return '<svg viewBox="0 0 90 52" stroke="#14202c" stroke-width="2" stroke-linejoin="round" aria-hidden="true">'+body+'</svg>';
}
export const badges={
 trap:'M2 6l3 4 2-3 3 5 2-3 2 3 3-5 2 3 3-4c0 15-20 15-20 0M5 20h14M12 17v3',
 claymore:'M3 6q9-4 18 0v10q-9-4-18 0zM7 15l-3 6m13-6 3 6M9 9h6m-3-2 3 2-3 2',
 antiTank:'M2 13q10-6 20 0v5q-10 4-20 0zM2 13q10 5 20 0M7 10V6q5-3 10 0v4M9 8h6',
 repair:'M3 8h18v13H3zM8 7V4h8v3M7 18l6-6 1 2 3-2v4l-3 1-2-1-3 3z',
 shield:'M4 5l8-3 8 3v10l-8 7-8-7zM7 8h10v3H7zM12 14v4',
 smoke:'M2 16q0-4 4-4a6 6 0 0 1 12-2q6 1 3 8H5zM7 21h10',
 flash:'M12 1l2 8 8-2-6 6 5 7-9-4-8 5 3-8-6-4 9 1z',
 fire:'M13 2q0 6-5 9l-2-3q-8 13 6 14Q27 19 13 2zM11 21q-3-4 2-7l2 6',
 frag:'M9 7h6l4 5-1 7-6 3-6-3-1-7zM9 7V3h7l4 5M6 12h12M6 17h12M12 7v14',
 adrenaline:'M2 12h5l3-8 4 16 3-8h5',
 second_wind:'M2 12h5l3-8 4 16 3-8h5M3 6h3M18 6h3',
 last_round:'M4 8a9 9 0 1 1 0 9M2 3v6h6M10 17V9l2-3 2 3v8z',
 quartermaster:'M3 7h18v13H3zM9 7V4h6v3M3 11h18M12 12v6m-3-3h6',
 marathon:'M2 7h9L7 11h5L5 20l15-12h-7l4-5M2 14h4',
 ghost:'M4 20V10a8 8 0 1 1 16 0v10l-4-3-4 4-4-4zM8 10l2 2m6-2-2 2',
 parkour:'M3 10a9 9 0 1 1 2 8M2 4l1 6 6-1m0 6 3-6 3 6',
 sleight_of_hand:'M3 7h17l-4-4m4 14H3l4 4m0-10h10l-1 2H8z',
 steady_aim:'M12 2v6m0 8v6M2 12h6m8 0h6M5 8a8 8 0 1 1 0 8',
 scavenger:'M3 8h18v12H3zM8 8V4h8v4m-4 3v6m-3-3h6',
 flak_jacket:'M12 2l9 4-2 10-7 6-7-6L3 6zM7 10l5 4 5-4',
 quick_fix:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
 hardline:'M14 2L4 14h7l-1 8 10-13h-7z',
 armor:'M8 3l4 4 4-4 5 3-2 6v9H5v-9L3 6zM8 11h8m-8 4h8',
 stim:'M4 20l5-5m-3-3 6 6m-5-5 9-9 4 4-9 9m3-15 8 8',
 armor_plate:'M5 6l4-3h6l4 3v15H5zM8 10h8m-8 4h8',
 ammo_pack:'M3 6h18v14H3zM7 10v6m5-6v6m5-6v6',
 sonar_pulse:'M12 12l8-8M16 4a9 9 0 1 0 4 4M12 8a4 4 0 1 0 4 4'
};
export const badge=id=>kitSVG(id)||'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+badges[id]+'"/></svg>';
