# Material Lab · Phase 02A 实施方案

Phase 01 将 MORE 与 Setting 的快捷入口指向同一面板。现有玻璃、动效数值及保存方式沿用当前实现。光学诊断独立取证。

## 现有字体审计

|使用位置|当前加载与回退|授权与限制|
|---|---|---|
|首页数字 `#dayNum`|`--num: ui-serif, 'New York', Georgia, serif`，斜体、300、字距 −3 px。使用系统字栈，无专用下载文件。Chromium 的 Linux 字形检测报告 Noto Serif CJK SC，不能推定 iPhone 同样使用这套字形。|系统字体由设备提供，前端没有分发其文件。锁定首页数字现有规则及布局尺寸。|
|About him. 和人物档案标题|`TitleDidot` 先查系统 Didot，再取 `gfsdidot.ttf`。随后 `TitleSong` 先查 Songti SC，再取 `title-song.woff`。Chromium 实际识别英文标题为 GFS Didot，人物卡中文为 Noto Serif CJK SC。|GFS Didot 的 OFL 随仓库分发。宋体 WOFF 属于 Noto Serif CJK SC 子集，随附 Noto 授权。子集缺字时继续按 CSS 字栈回退。此轮不定稿。|
|Glass Lab 与预览样张|本地 Bodoni Moda 与 Noto Serif CJK SC 的三个 WOFF 文件，另有 GFS Didot、Cormorant Garamond、Libre Caslon Display、Playfair Display、Prata、Allura、Mrs Saint Delafield、Parisienne、Pinyon Script 的 TTF。实验样张可按需加载。|每套本地拉丁字体的 OFL 和 Noto 授权都在 `lab/fonts/`。文件家族已用 fontconfig 核对。接入 Studio 前需核验新子集覆盖范围、保留字体名称及所分发的授权文本。|
|应用 CDN|主页面使用 jsDelivr 的 Noto Serif SC 400/500。旅程、记忆、声音及秘密空间还有 Google Fonts、镜像或 Fontsource。合成预览的 CSP 阻止第三方字体，所以预览实际结果使用本地文件或系统回退。|CDN 参考只用于记录现状。若未来把远程字体纳入本地 Studio，先锁版本并核对字体授权和分发文件。|

## 分批实现

1. **保留现有光学渲染入口。** 以当前 Material Lab 面板为统一容器，沿用现有 `GlassMaterial` 适配边界、光学画布和 CSS 降级。读取当前 `#bg` 与应用已选壁纸。无须上传副本；壁纸作用域使用本地稳定标识，序列化时只保存覆盖参数与标识。
2. **分离实验与正式设置。** 增加版本化预设格式，从运行中的既有预设初始化稳定默认值。每次打开复制成实验草稿，滑块实时预览，取消恢复打开前的已应用值。按全局、当前深浅模式、当前壁纸、组件覆盖逐层合并明确定义的字段。默认值未设置的字段继承上一层，显式零参与覆盖。对未知或失效壁纸回退到当前模式预设。
3. **独立参数与操作。** 先验证零填充和零模糊时折射仍有效，再实现独立的折射、高光、染色、饱和度、光泽、阴影和文字／导航对比度。实验预设可命名收藏；应用写入正式选择，撤销恢复上一份应用快照，恢复默认只重置当前作用域的覆盖。旧预设仍可读取，维持升级前观感。CSS 降级时显示其支持范围。
4. **Typography Studio。** 复用现有本地字库和 Font Loading API，展示加载状态与缺字回退。按预览区域试排字体、字重、字距、等宽／比例数字、英文大小写和行距。提供 About him. 标题、数字、英文副标题并排样张。正式应用须由用户明确选择，预览只作用于样张或指定页面，首页数字不进入可应用范围。
5. **验收顺序。** 先用相同壁纸比对深浅、WebGL/CSS、取消、应用、撤销、恢复默认和重载。再用 iPhone Safari 和主屏幕 PWA 核对实际字形、零填充折射与导航可读性。继续使用独立 Vercel Preview 及合成数据。
