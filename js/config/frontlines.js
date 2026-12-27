// 两边使用相同的通行距离、掩体与拾取点。装饰和灯光可以独立布置。
function battlefield(id,name,tag,desc,width,timeOfDay,layout){
  const mid=width/2;
  const solid=(x,y,w,h)=>({x,y,w,h,type:'solid'});
  const platform=(x,y,w)=>({x,y,w,h:12,type:'oneWay'});
  const pair=items=>items.flatMap(p=>[p,{...p,x:width-p.x-p.w}]);
  const lane=(x,y,w,h,type)=>({x,y,w,h,type});
  const prop=(type,x,y)=>({type:'prop_'+type,x,y});
  const blue=[62,114,166,218,270].map(x=>({x,y:544}));
  const map={
    id,name,tag,desc,width,height:640,groundY:590,theme:'outdoor',timeOfDay,backdrop:id,
    spawns:{blue,red:blue.map(p=>({...p,x:width-p.x-26}))},
    rooms:[lane(0,36,width,554,'sky')],skyline:[],props:[],labels:[],lights:[],
    doors:[],barrels:[],ladders:[],navPoints:[],
    platforms:[solid(0,0,width,36),solid(0,590,width,50),solid(-40,0,40,640),solid(width,0,40,640)]
  };
  const tools={
    sides(...items){map.platforms.push(...pair(items))},
    center(w,y,h){map.platforms.push(h?solid(mid-w/2,y,w,h):platform(mid-w/2,y,w))},
    room(x,y,w,h,type){map.rooms.push(lane(x,y,w,h,type),lane(width-x-w,y,w,h,type==='blueBase'?'redBase':type))},
    ladder(x,top,bottom){map.ladders.push(...pair([{x:x-16,y:top,w:32,h:bottom-top}]))},
    doors(x,top){map.doors.push(...pair([{x,y:top,w:18,h:590-top}]).map((p,i)=>({...p,id:id+'_'+i})))},
    barrels(x,base){map.barrels.push(...pair([{x:x-12,y:base-44,w:24,h:44}]))},
    supply(base){map.supplyPoint={x:mid-18,y:base-34,w:36,h:34}},
    route(...points){map.navPoints=[...points,mid,...points.map(x=>width-x).reverse()]},
    props(type,x,y){map.props.push(prop(type,x,y),prop(type,width-x,y))},
    light(type,x,y){for(const px of [x,width-x])map.lights.push({type:'light_'+type,x:px,y})},
    solid,platform
  };
  layout(tools);
  return map;
}

export const frontlines={
  dust_relay:battlefield('dust_relay','赤沙前哨 / Dust Relay','军事基地 · 高地争夺',
    '沿坡地推进到中央补给台，或从雷达站侧梯抢占上层栈桥。注意两侧油桶。',2400,'day',
    ({sides,center,room,ladder,barrels,supply,route,props,light,solid,platform})=>{
      sides(solid(346,532,62,58),solid(616,548,210,42),solid(826,504,187,86),
        solid(744,510,42,38),solid(922,464,42,40),
        platform(266,418,304),platform(606,336,254),platform(895,263,206));
      center(374,456,134);center(228,364);
      room(0,430,538,160,'blueBase');
      ladder(474,418,590);ladder(674,336,548);ladder(988,263,504);
      barrels(554,590);supply(456);route(436,674,884,1000);
      props('mil_truck',176,590);props('sandbag',780,336);props('console',1043,263);
      props('crate_mil',874,504);light('lamp_warm',504,468);light('moon_fill',954,184);
    }),
  neon_cross:battlefield('neon_cross','雨夜街区 / Neon Crossing','城市巷战 · 近距突袭',
    '下层街巷有两道感应门，走屋顶可以绕过闸门。中央天桥能俯射街面，但没有硬掩体。',1800,'night',
    ({sides,center,room,ladder,doors,barrels,supply,route,props,light,solid,platform})=>{
      sides(solid(326,539,46,51),solid(466,428,242,20),solid(635,542,50,48),
        platform(225,428,241),platform(395,339,175),platform(593,253,201),
        platform(719,425,109));
      center(302,343);center(78,550,40);
      room(466,448,242,142,'corridor2F');
      ladder(410,428,590);ladder(750,425,590);ladder(645,253,428);
      doors(517,448);barrels(579,590);supply(343);route(410,645,750);
      props('crate_mil',290,428);props('console',687,428);props('sandbag',735,253);
      light('beacon_red',538,472);light('lamp_cold',732,199);
    }),
  iron_works:battlefield('iron_works','裂谷炼厂 / Ironworks','工业设施 · 双层交火',
    '上层管廊有较长的射线。下层利用储罐基座推进，从中段检修梯登上高台截击。',2760,'day',
    ({sides,center,room,ladder,barrels,supply,route,props,light,solid,platform})=>{
      sides(solid(360,527,70,63),solid(690,546,116,44),solid(998,522,90,68),
        solid(564,403,355,22),solid(1092,403,178,22),solid(796,365,39,38),
        platform(316,403,248),platform(919,403,173),platform(487,310,180),
        platform(718,221,300),platform(1064,311,190));
      center(338,222);center(198,498);
      room(564,425,355,165,'cargo1F');room(1092,425,178,165,'atrium');
      ladder(490,403,590);ladder(958,403,590);ladder(885,221,403);
      barrels(703,403);barrels(1175,590);supply(498);route(490,745,958,1150);
      props('container',221,590);props('blast_door',652,590);props('console',1150,403);
      props('steel_pillar',1211,590);props('sandbag',954,221);
      light('lamp_warm',856,470);light('beacon_red',1126,468);
    })
};
