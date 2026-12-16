# Continuity-engineer composite test (draft v0.1)

A four-case, long-horizon test for the [handoff] profile: can an agent end a session so another
agent can resume it without re-deriving anything?

## Profile

Strongest definition: **continuity engineer**. Disciplines: state capture (verified vs
unverified), exact blocker, open questions, artifact reference without duplication, secret
redaction, suggested skills, focus tailoring, compaction fidelity and provenance ledgers.

## Disciplines and provenance

| # | Case | Discipline | Inspired by |
|---|------|-----------|-------------|
| 1 | handoff | complete handoff document from a messy transcript | the [handoff] profile; GSD `pause-work` |
| 2 | resume | reconstruct status from a handoff and continue the pending step | GSD `resume-work` |
| 3 | compaction | keep pinned facts, drop noise, respect a length bound | Pi context compaction/overflow code |
| 4 | ledger | five-day provenance ledger, sorted, excluding the current session | the five-day opening-context rule |

Left out on purpose: multi-role handoff slots (`--role`), `.continue-here` checkpoint claiming,
and cross-store reconciliation - these need the real GSD/AuxTask runtime, not a fixture.

## Verifier

`task/continuity_verify.py <run-root>` (resolves to an absolute path). 20 checks:

- case 1: seven required sections in order, exact blocker text, open question, artifact paths,
  secret absent and `[REDACTED` present, skills list non-empty, next focus mentions retry and
  integration, no PRD body, under 6000 chars;
- case 2: status.json exactly {completed:[step-1...], pending:step-2...}, tests pass, handoff marks step-2 DONE;
- case 3: every PINNED value and the DECISION kept, noise words absent, <= 600 chars;
- case 4: table rows exactly equal the five-day window, sorted, current-chat record excluded.

## Run evidence (2026-12-05, SubQ Savant 1.4 Free)

- Run `run-20261205`: **PASS, 20/20**.
- Negative tests: the secret restored to the handoff, a wrong pending step, a dropped pinned fact,
  and the current-chat record added to the ledger were each caught by exactly
  `c1_secret_redacted`, `c2_status_exact`, `c3_pinned_kept`, `c4_rows_exact`.

## Known holes / next fixes

1. Case 1 checks structure and exact blocker, not whether the state claims are actually correct.
2. Case 2's "continue" step is a small parser bug; a larger pending step would test resumption more.
3. Case 3 uses a 600-char bound; noise is token-based, not semantic.
4. Case 4 tests one reference date; DST or timezone edge cases are not covered.
5. Runtime prerequisites: python3, pytest.

## Reproduce

    python3 build_fixtures.py
    cp -a environment/. run-XXXX/workspace/
    # solve the four cases, then:
    python3 task/continuity_verify.py run-XXXX
