"""Build an isolated, static preview from tracked application assets."""
import shutil
import json
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / ".preview"
if os.environ.get("VERCEL") and os.environ.get("VERCEL_ENV") != "preview":
    raise SystemExit("Only Vercel Preview deployments are supported")
OUT.mkdir(exist_ok=True)
policy = ("default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
          "img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self'; "
          "frame-src 'self'; worker-src 'self'; manifest-src 'self'; connect-src 'none'; "
          "object-src 'none'; form-action 'none'; base-uri 'none'")
files = set(re.findall(r'<script src="([a-z]+\.js)"', (ROOT / 'index.html').read_text()))
files.update({'index.html', 'infinity.html', 'style.css', 'manifest.json', 'apple-touch-icon.png'})
host = os.environ.get("VERCEL_URL") if os.environ.get("VERCEL") else None
if os.environ.get("VERCEL") and not host:
    raise SystemExit("Preview deployment hostname is required")
origins = ["https://" + host] if host else ["http://127.0.0.1:4173", "http://localhost:4173"]
guard = ("if(!" + json.dumps(origins) + ".includes(location.origin)){"
         "const meta=document.createElement('meta');meta.httpEquiv='Content-Security-Policy';"
         "meta.content=\"default-src 'none'; script-src 'none'; style-src 'none'\";"
         "document.head.append(meta);document.title='请从独立预览地址打开';}")
for name in files:
    p = ROOT / name
    if "/" in name or p.suffix not in {".html", ".js", ".css", ".json", ".png"}:
        continue
    if name == "sw.js":
        continue
    if p.suffix == ".png":
        (OUT / name).write_bytes(p.read_bytes())
        continue
    s = p.read_text().replace("home365", "preview-home365").replace("365-", "preview365-")
    if p.suffix == ".html":
        pos = s.lower().index("<head>") + 6
        s = s[:pos] + f'<meta http-equiv="Content-Security-Policy" content="{policy}"><script>{guard}</script><script src="mock.js"></script>' + s[pos:]
    if name == "index.html":
        s = s.replace('</head>', '<link rel="stylesheet" href="lab/proof.css"></head>')
        s = s.replace('</body>', '<script src="lab/proof.js"></script><script src="lab/lettering.js"></script></body>')
    if name == "push.js":
        s = s.replace("async function enable(){", "async function enable(){S.pushOn=true;status();return toast('模拟推送已开启');")
    if name == "manifest.json":
        manifest = json.loads(s)
        manifest.update(name="365 合成预览", short_name="365 预览", id="./synthetic-preview")
        s = json.dumps(manifest, ensure_ascii=False)
    (OUT / name).write_text(s)
(OUT / "mock.js").write_bytes((ROOT / "preview/mock.js").read_bytes())
(OUT / "sw.js").write_text("// Preview worker has no fetch or push handlers.\n")

# The laboratory is a separate static document with the same deployment origin guard.
shutil.copytree(ROOT / "lab", OUT / "lab", dirs_exist_ok=True)
lab = OUT / "lab/index.html"
lab.write_text(lab.read_text().replace("<head>", f'<head><meta http-equiv="Content-Security-Policy" content="{policy}"><script>{guard}</script>', 1))

# A branch alias may hand off to the immutable deployment. No application or storage runs here.
if host:
    from html import escape
    links = {'home': '', 'light': '?wall=light', 'dark': '?wall=dark',
             'wallpaper': '?wall=sample', 'stripes-gl': '?wall=stripes&renderer=gl',
             'stripes-css': '?wall=stripes&renderer=css', 'settings': '?typeLab=1', 'more': '?labPage=more', 'type': '?lettering=1', 'days': '?labPage=days', 'solid': '?wall=solid'}
    (OUT / 'open').mkdir(exist_ok=True)
    for name, query in links.items():
        url = escape(origins[0] + '/' + query, quote=True)
        (OUT / 'open' / (name + '.html')).write_text(
            '<!doctype html><html lang="zh-CN"><meta charset="utf-8">'
            '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; base-uri \'none\'">'
            '<meta name="referrer" content="no-referrer">'
            f'<meta http-equiv="refresh" content="0;url={url}">'
            f'<title>打开独立预览</title><a href="{url}">打开独立预览</a></html>')

# Publish a reproducible synthetic trace of the SQLite adapter, with no remote endpoints.
import sys
sys.path.insert(0, str(ROOT / 'simulation'))
from jobs import demonstration
from html import escape
(OUT / 'jobs.html').write_text('<!doctype html><html lang="zh-CN"><meta charset="utf-8">'
    '<meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src &apos;none&apos;">'
    '<title>后台模拟验收</title><h1>后台任务 · 合成样例</h1><p>本次构建运行 SQLite 后的结果。通知由内存适配器接收。</p><pre style="white-space:pre-wrap">'
    +escape(json.dumps(demonstration(),ensure_ascii=False,indent=2))+'</pre></html>')

(OUT / 'heartbeat.js').write_bytes((ROOT / 'simulation/preferences.js').read_bytes())
preview_index = OUT / 'index.html'
preview_index.write_text(preview_index.read_text().replace('</body>', '<script src="heartbeat.js"></script></body>'))
