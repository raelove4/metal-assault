import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {enterRange,leaveRange,selectLobbySlot} from '../js/ui/lobbyActions.js';
import {DEFAULT_PRESETS} from '../js/config/weapons.js';
const state={currentScreen:'lobby',presets:structuredClone(DEFAULT_PRESETS),currentModeId:'tdm',currentMapId:'port_s'};
for(let i=0;i<5;i++){
  assert.ok(selectLobbySlot(state,i));
  assert.deepEqual([state.activePresetIdx,state.pendingPresetIdx,state.editingPresetIdx],[i,i,i]);
}
for(const idx of [-1,5,null,1.5])assert.equal(selectLobbySlot(state,idx),false);
assert.deepEqual(state.presets,DEFAULT_PRESETS);
enterRange(state);state.currentScreen='game';
assert.equal(selectLobbySlot(state,0),false);
assert.equal(state.currentModeId,'practice');
leaveRange(state);
assert.equal(state.currentModeId,'tdm');
assert.equal(state.currentMapId,'port_s');
assert.equal(state.activePresetIdx,4);
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
for(const id of ['btn-open-modes','btn-open-closet','btn-open-loadout','btn-open-editor','btn-practice-range','kit-weapon','kit-canvas','lobby-slots','lobby-profile-badge']){
 assert.equal(html.split('id="'+id+'"').length,2,id);
}
console.log('PASS 大厅配置索引、靶场返回与大厅入口');
