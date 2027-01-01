# REL-01D Toy 联机、存档、社交及权限适配

REL-01C → BUILD REL-01D，PROTOCOL 24。保留单服务、单平台运营。Toy 授权后按服务端开关接入大厅、匹配、正式人机、自定义房、席位恢复、好友与组队。MongoDB 负责权威存档、金币流水和结算。限制搜索，战斗只允许预设短语，访客保留本机练习。未部署，真实平台待验。

## 如何选择运营渠道

- Web 沿用原配置。TOY_ONLINE 未设或为 0 时，Toy 保持 REL-01C 的身份和角色能力。缺少身份服务时仅开放访客。开启 Toy 联机后，服务端只接受该作品的联机会话，网页账号接口关闭。切换渠道须安排停服窗口并通知玩家重新登录。不可在有活跃对局时直接切换。
- Toy 获准测试后在服务端设置 TOY_ONLINE=1、TOY_ID、TOY_ORIGIN，准备 MongoDB 与 HTTPS 反向代理。代理保留 Origin、Authorization、OPTIONS、WebSocket Upgrade 及连接头，转发 /api/、/matchmake/ 和 Colyseus 房间路径。禁止记录授权头、请求体或含席位凭据的完整 URL。仅 /health 可无来源探测。不要放宽未知来源。
- 游戏数据沿用 MongoDB 和既有存档修订号、购买请求编号与对局回执。未双写平台云存档。外观和头像走 /api/toy，好友限作品内匹配。个人偏好与临时输入状态不承诺跨设备。前台恢复按现有席位期限处理，超过期限需回大厅。
- Toy 能力由登录响应 online 和服务器授权共同决定。此前仅有角色权限的会话必须重新登录。服务端校验 Bearer 后才允许匹配请求，入房继续校验账号、协议及席位。WebSocket 需精确来源。服务端时钟决定身份有效期。

## 参数登记

| 脚本路径与生效端 | 配置名或搜索词 | 默认值、范围与作用 |
| --- | --- | --- |
| server/services/toyPolicy.js 服务端 | TOY_ONLINE、toyOnline | 新增环境变量。默认 0，取值 0 或 1。仅字符串 1 启用 Toy 单平台联机。其他值按关闭处理，切换须重启 |
| server/services/toyPolicy.js、toyIdentity.js 服务端 | TOY_ID、TOY_ORIGIN、configured | 沿用未设置。作品 ID 为 1～128 位字母数字、下划线或连字符。来源为唯一 HTTPS Origin，可含端口，无路径或尾斜杠。联机启用但缺配置则拒绝启动 |
| server/services/auth.js、db.js 服务端 | DB_PROVIDER、MONGODB_URI、MONGODB_DB | 沿用 memory、空、metal_assault。Toy 必须使用 mongodb 与有效连接串。连接串仅服务端持有 |
| server/services/toyIdentity.js、auth.js 服务端 | toyPlay、toyUntil、rememberDeadline | 登录时按服务端开关记录布尔授权。原会话有效期 3600000 毫秒，到期使在线身份失效，不自动续期 |
| js/config/networkConfig.js、tools/toyClient.js Toy 前端 | apiBase、urlBuilder、AbortSignal.timeout | 原 HTTPS 主机 api.metalassault.online，WSS 使用相同主机，匹配 POST 超时 10000 毫秒，拒绝重定向 |
| js/ui/queue.js Toy 前端 | retryAt、failures | 大厅连接失败按 1200 毫秒起指数退避，上限 30000 毫秒，沿用 1200 毫秒检查周期，回前台或恢复联网可提前重试 |
| js/ui/gunsmith.js、server/services/toyPolicy.js 两端 | input-join-id、matchmake | 房号 1～64 个英文字母、数字、连字符或下划线。保留房号邀请，关闭站外房间链接 |
| js/shared/toyAccess.js 两端、server/services/friends.js 服务端 | toyPath、listFriends | 固定接口白名单，好友仅精确匹配游戏 UID 或系统角色名。沿用每分钟 30 次操作限制 |

仅 TOY_ONLINE 是新增部署参数。其他为复用配置、服务端生成字段或固定策略。

## 复验

在根目录以 Node 24 执行 npm --prefix server ci、npm --prefix tools ci 和 node tools/verify.mjs。沿用 REL-01C 的独立本地 MongoDB 测试端口 27179，测试脚本仅清理自身临时库。

- node server/toy-test.mjs --online 执行身份、权限、资料、交易、社交、匹配和席位验证。
- 将 Toy 包解压到独立目录。具备 OpenSSL、Playwright 与 Chromium 时，运行 node server/toy-test.mjs --online 解压目录，追加本地 TLS 验证。测试内临时密钥只用于本地，结束清除。使用 --browser 解压目录验证关闭联机后的角色流程。可沿用 CHROMIUM_PATH 指定浏览器。
- 正式验证须另测真实平台容器。开关默认关闭。按 REL-01A 最近后台记录，外部服务权限待复核。实测须核准作品 ID、HTTPS 与 WSS 域名、真实 Origin、SDK 及联机库许可。单进程重启会丢失活动席位，会话一小时到期可能中断对局。公网、官方 JWT、真实设备换机、锁屏恢复与长时测试未验。
