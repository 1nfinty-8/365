"""Repeat independent Chromium workloads serially and summarize each scenario."""
import argparse
import json
import os
from pathlib import Path
from statistics import median
import subprocess

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("baseline", type=Path, help="Path to the baseline .preview directory")
parser.add_argument("output", type=Path, help="Directory for raw data and summaries")
parser.add_argument("--rounds", type=int, default=3)
parser.add_argument("--scenarios", nargs="+", choices=["chat-motion", "navigation-transition", "overlays", "press-feedback", "core-final-stability"],
                    default=["chat-motion", "navigation-transition", "overlays", "press-feedback", "core-final-stability"])
args = parser.parse_args()
if args.rounds < 1 or not (args.baseline / "index.html").is_file():
    parser.error("A built baseline and at least one round are required")
args.output.mkdir(parents=True, exist_ok=True)
metrics = ("p50", "p95", "p99", "longTasks", "longTaskMs", "longestLongTask", "layouts", "layoutMs",
           "taskMs", "draws", "uploads", "clears", "snapshots", "copyMs", "copyPixels", "backingPixels", "submitMs", "drawMs", "readyMs", "splashMs")

def collect(values, prefix=""):
    if "p99" in values:
        yield prefix, values
    else:
        for key, nested in values.items():
            if isinstance(nested, dict):
                yield from collect(nested, "/".join(filter(None, (prefix, key))))

samples = {}
for round_number in range(1, args.rounds + 1):
    for scenario in args.scenarios:
        raw = args.output / f"{scenario}-{round_number}.json"
        print(f"{round_number}/{args.rounds} {scenario}", flush=True)
        with raw.with_suffix(".log").open("w") as log:
            env = {**os.environ, "BASELINE_PREVIEW": str(args.baseline.resolve()), "PERF_OUTPUT": str(raw.resolve()), "ROUNDS": "1"}
            subprocess.run(["node", f"tests/{scenario}.cjs"], env=env, stdout=log, stderr=subprocess.STDOUT, check=True)
        report = json.loads(raw.read_text())
        for case, values in collect(report["data"]):
            case = "/".join((scenario, case))
            for key in metrics:
                if key in values:
                    samples.setdefault(case, {}).setdefault(key, []).append(values[key])
    summary = {case: {key: {"median": median(values), "min": min(values), "max": max(values)}
                      for key, values in series.items()} for case, series in samples.items()}
    (args.output / "summary.json").write_text(json.dumps(summary, indent=2) + "\n")
