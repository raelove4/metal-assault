# REL-01E 移动端输入与战斗操作

左杆移动与攀梯，右杆 360° 瞄准。可单独按住开火键拖瞄，也可选右杆外推开火。步战跳跃独立，按住蹲、长按切卧。保留换枪、换弹、快速近战与持刀、开镜、翻滚、拾取、战术道具、靶场补给和试装。投掷物按配装选择，显示已携带种类，按住拖瞄后松开投出，布设类直接使用。人载联合沿用已有蹲姿和反载具补给，未增加卧倒或局内任意切雷。

按驾驶位、炮位和乘客能力显示登乘、下车、换座、制动、飞行、主副武器、火控、烟幕或热诱。纯载具继续遵守原座位规则。联机战斗按住通讯拖到预设短语后松开发送，热点与加时沿用既有文案和消息编号。

设置 → 触屏可调整大小、不透明度、辅助瞄准和外推开火。战斗中点布局可拖动按键，完成后退出，联机仍在进行。可移动范围限触控操作层，原画布血条、小地图和计分板位置不变。偏好沿用渠道存储，网页使用本机，Toy 游客隔离，Toy 账号模式使用会话内存，未加入权威存档。

辅助只在普通步战主动拖瞄时生效，过滤队友、无敌、离线、屏外、实体遮挡、烟雾和致盲，不参与近战或手雷预瞄，不自动开火。沿用同一匹配池。默认关闭和修正强度为首轮试用值，跨端公平性待真人测试。

## 接口与边界

js/ui/touchPad.js 的 mountTouch(host, adapter) 管理触点、捕获、取消、横屏与布局。每帧 update(context) 更新合法按键，传 null 隐藏并释放。输入采样后调用 sampled()，卸载用 dispose()。adapter.key、aim、pause、clear 分别交给 js/main.js 和 js/vehicles/client.js。js/core/world.js 读取 touchAngle 与 Climb，键鼠维持原路径。失焦、取消捕获、隐藏、旋转和切场时清理输入。通讯使用 js/ui/chat.js 已有房间，协议 24 不变。

美术可调整 css/touch.css 与按钮内容，保留 data-pad 标识、触点捕获、按键热区和适配器。不要从 UI 改写角色、结算、房间或武器规则。

## 参数

以下均为客户端参数。脚本 js/core/touch.js，搜索 defaults、restoreTouch、touchRules、assistAngle 或 findFlame_touch_v1。没有新增服务端参数。

| 名称 | 默认值、范围及单位 | 作用 |
| --- | --- | --- |
| mode | auto，可选 on、off | 按触点或粗指针自动显示、强制显示或关闭 |
| dragFire | false，布尔 | 右杆外推开火，独立开火键始终可拖瞄 |
| assist | false，布尔 | 常规步战触控微调，由玩家开启 |
| scale / opacity | 100%（80～125%）/ 78%（30～100%） | 触控按键整体大小与不透明度 |
| positions | 空对象，横纵各 0～100% | 按布局组和动作保存安全区内中心坐标，js/ui/touchPad.js 搜索 place、layout、savePosition 查看默认位置和保存入口 |
| touchRules.dead / move / fire | 0.17 / 0.34 / 0.62，均为 0～1 | 瞄准死区、移动单轴阈值、外推开火半径比例 |
| touchRules.proneMs | 420 毫秒，正数 | 步战长按切换卧倒 |
| touchRules.cone / correction / range | 6° / 1.5° / 420 世界单位，均为正数 | 辅助半角、单次相对原方向的修正上限、目标距离上限。assistAngle 内 delta 乘 0.35 为偏差修正比例（0～1） |

布局基础尺寸在 css/touch.css 的 --unit，默认按 6vw 与 11.7dvh 较小值限制在 33～69 CSS 像素。js/vehicles/client.js 搜索 const reach，普通瞄点距离 360 世界单位，固定炮与制导武器随摇杆幅度在 0～1400、0～900 世界单位内映射，不变更实际武器射程。

## 验收

运行 node --test tests/touch.mjs、node tools/verify.mjs。配置 Playwright 的 Chromium 或 CHROMIUM_PATH。将两份前端包分别解压到同一父目录的 toy 和 web 子目录。运行 node tools/touch-actions.cjs，再运行 node tools/touch-test.cjs 和 node tools/browser-test.cjs，后两条均追加父目录路径。模拟环境拦截网络。触屏套件使用 Chromium 的 2D 回退。

真机需复测 iOS 与 Android 的 Toy 容器、异形屏、浏览器工具栏伸缩、系统手势、锁屏恢复和多指冲突。两端联机验收要覆盖投掷取消、座位变化、制导、通讯、重连后无残留开火与完整结算。记录辅助开关前后命中率与对局分布，确认公平性后再定数值。
