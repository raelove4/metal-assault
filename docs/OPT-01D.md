# OPT-01D 商店商品与捆绑包优化

2026-12-31 · 基线 OPT-01C · BUILD OPT-01D · PROTOCOL 21

## 玩家可见变化

商店共有 29 款商品。23 款单品包括 6 件服饰、7 款战斗镜片、6 款枪皮、3 款载具皮肤和 1 款头像。6 个组合包括原有 3 套服饰及下列新增组合。新商品与定价为本阶段开发默认值，未做整体经济调优。

| 商品 | 基础价（金币） | 内容 |
| --- | ---: | --- |
| 北境罗盘 | 600 | 个人头像，可单买 |
| 巡逻双枪 | 1280 | M4A1、MP5 商店皮肤，不含武器 |
| 装甲纵队 | 2240 | 荒原猎杀、猩红风暴两款载具皮肤（badland、scarlet） |
| 边境先遣 | 2400 | 战术棒球帽、M4A1 皮肤、badland 载具皮肤、北境罗盘 |

- 曳光弹移出销售、轮换及可收藏清单。军械库的“弹道与镜片”可切换已有授权。战斗镜片归入角色装扮，保留独立于眼镜部件的效果授权。
- 三款载具皮肤继续销售。上下架不影响已持有物品与军衔、训练等非购买途径。单品和组合分别管理，全面停售某件物品须同时检查包含它的组合。
- 名片、徽章仅预留商品与授权配置，未开放完整功能。其余免费服饰范围沿用 OPT-01C。

## 计价及交易

按唯一物品编号去重。实付为基础价 × 缺少物品价值合计 ÷ 全部价值合计 ×（1 − 最优活动折扣率）。单品取基础售价，无单价服饰按权重计算。仅在最后向上取整，有缺项时最低 1 金币，全部持有禁止再买。例如已持有北境罗盘，边境先遣无活动时实付 2400 × 2400 ÷ 3000 = 1920，只发另外三件。

服务端按存档、目录和服务器时间重算。组合报价标识包括活动、基础价、物品与价值、待发清单，确认时变动须重新核价。一次提交扣款、全部授权及流水，记录 granted、base、discount 和实付价。原请求重放返回原凭证，旧流水继续可读。旧付费服饰仍按 OPT-01C 规则恢复，带发放清单的新交易不按后续模板重发。

## 验证和限制

- Node 定向 23 个脚本，按测试项去重 45/45。内存库覆盖 16 路同号并发、异号共享物品竞争、末项授权失败回滚、过期与同价换项、余额与修订、重登、下架重放及旧授权。名片和徽章使用隔离测试目录。
- 本机多客户端验证步战与载具房间外观，保留历史曳光、镜片和枪皮，校验游客权限。Chromium 隔离组件检查覆盖游客购买头像、折价补齐混合组合、重复购买拦截、服饰明细及军械库效果切换。
- 未验证真实 MongoDB 写入中断、实体设备跨端、公网或完整浏览器整局。前后端须配套刷新，旧版组合请求缺少报价标识会被拒绝。未提交、推送或部署。
- OPT-01 已交付 4/8。OPT-01E 近战武器体系扩充等待指令。

## 配置索引

| 配置功能 | 所在脚本完整相对路径 | 可搜索关键词 | 配置字段 | 数据类型 | 默认值 | 单位 | 生效范围 | 修改说明 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 组合基础价 | js/config/shop.js | export const bundles | bundles.*.cost | 正整数 | patrol 1280、convoy 2240、frontier 2400 | 金币 | 商店与结算 | 各自配置基础售价 |
| 组合清单 | js/config/shop.js | members | bundles.*.members | 字符串数组 | patrol 双枪皮、convoy 双车皮、frontier 帽子与枪皮车皮头像 | 物品 ID | 商店与结算 | 使用完整目录 ID，重复项只计一次，禁止嵌套 |
| 服饰组合 | js/config/collection.js | uniforms | uniforms.*.cost | 正整数 | shade 2800、cinder 3600、specter 4800 | 金币 | 服饰组合 | 清单沿用模板生成 |
| 无单价部件权重 | js/config/shop.js | defaultPartValue | defaultPartValue、memberValues | 正整数、对象 | 默认 300，part:eyewear:smoke 为 200 | 相对价值 | 比例折价 | 有独立售价优先用原价 |
| 推荐折扣 | js/config/shop.js | savings | shopConfig.savings | 对象 | daily 10、weekly 20、theme 10 | % | 轮换 | 同一商品与活动取最优折扣 |
| 上下架及限时 | js/config/shop.js | rules | shopConfig.rules | 对象 | {} | UTC 毫秒 | 商品报价 | 按 SKU 设置 enabled、start、end、promo，单品和组合分别控制 |
| 载具皮肤 | js/config/collection.js | finishes | finishes.*.cost | 正整数 | badland 1200、scarlet 1600、circuit 2000 | 金币 | 单品与组合 | 预览使用 paint，停售使用 rules |
| 头像 | js/config/rankData.js | compass | AVATARS_DB 中 compass 的 cost | 正整数 | 600 | 金币 | 北境罗盘 | 不改军衔头像 |
| 名片与徽章 | js/config/shop.js | reservedGoods | reservedGoods.nameplate、reservedGoods.badge | 对象 | 均为空对象 | 无 | 交易授权 | 预留 name、cost，未开放展示 |
