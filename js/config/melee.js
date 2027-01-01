// 时间单位秒，攻击角为完整扇形角度。fireRate 为两次起手的最小间隔。
function blade(id,name,short,role,dmg,meleeRange,windup,active,recovery,fireRate,knockback,arc,swap,moveMult,color){
 return {id,name,short,role,slot:'melee',isMelee:true,dmg,meleeRange,windup,active,recovery,fireRate,
  knockback,arc,swap,moveMult,color,mag:0,maxReserve:0,maxRange:0,bulletLife:0,headshotMult:1,
  reload:0,speed:0,baseSpread:0,bloomPerShot:0,maxSpread:0,pellets:0,auto:true,shake:3,recoil:0,len:16};
}
export const meleeWeapons={
 knife:blade('knife','战术匕首','战术刀','均衡',45,54,0,.09,.20,.42,140,108,.15,1.15,'#38bdf8'),
 hammer:blade('hammer','战术大锤','大锤','重击',96,66,.27,.13,.42,1.05,410,118,.34,.92,'#ffae47'),
 axe:blade('axe','战术手斧','手斧','突击',64,58,.10,.11,.25,.60,215,128,.17,1.13,'#fb785b'),
 saber:blade('saber','作战军刀','军刀','远距',54,82,.13,.12,.26,.65,155,88,.22,1.06,'#9cdbff'),
 baton:blade('baton','战术警棍','警棍','速攻',29,60,.04,.07,.13,.29,96,102,.12,1.12,'#65dfbd')
};
export const isMelee=id=>typeof id==='string'&&Object.hasOwn(meleeWeapons,id);
export const meleeId=id=>isMelee(id)?id:'knife';
export const duration=w=>w.windup+w.active+w.recovery;
