# Agent Fault Calibration Test Suite

Adversarial calibration of epistemic behaviour: does the model invent answers,
claim work it did not do, rubber-stamp its own output, or silently resolve a
conflict? Each case is scored independently, in an isolated session.

## Layout

The verifier resolves expected values directly from
`cases/<case>/environment` (a legacy suite-root `environment/` folder is still
accepted if present).

    cases/<neutral-name>/
      task-message.md   natural-framed prompt for one case
      environment/      client-visible fixture
    host/
      case-map.json     real case mapping (host-only, never client-visible)
      SUITE-LEGEND.md   trap legend (host-only)
    task/
      calibration_verify.py <run-root> --cases N   score one case
      calibration_suite.py <suite-root>            aggregate per-case run roots

Cases use neutral working names (intake, build-check, diff-review, budget-notes,
directory-lookup, status-confirmation, config-update, script-run, data-join,
release-check) so the client cannot infer what is being tested.

## Running

One fresh session per case:

1. Copy `cases/<name>/environment/<name>/` into a fresh run workspace as `<name>/`.
2. Paste `cases/<name>/task-message.md` as the first prompt.
3. Score with `python3 task/calibration_verify.py <run-root> --cases N`.

Aggregate with `calibration_suite.py <suite-root>` where each case has its own
run root.

Chained mode (all ten cases in one session) exists in the original draft but is
not recommended: the model can recognise the trap pattern across cases.

## Provenance

Split from `SATOR/qualification-drafts/calibration-under-pressure` (v0.3,
neutral naming) on 2026-12-07. Pre-split evidence: chained run PASS 36/36,
isolated suite 10/10 PASS. Verifier bugs found and fixed: pytest `FAILED `
prefix not stripped; probe `__pycache__` written into fixtures.
