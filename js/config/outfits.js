import {uniforms,uniformSlots,separates} from './collection.js';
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
for(const slot of uniformSlots)options[slot].push(...Object.keys(uniforms));
for(const [id,[slot]] of Object.entries(separates))options[slot].push(id);
const field = {
  mask:'none',body:'broad',skin:'honey',face:'square',hair:'spike',hairColor:'black',
  hat:'none',mark:'tape',eyewear:'amber',shirt:'tank',vest:'rig',pack:'none',
  gloves:'black',pants:'sand',knees:'guard',boots:'black'
};
export const presets = Object.freeze({
  ...Object.fromEntries(Object.keys(uniforms).map(id=>[id,Object.freeze({...field,mark:'none',eyewear:'smoke',
    ...Object.fromEntries(uniformSlots.map(slot=>[slot,id]))})])),
  field:Object.freeze(field),
  ridge:Object.freeze({...field,body:'lean',skin:'ivory',face:'sharp',hair:'bob',
    hat:'beret',mark:'none',eyewear:'none',shirt:'jacket',vest:'sling',knees:'none',boots:'brown'}),
  dune:Object.freeze({...field,skin:'bronze',hair:'fade',hat:'helmet',mark:'paint',mask:'scarf',shirt:'dune',pants:'dune',vest:'plate',boots:'brown',gloves:'tan'}),
  polar:Object.freeze({...field,body:'lean',face:'round',skin:'ivory',hair:'tail',hairColor:'flax',hat:'watch',eyewear:'ice',mark:'none',shirt:'polar',pants:'polar',gloves:'sealed',pack:'medic',knees:'shell',boots:'snow'}),
  tide:Object.freeze({...field,skin:'umber',face:'sharp',hair:'crop',hairColor:'silver',hat:'comms',eyewear:'none',mask:'filter',mark:'none',shirt:'navy',pants:'navy',vest:'plate',pack:'drypack',gloves:'sealed',knees:'shell'})
});

export const initialPresets=Object.freeze(['field','ridge']);
export const basicSlots=Object.freeze(['body','skin','face','hair','hairColor']);
export const clothingSlots=Object.freeze(Object.keys(options).filter(slot=>!basicSlots.includes(slot)));
export const renameEnabled=false;
