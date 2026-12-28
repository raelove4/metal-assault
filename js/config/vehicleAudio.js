// 连续声的基频、音量、行驶声与随速度升高的转速比。
export const engines={
 tank:   {hz:42,gain:.26,road:'track',rise:.76},
 apc:    {hz:55,gain:.21,road:'track',rise:.92},
 jeep:   {hz:76,gain:.17,road:'tire',rise:1.48},
 medic:  {hz:62,gain:.16,road:'tire',rise:1.06},
 apache: {hz:118,gain:.14,road:'rotor',rise:.32,blade:19},
 hawk:   {hz:88,gain:.17,road:'rotor',rise:.25,blade:15}
};
const tone=(from,to,duration,gain,delay=0,wave='triangle')=>({wave,from,to,duration,gain,delay});
const noise=(frequency,duration,gain,delay=0,filter='bandpass')=>({frequency,duration,gain,delay,filter});
const crack=(f,bass,t)=>[noise(f,t,.48),tone(bass,56,t,.27),noise(3200,.04,.11,t*.42)];
const launch=(f,t)=>[noise(f,t,.58),tone(95,38,.21,.28),noise(1700,t*.7,.22,.07)];
const ping=(f,t=.1)=>tone(f,f,t,.12,0,'sine');
export const discharge={
 shell:[tone(155,31,.62,.62),noise(680,.35,.76,0,'lowpass'),noise(2300,.15,.44),noise(240,.6,.26,.09)],
 howitzer:[tone(116,26,.82,.64),noise(410,.65,.87,0,'lowpass'),noise(1350,.2,.55),noise(580,.54,.33,.18)],
 auto:crack(1360,255,.14),flak:crack(890,211,.19),heavy:crack(1240,175,.11),
 mg:crack(2150,315,.085),door:crack(1640,282,.1),
 rocket:launch(940,.49),beam:[...launch(650,.56),tone(260,1250,.36,.09)],
 seeker:[...launch(1130,.5),tone(710,1780,.28,.08)]
};
export const fx={
 metal:[noise(2800,.12,.43),tone(1740,1440,.23,.12),tone(710,685,.32,.09)],
 crash:[noise(460,.39,.55),tone(110,32,.35,.29),noise(2400,.22,.27,.047)],
 wreck:[noise(340,1.15,.85,0,'lowpass'),tone(94,24,.84,.55),noise(1850,.4,.38),noise(870,.65,.24,.22),tone(460,125,.43,.1,.18)],
 blast:[tone(104,29,.42,.42),noise(530,.52,.53,0,'lowpass')],
 smoke:[noise(850,.53,.47),tone(145,36,.17,.2)],
 flare:[noise(2800,.3,.36),noise(3500,.33,.27,.085),noise(2600,.32,.19,.17)],
 reload:[noise(680,.17,.29),tone(280,115,.1,.15,.11),noise(1850,.12,.34,.12)],
 enter:[noise(1470,.12,.24),tone(180,57,.17,.26,.06)],
 exit:[tone(220,480,.08,.11),noise(720,.21,.29,.05)],
 land:[noise(420,.24,.22),tone(126,50,.16,.18)],
 brake:[noise(1850,.31,.18),tone(810,410,.27,.06)],
 servo:[tone(220,288,.16,.055),noise(1200,.13,.09)],
 supply:[tone(540,830,.18,.09),noise(1100,.17,.07)],
 acquire:[ping(970,.085)],locked:[ping(1660,.23),tone(1660,1660,.16,.09,.1,'sine')],
 lost:[tone(1100,390,.21,.11)],tracked:[tone(640,1100,.19,.13)],
 inbound:[ping(1350,.11),tone(1650,1650,.095,.13,.072,'sine')],
 critical:[tone(410,266,.38,.15),tone(410,266,.26,.1,.22)]
};
