# REL-01C · Toy 身份接入与验证

使用 Node 24，在 server 与 tools 分别执行 npm ci，根目录运行 node tools/verify.mjs。渠道构建沿用 REL-01B，以下内容取代其 Toy 仅支持访客及禁止身份 API 的说明。

## 使用与限制

用户点击授权后才调用 getIdentityToken。客户端只发送 token，不读取公开资料。使用 jose 6.3.1 通过 https://api.bilibili.com/x/toy/open/identity/jwks 验证 ES256、签发方、作品受众、有效期及主体。凭据拒绝重放，若 SDK 重复发回已用凭据，需获取新凭据再试。JWT 不写入存储。作品 ID 与主体经哈希映射到内部 UID，不按昵称或网页账号合并。系统生成昵称，只允许游戏内授权头像和搭配。

登录后，数据库保存会话摘要，客户端在内存中持有随机凭据。POST /api/toy/login、session、logout、appearance、avatar 仅用于身份及角色，除登录外均需 Bearer。重复登录替换旧会话，恢复前台时尝试核验。离线退出仅清除页面状态，服务端会话在下次登录或到期后失效。网页注册登录不变。访客和平台角色分离。正式联机、战绩、经济写入、通用云存档与社交均未开放。平台角色的练习和临时设置不保证保留。

## 配置

| 路径与生效端 | 配置名或搜索词 | 默认值、单位与用途 |
| --- | --- | --- |
| server/services/toyIdentity.js 服务端 | TOY_ID | 未设置即关闭。作品 ID 为 1～128 位英文字母、数字、下划线或连字符，决定 aud 与身份范围 |
| server/services/toyIdentity.js 服务端 | TOY_ORIGIN | 未设置即关闭。单个精确 HTTPS 来源，可带端口，无路径、尾斜杠或通配符。以真机请求为准 |
| server/services/auth.js、db.js 和 toyIdentity.js 服务端 | DB_PROVIDER、MONGODB_URI、MONGODB_DB | 沿用 memory、空、metal_assault。Toy 必须为 mongodb 且配置连接串。连接串仅在服务端提供 |
| server/services/toyIdentity.js 服务端 | issuer、timeoutDuration、cooldownDuration、cacheMaxAge | 固定 B站 JWKS，请求超时 5000、冷却 30000、缓存 600000 毫秒 |
| server/services/toyIdentity.js 服务端 | verifyIdentity、expiresAt、toyUntil | JWT 最多 8192 字符，剩余有效期上限 900 秒，iat 最多超前 30 秒。会话 3600000 毫秒，到期重登，不自动续期 |
| js/config/networkConfig.js 前端 | apiBase | 沿用 https://api.metalassault.online，实际接入前要核准域名，禁止查询参数覆盖 |
| tools/toyGuest.js、toyRuntime.js Toy 前端 | support、getIdentityToken、307044、request、activate | SDK 加载、探测、授权、限流等待、HTTP 超时依次为 8000、4000、30000、30000、10000 毫秒。按服务端到期时刻重载，最长 3600000 毫秒 |

仅前两行为新增环境变量，固定阈值是本版实现选择。需允许 MongoDB 创建 accounts 的 toyKey 唯一部分索引、toySession 稀疏唯一索引及 toyIdentityUses.expires 的 TTL 索引。沿用 profiles.uid 唯一索引。数据库异常时不回退内存账号。上线前确认外部服务授权、真实 Origin、HTTPS 域名、SDK 脚本策略、时钟及出站 JWKS，代理须过滤敏感头与请求体。禁止把令牌写入日志或文档。

## 复验

在独立测试环境将临时 MongoDB 绑定 127.0.0.1 的 27179 端口。执行 node server/toy-test.mjs，仅创建及清理随机 toy_test_ 测试库。若本机已安装 Playwright 和 Chromium，解压 Toy 包后运行 node server/toy-test.mjs --browser 目录，可用 CHROMIUM_PATH 指向测试浏览器。脚本使用现场生成的密钥、模拟 SDK 和本地 HTTP 转发。生产入口不接受自定义验签地址。真实 SDK 回包、JWKS 轮换、跨设备和平台网络必须单独验收。
