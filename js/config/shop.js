// 统一配置，前后端同步发布。推荐不改变在售资格。规则按完整 SKU 覆盖。
export const shopConfig={
 daily:['weapon:g18','weapon:mp5','weapon:m870','weapon:akm'],
 weekly:['weapon:vector','weapon:svd','weapon:awp','weapon:rpg'],
 // 各组独立计数，period 可选 daily、weekly、forever。
 limits:{},
 // enabled、start/end (UTC 毫秒)、rotation、discount (减免百分比)、limit (组名)。
 // rotation:'daily' 或 'weekly' 指仅对应推荐期在售。未配置则常驻。
 // 常驻品可另配 promo:{start,end,discount}，结束即恢复原价。
 rules:{}
};
