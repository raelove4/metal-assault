# REL-01B 双渠道架构与独立发布包构建

源码继续使用 metal-assault-h5 根目录。网页和 Toy 为二选一发布目标，同一时间运营一个平台。共用游戏核心与同一权威服务。此阶段不接入 Toy SDK，未变更协议 24。

## 本地构建

已验证 Linux、Node 24.24、npm 11、Python 3.12。使用锁文件，在工程根目录执行下列命令。Windows 需有 python，其他系统使用 python3。

```sh
npm --prefix tools ci
npm --prefix tools run build
npm --prefix tools test
```

单独构建可用 node tools/build.mjs web、node tools/build.mjs toy 或 node tools/build.mjs server。输出 dist/findFlame-REL-01B-{web,toy,server}.zip。请只取本次命令成功输出的目标，失败时原有文件仍保留。test 重新构建两次，比较每个 ZIP 字节及清单。固定工具版本、原始换行和压缩库以复现同一摘要。每个包根目录 manifest.json 记录目标、BUILD、协议、其他文件的长度与 SHA-256。包外另核对 ZIP 摘要。

- **web**　根入口 index.html，支持子目录，保留现有账号和 HTTPS/WSS 配置。发布物固定正式端点，不允许用参数切服。不要带开发参数，尤其 server 参数会触发原有令牌保护。发布时先同步带哈希资源再切换入口，入口重新验证缓存，保留旧资源至旧页面退出。
- **toy**　当前为权限受限的工程验证包。未接入平台账号和外部服务。访客设置及本机档案使用 findFlame:toy: 前缀，禁止将本机记录当正式成长或奖励。无登录注册、外链头像、自建昵称、自由聊天、编辑器及调试入口。联机匹配、好友、房号等依赖网络的入口暂不可用，保留源逻辑。后续接入须同时核对通道策略、SDK 身份适配、存储和网络注入、通讯权限、UI 与验证断言，不可单改一个开关冒充开权。上传前另行核清授权、独家运营、第三方组件及内容审核。
- **server**　解压后仍有 server/ 与 js/，两者都要保留。仅在 server 目录执行 npm ci --omit=dev，再用 node index.js。包内不含密钥、PM2 配置和数据库。DB_PROVIDER 默认 memory，仅供测试。生产另行配置持久库并校验，不得将测试设置覆盖正式环境。未改变既有自动部署工作流。

## 代码边界

开发入口仍支持地图编辑和调试。js/config/channel.js 对原生模块默认 dev，发布值只由 tools/build.mjs 编译注入。tools/boot.js 提供模块加载失败提示。esbuild 将依赖打入包内，生成内容哈希及 licenses.txt。工具与服务端依赖各自锁定。开发模块由构建插件隔离。原始训练功能保留。新增静态文件统一放 assets/ 并按 tools/release.json 校验，新增字符串拼接路径需补充测试。客户端门控不能取代服务端授权。

## 配置与定向验收

- js/config/channel.js 搜索 CHANNEL、__FF_TARGET__。dev 为默认，web、toy 为构建目标。RELEASE、TOY、ONLINE 为派生值，当前 toy 无外部网络。仅客户端发布时替换。
- tools/release.json 搜索 warnBytes、maxBytes，默认 35000000 和 40000000 字节，ZIP 与展开体积任一触及预警或超过内控上限均处理。entryBytes 默认 1000000，入口严格小于该值。fileLimit 默认 2000 个，含 manifest。Toy 平台上限另按 ZIP 50000000 字节、10000 文件防守。extensions 为两个前端共同允许的后缀子集，详见 JSON。
- tools/server-test.mjs 后接独立服务包解压目录，在已装生产依赖后以随机本机端口、memory 运行，验证健康、调度入房和拒绝旧协议。
- tools/browser-test.cjs 后接包含 web、toy 两个解压子目录的目录。可选环境单独提供 playwright 及 Chromium，CHROMIUM_PATH 可指定可执行文件。测试只从本地目录响应静态资源，拦截所有外部请求。不能代表真实 WebView、公网或真实账号。
- 原有回归在 server 内执行 npm ci 后从项目根目录执行 node --test --test-concurrency=3 tests/*.mjs。
