// 每一行是一把枪的三张独立设计稿。色板顺序为暗部、主色、高光、点缀。
// 迷彩切型、角色头饰和霓虹徽记与武器固定绑定，不使用随机数。
const designs={
 m4a1:['林线数码','巡星猫耳','脉冲总线','142d26 547455 b9d69a caca80','34275c e17bab fff2fe 6bf3ed','0b1230 243573 00ffeb ff4da2'],
 akm:['赤土虎纹','祭典狐火','熔核警报','442323 9c4a32 ebaf6d 5c4632','591c32 d73749 fff5d7 ffc041','290e25 651f38 ff5527 ffee44'],
 mp5:['港区斑驳','薄荷兔糖','零度信标','122734 486071 a8c2cc 768491','174061 42cdb7 fffdeb ff7d9d','0a1828 134457 27dcff 90ff47'],
 vector:['硫磺碎片','柠檬电音','错位光栅','2c3021 8e9044 ead965 60583d','412363 f5b634 fffade b753eb','230c40 502490 fb42ff f7ef25'],
 m870:['荒漠风蚀','落日海盗','燃烧指令','563428 b27848 f2d69d 794534','50203c ff684c fff2c2 4fd7ee','30172e 773053 ff9649 ff2f67'],
 lmg:['湿地芦苇','钢翼队长','重装协议','202819 62673e a7bb6a 383f2b','142951 467fd0 e7f4ff fdbe37','101b1f 234741 a2ff20 37ebd9'],
 awp:['极地冰裂','月下魔女','深空折跃','3b5069 92acbd f3feff 597684','301859 8262de f4ebff f2c767','100e30 382465 927fff 52faff'],
 svd:['秋林落叶','红枫剑士','猩红瞳孔','3b281b 875431 e3b566 6a7035','451424 ad2746 ffead2 f9984d','210e1a 571831 ff2459 ffd4b0'],
 deagle:['玄岩断层','金羽王冠','日蚀矩阵','171922 444251 a6a6ae 736957','483161 f3bb46 fff3dc e157a0','251739 51345b ffd64a 36e6ff'],
 g18:['浅滩浪花','泡泡水手','流光缓存','10394b 378798 aeebd9 5ab7ac','1f3569 54b5f2 ffffff ff64a3','13203c 154182 43fcaa de57ff'],
 rpg:['峡谷岩层','火箭熊猫','离子推进','432e28 8b6654 dba771 695346','22253a 61657b fff9ef f45b67','180f22 462456 e94fff ff8d37'],
 beam:['苔原雪点','追光天使','光纤织网','233937 6d9385 e4edda 405c4a','154d70 5ad3db ffffff ffdc60','092334 15516c 2affff eefbff'],
 seeker:['暮色夜袭','猎空恶魔','幽灵雷达','18192f 444671 9b9bbd 2e3358','32173e 834369 ffdde6 ff4866','170e31 511867 ff3988 49ffca']
};
export const rarity={stock:'普通',tide:'稀有',frost:'史诗',ember:'史诗',crown:'传说'};
export const series=[
 {tag:'camo',style:'迷彩',rarity:'稀有',level:6},
 {tag:'anime',style:'二次元',rarity:'史诗',level:8},
 {tag:'cyber',style:'赛博朋克',rarity:'传说',challenge:{kills:50}}
];
export const signatureSkins=Object.fromEntries(Object.entries(designs).map(([id,row],motif)=>[
 id,Object.fromEntries(series.map((s,i)=>[id+'_'+s.tag,{...s,motif,name:row[i],colors:row[i+3].split(' ').map(hex=>'#'+hex)}]))
]));
