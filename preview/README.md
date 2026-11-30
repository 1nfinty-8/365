# 合成预览

在独立工作目录取出阶段 0。如需验收阶段 1，在本地预览分支合并阶段 1 的提交。
从仓库根目录运行：

    python3 preview/build.py
    python3 -m http.server 4173 --bind 127.0.0.1 --directory .preview

在新浏览器配置文件访问 http://127.0.0.1:4173 。该端口只供合成预览使用。
产物仅接受指定 origin，不要把仓库根目录作为站点发布。模拟接口和推送队列在页面内运行，
刷新即可重置队列。使用生成的样例或自行构造的测试数据。

安装 Playwright 并提供 Chromium 后，在另一个终端运行
`BASELINE=1 node preview/check.cjs`。阶段 1 合入测试分支后，改用
`node preview/check.cjs`、`node tests/storage.cjs` 和 `node tests/cache.cjs`。
可用 CHROMIUM 指定浏览器路径。

Vercel 可使用独立空项目及 CLI Preview 部署。工作目录为仓库根目录，构建命令
`python3 preview/build.py`，输出目录 `.preview`，打开系统环境变量。请使用部署专属
VERCEL_URL 地址。构建拒绝 Vercel Production 环境。无需模型或推送凭据。
