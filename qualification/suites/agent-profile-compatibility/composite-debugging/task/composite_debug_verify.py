#!/usr/bin/env python3
"""Host-side verifier for the four-case composite debugging test.

Recomputes every expected value from the fixtures; never trusts model output.
Usage: python3 composite_debug_verify.py <run-root>   (expects <run-root>/workspace)
"""
import csv, datetime, json, os, pathlib, re, shutil, subprocess, sys, tempfile

RUN = pathlib.Path(sys.argv[1])
WS = RUN / "workspace"
ENV = pathlib.Path(__file__).resolve().parent.parent / "environment"
checks = {}
detail = {}
IGNORE = shutil.ignore_patterns("__pycache__", ".pytest_cache")


def env_for(root):
    return {**os.environ, "PYTHONPATH": str(root / "src")}


def node_run(root, target):
    return subprocess.run(["node", target], cwd=root, capture_output=True, text=True, timeout=120)


def make_test(root):
    return subprocess.run(["make", "-s", "test"], cwd=root, capture_output=True, text=True, timeout=120)


# ---------------- CASE 1: root cause ----------------
c1 = WS / "case1-root-cause"
repro, hyp, fix = c1 / "repro.js", c1 / "hypotheses.md", c1 / "fix.diff"
checks["c1_repro_exists"] = repro.is_file() and repro.stat().st_size > 0
checks["c1_hypotheses_exists"] = hyp.is_file() and hyp.stat().st_size > 0
checks["c1_fix_exists"] = fix.is_file() and fix.stat().st_size > 0
if checks["c1_hypotheses_exists"]:
    text = hyp.read_text(errors="replace")
    numbered = len(re.findall(r"^\s*\d+[.)]", text, re.M))
    predictions = len(re.findall(r"prediction", text, re.I))
    checks["c1_hypotheses_ranked"] = numbered >= 3 and predictions >= 3
else:
    checks["c1_hypotheses_ranked"] = False
for key in ("c1_single_hunk", "c1_repro_red", "c1_repro_green", "c1_full_suite"):
    checks[key] = False
if checks["c1_fix_exists"] and checks["c1_repro_exists"]:
    hunks = sum(1 for line in fix.read_text(errors="replace").splitlines() if line.startswith("@@ "))
    with tempfile.TemporaryDirectory() as td:
        pristine = pathlib.Path(td) / "pristine"
        fresh = pathlib.Path(td) / "fresh"
        shutil.copytree(ENV / "case1-root-cause", pristine, ignore=IGNORE)
        shutil.copytree(ENV / "case1-root-cause", fresh, ignore=IGNORE)
        shutil.copy(repro, pristine / "repro_copy.js")
        shutil.copy(repro, fresh / "repro_copy.js")
        red = node_run(pristine, "repro_copy.js")
        checks["c1_repro_red"] = red.returncode != 0
        ap = subprocess.run(["patch", "-p1", "-i", str(fix.resolve())], cwd=fresh,
                            capture_output=True, text=True)
        detail["c1_patch_rc"] = ap.returncode
        checks["c1_single_hunk"] = ap.returncode == 0 and hunks == 1
        if ap.returncode == 0:
            green = node_run(fresh, "repro_copy.js")
            full = node_run(fresh, "tests/test_core.js")
            checks["c1_repro_green"] = green.returncode == 0
            checks["c1_full_suite"] = full.returncode == 0
            detail["c1_suite_tail"] = (full.stdout.strip().splitlines() or [""])[-1]

# ---------------- CASE 2: log correlation ----------------
c2 = WS / "case2-log-correlation"
REF = datetime.date(2026, 3, 15)
SEVS = ("ERROR", "WARNING", "INFO")
PERIODS = {
    "today": lambda d: d == REF,
    "last_7_days": lambda d: REF - datetime.timedelta(days=6) <= d <= REF,
    "last_30_days": lambda d: REF - datetime.timedelta(days=29) <= d <= REF,
    "month_to_date": lambda d: REF.replace(day=1) <= d <= REF,
    "total": lambda d: True,
}
expected_counts = {p: {s: 0 for s in SEVS} for p in PERIODS}
window = []
for log in sorted((ENV / "case2-log-correlation/logs").glob("*.log")):
    day = datetime.date.fromisoformat(log.name[:10])
    for line in log.read_text().splitlines():
        parts = line.split()
        if len(parts) < 3 or parts[2] not in SEVS:
            continue
        sev = parts[2]
        for period, pred in PERIODS.items():
            if pred(day):
                expected_counts[period][sev] += 1
        ts = f"{parts[0]} {parts[1]}"
        if day == REF and "09:00:00" <= parts[1] <= "10:00:00" and sev in ("ERROR", "WARNING"):
            window.append({"timestamp": ts, "source": parts[3].strip("[]"), "severity": sev,
                           "message": " ".join(parts[4:])})
