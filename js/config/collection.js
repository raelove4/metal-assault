// P03-12E 仅定义新外观。对局属性与模型挂点仍取原武器、角色及载具。
export const uniforms={
 shade:{name:'暗影突击队',cost:2800,colors:[0x354454,0x131e2b,0x91b7ba]},
 cinder:{name:'赤焰佣兵',cost:3600,colors:[0xb13a32,0x301e26,0xffab54]},
 specter:{name:'幽灵科技兵',cost:4800,colors:[0x285578,0x112039,0x50f8fa]}
};
export const uniformSlots=['hat','mask','shirt','vest','pack','pants','knees','gloves'];
export const separates={
 scoutcap:['hat','战术棒球帽',400],shark:['mask','黑鲨半面罩',500],
 linkset:['hat','先锋通讯耳机',600],dustguard:['mask','沙暴防毒面具',800],
 ammoBag:['pack','特勤弹药背包',900],marshal:['hat','重装指挥官头盔',1200]
};
export const prints={
 m4a1:['荒野猎手',800,'263229 708450 cdd391 d48632'],
 mp5:['黑曜突袭',800,'0f1724 384252 9bb3cc 57ded2'],
 akm:['赤龙战魂',1200,'27121c 99142a ffc452 ff5b2e'],
 vector:['极光脉冲',1200,'232143 5941bd 72e9fe ff85df'],
 awp:['白昼裁决',1800,'433852 e9eff7 ffc752 ffffff'],
 rpg:['熔岩巨兽',1800,'211c2a 5a3436 ff5315 ffe57b']
};
export const finishes={
 badland:{name:'荒原猎杀',cost:1200,paint:['#bd985d','#745939','#ffe5a2','#41342e']},
 scarlet:{name:'猩红风暴',cost:1600,paint:['#43323c','#211f2d','#ff4349','#170f19']},
 circuit:{name:'霓虹战线',cost:2000,paint:['#203f76','#172142','#39f6ed','#110f2d']}
};
export const optics={
 tracers:[
  ['comet','极地流星',500,'#e9fbff','#7abaff'],
  ['reactor','熔核烈焰',700,'#ffb42a','#f3341c'],
  ['aurora','极光幻影',900,'#42ffd8','#9945ff']],
 visors:[
  ['saffron','琥珀侦察镜',400,'#ffae33','#b95219'],
  ['glacier','冰晶战术镜',600,'#9deaff','#367bfc'],
  ['phantom','幽灵电子眼',800,'#40ffb6','#026369']]
};
export function grade(cost){
 if(cost===2800)return '稀有';
 if(cost===3600)return '史诗';
 return cost>=1800?'传说':cost>=1200?'史诗':cost>=400?'稀有':'普通';
}
