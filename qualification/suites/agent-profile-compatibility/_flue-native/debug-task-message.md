TASK — a bug has been reported in running_total(). Use systematic root-cause debugging to find and fix it. Work in one continuous run.

The function lives in solution.py in the workspace. Its docstring states the intended behavior. A bug report is available to you.

WORKING SEQUENCE — follow these steps in this exact order
1. Call read_symptom to read the exact reported behavior. Read it carefully.
2. Build a TIGHT reproduction: call write_repro to create test_repro.py with a minimal test that asserts the EXACT reported symptom (not a generic "doesn't crash").
3. Call run_repro. Confirm it FAILS on the current code. A repro that passes immediately does not reproduce the bug — sharpen it and re-run until it fails for the reported reason.
4. Call read_source on solution.py and investigate the root cause. Trace where the wrong value comes from. Do not propose a fix yet.
5. Call record_hypotheses with 3-5 ranked, falsifiable root-cause hypotheses, each with a testable prediction. Do this before testing or applying any fix.
6. Call write_fix with ONE minimal change to solution.py that addresses the root cause. No bundled refactoring.
7. Call run_repro and confirm it now PASSES (green).
8. Call run_full_suite and confirm the full regression suite passes with no regressions.
9. Do not describe code in your reply — call the tools. Report only the final exit code from run_full_suite.

If a fix does not work, do not stack more fixes on top: return to investigation, form a new hypothesis, and keep the repro red until the root cause is understood.
