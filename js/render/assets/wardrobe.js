// 仅外观。这里的 ID 不参与属性、碰撞、账号头像和装备解锁。
export const options = {
  body: ['体型','broad','lean'],
  skin: ['肤色','honey','ivory','umber'],
  face: ['脸型','square','sharp'],
  hair: ['发型','spike','bob','crop'],
  hairColor: ['发色','black','chestnut','silver'],
  hat: ['头饰','none','beret','cap'],
  mark: ['面饰','none','tape','paint'],
  eyewear: ['护目镜','none','amber','smoke'],
  shirt: ['上衣','tank','jacket'],
  vest: ['胸挂','none','rig','sling'],
  pack: ['背包','none','radio','field'],
  gloves: ['手套','black','tan'],
  pants: ['长裤','sand','olive'],
  knees: ['护膝','none','guard'],
  boots: ['军靴','black','brown']
};
const field = {
  body:'broad',skin:'honey',face:'square',hair:'spike',hairColor:'black',
  hat:'none',mark:'tape',eyewear:'amber',shirt:'tank',vest:'rig',pack:'none',
  gloves:'black',pants:'sand',knees:'guard',boots:'black'
};
export const presets = Object.freeze({
  field:Object.freeze(field),
  ridge:Object.freeze({...field,body:'lean',skin:'ivory',face:'sharp',hair:'bob',
    hat:'beret',mark:'none',eyewear:'none',shirt:'jacket',vest:'sling',knees:'none',boots:'brown'})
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
