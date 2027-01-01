# OPT-01H 组队异常处理与综合验收

2027-01-01 · 基于 OPT-01G（协议 23）· BUILD OPT-01H · PROTOCOL 24 · OPT-01 完成 8/8

## 交付结果

匹配搜索期间掉线取消本次搜索并暂留小队。匹配成功后保留原席位，重领时拒绝旧票。步战和载具自定义等待房支持账号掉线恢复，默认保留 15 秒。队长退出或超时带本队回厅，队员主动离开或超时仅移除本人，独立房主离开时转交权限。正式比赛队员确认放弃立即离队，队长放弃后其余成员继续，终局解散。终局只认本局有效战斗连接，保留期内的个人结算仍按 G 规则处理。

| 环节 | G 阶段的缺口 | H 阶段处理 |
| --- | --- | --- |
| 搜索和开战前 | 取消与掉线并发、锁定后成员变化、旧票重用 | 取消搜索保留原队，锁位期间限制队伍变更，入房后开战前断开换票并保留原编号 |
| 等待房 | 掉线可能立即带走队员，房主与队长耦合 | 登录账号可从大厅返回原等待房或明确离开。队员未到或连接恢复中提示人数并暂停开局。允许队长带队加入有同侧空位、尚无其他小队的等待房 |
| 等待超时 | 未到队员可能滞留 | 集合与断线分别计时。队长超时带队回厅，保留小队关系。队员超时离队。独立玩家不跟随，最后离开时由房间框架回收 |
| 比赛内 | 主动退出队员仍需等终局移除 | 服务端确认后立即移除该队员。队长退出不打断其余成员，终局解散。队员短断期间保留身份 |
| 终局 | 大厅在线与实战在线需要分别判断 | 绑定本场小队，按场内有效连接决定保留、移除或解散。正常提前终局仍按 G 的参战资格结算，脱战及超时不发成长奖励 |

## 实施与兼容

- 自定义等待恢复期采用 15 秒，与原集合窗口一致。大厅未参战成员在被判定离线后默认保留 60 秒，每 5 秒检查一次。正式比赛沿用 G 的 10 秒自动重试、普通 60 秒及真人匹配 SOLO 20 秒总保留时间。
- 新增等待人数与等待房回局状态。协议从 23 升至 24，需配套更新服务器、客户端和静态缓存。建议待旧局结束再重启。无需清档，不改变成长、物品授权或消费定价。
- 近战继续使用 6 持械及 V 快速近战，不占用武器 HUD 格。未扩展模式或进行全局界面改版。

## 验收记录

全量回归 239/239，零失败、零跳过。另有 6 局默认规则虚拟时钟模拟，以及军备、热点各 1 场本机 10 账号 5v5，均通过，共核验 20 份多人对局回执。

| 领域 | 验证及结果 |
| --- | --- |
| 账号、成长与经济 | 注册、首次命名与改名限制、军衔及武器资格、初始部件、衣柜过滤、捆绑折价、载具皮肤、扣款和流水、并发重试、跨账号及旧档隔离均通过 |
| 对局 | 近战、HUD、伤害、临时武器、热点轮换、载具乘员及授权、胜率分桶、自定义详情、离场零收益、重连去重均通过 |
| 小队 | 搜索取消与断开竞争、开战前换票、重复登录、等待队长与队员回局及超时、独立房主转交、第三人保留、主动退出、队长仅大厅在线、终局清理均通过 |
| 完整流程 | 默认规则按虚拟时钟依次完成团队 235 秒、SOLO 127 秒、歼灭 97 秒、纯载具 141 秒、钢桥 145 秒、机场 145 秒。使用隔离内存库，逐局核对历史记录与累计场次 |
| 多客户端 | 本机 HTTP 和 WebSocket 使用真实 SDK。部分专项缩短测试计时。10 账号军备覆盖六阶段与存活不强换武器，热点覆盖预告与轮换。分别验证全部 10 份回执 |
| 界面 | 模拟 DOM 验证返回房间与返回对局、倒计时、取消与确认、等待开局锁定及解除。额外空计划保护由模拟消息单独复测 |

首轮 231/239。8 个旧用例涉及未授权部件与枪械、旧版离房清理、回局新增消息、条件显示的大厅按钮及已授权外观入口。修正测试数据与断言后分别复测，再执行全套。穿透和爆炸测试显式授权所测枪械，保留原伤害数值断言。未放宽生产授权。

