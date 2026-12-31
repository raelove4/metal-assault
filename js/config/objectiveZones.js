// 世界像素。低掩体额外声明落脚面，楼板及单向板仍隔层。五轮五个不同点，首末居中。
const box=(x,floor,w,h=120)=>({x,y:floor-h,w,h});
const point=(id,name,cx,floor,width,...covers)=>({
  id,name,label:id,modes:['hardpoint'],enabled:true,firstAllowed:id==='A'||id==='C',
  parts:[box(cx-width/2,floor,width),...covers]
});
const symmetric=['ABFEC','ADEFC','ABEFC','ADFEC','CBFEA','CDEFA','CBEFA','CDFEA'];
const layouts={
  port_s:{
    zones:[
      point('A','中央货仓',1200,590,320,box(1040,546,38),box(1322,546,38)),
      point('B','西侧装卸台',870,405,260,box(960,365,40)),
      point('C','中央高架',1200,405,300,box(1170,371,60)),
      point('D','东侧装卸台',1530,405,260,box(1400,365,40)),
      point('E','西侧码头',610,405,200),
      point('F','东侧码头',1790,405,200)
    ],routes:symmetric
  },
  maginot_s:{
    zones:[
      point('A','中央地下通道',1200,630,320,box(1175,584,50)),
      point('B','西侧防线',850,418,240,box(730,450,30),box(940,450,30)),
      point('C','中央阵地',1200,450,280,box(1120,418,34),box(1246,418,34)),
      point('D','东侧防线',1550,418,240,box(1430,450,30),box(1640,450,30)),
      point('E','西侧交通壕',540,450,220),
      point('F','东侧交通壕',1860,450,220)
    ],routes:symmetric
  },
  memory_forest:{
    zones:[
      point('A','中央林地',1200,510,360,box(1040,474,42),box(1318,474,42)),
      point('B','西侧树台',810,340,240),
      point('C','林间高台',1200,280,260),
      point('D','东侧树台',1590,340,240),
      point('E','西侧林哨',470,410,200),
      point('F','东侧林哨',1930,410,200)
    ],routes:symmetric
  }
};
export const hardpointMaps=Object.keys(layouts);
export function installObjectives(maps){
  for(const [id,{zones,routes}] of Object.entries(layouts)){
    const map=maps[id];
    if(!map||map.objectiveZones!==undefined||map.hardpointRoutes!==undefined)continue;
    map.objectiveZones=structuredClone(zones);
    map.hardpointRoutes=routes.map((seq,i)=>({id:'route_'+(i+1),name:'路线 '+(i+1),
      enabled:true,loop:true,sequence:[...seq]}));
  }
}
