# 365 Infinity · PWA 收尾与原生 iOS 交接

产品目标是完全原生的 iOS App。用户已认可当前液态玻璃效果，接受 PWA 重复进入子页时仍可能出现的轻微卡顿。PWA 性能专项至此结束。稳定预览使用合成数据；本次未发布生产站点。

## 版本账本

| 引用 | 作用 |
|---|---|
| `pwa-final-v2.0` · `release/pwa-final` | 以 `301e445` 为父基线，选择性整合下列三个独立功能修复，并收录本交接文档。以标签重建。 |
| `pwa-rollback-301e445` | 收尾前通过七项 iPhone 体验验收的完整代码。旧 `stable/2.0-iphone` 仍指向 `48dd1e6`。 |
| `pwa-archive-95b66c4` | 封存末次性能候选及其完整历史、诊断和改进。其祖先包括 `fe60dc7`、`f334af5`、`00344c9`。 |

签收历史覆盖了滑动引用 `e82eadd`、Setting 内联材质 `3222684`、图片查看器 `077a90a`（13 项）、聊天性能 `b49240f`、转场 `8b841f6`、抽屉与确认 `8875f49`、按压 `301e445`（7 项），均已在父基线内。

| 稳定分支提交 | 来源和验收依据 |
|---|---|
| `bdae02e` | 更新 AGENTS 与项目路线，开发线同步此文档提交。 |
| `5e712f8` | 提取 `00de712`、`fd8089c` 的返回手势、浮层优先级和历史仲裁。用户已确认应用侧滑流畅。保留预览中可信点击后的历史桥，以及 Safari 系统极边的归属。 |
| `f3773da` | 保留明确要求留存的主动发送回底 `0ceda59`。万条合成历史验证普通／引用发送、追加失败和被动收信。 |
| `aa76684` | 保留独立数据库修复 `5b3c820`，与候选中的 `e4b8f8f` 业务代码相同。并发重连仅在业务事务尚未开始时恢复，事务中止保留失败语义。两种浏览器的故障注入通过。 |

以上三个修复均逐文件对照来源。聊天回底和数据库失效恢复的证据为功能回归，本次整合包没有新增整包 iPhone 签收。原生端可从上述标签读取已验证的行为和算法；性能候选的探针及待确认的光学末帧处理留在归档。

## 原生实现可直接对照的资产

| 原生工作 | 稳定标签中的来源与约束 |
|---|---|
| Metal 玻璃与壁纸 | [光学引擎、着色器](../lab/optics-engine.js)、[批量绘制](../lab/optics-batch.js)、[应用场景适配器](../lab/home-optics.js)。保留壁纸 cover 裁切、光学采样原点与像素单位换算，沿用预乘 alpha、圆角距离场、折射、边缘高光与色散的映射。共用壁纸纹理；手势几何与采样在同一帧更新。可见性、按需绘制和后台释放规则见[工程规范](motion-performance/engineering.md)。 |
| 参数与预设 | [正式参数与持久化](../material.js) 定义底座、静止／移动透镜、首页胶囊、卡片、工具六组材质，各有十三项参数。键为 `365-glass-material-v1`，当前配置版本为 2；取默认值、覆盖和预设校验应一起参照。[材质说明](../lab/MATERIAL.md) · [冻结参数](stage-b3/optical-freeze.json) · [Frost 与 Twilight 的原始数值](../preview/stage-b2/samples.json)。这些样本的本机壁纸和对应原截图未随仓库提供。 |
| SwiftUI 页面与字体 | [页面与结构](../index.html)、[正式样式](../style.css)、[字体与授权](../lab/fonts)、[字体审计](material-lab/phase-02a.md)。首页数字保留系统衬线／New York、斜体、字重 300、字距 −3 CSS px。英文页标题优先 Didot，中文标题使用宋体回退；以设备实效核对字形和换行。[首页](motion-performance/home.png) · [About him](iphone-acceptance/about-him.png) · [MORE](iphone-acceptance/more.png) · [Setting](iphone-acceptance/moi.png) · [抽屉](motion-performance/sheet.png)。仓库截图用于视觉对照，具体来源按各阶段工程记录解释。 |
| UIKit 手势与反馈 | [Motion 时间与语义触觉](../motion.js)、[底栏](../shell.js)、[按压](../press.js)、[页面推进与返回](../navigation.js)、[抽屉与确认](../overlays.js)。参考推进 280 ms、抽屉 240 ms、按压进入／恢复 92／172 ms。保留手势归属、可中断回弹、浮层优先和减少动态效果。原生触觉分别映射 impact、selection 和 notification feedback generator。 |
| 聊天与媒体 | [聊天](../chat.js)、[图片查看器](../imageviewer.js)、[阅读锚点规范](motion-performance/core-chat.md)。长按基准 480 ms、移动容差 9 CSS px；滑动引用与纵向滚动区分。保留输入法候选、草稿、主动发送回底、阅读历史时的被动收信，以及图片原位置展开收回和原节点消失时淡出。普通消息编辑已取消。 |
| 封存设计 | [Stage A 视觉记录](stage-a/iphone-visual-baseline.md)、[B1](stage-b1/README.md)、[B2](stage-b2/README.md)、[B3](stage-b3/README.md)、[分层材质解析](../preview/stage-b3/material-state.mjs) 和[水庭素材](../preview/stage-b3/atrium.webp)。Material Lab、Residence 的既定方向与正式参数覆盖规则继续沿用冻结记录。正式空间建设暂缓。 |

