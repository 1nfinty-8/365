"""Generate an isolated lifecycle probe around the accepted application code."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / ".preview"


def instrument(source, replacements):
    for original, replacement in replacements.items():
        if source.count(original) != 1:
            raise ValueError(f"Swipe return probe could not locate {original}")
        source = source.replace(original, replacement, 1)
    return source


doc = (OUT / "home-hit.html").read_text()
(OUT / "swipe-return.html").write_text(instrument(doc, {
    '<script src="navigation.js">': '<script src="swipe-return.js"></script><script src="navigation-return.js">',
    '<script src="app-hit.js">': '<script src="app-return.js">',
    '<script src="lab/optics-engine.js">': '<script src="lab/optics-engine-return.js">',
}))
(OUT / "swipe-return.js").write_bytes((ROOT / "preview/swipe-return.js").read_bytes())

app = (OUT / "app-hit.js").read_text()
(OUT / "app-return.js").write_text(instrument(app, {
    "window.homeHitIDB.note('route-commit',{page:name});":
        "window.homeHitIDB.note('route-commit',{page:name});window.swipeReturnTrace?.mark('route-commit',{page:name,direction});",
    "  const node=name==='chat'?$('#msgs'):document.getElementById('page-'+name);":
        "  window.swipeReturnTrace?.mark('page-hooks-done',{page:name});\n  const node=name==='chat'?$('#msgs'):document.getElementById('page-'+name);",
}))

nav = (OUT / "navigation.js").read_text()
(OUT / "navigation-return.js").write_text(instrument(nav, {
    "    const animation=s.animation;":
        "    const animation=s.animation;\n    window.swipeReturnTrace?.advance(now,animation?'settle':'tracking',s.pending!==null,Boolean(animation)&&animation.to===0);",
    "    releasePage(s.front);releasePage(s.rear);":
        "    releasePage(s.front);releasePage(s.rear);\n    window.swipeReturnTrace?.mark('scene-cleared',{front:s.front.id,rear:s.rear.id});",
    "      edge.locked=true;":
        "      edge.locked=true;\n      window.swipeReturnTrace?.mark('gesture-owned',{dx,dy});",
    "      if(p!==(edge.scene.pending??edge.scene.progress)){edge.scene.pending=p;signal()}":
        "      if(p!==(edge.scene.pending??edge.scene.progress)){edge.scene.pending=p;window.swipeReturnTrace?.move(e.timeStamp,dx);signal()}",
    "      cancelEdge();return;\n    }\n    stopEdge();\n    if(e.cancelable)e.preventDefault();":
        "      window.swipeReturnTrace?.mark('gesture-cancel',{locked:current.locked,distance});\n      cancelEdge();return;\n    }\n    window.swipeReturnTrace?.mark('gesture-release',{distance});\n    stopEdge();\n    if(e.cancelable)e.preventDefault();",
    "    const alreadyHandled=performance.now()<ownedReturnUntil;":
        "    const alreadyHandled=performance.now()<ownedReturnUntil;\n    window.swipeReturnTrace?.mark('history-bridge',{alreadyHandled});",
    "    if(owned===state&&owned)settle(owned,0);":
        "    if(owned===state&&owned){window.swipeReturnTrace?.mark('rebound');settle(owned,0);}",
}))

(OUT / "lab").mkdir(exist_ok=True)
engine = (ROOT / "lab/optics-engine.js").read_text()
(OUT / "lab/optics-engine-return.js").write_text(instrument(engine, {
    "    beforeFrame?.(now);": """    const trace=target.id==='surfaceCanvas'?window.swipeReturnTrace:null;
    trace?.frameStart(now);
    try{
    beforeFrame?.(now);""",
    "      const entries=surfaces();": """      const measured=trace?performance.now():0;
      const entries=surfaces();
      trace?.surfaces(entries,performance.now()-measured);""",
    "  }\n  function request(){": "    }finally{trace?.frameEnd(Boolean(projectionCache))}\n  }\n  function request(){",
}))
