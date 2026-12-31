# OPT-01A 军衔成长系统重构

2026-12-31 · M-02I → OPT-01A · PROTOCOL 21 · 静态资源 OPT01A

账号只显示新兵Ⅰ至上将Ⅴ。沿用 level 作为军衔阶段索引，xp 记录阶内经验。原索引直接沿用，因此部分老账号的大军衔名称会改变。超过90按90读取，满阶阶内经验归零，以后战报保留当局获得的经验数值，不再增长进度。合法余额、战绩、奖励账本和单枪进度保留。旧档读取不补发金币。旧100级额外2000金币移至第90阶。

新增步战房间玩家字段，载具等待名单、好友和组队统一从服务端读取。旧协议无法入房，前后端须配套更新并刷新缓存。本阶段保持原武器持有与购买规则，B待开发。

## 配置索引

| 配置功能 | 所在脚本完整相对路径 | 可搜索关键词 | 配置字段 | 数据类型 | 默认值 | 单位 | 生效范围 | 修改说明 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 军衔顺序 | js/config/rankData.js | RANK_NAMES | RANK_NAMES | 二维数组 | 新兵至上将共18项 | 军衔 | 全端 | 每项为名称和标识，扩展时向后追加 |
| 阶级 | js/config/rankData.js | RANK_STEPS | RANK_STEPS | 字符串数组 | Ⅰ～Ⅴ | 阶 | 全端 | 数量影响索引，改动需核对旧档和奖励 |
| 逐阶需求 | js/config/rankData.js | rankNeed | RANK_XP | 对象 | {} | XP | 全端 | 用当前阶索引覆盖正整数需求，末阶固定0 |
| 基础曲线 | js/config/progressionConfig.js | firstLevelXp | PROGRESSION_CONFIG.leveling.firstLevelXp、xpStep | 整数 | 200、120 | XP | 全端 | 首阶加已晋升次数乘步长 |
| 晋升金币 | js/config/progressionConfig.js | creditsPerLevel | PROGRESSION_CONFIG.leveling.creditsPerLevel | 整数 | 100 | 金币/阶 | 奖励账本 | 仅晋升发放 |
| 额外奖励 | js/config/rankData.js | LEVEL_REWARDS | LEVEL_REWARDS | 对象 | 3、5、10、15、20、25、50、75、90 阶 | 阶 | 头像、涂装、金币 | 末档额外2000金币，变更需核对目录授权 |
| 联机版本 | js/shared/version.js | PROTOCOL | BUILD、PROTOCOL | 字符串、整数 | OPT-01A、21 | 版本 | 前后端 | 步战玩家新增 level 字段，需配套更新 |

## 验证

Node 定向回归29项，另有 tests/rankStages.mjs 六项。核验89个晋升边界、连续晋升、阶级经验覆盖、旧存档、非法进度、云端晋升同步和重试去重。含本机 HTTP、Colyseus 多客户端和内存库。未进行浏览器实机、真实 MongoDB、公网弱网及全量回归，未部署。
