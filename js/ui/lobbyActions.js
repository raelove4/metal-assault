// 大厅、重生与军械库应始终指向同一个配置。只切换索引，不覆盖原有装备。
export function selectLobbySlot(state,index){
  if(state.currentScreen!=='lobby'||!Number.isInteger(index)||!state.presets[index])return false;
  state.activePresetIdx=state.pendingPresetIdx=state.editingPresetIdx=index;
  return true;
}
export function enterRange(state){
  state.beforeRange={currentModeId:state.currentModeId,currentMapId:state.currentMapId};
  state.currentModeId='practice';
  state.currentMapId='range_practice';
}
export function leaveRange(state){
  if(!state.beforeRange)return;
  if(state.currentModeId==='practice')Object.assign(state,state.beforeRange);
  delete state.beforeRange;
}
