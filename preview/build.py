"""Build an isolated, static preview from tracked application assets."""
import shutil
import json
import os
import re
import runpy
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
        revision = os.environ.get('VERCEL_GIT_COMMIT_SHA') or 'local'
        if (host or revision != 'local') and not re.fullmatch(r'[a-fA-F0-9]{40}', revision):
            raise ValueError('Invalid preview revision')
        s = s.replace('</head>', f'<meta name="preview-revision" content="{revision}"></head>')
        s = s.replace('<div class="head"><h2 lang="en">Setting', f'<small class="preview-revision">Preview · {revision}</small><div class="head"><h2 lang="en">Setting')
        s = s.replace('</head>', '<link rel="stylesheet" href="lab/proof.css"></head>')
        s = s.replace('</body>', '<script src="lab/proof.js"></script><script src="lab/lettering.js"></script><script src="viewport-audit.js"></script></body>')
    if name == "push.js":
        s = s.replace("async function enable(){", "async function enable(){S.pushOn=true;status();return toast('模拟推送已开启');")
    if name == "manifest.json":
        manifest = json.loads(s)
        manifest.update(name="365 合成预览", short_name="365 预览", id="./synthetic-preview")
        s = json.dumps(manifest, ensure_ascii=False)
    (OUT / name).write_text(s)
(OUT / "viewport-audit.js").write_bytes((ROOT / "preview/viewport-audit.js").read_bytes())
(OUT / "mock.js").write_bytes((ROOT / "preview/mock.js").read_bytes())
(OUT / "sw.js").write_text("// Preview worker has no fetch or push handlers.\n")
runpy.run_path(str(ROOT / "preview/home-compare-build.py"))
runpy.run_path(str(ROOT / "preview/swipe-return-build.py"))
runpy.run_path(str(ROOT / "preview/page-entry-build.py"))

# The laboratory is a separate static document with the same deployment origin guard.
shutil.copytree(ROOT / "lab", OUT / "lab", dirs_exist_ok=True)
lab = OUT / "lab/index.html"
lab.write_text(lab.read_text().replace("<head>", f'<head><meta http-equiv="Content-Security-Policy" content="{policy}"><script>{guard}</script>', 1))

stage_a = OUT / 'stage-a'
shutil.copytree(ROOT / 'preview/stage-a', stage_a, dirs_exist_ok=True)
audit = stage_a / 'index.html'
revision = os.environ.get('VERCEL_GIT_COMMIT_SHA') or 'local'
audit.write_text(audit.read_text().replace('<head>', f'<head><meta http-equiv="Content-Security-Policy" content="{policy}"><meta name="preview-revision" content="{revision}"><script>{guard}</script>', 1))

b1 = OUT / 'b1'
shutil.copytree(stage_a, b1, dirs_exist_ok=True)
b1_html = b1 / 'index.html'
b1_html.write_text(b1_html.read_text().replace('<html lang="zh-CN">', '<html lang="zh-CN" data-b1>'))

b2 = OUT / 'b2'
shutil.copytree(stage_a, b2, dirs_exist_ok=True)
for name in ('model.js', 'compare.js', 'compare.css'):
    shutil.copyfile(ROOT / 'preview/stage-b2' / name, b2 / name)
samples = json.loads((ROOT / 'preview/stage-b2/samples.json').read_text())
(b2 / 'samples.js').write_text('const B2_SAMPLES=' + json.dumps(samples, ensure_ascii=False) + ';')
page = b2 / 'index.html'
page.write_text(page.read_text().replace('<html lang="zh-CN">', '<html lang="zh-CN" data-b2>')
    .replace('</head>', '<link rel="stylesheet" href="compare.css"></head>')
    .replace('<div id="scene">', '<div class="compare-labels"><span>B1 · 原模型</span><span>B2 · 研究模型</span></div><div id="scene">')
    .replace('<script src="experiment.js">', '<script src="samples.js"></script><script src="model.js"></script><script src="compare.js"></script><script src="experiment.js">'))

b3 = OUT / 'b3'
shutil.copytree(ROOT / 'preview/stage-b3', b3, dirs_exist_ok=True)
page = b3 / 'index.html'
page.write_text(page.read_text().replace('<head>', f'<head><meta http-equiv="Content-Security-Policy" content="{policy}"><meta name="preview-revision" content="{revision}"><script>{guard}</script>', 1))

# A branch alias may hand off to the immutable deployment. No application or storage runs here.
if host:
    from html import escape
    links = {'b3': 'b3/', 'b2': 'b2/', 'b1': 'b1/', 'stage-a': 'stage-a/', 'home': '', 'chat': '?labPage=chat', 'chat-perf': '?labPage=chat&chatPerf=10000&wall=stripes', 'navigation': '', 'home-compare': 'home-compare.html', 'home-hit': 'home-hit.html?wall=stripes&renderer=gl&homeCompare=1', 'swipe-return': 'swipe-return.html?wall=stripes&renderer=gl&homeCompare=1', 'entry-review': 'index.html?wall=stripes&renderer=gl&homeCompare=1', 'page-entry': 'page-entry.html?wall=stripes&renderer=gl&homeCompare=1', 'press': '', 'overlays': '?labPage=me&overlayDemo=1', 'image': '?labPage=chat&imageViewer=1', 'viewport': '?labPage=chat&viewportAudit=1', 'secret': '?labPage=secret', 'him': '?labPage=him', 'version': '?labPage=me', 'light': '?wall=light', 'dark': '?wall=dark',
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
