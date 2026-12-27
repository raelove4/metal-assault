// 使用世界像素和秒，质量为相对值，转速为度/秒。reverse 是倒车极速比例。
export const handling={
 tank:  {mass:8,accel:182,coast:232,brake:480,reverse:.68,wheelbase:86,spring:15,lean:.024,ram:70,impact:158,slew:70,cross:.56},
 apc:   {mass:5,accel:346,coast:385,brake:700,reverse:.76,wheelbase:84,spring:17,lean:.036,ram:90,impact:137,slew:156,cross:.33},
 jeep:  {mass:2,accel:750,coast:715,brake:1340,reverse:.78,wheelbase:64,spring:19,lean:.056,ram:128,impact:112,slew:214,cross:.24},
 medic: {mass:3,accel:395,coast:476,brake:838,reverse:.72,wheelbase:70,spring:16,lean:.044,ram:108,impact:99},
 gun:   {mass:Infinity,slew:82,cross:.66},
 apache:{mass:3,accel:475,coast:535,brake:940,vertical:530,hover:655,bank:.19,slew:245},
 hawk:  {mass:4,accel:354,coast:418,brake:802,vertical:407,hover:550,bank:.155,slew:210}
};
export const descent={deploy:.38,openingSpeed:222,glide:112,steer:130,landing:.26};
