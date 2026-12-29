import {uniforms,separates} from '../../config/collection.js';
export const kitNames={field:'野战突击',ridge:'山地侦察',dune:'沙海先锋',polar:'雪线救援',tide:'深潮潜袭'};
export const names={bronze:'古铜',round:'圆脸',tail:'高马尾',fade:'寸头',flax:'亚麻',helmet:'战术盔',watch:'针织帽',comms:'通讯耳机',ice:'冰蓝',scarf:'防沙巾',filter:'呼吸器',dune:'荒漠迷彩',polar:'雪地迷彩',navy:'海军蓝',plate:'插板背心',medic:'救援包',drypack:'防水包',sealed:'全指',shell:'分体护膝',snow:'雪地靴',broad:'宽肩',lean:'轻型',honey:'小麦',ivory:'象牙',umber:'深棕',square:'方脸',sharp:'尖脸',
  spike:'短刺',bob:'齐颈短发',crop:'短碎发',black:'黑色',chestnut:'栗色',silver:'银灰',none:'无',beret:'贝雷帽',
  cap:'军帽',tape:'创可贴',paint:'油彩',amber:'琥珀',smoke:'烟灰',tank:'背心',jacket:'立领夹克',
  rig:'双袋胸挂',sling:'斜挎包',radio:'电台',field:'行军包',tan:'棕褐',sand:'沙色',olive:'军绿',guard:'硬壳',brown:'棕色'};

for(const [id,{name}] of Object.entries(uniforms))kitNames[id]=names[id]=name;
for(const [id,[,name]] of Object.entries(separates))names[id]=name;
