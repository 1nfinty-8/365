"""Build an opt-in immutable PWA release from committed static assets."""
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def release(out, sha, assets, notifications, worker=None):
    if not re.fullmatch('[0-9a-f]{40}', sha):
        raise ValueError('Expected a full commit SHA')
    out.mkdir(parents=True, exist_ok=True)
    folder = 'releases/' + sha + '/'
    files = {folder + name: value for name, value in assets.items()}
    html = assets['index.html'].decode().replace('<head>', '<head><base href="./' + folder + '"><meta name="build-sha" content="' + sha + '">', 1)
    files['index.html'] = html.encode()
    hashes = {}
    for name, content in files.items():
        path = out / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(content)
        hashes[name] = hashlib.sha256(content).hexdigest()
    header = 'const RELEASE=' + json.dumps(sha) + ', FILES=' + json.dumps(hashes) + ';\n'
    (out / 'sw.js').write_text(header + (worker or (ROOT / 'pwa/worker.js').read_text()) + notifications)


if __name__ == '__main__':
    def git(*args):
        return subprocess.check_output(['git', '-C', ROOT, *args])
    sha = git('rev-parse', 'HEAD').decode().strip()
    names = git('ls-tree', '-r', '--name-only', sha).decode().splitlines()
    assets = {}
    for name in names:
        path = Path(name)
        if path.parts[0] in {'preview', 'docs', 'tests', 'pwa'} or name == 'sw.js':
            continue
        if path.suffix not in {'.js', '.html', '.css', '.json', '.png', '.jpg', '.woff', '.woff2', '.ttf', '.otf', '.txt'}:
            continue
        assets[name] = git('show', sha + ':' + name)
    assets['app.js'] = assets['app.js'].replace(b"register('sw.js')", b"register(new URL('../../sw.js',document.baseURI))")
    manifest = json.loads(assets['manifest.json'])
    manifest.update(start_url='../../', scope='../../', id='../../')
    assets['manifest.json'] = json.dumps(manifest).encode()
    notifications = git('show', sha + ':sw.js').decode().split('/* ---------- 推送', 1)[1]
    release(Path(sys.argv[1]), sha, assets, '/* ---------- 推送' + notifications, git('show', sha + ':pwa/worker.js').decode())
    # Keep unversioned notification artwork available to existing subscriptions.
    (Path(sys.argv[1]) / 'apple-touch-icon.png').write_bytes(assets['apple-touch-icon.png'])