原生阶段先在合成环境验证一份可往返校验的数据，再完成首页玻璃与一次进入／返回的原生切片。SwiftUI 负责页面与可访问性状态，UIKit 负责需要原生仲裁的手势、输入与触觉，Metal 按同一材料参数验证画面。该顺序是交接建议，本轮未建立 Xcode 工程。

## 数据边界与回滚

[导出、导入及恢复日志](../app.js) 与[记忆写入](../memory.js) 是迁移格式的依据。当前导出 v6，导入兼容 v4–v6。保留消息作者、时间、引用、媒体 ID／内容、各集合以及白名单内的本地设置。应用导出文件可能含有个人内容和连接凭据，开发夹具使用合成替代值。原生迁移应让用户主动选择导出文件，先校验版本和媒体引用，再原子提交；凭据进入原生端时使用 Keychain。单纯升级或回滚应用代码不应覆盖用户记录。

如需回滚，在独立目录检出 `pwa-rollback-301e445`，执行 `python3 pwa/build.py --check-lock`，再用 `python3 pwa/build.py /tmp/365-pwa-rollback` 生成该 SHA 的完整发布包。在原部署环境沿用原子发布和 SW 等待策略，保留旧客户端使用的 releases 目录。此处提供代码回滚点；本次未执行生产回滚、数据清理或设备数据库操作。

## 收尾回归记录

10 项串行检查全部通过。在隔离的合成预览中执行 storage（旧备份、无效输入、原子回滚、中断恢复）、memory（记忆竞争写入）、idb-reconnect（Chromium 与桌面 WebKit 分别故障注入）、pwa-release（双版本真实 SW 的拒绝损坏安装、等待接管及离线保留）、chat-enter、chat-send-follow、chat-waiting、browser-swipe-back，以及普通预览首页的 WebKit WebGL 可信触摸冒烟检查。最后一项使用 402 × 714、DPR 3，依次进入 About him、Our Days、MORE 并返回，核对页面状态和转场清理。静态清单通过校验。全部使用合成数据和模拟接口。

## 已知技术债

真机末次测试中，未刷新时首次进入流畅，正常返回后再次进入仍有短暂卡顿。`95b66c4` 较前一候选缩短了卡顿持续时间；测试时 iPhone 正在充电且明显发热，温度影响未分离。这个反馈来自归档候选。桌面 WebKit 已确认返回后光学画面交接存在差异，尚不能据此解释 iPhone 上全部体感。保留[完整的候选证据](https://github.com/1nfinty-8/365/blob/95b66c43880978c4d38a657cbd98340f04f13324/docs/motion-performance/navigation-count.md)。

历史合成测试分别记录过万条聊天 P99 33.3 ms、页面转场 P99 66.6 ms、长抽屉 P50 116.6／P99 200.1 ms、按压 P99 50.1 ms。负载与统计窗口不同。长期温升和 120 Hz 实际呈现仍未验证。本阶段关闭这些 WebKit 优化项，本次只执行功能和数据安全回归。