限单进程，重启无法恢复进行中的比赛。游客不支持跨页面认领。真实 MongoDB、公网弱网、跨物理设备及完整浏览器实战未验。本次本机 Chromium 可执行文件缺失，界面用模拟 DOM 和消息验证。未生成离线预览，未提交、推送或部署。新增模式和 P03-17 起主线继续暂停。

## OPT-01 A～H 配置总索引

共 52 项，按阶段顺序整理，最后 8 项为本次新增或调整。以 H 的协议及 G 的战斗恢复时限为准。路径相对 metal-assault-h5 根目录，已核对脚本与搜索关键词。

| 配置功能 | 所在脚本完整相对路径 | 可搜索关键词 | 配置字段 | 数据类型 | 默认值 | 单位 | 生效范围 | 修改说明 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 军衔顺序 | js/config/rankData.js | RANK_NAMES | RANK_NAMES | 二维数组 | 新兵至上将共18项 | 军衔 | 全端 | 每项为名称和标识，扩展时向后追加 |
| 阶级 | js/config/rankData.js | RANK_STEPS | RANK_STEPS | 字符串数组 | Ⅰ～Ⅴ | 阶 | 全端 | 数量影响索引，改动需核对旧档和奖励 |
| 逐阶需求 | js/config/rankData.js | rankNeed | RANK_XP | 对象 | {} | XP | 全端 | 用当前阶索引覆盖正整数需求，末阶固定0 |
| 基础曲线 | js/config/progressionConfig.js | firstLevelXp | PROGRESSION_CONFIG.leveling.firstLevelXp、xpStep | 整数 | 200、120 | XP | 全端 | 首阶加已晋升次数乘步长 |
| 晋升金币 | js/config/progressionConfig.js | creditsPerLevel | PROGRESSION_CONFIG.leveling.creditsPerLevel | 整数 | 100 | 金币/阶 | 奖励账本 | 仅晋升发放 |
| 额外奖励 | js/config/rankData.js | LEVEL_REWARDS | LEVEL_REWARDS | 对象 | 3、5、10、15、20、25、50、75、90 阶 | 阶 | 头像、涂装、金币 | 末档额外2000金币，变更需核对目录授权 |
| 武器军衔 | js/config/progressionConfig.js | WEAPON_RANKS | WEAPON_RANKS | 冻结对象 | m4a1、deagle、knife 为1，mp5 为3，g18 为5，m870 为8，akm 为10，lmg 为13，vector 为15，svd 为18，rpg 为20，awp 为25 | 阶 | 目录、客户端、服务端、军衔面板 | 按武器 ID 配置 1～90，基础三件保留首阶，新增近战见 E 阶段门槛 |
| 初始武器 | js/config/progressionConfig.js | DEFAULT_UNLOCKED_WEAPONS | DEFAULT_UNLOCKED_WEAPONS | 字符串数组 | m4a1、deagle、knife | 武器 ID | 新档兼容字段 | 从首阶派生，修改上表，不用于判定持有 |
| 配装回退 | js/shared/items.js | legalGuns | primaryId、primary2Id、secondaryId | 字符串或空值 | m4a1、另一把已解锁主枪或 null、deagle | 武器 ID | 客户端、云端、联合战 | 实现规则，步战在 server/game/infantry.js 的 equip 保持一致，换枪时清除错配配件 |
| 初始服饰 | js/config/outfits.js | initialPresets | initialPresets | 只读字符串数组 | field、ridge | 模板 ID | 新旧账号及游客 | 取模板服饰并集，调整后复核商品成员 |
| 基础特征 | js/config/outfits.js | basicSlots | basicSlots | 只读字符串数组 | body、skin、face、hair、hairColor | 槽位 | 创建与换装 | 数组内槽位的全部选项免费 |
| 改名 | js/config/outfits.js | renameEnabled | renameEnabled | 布尔值 | false | 无 | 客户端和服务端 | 注册独立，调整须同步更新两端 |
| 服饰商品 | js/config/itemCatalog.js | clothingSlots.map | members | 只读字符串数组 | 每款 9 项，含共用烟色镜片 | 部件 ID | 商店及历史转换 | 按模板排除初始项后生成，变更前核对历史订单 |
| 部件奖励 | js/config/rankData.js | rewardTypes | rewardTypes.part | 字符串 | 角色部件 | 无 | 奖励账本 | 展示名称，授权键为槽位与部件 ID |
| 组合基础价 | js/config/shop.js | export const bundles | bundles.*.cost | 正整数 | patrol 1280、convoy 2240、frontier 2400 | 金币 | 商店与结算 | 各自配置基础售价 |
| 组合清单 | js/config/shop.js | members | bundles.*.members | 字符串数组 | patrol 双枪皮、convoy 双车皮、frontier 帽子与枪皮车皮头像 | 物品 ID | 商店与结算 | 使用完整目录 ID，重复项只计一次，禁止嵌套 |
| 服饰组合 | js/config/collection.js | uniforms | uniforms.*.cost | 正整数 | shade 2800、cinder 3600、specter 4800 | 金币 | 服饰组合 | 清单沿用模板生成 |
| 无单价部件权重 | js/config/shop.js | defaultPartValue | defaultPartValue、memberValues | 正整数、对象 | 默认 300，part:eyewear:smoke 为 200 | 相对价值 | 比例折价 | 有独立售价优先用原价 |
| 推荐折扣 | js/config/shop.js | savings | shopConfig.savings | 对象 | daily 10、weekly 20、theme 10 | % | 轮换 | 同一商品与活动取最优折扣 |
| 上下架及限时 | js/config/shop.js | rules | shopConfig.rules | 对象 | {} | UTC 毫秒 | 商品报价 | 按 SKU 设置 enabled、start、end、promo，单品和组合分别控制 |
| 载具皮肤 | js/config/collection.js | finishes | finishes.*.cost | 正整数 | badland 1200、scarlet 1600、circuit 2000 | 金币 | 单品与组合 | 预览使用 paint，停售使用 rules |
| 头像 | js/config/rankData.js | compass | AVATARS_DB 中 compass 的 cost | 正整数 | 600 | 金币 | 北境罗盘 | 不改军衔头像 |
| 名片与徽章 | js/config/shop.js | reservedGoods | reservedGoods.nameplate、reservedGoods.badge | 对象 | 均为空对象 | 无 | 交易授权 | 预留 name、cost，未开放展示 |
| 近战属性 | js/config/melee.js | meleeWeapons | dmg, meleeRange, knockback, arc | number | 匕首 45/54/140/108，大锤 96/66/410/118，手斧 64/58/215/128，军刀 54/82/155/88，警棍 29/60/96/102 | 点、px、击退量、度 | 步战及联合 | arc 为完整扇形角，需复测遮挡 |
| 时序与移速 | js/config/melee.js | blade | windup, active, recovery, fireRate, swap, moveMult | number | 同序 0/.09/.20/.42/.15/1.15，.27/.13/.42/1.05/.34/.92，.10/.11/.25/.60/.17/1.13，.13/.12/.26/.65/.22/1.06，.04/.07/.13/.29/.12/1.12 | 前五项秒、末项倍率 | 持械、快速近战及动作 | 起手间隔应覆盖三段动作 |
| 军衔门槛 | js/config/progressionConfig.js | WEAPON_RANKS | knife, hammer, axe, saber, baton | number | 1、16、7、12、4 | 阶 | 配装和房间 | 仅军衔，不设金币价 |
| 默认近战 | js/config/weapons.js | DEFAULT_PRESETS | meleeId | string | knife | ID | 五套配装 | 历史存档缺项补匕首 |
| 键位 | js/core/preferences.js | 快速近战 | Digit6, KeyV | string | 6、V | 按键 | 步兵 | 支持改键，保留联合模式反载具键 |
| 成就 | js/config/achievements.js | close_quarters | meleeKills | number | 10 | 击杀 | 累计战绩 | 短兵相接，称号近战专家 |
| 成长与统计资格 | js/shared/matchEligibility.js | eligibility | history, stats, winRate, rank, coins, weapons, missions, activity, achievements, vehicles | boolean | 正常 match、bot 按规则开启，自定义和离场仅留历史，训练全关 | 开关 | 全模式 | 对手离场的胜者沿用个人表现防刷规则 |
| 记录场景 | server/services/matchResults.js | finalGame | queueType, result | string | match、bot、custom；win、loss、draw、quit、disconnect | 枚举 | 服务端 | 场景取自房间，退出与超时独立冻结 |
| 参与计数 | js/shared/matchCareer.js | participation | completed, quit, disconnect, reconnects | number | 均为 0 | 次 | 档案 | 仅从 OPT-01F 开始累计，不反推旧记录 |
| 胜率 | js/shared/matchCareer.js | countMatches | rateMatches, rateWins | number | 首次分别沿用 matches 和 wins | 场 | 真人、人机分桶 | 仅有资格的结果递增，平局计场次 |
| 历史保留量 | js/config/progressionConfig.js | matchHistoryLimit | matchHistoryLimit | number | 25 | 条 | 本地与云端 | 沿用旧值，截断不影响累计与去重 |
| 武器栏 | js/render/combatHud.js | drawLoadout | count | number | 3 | 格 | 步战、联合步兵、军备 | 保留三枪槽，持近战时隐藏右侧武器信息 |
| 原页面自动恢复 | js/shared/recovery.js | recoveryPolicy | auto | number | 10 | 秒 | 步战和载具 | 包含在总时限内，改长时同步检查两端重试间隔 |
| 真人 SOLO | js/shared/recovery.js | solo:20 | hold.solo | number | 20 | 秒 | 真人匹配 | 超时后对手判胜 |
| 普通步战 | js/shared/recovery.js | hold: | hold.tdm、hold.elimination、hold.arms_race、hold.hardpoint | number | 各 60 | 秒 | 团队、歼灭、军备、热点 | 分模式调整 |
| 载具 | js/shared/recovery.js | armor:60 | hold.armor、hold.combined | number | 各 60 | 秒 | 纯载具、人载联合 | 保留角色和现有乘员关系 |
| 正式人机及自定义 | js/shared/recovery.js | scenario | hold.bot、hold.custom | number | 各 60 | 秒 | 含 SOLO | 优先于常规模式时限 |
| 稳定连接 | js/shared/recovery.js | stable | stable | number | 5 | 秒 | 回局后再断开 | 未达到时沿用首次截止时间 |
| 大厅回局票 | js/shared/recovery.js | ticket | ticket | number | 8 | 秒 | 正式账号 | 单次使用，受席位剩余时间限制 |
| 主动退出 | js/shared/recovery.js | abandonWarning | abandonWarning | string | 放弃及收益提示 | 文本 | 大厅与局内 | 修改提示须与服务端规则一致 |
| 放弃判定 | server/services/sessions.js | guardMessages | data.matchId | string | 当前比赛编号 | 标识符 | 正式开局后 | 须核对当前连接和比赛，关闭事件不能代替指令 |
| 等待房保留期 | js/shared/recovery.js | waiting:15 | recoveryPolicy.waiting | number | 15 | 秒 | 账号自定义等待房 | 从首次中断计时，原战斗时限独立 |
| 小队集合 | js/shared/recovery.js | assembly:15 | recoveryPolicy.assembly | number | 15 | 秒 | 受邀入房及旧集合入口 | 超时释放未到成员预留 |
| 大厅离线清理 | js/shared/recovery.js | lobbyOffline | recoveryPolicy.lobbyOffline | number | 60 | 秒 | 无活动比赛且未锁位的离线成员 | 从检测到离线后计时，心跳过期另计 |
| 清理间隔 | js/shared/recovery.js | sweep:5 | recoveryPolicy.sweep | number | 5 | 秒 | 服务端小队 | 与离线阈值配合，修改后重启 |
| 等待房开局限制 | server/services/queue.js | reserved | room.holds、room.followers | Map、Set | 0 个未到或掉线席位才解锁 | 席位 | 步战及载具 | 同步核对等待界面的 waitingCount |
| 正式比赛离队 | server/services/party.js | leaveBattleSquad | g.disbandAfter | 房间引用 | 未设置 | 无 | 本局绑定的小队 | 队员确认脱战立即离队，队长离场终局解散 |
| 终局清理 | server/services/party.js | settleSquads | room.battleParties | Set | 开局绑定 | 小队 | 正式比赛及开局私房 | 按 connected 核对实际战斗连接，大厅心跳不替代 |
| 协议及构建 | js/shared/version.js | PROTOCOL | BUILD、PROTOCOL | string、number | OPT-01H、24 | 版本 | 客户端及服务器 | 前后端配套更新，刷新缓存 |

