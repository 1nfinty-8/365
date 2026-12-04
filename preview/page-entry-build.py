"""Add forward navigation timings to the synthetic preview."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / ".preview"

def replace(source, old, new):
    if source.count(old) != 1:
        raise ValueError(f"Page entry marker not found: {old}")
    return source.replace(old, new, 1)

doc = (OUT / "home-hit.html").read_text()
doc = replace(doc, '<script src="app-hit.js">', '<script src="page-entry.js"></script><script src="app-entry.js">')
doc = replace(doc, '<script src="lab/optics-engine.js">', '<script src="lab/optics-engine-return.js">')
(OUT / "page-entry.html").write_text(doc)
(OUT / "page-entry.js").write_bytes((ROOT / "preview/page-entry.js").read_bytes())
app = (OUT / "app-return.js").read_text()
app = replace(app, "const HOOKS={ready:[],page:[],refresh:[],context:[],persona:[]};",
    "const HOOKS={ready:[],page:[],refresh:[],context:[],persona:[]};window.pageEntryProbe.register(HOOKS.page);")
app = replace(app, "try{f(name)}catch(e){window.homeHitIDB.failure('page-hook-error'",
    "try{window.pageEntryProbe.hook(f,name)}catch(e){window.homeHitIDB.failure('page-hook-error'")
(OUT / "app-entry.js").write_text(app)