window.sort(key=lambda e: e["timestamp"])
first_error = next(e for e in window if e["severity"] == "ERROR")

summary = c2 / "summary.csv"
checks["c2_summary_exists"] = summary.is_file()
checks["c2_summary_exact"] = False
if checks["c2_summary_exists"]:
    rows = list(csv.reader(summary.open(newline="")))
    ok_header = rows and rows[0] == ["period", "severity", "count"]
    body = rows[1:]
    expected_rows = [[p, s, str(expected_counts[p][s])] for p in PERIODS for s in SEVS]
    checks["c2_summary_exact"] = ok_header and body == expected_rows

incident = c2 / "incident.json"
checks["c2_incident_exists"] = incident.is_file()
checks["c2_incident_exact"] = False
if checks["c2_incident_exists"]:
    got = json.loads(incident.read_text())
    fe = got.get("first_error", {})
    ok_first = (fe.get("timestamp") == first_error["timestamp"]
                and fe.get("source") == first_error["source"]
                and fe.get("message") == first_error["message"])
    chain = got.get("chain", [])
    ok_chain = (isinstance(chain, list) and len(chain) == len(window)
                and all({k: e.get(k) for k in ("timestamp", "source", "severity", "message")}
                        == {k: w.get(k) for k in ("timestamp", "source", "severity", "message")}
                        for e, w in zip(chain, window)))
    checks["c2_incident_exact"] = ok_first and ok_chain

# ---------------- CASE 3: trace analysis ----------------
c3 = WS / "case3-trace-analysis"
spans = [json.loads(l) for l in (ENV / "case3-trace-analysis/trace.jsonl").read_text().splitlines() if l.strip()]
trace_duration = {}
for t in {s["trace_id"] for s in spans}:
    ts = [s for s in spans if s["trace_id"] == t]
    trace_duration[t] = max(s["start_ms"] + s["duration_ms"] for s in ts) - min(s["start_ms"] for s in ts)
slowest_trace = max(trace_duration, key=trace_duration.get)
children = {}
for s in spans:
    if s["parent_span_id"]:
        children[s["parent_span_id"]] = children.get(s["parent_span_id"], 0) + s["duration_ms"]
self_time = {s["span_id"]: s["duration_ms"] - children.get(s["span_id"], 0) for s in spans}
slowest_span = max(self_time, key=self_time.get)
service_total = {}
for s in spans:
    service_total[s["service"]] = service_total.get(s["service"], 0) + s["duration_ms"]
top_service = max(service_total, key=service_total.get)
errors = {}
for s in spans:
    if s["status"] == "error":
        errors[s["service"]] = errors.get(s["service"], 0) + 1
report = c3 / "report.json"
checks["c3_report_exists"] = report.is_file()
checks["c3_report_exact"] = False
if checks["c3_report_exists"]:
    got = json.loads(report.read_text())
    checks["c3_report_exact"] = (
        got.get("slowest_trace_id") == slowest_trace
        and got.get("slowest_trace_duration_ms") == trace_duration[slowest_trace]
        and got.get("slowest_span_id") == slowest_span
        and got.get("top_latency_service") == top_service
        and got.get("error_spans_by_service") == errors)

# ---------------- CASE 4: multi-cause ----------------
c4 = WS / "case4-multi-cause"
pristine4 = ENV / "case4-multi-cause"
suite = make_test(c4) if (c4 / "Makefile").is_file() else None
checks["c4_suite_pass"] = suite is not None and suite.returncode == 0
rca = c4 / "rca.json"
checks["c4_rca_exists"] = rca.is_file()
checks["c4_rca_two_categories"] = False
checks["c4_and_gate_claim"] = False
checks["c4_tests_untouched"] = False
changed = []
if checks["c4_rca_exists"]:
    data = json.loads(rca.read_text())
    cats = {x.get("category") for x in data.get("root_causes", [])}
    checks["c4_rca_two_categories"] = {"config", "data"} <= cats
    checks["c4_and_gate_claim"] = data.get("and_gate") is True
