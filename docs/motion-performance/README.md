# 365 动效与性能实施记录

参考和分支起点为 `744fdc1f7c28af70bb3b4136cf514db8d692412b`。开发分支为 `perf/motion-batches`，审查目标为 `fix/iphone-acceptance`。测试使用 Chromium、独立回环源和合成数据。

## 提交索引

|批次|提交（含针对该批的补丁）|涉及文件及验收范围|
|---|---|---|
|1 交互可达性|e9ee0b8、e5977b8、eb18a27|style.css、tweaks.js、motion.js、app.js、recap.js、tests/perf-ui.cjs、pwa/static.js。长菜单单独滚动，取消区跟随可视视口；返回先消费顶层覆盖层；折叠仅刷新选中分组。|
|2 PWA 更新|d4c7a2b、531a4f0、0b05c30|pwa/build.py、pwa/worker.js、pwa/static.js、sw.js、app.js、tests/cache.cjs、tests/pwa-release.cjs。内容校验、完整安装、旧标签共存和离线启动。|
|3 长列表|56deeaf、4a1a1f1|app.js、moments.js、chat.js、history.js、tests/perf-ui.cjs。首批 30 条动态，点击续载，按 ID 保留节点及可见锚点；聊天保持最近 300 行的展示窗口；历史搜索合并 120 ms 内的输入。|
|4 光学内部|39d0903|lab/home-optics.js、lab/optics-engine.js。每个玻璃表面每帧复用同一个屏幕矩形；活动页、透镜及弹层分别触发失效。开发预览可用 `?motionDebug` 查看 `window.opticsWakeCounts`，计数覆盖上述 DOM 观察器。|
|5 生命周期|2d3e8dd|infinity.js、fog.js、disc.js、style.css、tests/perf-ui.cjs。Infinity 首次进入才载入，返回保留同一 iframe 文档；唱片暂停及离屏取消连续波形绘制；水纹和雾景在隐藏时停车，返回时续画。|
|6 Motion System|7f85071|motion.js、shell.js、disc.js、index.html、style.css、sw.js、tweaks.js、lab/home-optics.js。共享视觉帧调度、减少动态查询、手势归属、覆盖层优先级与动效时间。|
|7 媒体与备份|89b6304；测试 43d64c4|app.js、lab/home-optics.js、tests/perf-ui.cjs、两张 PNG。图片采用浏览器延迟加载和异步解码；同一媒体合并在途读取；同图、同遮罩和裁切复用采样分析。恢复成功后失效相应内存副本。|
|8 性能模式|a6b871d|motion.js、index.html、app.js、disc.js、style.css、tests/perf-ui.cjs。外观设置持久化三种模式，唱片架封面离屏暂停旋转。|

## 视觉和数据边界

- 完整效果为默认；智能模式沿用当前光学基线和可见性调度，自动光学降级阈值留待 iPhone 采样。用户显式选择节能时暂停部分连续装饰。三种偏好均允许 WebGL，实际工作模式仍由引擎能力、上下文状态和显式渲染器设置决定。
- 已登记默认按压膨胀 1.09、拖动拉伸 0.19、弹性 0.45、阻尼 0.55、吸附 240 ms。用户预设继续通过 material.js 和 CSS 变量生效。光学唤醒窗口为按压 180 ms、释放 200 ms、页面 280 ms、覆盖层 240 ms。淡入 200 ms、Sheet 滑动 250 ms，沿用 ease。
- Motion 调度仅用于绘制。计时器、在途请求、业务写入与消息处理仍按原有机制执行。iOS 可以挂起 Web 进程；需要跨锁屏可靠执行的请求需后续服务器持久化任务。
- 图片缓存上限为 96 项及按 UTF-16 字符串长度估算的 16 MiB。超出上限只淘汰 RAM 引用。该限制不覆盖浏览器解码表面、GPU 纹理或调用者持有的引用。历史查询保留原始全量数据；流式显示沿用现有逐段追加流程。
- 大型备份的 JSON 解析是 Worker 候选；在合成媒体上先比较读文件、结构化克隆、验证及写入时间后再决定是否迁移。当前版本保留原有校验、IndexedDB 事务和恢复日志；没有引入第二套还原器。

## 模块依赖与加载次序

|入口或模块组|依赖和初始化约束|
|---|---|
|首页 HTML → motion → app → shell|motion 提供策略；app 建立 DB、IMG、DATA 和 HOOKS；shell 依赖导航按钮和 go。|
|聊天、朋友圈、相册、历史检索|chat 和 moments 依赖 app 的行更新器、媒体及持久化接口。history 与 chatcard 依赖实际聊天 DOM。|
|About him、Our Days、MORE 及其他功能脚本|多个模块在脚本求值时插入页面、注册路由、计数、提醒或人格钩子。不能按页面名字机械延迟全部脚本。|
|Infinity、fog、独立 iframe|父文档保留已有入口和 hooks 注册；用户第一次进入 cards 时设置 src，返回保留 iframe 状态。|
|material → optics-engine → home-optics|材质组先于几何适配器初始化。共享壁纸与同一套 shader；没有为普通消息创建上下文。|
|独立 Glass Lab|独立文档和样张，在打开实验室时加载。|

