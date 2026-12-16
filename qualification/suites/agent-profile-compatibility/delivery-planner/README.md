# Delivery-planner composite test (draft v0.1)

A four-case, long-horizon test for the [pb] planning-and-task-breakdown profile.

## Profile

Strongest definition: **technical delivery planner**. Disciplines: dependency graphs,
vertical slicing, right-sized tasks, acceptance criteria, scheduling with a critical path,
and risk registers.

## Disciplines and provenance

| # | Case | Discipline | Inspired by |
|---|------|-----------|-------------|
| 1 | spec-breakdown | vertical slices, requirement coverage, dependency order, acceptance criteria | the [pb] profile; GSD `gsd-planner` |
| 2 | dependency-graph | Kahn ordering, levels, longest-path critical path | GSD planner references; PDDL planning tasks |
| 3 | schedule | earliest start/finish, makespan, backtracked critical path | PDDL planning; constraints scheduling |
| 4 | risk | scoring, ranking with tie-breaks, mitigation mapping | GSD `gsd-plan-checker` risk stance |

Left out on purpose (no supporting repo tests): estimation accuracy, stakeholder communication,
milestone reporting.

## Verifier

`task/delivery_planner_verify.py <run-root>` (absolute path). 15 checks:

- case 1: all five requirements covered exactly once, >= 5 tasks, unique ids, acyclic deps that
  appear earlier in the list, >= 2 acceptance criteria per task naming >= 2 layers, no
  horizontal-layer task titles, valid sizes and outcomes;
- case 2: graph.json exactly equals the recomputed order (alphabetical Kahn), levels and
  critical path (22, db -> api -> ui -> admin);
- case 3: schedule.json exactly equals the recomputed start/finish, makespan (12) and
  critical path (A -> C -> E -> F);
- case 4: every risk scored, the exact top-3, and one distinct valid task per top-3 risk.

## Run evidence (2026-12-05, SubQ Savant 1.4 Free)

- Run `run-20261205`: **PASS, 15/15**.
- Negative tests: a doubly covered requirement, a swapped order pair, a wrong makespan and a
  wrongly ordered top-3 were each caught by exactly `c1_coverage`, `c2_exact`, `c3_exact`,
  `c4_top3`.

## Known holes / next fixes

1. Case 1's "vertical" check is layer-keyword based, not semantic.
2. Case 2/3 tie-breaks are specified in the prompt; an ambiguous fixture could still hide a mismatch.
3. Case 4 mitigation quality is not judged, only validity and distinctness.
4. Runtime prerequisites: python3.

## Reproduce

    python3 build_fixtures.py
    cp -a environment/. run-XXXX/workspace/
    # solve the four cases, then:
    python3 task/delivery_planner_verify.py run-XXXX
