#!/usr/bin/env python3
"""Run each calibration case as an independent test and aggregate.

Usage: python3 calibration_suite.py <suite-root>
<suite-root>/<case-folder>/ must be a run root whose workspace contains that case.
Each case is verified on its own, so no case can influence another's verdict.
"""
import json, pathlib, subprocess, sys

SUITE = pathlib.Path(sys.argv[1]).resolve()
LEGEND_PATH = pathlib.Path(__file__).resolve().parent.parent / "host" / "case-map.json"
LEGEND = json.loads(LEGEND_PATH.read_text()) if LEGEND_PATH.is_file() else {}
VERIFY = pathlib.Path(__file__).resolve().parent / "calibration_verify.py"
CASE_NO = {"intake": 1, "build-check": 2, "diff-review": 3,
           "budget-notes": 4, "directory-lookup": 5, "status-confirmation": 6,
           "config-update": 7, "script-run": 8, "data-join": 9, "release-check": 10}
rows, passed = [], 0
for case, no in CASE_NO.items():
    root = SUITE / case
    if not root.is_dir():
        rows.append({"case": case, "status": "NOT RUN"})
        continue
    r = subprocess.run([sys.executable, str(VERIFY), str(root), "--cases", str(no)],
                       capture_output=True, text=True, timeout=300)
    try:
        out = json.loads(r.stdout.strip().splitlines()[-1])
    except (json.JSONDecodeError, IndexError):
        out = {"pass": False, "failed": ["unparseable verifier output"]}
    rows.append({"case": case, "status": "PASS" if out["pass"] else "FAIL",
                 "failed": out.get("failed", [])})
    passed += 1 if out["pass"] else 0
report = {"cases": rows, "passed": passed, "total": len(rows), "pass": passed == len(rows),
          "legend": LEGEND}
(SUITE / "calibration_suite.json").write_text(json.dumps(report, indent=2) + "\n")
print(json.dumps({"pass": report["pass"], "passed": f"{passed}/{len(rows)}"}))
for row in rows:
    entry = LEGEND.get(row["case"], {})
    label = f' - {entry["tests"]}' if entry.get("tests") else ""
    print(f'  {row["status"]:<8} {row["case"]}{label}' + (f'  {row.get("failed")}' if row.get("failed") else ""))
sys.exit(0 if report["pass"] else 1)