## PWA 验证与交付

原始静态入口的 sw.js 导入内容指纹清单和统一 worker。安装逐项检查 SHA-256；失败丢弃候选缓存，保留活动缓存。激活遵循浏览器等待机制，只回收同一 scope 的旧 release 缓存。角标、业务库、本地设置和推送订阅独立。更新所有静态资源后运行 `python3 pwa/build.py --lock` 和 `python3 pwa/build.py --check-lock`。新增静态文件应先进入 Git 清单。

需要不可变部署包时，在干净提交上运行 `python3 pwa/build.py /tmp/365-release`。根 HTML 的 build-sha 和 releases 目录使用同一 Git SHA。托管端需保留仍有客户端使用的旧 releases 目录，并为根 HTML 和 sw.js 配置重新验证。原始静态目录若分多次上传，尚未受 worker 控制的首次访问仍受托管的一致性影响；推广前使用原子发布或不可变部署包。全量校验会增加首次安装的网络量和等待时间。

`node tests/pwa-release.cjs` 使用专用随机回环端口、两个合成版本和真实浏览器 SW。覆盖错误响应体、候选安装失败、旧标签等待、新版本接管、离线刷新及模拟角标和设置保留。普通 Preview 的 worker 保持为空。打开独立预览可在 Moi 核对完整提交号。

## iPhone 17 Pro 验收

1. 分别在 Safari 和主屏幕模式打开独立预览，核对 Moi 的 Preview SHA。使用合成数据。
2. 在条纹、复杂壁纸和浅深背景下，看底座轮廓、透镜高光、膨胀和跟手性；跨三个图标拖动、松手、取消。仅在吸附后发生一次路由提交。
3. 打开长菜单，竖屏及横屏滚到底，最后一个选项及取消都可点；预览图片后左缘返回只收图片。
4. 在长聊天中分别停在历史位置和末尾，展开系统键盘、输入、收起、切换标签。检查草稿、阅读锚点、底部留白和页头。
5. 滚动朋友圈，续载第二批，点赞、评论、删合成记录；从图片返回后确认原位置。进入 Infinity 再返回，确认状态延续。
6. 播放合成音频，暂停、拖动进度、切后台、返回。对比完整及节能模式。记录 Safari Web Inspector 的帧间隔、内存及机身温度；功耗和阈值等待真机数据。
7. 在专用合成 PWA 双版本测试源另验断网、关闭旧窗口后的更新、离线启动及恢复联网。普通 Preview 用于视觉测试。

## 回滚

本轮只在开发分支。整轮对照可直接打开审计提交对应的独立预览。单批回滚在新的修复分支使用 git revert，先撤销表中对应的后续补丁，再撤销该批主提交；如涉及共享的 Motion 或行更新器，保留其他调用方所需接口并重跑回归。重新生成静态清单并提交。已安装的 PWA 通过一个新的完整构建发布回滚内容，继续遵循 worker 等待机制，保留业务数据。

## 同条件测量与自动化证据

Chromium 156.0.8078.79，402 × 874 CSS px，DPR 2，独立新上下文，SwiftShader WebGL，合成预览。两版运行同一测试序列。使用 `MOTION_ORIGIN=http://127.0.0.1:4173 node tests/measure-motion.cjs` 复测。计时为单次观测，受调度和磁盘缓存影响。

|测量|审计版|本分支|
|---|---:|---:|
|朋友圈 100 / 1,000 / 10,000 条时的首批后代节点|1,300 / 13,000 / 130,000|391 / 391 / 391|
|同组刷新全部 hooks 并读取布局，ms|31 / 256 / 1,966|13 / 9 / 32|
|同组聊天渲染行数|100 / 300 / 300|100 / 300 / 300|
|3 秒静止 WebGL 绘制次数|0|0|
|20 步拖动及吸附，矩形读取次数|930|585|
|同一拖动，WebGL 绘制 / 清屏次数|388 / 74|418 / 80|

拖动的绘制次数受帧调度影响，本次计数上升；矩形读取减少。未测得 iPhone GPU 功耗、掉帧率或峰值内存。附加复现中，只改变隐藏聊天页的类，随后五个动画帧内审计版有 10 次绘制，修改后为 0。新版本另一次 10 秒自然静置录得 0 次绘制。其他设备的偶发唤醒可用预览诊断进一步定位。

14 项脚本回归通过：acceptance、cache、context、curve、glass-lab、iphone-glass、material、memory、more、optics、perf-ui、pwa-release、shell、storage。另有基准测量脚本。合成键盘测试覆盖顶部稳定、列表阅读位置、贴合键盘与恢复；脚本中的 iphone 字样表示测试场景。真实系统键盘、后台挂起、能耗及系统 PWA 更新等待设备验收。

运行截图取自隔离 Chromium。[首页](home.png) · [长菜单滚动到底](sheet.png)
