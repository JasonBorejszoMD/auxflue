#!/usr/bin/env python3
"""Host-side verifier for the four-case delivery-planner composite."""
import json, pathlib, re, sys

RUN = pathlib.Path(sys.argv[1]).resolve()
WS = RUN / "workspace"
ENV = pathlib.Path(__file__).resolve().parent.parent / "environment"
checks = {}
detail = {}


# ---------------- CASE 1: spec breakdown ----------------
c1 = WS / "case1-spec-breakdown"
plan = c1 / "plan.json"
REQS = {f"R{i}" for i in range(1, 6)}
LAYERS = ("schema", "api", "ui", "storage", "test")
checks["c1_exists"] = plan.is_file()
for k in ("c1_coverage", "c1_sized", "c1_acyclic_ordered", "c1_acceptance", "c1_vertical", "c1_no_horizontal"):
    checks[k] = False
if checks["c1_exists"]:
    try:
        tasks = json.loads(plan.read_text()).get("tasks", [])
    except json.JSONDecodeError:
        tasks = []
    ids = [t.get("id") for t in tasks]
    covered = [r for t in tasks for r in t.get("covers", [])]
    checks["c1_coverage"] = (len(tasks) >= 5 and len(set(ids)) == len(ids)
                             and set(covered) == REQS and len(covered) == len(set(covered))
                             and all(1 <= len(t.get("covers", [])) <= 2 for t in tasks))
    checks["c1_sized"] = all(t.get("size") in ("S", "M", "L") and str(t.get("outcome", "")).strip() for t in tasks)
    pos = {t: i for i, t in enumerate(ids)}
    deps_ok = all(d in pos for t in tasks for d in t.get("depends_on", []))
    ordered = all(pos[d] < pos[t["id"]] for t in tasks for d in t.get("depends_on", []))
    seen, state = set(), {}
    def cyclic(n):
        if state.get(n) == 1:
            return True
        if state.get(n) == 2:
            return False
        state[n] = 1
        by_id = {t["id"]: t for t in tasks}
        if any(cyclic(d) for d in by_id[n].get("depends_on", []) if d in by_id):
            return True
        state[n] = 2
        return False
    checks["c1_acyclic_ordered"] = deps_ok and ordered and not any(cyclic(i) for i in ids)
    checks["c1_acceptance"] = all(len(t.get("acceptance_criteria", [])) >= 2 for t in tasks)
    checks["c1_vertical"] = all(len({l for l in LAYERS if any(l in a.lower() for a in t.get("acceptance_criteria", []))}) >= 2
                               for t in tasks)
    checks["c1_no_horizontal"] = not any(re.search(r"all (database|db|api|ui)", str(t.get("title", "")).lower()) for t in tasks)

# ---------------- CASE 2: dependency graph ----------------
c2 = WS / "case2-dependency-graph"
modules = json.loads((ENV / "case2-dependency-graph/modules.json").read_text())
def graph_expected():
    ready = sorted(m for m, v in modules.items() if not v["depends_on"])
    order, seen = [], set()
    while len(order) < len(modules):
        m = ready.pop(0)
        order.append(m); seen.add(m)
        for n, v in modules.items():
            if n not in seen and n not in ready and n not in order and all(d in seen for d in v["depends_on"]):
                ready.append(n)
        ready.sort()
    levels = {}
    for m in order:
        levels[m] = 0 if not modules[m]["depends_on"] else 1 + max(levels[d] for d in modules[m]["depends_on"])
    best = {}
    for m in order:
        if not modules[m]["depends_on"]:
            best[m] = ([m], modules[m]["duration"])
        else:
            cand = max(modules[m]["depends_on"], key=lambda d: (best[d][1], [-ord(x) for x in d]))
            # deterministic tie-break: highest duration, then alphabetically first dep
            top = max(best[d][1] for d in modules[m]["depends_on"])
            d = sorted(x for x in modules[m]["depends_on"] if best[x][1] == top)[0]
            best[m] = (best[d][0] + [m], best[d][1] + modules[m]["duration"])
    end = sorted(modules, key=lambda m: (-best[m][1], m))[0]
    return {"order": order, "levels": levels, "critical_path": best[end][0], "critical_path_duration": best[end][1]}
expected2 = graph_expected()
gp = c2 / "graph.json"
checks["c2_exists"] = gp.is_file()
checks["c2_exact"] = gp.is_file() and json.loads(gp.read_text()) == expected2
detail["c2_expected"] = expected2

# ---------------- CASE 3: schedule ----------------
c3 = WS / "case3-schedule"
tasks = json.loads((ENV / "case3-schedule/tasks.json").read_text())
start, finish = {}, {}
for t in sorted(tasks):  # names are topologically consistent in this fixture
    start[t] = max((finish[d] for d in tasks[t]["depends_on"]), default=0)
    finish[t] = start[t] + tasks[t]["duration"]
makespan = max(finish.values())
end = sorted(t for t in tasks if finish[t] == makespan)[0]
path = [end]
while tasks[path[-1]]["depends_on"]:
    deps = tasks[path[-1]]["depends_on"]
    top = max(finish[d] for d in deps)
    path.append(sorted(d for d in deps if finish[d] == top)[0])
path.reverse()
expected3 = {"start": start, "finish": finish, "makespan": makespan, "critical_path": path}
sp = c3 / "schedule.json"
checks["c3_exists"] = sp.is_file()
checks["c3_exact"] = sp.is_file() and json.loads(sp.read_text()) == expected3
detail["c3_expected"] = expected3

# ---------------- CASE 4: risk ----------------
c4 = WS / "case4-risk"
cat = json.loads((ENV / "case4-risk/risk_catalog.json").read_text())
task_ids = {t["id"] for t in json.loads((ENV / "case4-risk/plan.json").read_text())}
scored = sorted(({"id": r["id"], "score": r["likelihood"] * r["impact"]} for r in cat), key=lambda x: x["id"])
top3 = [x["id"] for x in sorted(scored, key=lambda x: (-x["score"], x["id"]))[:3]]
rp = c4 / "risk.json"
checks["c4_exists"] = rp.is_file()
checks["c4_scored"] = False
checks["c4_top3"] = False
checks["c4_mitigations"] = False
if checks["c4_exists"]:
    d = json.loads(rp.read_text())
    checks["c4_scored"] = d.get("scored") == scored
    checks["c4_top3"] = d.get("top3") == top3
    mit = d.get("mitigations", {})
    checks["c4_mitigations"] = (set(mit) == set(top3) and all(v in task_ids for v in mit.values())
                                and len(set(mit.values())) == len(mit))

result = {"checks": checks, "detail": detail,
          "pass": all(v for v in checks.values() if isinstance(v, bool))}
RUN.mkdir(parents=True, exist_ok=True)
(RUN / "delivery_planner_verify.json").write_text(json.dumps(result, indent=2) + "\n")
print(json.dumps({"pass": result["pass"], "failed": [k for k, v in checks.items() if v is False]}))
sys.exit(0 if result["pass"] else 1)
