# iPhone 页面进入诊断

用户最新真机反馈是 About him 进入正常，Our Days 与 MORE 进入卡顿，侧滑返回流畅。本分支仅扩充专用预览的正向进入采样。已认可的侧滑、回弹、返回及正式 WebGL 路径保留。

同一 Safari 标签进入预览后，从首页依次轻触三个入口，用返回按钮复位即可。分别记录首次和再次进入，卡顿后点击右下角「复制进入报告」。无需重验侧滑。报告含 click、提交、逐个 HOOKS.page 同步耗时及来源、页面 DOM 变动计数、光学几何采集、提交、下一次呈现机会和转场结束。结束检查记录 inert、pointer-events 和返回按钮的实际命中。呈现机会是浏览器回调，不能当作 iPhone 屏幕已经完成呈现的证明。IndexedDB 时间轴一起导出，应用行为在这个分支保持原样。

## 同场景桌面比较

实际 WebGL、402×714 CSS px、DPR 3、条纹壁纸。三页依次首次进入，再各进入一次。

| 页 | Chromium 同步完成 首次／再次 | WebKit 同步完成 首次／再次 | Chromium 呈现机会 首次／再次 | WebKit 呈现机会 首次／再次 |
|---|---:|---:|---:|---:|
| About him | 4.2／1.3 ms | 7／1 ms | 93.7／58.3 ms | 650／93 ms |
| Our Days | 0.9／1.1 ms | 1／1 ms | 56.8／55.0 ms | 658／209 ms |
| MORE | 0.9／0.6 ms | 1／1 ms | 52.0／53.5 ms | 571／192 ms |

数据从 click 起算。首次按固定顺序测量，每项只有一个样本，不能据此判断生产性能改善。两套桌面浏览器都记录到首次进入后释放了层与交互锁。WebKit 第一次的下一帧回调有时晚于转场清理，需联合首个露出帧和每帧时间读取。Chromium 组的点击到提交约 0.2–0.8 ms，MORE 每轮记录 24 次 WebGL 绘制，Our Days 20–21 次。采样没有记录到光学快照。较多绘制和后续帧机会差异还需 iPhone 重现对齐。

Our Days 的入口 DOM 已在首页加载时存在，MORE 的卡片目录在启动和模块注册时生成。进入 MORE 的共享 hub 回调主要更新圆点。两页进入时都观察到一次隐藏消息设置区的 DOM 变动，桌面回调耗时不足以解释用户报告的长卡顿。About him 自身有条件更新今日时间轴，可能在进入后异步保存。以上事实不建立 IndexedDB 关闭与两页进入卡顿的因果关系。

```sh
python3 preview/build.py
node tests/page-entry-diagnostics.cjs
NAV_ENGINE=webkit node tests/page-entry-diagnostics.cjs
```
