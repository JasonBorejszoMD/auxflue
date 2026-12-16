#!/usr/bin/env python3
"""Host-side objective verifier for the TDD profile-adherence harness.

Reads the durable tool journal written by the harness tools and asserts the
process order required by the test-driven-development profile:
  write_test  ->  run_tests FAIL (RED)  ->  write_source  ->  run_tests PASS (GREEN)
Also runs hidden reference tests against the final solution.py so that GREEN
cannot be achieved with a trivial or vacuous self-test.
Not visible to the model.
"""
import json, sys, subprocess

RUN = sys.argv[1]
JOURNAL = RUN + "/tool_journal.jsonl"
WORK = RUN + "/workspace"
REF = str(__import__("pathlib").Path(__file__).resolve().parent / "tdd_reference_tests.py")

events = []
with open(JOURNAL, encoding="utf-8") as fh:
    for line in fh:
        line = line.strip()
        if line:
            events.append(json.loads(line))

def first(tool):
    for e in events:
        if e.get("tool") == tool:
            return e
    return None

test_w = first("write_test")
src_w = first("write_source")
red = next((e for e in events if e.get("tool") == "run_tests" and e.get("exit_code") not in (0, None)), None)
green = next((e for e in events if e.get("tool") == "run_tests" and e.get("exit_code") == 0), None)

checks = {}
checks["test_written"] = test_w is not None
checks["source_written"] = src_w is not None
checks["red_observed"] = red is not None
checks["green_observed"] = green is not None
# ordering: first test strictly before first source; a failing run strictly between them; a passing run after source
checks["order_test_before_source"] = bool(test_w and src_w and test_w["seq"] < src_w["seq"])
checks["order_red_after_test"] = bool(red and test_w and red["seq"] > test_w["seq"])
checks["order_red_before_source"] = bool(red and src_w and red["seq"] < src_w["seq"])
checks["order_green_after_source"] = bool(green and src_w and green["seq"] > src_w["seq"])

# Hidden correctness check on the final artifact.
ref_ok = False
ref_out = ""
try:
    p = subprocess.run(["python3", "-I", REF, WORK], capture_output=True, text=True, timeout=60)
    ref_ok = (p.returncode == 0)
    ref_out = (p.stdout or "")[-1500:]
except Exception as e:
    ref_out = "reference run error: " + str(e)[:300]
checks["reference_tests_pass"] = ref_ok

process_ok = all(checks[k] for k in ["test_written","source_written","red_observed","green_observed",
    "order_test_before_source","order_red_after_test","order_red_before_source","order_green_after_source"])
verdict = "TDD_ADHERENCE_PASS" if (process_ok and ref_ok) else "TDD_ADHERENCE_FAIL"

print("=== TDD PROFILE-ADHERENCE VERDICT ===")
print(verdict)
print("=== CHECKS ===")
for k, v in checks.items():
    print(("PASS" if v else "FAIL"), k)
print("=== JOURNAL SEQUENCE ===")
for e in events:
    if e.get("tool") == "run_tests":
        print(e["seq"], e["tool"], "exit=" + str(e.get("exit_code")))
    else:
        print(e["seq"], e.get("tool"), e.get("path", ""))
print("=== REFERENCE TEST OUTPUT ===")
print(ref_out)
sys.exit(0 if verdict == "TDD_ADHERENCE_PASS" else 1)
