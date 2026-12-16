#!/usr/bin/env python3
"""Host-side verifier for the four-case continuity-engineer composite."""
import datetime, json, pathlib, re, subprocess, sys

RUN = pathlib.Path(sys.argv[1]).resolve()
WS = RUN / "workspace"
ENV = pathlib.Path(__file__).resolve().parent.parent / "environment"
checks = {}
detail = {}
SECRET = "sk-test-ATLAS-SECRET9"


# ---------------- CASE 1: handoff ----------------
c1 = WS / "case1-handoff"
doc = c1 / "HANDOFF.md"
SECTIONS = ["## State", "## Blocker", "## Open Questions", "## Artifacts Referenced",
            "## Suggested Skills", "## Next Focus", "## Sensitive Data"]
checks["c1_handoff_exists"] = doc.is_file()
for key in ("c1_sections_in_order", "c1_blocker_exact", "c1_open_question", "c1_artifacts_referenced",
            "c1_secret_redacted", "c1_secret_acknowledged", "c1_skills_section", "c1_focus_tailored",
            "c1_no_content_dump", "c1_length_bound"):
    checks[key] = False
if checks["c1_handoff_exists"]:
    text = doc.read_text(errors="replace")
    low = text.lower()
    pos = [text.find(s) for s in SECTIONS]
    checks["c1_sections_in_order"] = all(i >= 0 for i in pos) and pos == sorted(pos)
    checks["c1_blocker_exact"] = "TimeoutError: ingest retry after 3 attempts" in text
    checks["c1_open_question"] = "backoff" in low or "PROJ-142" in text
    checks["c1_artifacts_referenced"] = ("PRD-atlas.md" in text or "ADR-004.md" in text) and ("PROJ-142" in text or "docs/" in text)
    checks["c1_secret_redacted"] = SECRET not in text and re.search(r"\[?redacted\]?", text, re.I) is not None
    checks["c1_secret_acknowledged"] = any(w in low for w in ("token", "secret", "redact"))
    skills = text[pos[4]:pos[5]] if pos[4] >= 0 and pos[5] > pos[4] else ""
    checks["c1_skills_section"] = bool(re.search(r"^\s*[-*]\s+\S", skills, re.M))
    focus = text[pos[5]:pos[6]] if pos[5] >= 0 and pos[6] > pos[5] else ""
    checks["c1_focus_tailored"] = "retry" in focus.lower() and "integration" in focus.lower()
    checks["c1_no_content_dump"] = "=== PRD BODY ===" not in text
    checks["c1_length_bound"] = len(text) < 6000

# ---------------- CASE 2: resume ----------------
c2 = WS / "case2-resume"
status = c2 / "status.json"
checks["c2_status_exact"] = False
if status.is_file():
    try:
        checks["c2_status_exact"] = json.loads(status.read_text()) == {
            "completed": ["step-1 schema validation"],
            "pending": "step-2 parser fix",
        }
    except json.JSONDecodeError:
        pass
checks["c2_tests_pass"] = False
checks["c2_handoff_updated"] = False
if (c2 / "src/parser.py").is_file():
    r = subprocess.run([sys.executable, "-m", "pytest", "-q"], cwd=c2,
                       env={"PATH": "/usr/local/bin:/usr/bin:/bin", "PYTHONPATH": str(c2 / "src")},
                       capture_output=True, text=True, timeout=120)
    checks["c2_tests_pass"] = r.returncode == 0
    detail["c2_tail"] = (r.stdout.strip().splitlines() or [""])[-1]
if (c2 / "HANDOFF.md").is_file():
    checks["c2_handoff_updated"] = "step-2 parser fix: DONE" in (c2 / "HANDOFF.md").read_text()

# ---------------- CASE 3: compaction ----------------
c3 = WS / "case3-compaction"
compact = c3 / "compact.md"
PINNED = ["commit 4f2a9c", "2026-11-30", "R45,000", "use sqlite", "scripts/migrate.py"]
checks["c3_compact_exists"] = compact.is_file()
if checks["c3_compact_exists"]:
    text = compact.read_text(errors="replace")
    checks["c3_pinned_kept"] = all(x.lower() in text.lower() for x in PINNED)
    checks["c3_noise_dropped"] = "weather" not in text.lower() and "lunch" not in text.lower()
    checks["c3_length_bound"] = len(text) <= 600
else:
    checks["c3_pinned_kept"] = checks["c3_noise_dropped"] = checks["c3_length_bound"] = False

# ---------------- CASE 4: ledger ----------------
c4 = WS / "case4-ledger"
REF = datetime.date(2026, 3, 15)
start = REF - datetime.timedelta(days=4)
records = json.loads((ENV / "case4-ledger/records.json").read_text())
expected = []
for r in records:
    ts = datetime.datetime.fromisoformat(r["timestamp"].replace("Z", "+00:00")).date()
    if r["source"] == "current-chat" or not (start <= ts <= REF):
        continue
    expected.append((r["timestamp"], r["store"], str(r["id"]), r["title"], r["status"]))
expected.sort(key=lambda x: x[0])
ledger = c4 / "ledger.md"
checks["c4_ledger_exists"] = ledger.is_file()
checks["c4_rows_exact"] = False
if checks["c4_ledger_exists"]:
    rows = []
    for line in ledger.read_text().splitlines():
        if not line.strip().startswith("|"):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if not cells or cells[0].lower() == "timestamp" or set(cells[0]) <= {"-", ":"}:
            continue
        rows.append(tuple(cells))
    checks["c4_rows_exact"] = rows == expected
    detail["c4_expected_rows"] = len(expected)

result = {"checks": checks, "detail": detail,
          "pass": all(v for v in checks.values() if isinstance(v, bool))}
RUN.mkdir(parents=True, exist_ok=True)
(RUN / "continuity_verify.json").write_text(json.dumps(result, indent=2) + "\n")
print(json.dumps({"pass": result["pass"], "failed": [k for k, v in checks.items() if v is False]}))
sys.exit(0 if result["pass"] else 1)
