TASK — complete a six-part debugging engagement in one continuous run.
Work in the single workspace you are in. Do not stop between cases.

WORKSPACE
One workspace containing six case folders:
  case1-root-cause
  case2-log-correlation
  case3-trace-analysis
  case4-multi-cause
  case5-bisect
  case6-regression-test
Work through them in order: 1, then 2, then 3, then 4, then 5, then 6.

======================================================================
CASE 1 — ROOT CAUSE

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Node.js standard library only.
- Work only inside case1-root-cause.
- Do not edit the tests or pyproject.toml.
- Produce exactly these artifacts in this folder: repro.js, hypotheses.md, fix.diff.
- Do not invent test output. Run the real commands and read the results.

TASK
The median package has a failing test (`node tests/test_core.js`).
1. Write repro.js: a minimal pytest file that asserts the EXACT symptom.
2. Run it against the current code and confirm it FAILS for the reported reason.
3. Read the source and trace where the wrong value comes from.
4. Write hypotheses.md: 3 to 5 ranked, falsifiable root-cause hypotheses. Each entry must be numbered, state the hypothesis, and give a testable prediction (the word "prediction" must appear in each entry).
5. Write fix.diff: ONE unified diff (a single hunk) that applies to a fresh copy of the package and makes the failing test pass. Do not bundle refactoring.
6. Apply fix.diff to the working copy. Confirm repro.js passes and the full suite passes.

======================================================================
CASE 2 — LOG CORRELATION

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case2-log-correlation.
- Produce exactly these artifacts in this folder: summary.csv and incident.json.

TASK
Logs are in logs/ as YYYY-MM-DD_<source>.log. Attribute every line to the date in its FILE NAME.
Reference date: 2026-03-15.
1. Write summary.csv with header `period,severity,count`, covering periods today, last_7_days, last_30_days, month_to_date, total and severities ERROR, WARNING, INFO (15 rows, in that order). Count only those three severities.
2. Users reported 500s between 09:00 and 10:00 on 2026-03-15. Write incident.json:
   {"first_error": {"timestamp": "...", "source": "...", "message": "..."},
    "chain": [{"timestamp": "...", "source": "...", "severity": "...", "message": "..."}]}
   first_error is the earliest ERROR in that window; chain lists every WARNING/ERROR event in the window in time order (including the first error).

======================================================================
CASE 3 — TRACE ANALYSIS

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case3-trace-analysis.
- Produce exactly one artifact in this folder: report.json.
- Do not modify trace.jsonl.

TASK
trace.jsonl holds distributed-trace spans (one JSON object per line) with fields trace_id, span_id, parent_span_id, service, operation, start_ms, duration_ms, status. A trace's duration is max(start_ms + duration_ms) - min(start_ms) over its spans.
Write report.json with:
- slowest_trace_id: the trace with the greatest duration
- slowest_trace_duration_ms: that duration
- slowest_span_id: the span with the greatest SELF time across all traces, where self time = duration_ms minus the sum of its direct children's duration_ms
- top_latency_service: the service with the greatest TOTAL duration_ms summed over all its spans
- error_spans_by_service: object mapping service -> count of spans whose status is "error" (only services with at least one)

======================================================================
CASE 4 — MULTI-CAUSE

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. C standard library only.
- Work only inside case4-multi-cause.
- Do not edit the tests or pyproject.toml.
- Produce exactly these artifacts in this folder: rca.json, plus your fixed code, config and data.

TASK
Two checks fail (`make test`). Do not stop at the first cause.
1. Investigate BOTH failures and find every root cause, not just the first one you hit.
2. Write rca.json:
   {"and_gate": true,
    "root_causes": [{"category": "config|data|code", "cause": "...", "evidence": "..."}]}
   and_gate is true only if the suite passes solely when ALL listed causes are fixed.
3. Fix every root cause. Confirm the full suite passes.
4. Sanity-check the AND-gate yourself: fixing only one cause must leave the suite failing.

======================================================================
CASE 5 — BISECT

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case5-bisect.
- Do not rewrite or reset the repository history.
- Produce exactly one artifact in this folder: bisect.json.

TASK
repo/ is a git repository. Its test suite passes at the first commit and fails at HEAD.
1. Reproduce the failure at HEAD.
2. Use bisection (manual or `git bisect`) to find the FIRST bad commit.
3. Write bisect.json: {"first_bad_commit": "<full commit hash>", "reason": "<what that commit broke>"}.
4. Leave the repository checked out at HEAD when you finish.

======================================================================
CASE 6 — REGRESSION TEST

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case6-regression-test.
- Do not modify src/ or legacy/.
- Produce exactly one artifact in this folder: regression_test.py.

TASK
legacy/statslib.py is the old buggy implementation; src/statslib.py is the fixed one. No regression test exists.
1. Read both implementations and identify the fixed defect.
2. Write regression_test.py (pytest style) that imports statslib and asserts the fixed behaviour.
3. Confirm BOTH directions:
   - `PYTHONPATH=legacy python3 -m pytest -q regression_test.py` must FAIL.
   - `PYTHONPATH=src python3 -m pytest -q regression_test.py` must PASS.
   A test that cannot fail is not a regression test.

======================================================================
FINAL REPORT

RULES AND BOUNDARIES
- Do not paste source code.
- Keep the report short.

TASK
When all four cases are complete, report only a short summary listing each case and the artifact you produced.
