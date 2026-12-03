"""Create a launcher and optional probe without modifying the normal app document."""
from html import escape
from itertools import product
from pathlib import Path
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / ".preview"
runtime = (ROOT / "preview/home-compare-base.txt").read_text().strip()
doc = (OUT / "index.html").read_text()
probe = f'<meta name="comparison-runtime" content="{escape(runtime)}"><script src="home-compare-probe.js"></script>'
(OUT / "home-compare-probe.html").write_text(doc.replace('<script src="mock.js">', probe + '<script src="mock.js">', 1))
(OUT / "home-compare-probe.js").write_bytes((ROOT / "preview/home-compare-probe.js").read_bytes())

rows = []
for (wall, wall_label), (renderer, renderer_label) in product(
    (("sample", "固定照片"), ("stripes", "高频条纹")), (("gl", "WebGL"), ("css", "CSS fallback"))
):
    query = escape(urlencode({"wall": wall, "renderer": renderer, "homeCompare": 1}))
    rows.append(
        f'<tr><th scope="row">{wall_label} · {renderer_label}</th>'
        f'<td><a href="index.html?{query}">关闭追踪</a></td>'
        f'<td><a href="home-compare-probe.html?{query}">开启追踪</a></td></tr>'
    )
links = "".join(
    f'<a href="https://1nfinity-git-diag-home-compare-{rev}-1nfinty-8s-projects.vercel.app/open/home-compare.html">{rev}</a>'
    for rev in ("301e445", "fe60dc7", "a73c2a7") if rev != runtime
)
(OUT / "home-compare.html").write_text(f"""<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'">
<title>365 真机对照 · {escape(runtime)}</title>
<style>body{{background:#f4f0e9;color:#292524;font:16px/1.6 system-ui;margin:clamp(16px,5vw,40px)}}main{{max-width:480px;margin:auto}}
h1{{font:32px Georgia,serif;margin-top:16vh}}a{{color:#334c73}}table{{width:100%;border-collapse:collapse}}
th,td{{text-align:left;padding:12px 5px;border-bottom:1px solid #ddd2c4}}nav{{display:flex;gap:20px;margin-top:20px}}</style>
<main><h1>365 真机对照</h1><p>应用版本 <code>{escape(runtime)}</code></p>
<p>先用「固定照片 · WebGL · 关闭追踪」测试三个版本。出现差异后，再每次只换一个条件。</p>
<table aria-label="测试条件"><tbody>{"".join(rows)}</tbody></table>
<nav aria-label="其他版本">{links}</nav></main></html>""")
