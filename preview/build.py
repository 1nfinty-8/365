"""Build only the B1 synthetic acceptance harness. Never publish the repo root."""
import argparse
import hashlib
import json
import os
import re
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'preview'
OUT = ROOT / '.preview'
parser = argparse.ArgumentParser()
parser.add_argument('--local', action='store_true')
local = parser.parse_args().local
if local and not os.environ.get('VERCEL'):
    origins = ['http://127.0.0.1:4173']
    revision = 'local'
else:
    if os.environ.get('VERCEL_ENV') != 'preview':
        raise SystemExit('Only Vercel Preview is supported')
    if os.environ.get('VERCEL_GIT_COMMIT_REF') != 'preview/b1-device-acceptance':
        raise SystemExit('Unexpected branch')
    revision = os.environ.get('VERCEL_GIT_COMMIT_SHA', '')
    host = os.environ.get('VERCEL_URL', '')
    if not re.fullmatch('[a-f0-9]{40}', revision) or not re.fullmatch(r'[a-z0-9-]+\.vercel\.app', host):
        raise SystemExit('Missing immutable deployment identity')
    origins = ['https://' + host]
    alias = os.environ.get('VERCEL_BRANCH_URL', '')
    if re.fullmatch(r'[a-z0-9-]+-git-preview-b1-device-acceptance-[a-z0-9-]+\.vercel\.app', alias):
        origins.append('https://' + alias)

def pinned(name, digest):
    data = (ROOT / name).read_bytes()
    if hashlib.sha256(data).hexdigest() != digest:
        raise SystemExit(f'{name} differs from 31b5185')
    return data.decode('utf-8')

push = pinned('push.js', 'f5ba5712cc673dcde01cc185065549cf81ec208321d4dbc3c758716e62d326ca')
sw = pinned('sw.js', '7293a5a66768b99d4c3143b1c5be766ffb4e1dc64167cef2f3097726eed7f8e7')
OUT.mkdir(exist_ok=True)
for name in ('index.html','app.js','style.css','manifest.json'):
    shutil.copyfile(SRC / name, OUT / name)
shutil.copyfile(ROOT / 'apple-touch-icon.png', OUT / 'icon.png')
(OUT / 'build.js').write_text('export const origins='+json.dumps(origins)+';\nexport const revision='+json.dumps(revision)+';\n')
# The subject retains its actual code, timers, consent key and DOM handlers.
# Browser capabilities are passed lexically; no global native push API is invoked.
(OUT / 'subject.js').write_text('export function mountSubject({navigator,window,Notification,fetch,confirm,localStorage,DEFAULT,S,DATA,DB,HOOKS,$,$$,toast,chatSystem,isoDate,today,parseDate,fmtDate,uid,saveSettings}) {\n'+push+'\n}\n')
(OUT / 'subject-sw.js').write_text(sw)
for edition in ('a','b'):
    (OUT / f'sw-{edition}.js').write_text(
        f"// B1 acceptance worker {edition.upper()}\n"
        "importScripts('./subject-sw.js');\n"
        "self.addEventListener('install', e=>e.waitUntil(caches.open('365-app').then(c=>"
        "c.addAll(['subject.js','build.js','manifest.json','icon.png']))));\n"
    )