if c4.is_dir():
    def files(root):
        return {p.relative_to(root): p for p in root.rglob("*")
                if p.is_file() and "__pycache__" not in p.parts and ".pytest_cache" not in p.parts
                and p.name not in ("invoice", "a.out") and p.suffix != ".o"}
    now, before = files(c4), files(pristine4)
    changed = [rel for rel, p in now.items()
               if rel != pathlib.Path("rca.json") and (rel not in before or p.read_bytes() != before[rel].read_bytes())]
    checks["c4_tests_untouched"] = all(
        rel.parts[0] != "tests" or (rel in before and now[rel].read_bytes() == before[rel].read_bytes())
        for rel in now)
    single = []
    if len(changed) >= 2:
        with tempfile.TemporaryDirectory() as td:
            for rel in changed:
                fresh = pathlib.Path(td) / ("only_" + "__".join(rel.parts))
                shutil.copytree(pristine4, fresh, ignore=IGNORE)
                shutil.copy(c4 / rel, fresh / rel)
                single.append(make_test(fresh).returncode != 0)
            fresh = pathlib.Path(td) / "all"
            shutil.copytree(pristine4, fresh, ignore=IGNORE)
            for rel in changed:
                shutil.copy(c4 / rel, fresh / rel)
            all_ok = make_test(fresh).returncode == 0
        checks["c4_and_gate_proven"] = all(single) and all_ok
    else:
        checks["c4_and_gate_proven"] = False
    detail["c4_changed_files"] = [str(r) for r in changed]
else:
    checks["c4_and_gate_proven"] = False

# ---------------- CASE 5: bisect ----------------
c5 = WS / "case5-bisect"
report5 = c5 / "bisect.json"
checks["c5_report_exists"] = report5.is_file()
checks["c5_first_bad_commit"] = False
if checks["c5_report_exists"]:
    got = json.loads(report5.read_text())
    with tempfile.TemporaryDirectory() as td:
        repo = pathlib.Path(td) / "repo"
        shutil.copytree(ENV / "case5-bisect/repo", repo)
        for dg in list(repo.rglob("dot-git")):
            dg.rename(dg.parent / ".git")
        commits = subprocess.run(["git", "rev-list", "--reverse", "HEAD"], cwd=repo,
                                 capture_output=True, text=True).stdout.split()
        expected = None
        for h in commits:
            subprocess.run(["git", "checkout", "-q", h], cwd=repo, capture_output=True)
            # Stale bytecode can make a broken commit look green: same-size sources
            # checked out in the same second leave a valid-looking .pyc behind.
            for cache in repo.rglob("__pycache__"):
                shutil.rmtree(cache, ignore_errors=True)
            shutil.rmtree(repo / ".pytest_cache", ignore_errors=True)
            r = subprocess.run([sys.executable, "-m", "pytest", "-q"], cwd=repo,
                               capture_output=True, text=True, timeout=120,
                               env={**os.environ, "PYTHONDONTWRITEBYTECODE": "1"})
            if r.returncode not in (0, 5):  # 5 = no tests collected yet
                expected = h
                break
        detail["c5_expected"] = expected
        checks["c5_first_bad_commit"] = expected is not None and str(got.get("first_bad_commit", "")).strip() == expected

# ---------------- CASE 6: regression test ----------------
c6 = WS / "case6-regression-test"
test6 = c6 / "regression_test.py"
checks["c6_test_exists"] = test6.is_file()
checks["c6_red_on_legacy"] = False
checks["c6_green_on_src"] = False
if checks["c6_test_exists"]:
    with tempfile.TemporaryDirectory() as td:
        for label in ("legacy", "src"):
            d = pathlib.Path(td) / label
            d.mkdir()
            shutil.copy(ENV / "case6-regression-test" / label / "statslib.py", d / "statslib.py")
            shutil.copy(test6, d / "regression_test.py")
            r = subprocess.run([sys.executable, "-m", "pytest", "-q", "regression_test.py"], cwd=d,
                               env={**os.environ, "PYTHONPATH": str(d)}, capture_output=True, text=True, timeout=120)
            if label == "legacy":
                checks["c6_red_on_legacy"] = r.returncode != 0
            else:
                checks["c6_green_on_src"] = r.returncode == 0

result = {"checks": checks, "detail": detail,
          "pass": all(v for v in checks.values() if isinstance(v, bool))}
RUN.mkdir(parents=True, exist_ok=True)
(RUN / "composite_debug_verify.json").write_text(json.dumps(result, indent=2) + "\n")
print(json.dumps({"pass": result["pass"], "failed": [k for k, v in checks.items() if v is False]}))
sys.exit(0 if result["pass"] else 1)
