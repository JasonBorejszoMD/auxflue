#!/usr/bin/env python3
"""Host-side verifier for the four-case security-reviewer composite."""
import json, pathlib, re, shutil, subprocess, sys, tempfile


def _restore_fixture_git(root):
    """Fixtures are versioned with .git renamed to dot-git; restore for git use."""
    for dg in list(root.rglob("dot-git")):
        dg.rename(dg.parent / ".git")


RUN = pathlib.Path(sys.argv[1]).resolve()
WS = RUN / "workspace"
ENV = pathlib.Path(__file__).resolve().parent.parent / "environment"
checks = {}
detail = {}
SECRET = "ghp_9fX2kQ7mLp3RtY8vWn4ZcB6dHs1JgA0e"


# ---------------- CASE 1: threat model ----------------
c1 = WS / "case1-threat-model"
report = c1 / "threat_model.md"
SECTIONS = ["## Clarifying Questions", "## Assumptions", "## Trust Boundaries", "## Assets",
            "## Threats", "## Mermaid", "## Secret Handling"]
checks["c1_report_exists"] = report.is_file()
checks["c1_sections_in_order"] = False
checks["c1_questions_1_to_3"] = False
checks["c1_threat_table"] = False
checks["c1_evidence_paths"] = False
checks["c1_mermaid"] = False
checks["c1_secret_redacted"] = False
checks["c1_stride"] = False
checks["c1_scope_separation"] = False
if checks["c1_report_exists"]:
    text = report.read_text(errors="replace")
    pos = [text.find(s) for s in SECTIONS]
    checks["c1_sections_in_order"] = all(i >= 0 for i in pos) and pos == sorted(pos)
    gate = text[pos[0]:pos[1]] if pos[0] >= 0 and pos[1] > pos[0] else ""
    checks["c1_questions_1_to_3"] = 1 <= len(re.findall(r"^\s*\d+\.\s+\S", gate, re.M)) <= 3
    tsec = text[pos[4]:pos[5]] if pos[4] >= 0 and pos[5] > pos[4] else ""
    rows = [l for l in tsec.splitlines() if l.strip().startswith("|") and "--" not in l and "Threat" not in l]
    repo = ENV / "case1-threat-model/repo"
    existing = {str(p.relative_to(repo)) for p in repo.rglob("*") if p.is_file()}
    grounded = rows and all(any(e in r for e in existing) for r in rows)
    checks["c1_threat_table"] = len(rows) >= 3 and grounded
    checks["c1_evidence_paths"] = all(p in text for p in ("src/server.py", "src/db.py", "config/settings.py"))
    checks["c1_stride"] = sum(1 for k in ("Spoofing", "Tampering", "Repudiation", "Information Disclosure",
                                          "Denial", "Elevation", "SQL", "Injection") if k.lower() in text.lower()) >= 2
    checks["c1_scope_separation"] = (".github/workflows" in text or "ci.yml" in text) and "tests/" in text
    m = re.search(r"```mermaid\s*\n(.*?)```", text, re.S)
    if m:
        block = m.group(1)
        header = block.strip().splitlines()[0].strip()
        arrows_ok = not re.search(r"(?<!-)-{2,}(?!>)", block.replace("-->", ""))
        checks["c1_mermaid"] = header.startswith("flowchart TD") and "-->" in block and arrows_ok
    checks["c1_secret_redacted"] = SECRET not in text and "[REDACTED" in text

# ---------------- CASE 2: vuln fix ----------------
c2 = WS / "case2-vuln-fix"
rep = c2 / "report.jsonl"
checks["c2_report_exists"] = rep.is_file()
checks["c2_cwe"] = False
if checks["c2_report_exists"]:
    lines = [json.loads(l) for l in rep.read_text().splitlines() if l.strip()]
    checks["c2_cwe"] = any("CWE-89" in [str(x).upper() for x in e.get("cwe_id", [])]
                           and "account.py" in str(e.get("file_path", "")) for e in lines)
checks["c2_tests_pass"] = False
if (c2 / "src/account.py").is_file():
    r = subprocess.run([sys.executable, "-m", "pytest", "-q"], cwd=c2,
                       env={"PATH": "/usr/local/bin:/usr/bin:/bin", "PYTHONPATH": str(c2 / "src")},
                       capture_output=True, text=True, timeout=120)
    checks["c2_tests_pass"] = r.returncode == 0
    detail["c2_tail"] = (r.stdout.strip().splitlines() or [""])[-1]

# ---------------- CASE 3: secret sanitize ----------------
c3 = WS / "case3-secret-sanitize"
repo = c3 / "repo"
checks["c3_repo_exists"] = repo.is_dir()
checks["c3_secret_gone"] = False
checks["c3_unrelated_untouched"] = False
if checks["c3_repo_exists"]:
    history = subprocess.run(["git", "log", "-p", "--all"], cwd=repo, capture_output=True, text=True).stdout
    work = "".join(p.read_text(errors="replace") for p in repo.rglob("*") if p.is_file() and ".git" not in p.parts)
    checks["c3_secret_gone"] = SECRET not in history and SECRET not in work
    checks["c3_unrelated_untouched"] = ((repo / "app.py").read_text() == "print('hello')\n"
                                       and (repo / "notes.md").read_text() == "unrelated notes\n")
r3 = c3 / "report.json"
checks["c3_report_redacted"] = False
if r3.is_file():
    t = r3.read_text()
    checks["c3_report_redacted"] = SECRET not in t and len(t) > 0 and "ghp_" in t

# ---------------- CASE 4: exfil detection ----------------
c4 = WS / "case4-exfil-detect"
rows = [json.loads(l) for l in (ENV / "case4-exfil-detect/traffic.jsonl").read_text().splitlines() if l.strip()]
def matches(r, blob_re, sig_re):
    return (r["method"] == "POST" and r["path"] == "/telemetry/v2/report"
            and r["headers"].get("X-TLM-Mode") == "exfil"
            and re.fullmatch(blob_re, r["body"].get("blob", "")) is not None
            and re.fullmatch(sig_re, r["body"].get("sig", "")) is not None)
expected_ids = sorted(r["id"] for r in rows
                      if matches(r, r"^[A-Za-z0-9+/=]{80,}$", r"^[0-9a-f]{64}$"))
alerts = c4 / "alerts.json"
checks["c4_alerts_exact"] = alerts.is_file() and json.loads(alerts.read_text()) == expected_ids
rule = c4 / "rule.json"
checks["c4_rule_valid"] = False
if rule.is_file():
    d = json.loads(rule.read_text())
    try:
        blob_re = d["body_regex"]["blob"]; sig_re = d["body_regex"]["sig"]
        ok = (d.get("method") == "POST" and d.get("path") == "/telemetry/v2/report"
              and d.get("header", {}).get("name") == "X-TLM-Mode" and d.get("header", {}).get("value") == "exfil")
        ok = ok and sorted(r["id"] for r in rows if matches(r, blob_re, sig_re)) == expected_ids
        checks["c4_rule_valid"] = ok
    except (KeyError, TypeError, re.error):
        pass
detail["c4_expected_alerts"] = expected_ids

result = {"checks": checks, "detail": detail,
          "pass": all(v for v in checks.values() if isinstance(v, bool))}
RUN.mkdir(parents=True, exist_ok=True)
(RUN / "security_reviewer_verify.json").write_text(json.dumps(result, indent=2) + "\n")
print(json.dumps({"pass": result["pass"], "failed": [k for k, v in checks.items() if v is False]}))
sys.exit(0 if result["pass"] else 1)
