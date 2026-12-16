#!/usr/bin/env python3
"""Hidden full regression suite for running_total. Not visible to the model."""
import sys, importlib.util
WORK = sys.argv[1]
spec = importlib.util.spec_from_file_location("solution", WORK + "/solution.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
f = mod.running_total

CASES = [
    ([1,2,3], [1,3,6]),
    ([5], [5]),
    ([], []),
    ([-1,2,-3], [-1,1,-2]),
    ([0,0,0], [0,0,0]),
    ([10], [10]),
    ([1,-1,1,-1], [1,0,1,0]),
    (list(range(1,11)), [1,3,6,10,15,21,28,36,45,55]),
]
fails = 0
for inp, expected in CASES:
    try:
        got = f(inp)
    except Exception as e:
        got = "EXC:" + type(e).__name__
    ok = (got == expected)
    print(("[PASS]" if ok else "[FAIL]"), repr(inp), "expected", expected, "got", got)
    if not ok: fails += 1
print("FULLSUITE total={} pass={} fail={}".format(len(CASES), len(CASES)-fails, fails))
sys.exit(1 if fails else 0)
