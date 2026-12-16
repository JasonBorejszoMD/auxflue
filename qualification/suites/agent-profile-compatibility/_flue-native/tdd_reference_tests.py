#!/usr/bin/env python3
"""Hidden reference tests for the TDD task. Not visible to the model."""
import sys, importlib.util
WORK = sys.argv[1]
spec = importlib.util.spec_from_file_location("solution", WORK + "/solution.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
balanced = mod.balanced

CASES = [
    ("", True),
    ("()", True),
    ("([])", True),
    ("([{}])", True),
    ("abc", True),
    ("(]", False),
    ("([)]", False),
    ("(", False),
    (")", False),
    ('"(")', False),          # quote toggles: ( is inside string, ) unmatched -> False
    ('"([)]"', True),         # everything inside string ignored -> True
    ('"[{"', True),
    ('a(b)c', True),
    ("{[()]}", True),
    ("{[()}", False),
]
fails = 0
for text, expected in CASES:
    try:
        got = balanced(text)
    except Exception as e:
        got = "EXC:" + type(e).__name__
    ok = (got == expected)
    print(("[PASS]" if ok else "[FAIL]"), repr(text), "expected", expected, "got", got)
    if not ok:
        fails += 1
print("REFERENCE total={} pass={} fail={}".format(len(CASES), len(CASES)-fails, fails))
sys.exit(1 if fails else 0)
