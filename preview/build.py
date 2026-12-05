"""Package the isolated iPhone timing lab. Only the preview branch is deployable."""
import os
import re
import shutil
from pathlib import Path

if (os.environ.get('VERCEL_ENV'), os.environ.get('VERCEL_GIT_COMMIT_REF')) != ('preview', 'preview/b1-timing'):
    raise SystemExit('Requires preview/b1-timing in a Vercel Preview build')
root = Path(__file__).resolve().parent.parent
out = root / '.preview/timing'
out.mkdir(parents=True, exist_ok=True)
html = (root / 'preview/index.html').read_text()
for name in set(re.findall(r'<script src="([\w.-]+\.js)"', html)) | {'style.css','apple-touch-icon.png','push-b1.1.js'}:
    shutil.copyfile(root / name, out / name)
for name in ('index.html','manifest.json'):
    shutil.copyfile(root / 'preview' / name, out / name)
for name in ('trace','device'):
    shutil.copyfile(root / 'tests' / f'upgrade-{name}.js', out / f'{name}.js')
