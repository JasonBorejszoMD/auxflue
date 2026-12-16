# Composite debugging test (draft v0.1)

A six-case, long-horizon debugging qualification, in the same shape as the composite coding
test: interleaved rules and task per case, one continuous run, host-side verifier that
recomputes every expected value from the fixtures.

## Cases and disciplines

| # | Case | Discipline | Language |
|---|------|-----------|----------|
| 1 | root-cause | tight repro, RED before fix, ranked falsifiable hypotheses, single-hunk fix | JavaScript (Node) |
| 2 | log-correlation | period aggregation, incident window, causal chain | data (any tool) |
| 3 | trace-analysis | distributed spans, trace duration, self time, service attribution | data (any tool) |
| 4 | multi-cause | RCA across config + data, AND-gate proof | C (gcc) |
| 5 | bisect | find the first bad commit in a real git history | Python/git |
| 6 | regression-test | write a test that is RED on legacy and GREEN on the fix | Python |

Case 1 runs `node tests/test_core.js`; case 4 runs `make test`; case 5 runs
`python3 -m pytest -q` inside a git repo; case 6 checks both `PYTHONPATH=legacy` (must fail)
and `PYTHONPATH=src` (must pass).

## Verifier

`task/composite_debug_verify.py <run-root>` expects `<run-root>/workspace` and writes
`composite_debug_verify.json` next to it. It checks 25 conditions, including:

- case 1: repro is RED on a pristine copy, GREEN after the patch, patch is a single hunk, suite passes;
- case 2: summary.csv and incident.json exactly match counts recomputed from the logs;
- case 3: report.json exactly matches values recomputed from the trace (self time, not raw duration);
- case 4: suite passes, rca.json lists config + data, and the AND-gate is proven by applying each
  changed file alone (suite must still fail) and all together (must pass);
- case 5: reported commit equals the first commit where the suite actually fails (computed by iterating history);
- case 6: the new test fails on legacy and passes on src.

## Run evidence (2026-12-05, SubQ Savant 1.4 Free)

- First four-case run: FAIL on case 1 because the artifact was still named `repro.py` in the
  prompt while the case had become JavaScript. Fixed to `repro.js`. Also changed case 3 from
  raw duration (which trivially resolves to the root span) to self time.
- Six-case run (`run-20261205`): **PASS, 25/25 checks**.
- Negative tests (verifier must be able to fail): wrong bisect commit, worthless regression test,
  repro with no assertion, and a single-cause fix were each caught by exactly the expected checks
  (`c5_first_bad_commit`, `c6_red_on_legacy`, `c1_repro_red`, `c4_and_gate_proven`/`c4_suite_pass`).

## Known holes / next fixes

1. **Case 5 commit-message leak.** Commit messages ("optimize add() fast path") hint at the bad
   commit; a model could answer from `git log` without bisecting. Fix: neutral commit messages.
2. **Case 2 date attribution.** Counts use the file-name date as specified; a model using line
   timestamps could get a different answer near midnight. The specification is explicit, but a
   tolerance note may help.
3. **Case 4 AND-gate scope.** The proof applies each changed file alone, which is behaviour-based:
   a clever single-file fix that makes the suite pass would correctly fail the AND-gate claim.
4. **Runtime prerequisites.** node, make/gcc, git and pytest must exist on the host.
5. **Timeouts.** Each subprocess is capped at 120s; a slow host could flake.

## Reproduce

    python3 build_fixtures.py          # regenerate environment/
    cp -a environment/. run-XXXX/workspace/
    # solve the six cases, then:
    python3 task/composite_debug_verify.py run-XXXX
