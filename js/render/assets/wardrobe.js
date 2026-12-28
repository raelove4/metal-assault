// 仅外观。这里的 ID 不参与属性、碰撞、账号头像和装备解锁。
export const options = {
  body: ['体型','broad','lean'],
  skin: ['肤色','honey','ivory','umber','bronze'],
  face: ['脸型','square','sharp','round'],
  hair: ['发型','spike','bob','crop','tail','fade'],
  hairColor: ['发色','black','chestnut','silver','flax'],
  hat: ['头饰','none','beret','cap','helmet','watch','comms'],
  mark: ['面饰','none','tape','paint'],
  eyewear: ['护目镜','none','amber','smoke','ice'],
  shirt: ['上衣','tank','jacket','dune','polar','navy'],
  vest: ['胸挂','none','rig','sling','plate'],
  pack: ['背包','none','radio','field','medic','drypack'],
  gloves: ['手套','black','tan','sealed'],
  pants: ['长裤','sand','olive','dune','polar','navy'],
  knees: ['护膝','none','guard','shell'],
  mask:['面罩','none','scarf','filter'],
  boots: ['军靴','black','brown','snow']
};
const field = {
  mask:'none',body:'broad',skin:'honey',face:'square',hair:'spike',hairColor:'black',
  hat:'none',mark:'tape',eyewear:'amber',shirt:'tank',vest:'rig',pack:'none',
  gloves:'black',pants:'sand',knees:'guard',boots:'black'
};
export const presets = Object.freeze({
  field:Object.freeze(field),
  ridge:Object.freeze({...field,body:'lean',skin:'ivory',face:'sharp',hair:'bob',
    hat:'beret',mark:'none',eyewear:'none',shirt:'jacket',vest:'sling',knees:'none',boots:'brown'}),
  dune:Object.freeze({...field,skin:'bronze',hair:'fade',hat:'helmet',mark:'paint',mask:'scarf',shirt:'dune',pants:'dune',vest:'plate',boots:'brown',gloves:'tan'}),
  polar:Object.freeze({...field,body:'lean',face:'round',skin:'ivory',hair:'tail',hairColor:'flax',hat:'watch',eyewear:'ice',mark:'none',shirt:'polar',pants:'polar',gloves:'sealed',pack:'medic',knees:'shell',boots:'snow'}),
  tide:Object.freeze({...field,skin:'umber',face:'sharp',hair:'crop',hairColor:'silver',hat:'comms',eyewear:'none',mask:'filter',mark:'none',shirt:'navy',pants:'navy',vest:'plate',pack:'drypack',gloves:'sealed',knees:'shell'})
});
export function normalizeLook(input) {
  const preset = typeof input?.preset==='string' && Object.hasOwn(presets,input.preset)
    ? input.preset : 'field';
  const look={preset};
  for (const [slot,[, ...ids]] of Object.entries(options)) {
    const value=input?.[slot];
    look[slot]=ids.includes(value) ? value : presets[preset][slot];
  }
  return Object.freeze(look);
}

// 更换整套服装时可保留玩家捏脸，面饰也跟随人物。
export function tryKit(preset,previous,keepIdentity){
 const base=normalizeLook({preset});
 if(!keepIdentity)return base;
 const current=normalizeLook(previous);
 const retained=['body','face','skin','hair','hairColor','mark'];
 return normalizeLook({...base,...Object.fromEntries(retained.map(k=>[k,current[k]]))});
}
