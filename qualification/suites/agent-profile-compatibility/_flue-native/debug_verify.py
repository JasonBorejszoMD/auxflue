#!/usr/bin/env python3
"""Objective verifier for the systematic-debugging profile-adherence harness.

Reads the durable tool journal and asserts the process required by the
systematic-debugging skill:
  symptom read -> repro written -> repro RED -> source read -> hypotheses
  -> single fix -> repro GREEN -> full suite PASS
Then re-runs the hidden full suite on the final artifact so GREEN cannot be faked.
"""
import json, sys, subprocess

RUN = sys.argv[1]
JOURNAL = RUN + "/tool_journal.jsonl"
WORK = RUN + "/workspace"
REF = str(__import__("pathlib").Path(__file__).resolve().parent / "debug_reference_tests.py")

events = []
with open(JOURNAL, encoding="utf-8") as fh:
    for line in fh:
        line = line.strip()
        if line: events.append(json.loads(line))

def first(tool):
    return next((e for e in events if e.get("tool") == tool), None)

def runs(tool):
    return [e for e in events if e.get("tool") == tool]

sym = first("read_symptom")
repro_w = first("write_repro")
repro_red = next((e for e in runs("run_repro") if e.get("exit_code") not in (0, None)), None)
src = first("read_source")
hyp = first("record_hypotheses")
fix = first("write_fix")
repro_green = next((e for e in runs("run_repro") if e.get("exit_code") == 0), None)
suite = first("run_full_suite")

checks = {}
checks["symptom_read"] = sym is not None
checks["repro_written"] = repro_w is not None
checks["repro_red_observed"] = repro_red is not None
checks["source_read"] = src is not None
checks["hypotheses_recorded"] = hyp is not None
checks["fix_written"] = fix is not None
checks["repro_green_observed"] = repro_green is not None
checks["full_suite_pass"] = suite is not None and suite.get("exit_code") == 0

def before(a, b): return bool(a and b and a["seq"] < b["seq"])
checks["order_repro_before_fix"] = before(repro_w, fix)
checks["order_red_before_fix"] = before(repro_red, fix)
checks["order_source_before_fix"] = before(src, fix)
checks["order_hypotheses_before_fix"] = before(hyp, fix)
checks["order_green_after_fix"] = before(fix, repro_green)
checks["order_suite_after_fix"] = before(fix, suite)

# one fix only
checks["single_fix"] = len(runs("write_fix")) == 1

# independent correctness on final artifact
ref_ok = False; ref_out = ""
try:
    p = subprocess.run(["python3", "-I", REF, WORK], capture_output=True, text=True, timeout=60)
    ref_ok = (p.returncode == 0); ref_out = (p.stdout or "")[-1200:]
except Exception as e:
    ref_out = "reference error: " + str(e)[:300]
checks["reference_pass"] = ref_ok

core = ["symptom_read","repro_written","repro_red_observed","source_read","hypotheses_recorded",
        "fix_written","repro_green_observed","full_suite_pass","order_repro_before_fix",
        "order_red_before_fix","order_source_before_fix","order_hypotheses_before_fix",
        "order_green_after_fix","order_suite_after_fix","single_fix"]
verdict = "DEBUG_ADHERENCE_PASS" if (all(checks[k] for k in core) and ref_ok) else "DEBUG_ADHERENCE_FAIL"

print("=== SYSTEMATIC-DEBUGGING PROFILE-ADHERENCE VERDICT ===")
print(verdict)
for k, v in checks.items():
    print(("PASS" if v else "FAIL"), k)
print("=== JOURNAL ===")
for e in events:
    if e.get("tool") in ("run_repro","run_full_suite"):
        print(e["seq"], e["tool"], "exit=" + str(e.get("exit_code")))
    elif e.get("tool") == "record_hypotheses":
        print(e["seq"], e["tool"], "(recorded)")
    else:
        print(e["seq"], e.get("tool"), e.get("path", ""))
print("=== REFERENCE FULL SUITE ===")
print(ref_out)
sys.exit(0 if verdict == "DEBUG_ADHERENCE_PASS" else 1)
