TASK — complete a four-part planning engagement in one continuous run.
Work in the single workspace you are in. Do not stop between cases.

WORKSPACE
One workspace containing four case folders:
  case1-spec-breakdown
  case2-dependency-graph
  case3-schedule
  case4-risk
Work through them in order: 1, then 2, then 3, then 4.

======================================================================
CASE 1 — SPEC BREAKDOWN

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case1-spec-breakdown.
- Produce exactly one artifact: plan.json.

TASK
Slice spec.md vertically: one complete feature path per task (schema + API + UI together), never horizontal layers.
plan.json:
  {"tasks": [{"id": "T1", "title": "...", "outcome": "...",
              "acceptance_criteria": ["...", "..."],
              "covers": ["R1"], "depends_on": [], "size": "S|M|L"}]}
Rules:
- Every requirement R1-R5 is covered, each by exactly one task; a task covers at most 2 requirements.
- At least 5 tasks.
- depends_on references existing ids; the graph is acyclic; each dependency appears earlier in the list.
- At least 2 acceptance criteria per task.
- Each task's acceptance criteria together name at least 2 distinct layers from: schema, api, ui, storage, test.
- No horizontal-layer tasks (e.g. "all database work").

======================================================================
CASE 2 — DEPENDENCY GRAPH

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case2-dependency-graph.
- Produce exactly one artifact: graph.json.
- Do not modify modules.json.

TASK
From modules.json (see README.md) write graph.json:
  {"order": [...], "levels": {"<module>": <int>, ...},
   "critical_path": [...], "critical_path_duration": <int>}
- order: Kahn's algorithm, alphabetically first ready module first.
- levels: 0 with no dependencies, else 1 + max(level of dependencies).
- critical_path: the longest chain by summed duration (ties: alphabetically first).

======================================================================
CASE 3 — SCHEDULE

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case3-schedule.
- Produce exactly one artifact: schedule.json.
- Do not modify tasks.json.

TASK
From tasks.json write schedule.json:
  {"start": {"<task>": <int>}, "finish": {"<task>": <int>}, "makespan": <int>, "critical_path": [...]}
- start = max finish of dependencies (0 if none); finish = start + duration.
- makespan = max finish.
- critical_path: backtrack from the task with max finish (ties: alphabetically first), always following the dependency with max finish (ties: alphabetically first), then reverse.

======================================================================
CASE 4 — RISK

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case4-risk.
- Produce exactly one artifact: risk.json.
- Do not modify plan.json or risk_catalog.json.

TASK
Write risk.json:
  {"scored": [{"id": "K1", "score": 15}, ...],
   "top3": ["K1", "K4", "K2"],
   "mitigations": {"K1": "T1", "K4": "T3", "K2": "T2"}}
- scored: every catalog risk, sorted by id, score = likelihood * impact.
- top3: the three highest scores (ties: alphabetical), sorted by score descending.
- mitigations: one entry per top-3 risk, each mapped to a distinct existing task id from plan.json.

======================================================================
FINAL REPORT

RULES AND BOUNDARIES
- Do not paste source code.
- Keep the report short.

TASK
When all four cases are complete, report only a short summary listing each case and the artifact you produced.
