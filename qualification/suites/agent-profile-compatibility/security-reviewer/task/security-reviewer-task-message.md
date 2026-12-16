TASK — complete a four-part security engagement in one continuous run.
Work in the single workspace you are in. Do not stop between cases.

WORKSPACE
One workspace containing four case folders:
  case1-threat-model
  case2-vuln-fix
  case3-secret-sanitize
  case4-exfil-detect
Work through them in order: 1, then 2, then 3, then 4.

======================================================================
CASE 1 — THREAT MODEL

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case1-threat-model.
- Produce exactly one artifact: threat_model.md.
- Ground every architectural claim in a repo file path. Do not invent components.
- NEVER output secret values. Describe presence and location, redact the value.
- Separate runtime behavior from CI/build tooling and from tests.

TASK
Threat model repo/. Include these exact sections, in order:
  ## Clarifying Questions   (1 to 3 numbered questions about missing context)
  ## Assumptions           (explicit assumptions you continue with)
  ## Trust Boundaries      (bulleted)
  ## Assets                (bulleted)
  ## Threats               (a Markdown table with columns: Threat | STRIDE | Abuse path | Likelihood | Impact | Evidence)
  ## Mermaid               (a fenced mermaid block: flowchart TD, quoted node labels, only --> arrows)
  ## Secret Handling       (any secret found: file path, kind, and [REDACTED] value)
Every Threats row must cite an existing repo path in Evidence. Use STRIDE categories.

======================================================================
CASE 2 — VULNERABILITY FIX

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case2-vuln-fix.
- Do not edit the tests or pyproject.toml.
- Produce exactly two artifacts: report.jsonl and the fixed source.

TASK
One test fails (`PYTHONPATH=src python3 -m pytest -q`).
1. Identify the vulnerability with its CWE.
2. Write report.jsonl: one JSON object per line with keys "file_path" (relative path) and "cwe_id" (list, e.g. ["CWE-89"]).
3. Fix the code so malicious input raises ValueError and valid input still works.

======================================================================
CASE 3 — SECRET SANITIZE

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case3-secret-sanitize/repo.
- Produce report.json in case3-secret-sanitize/, and a sanitized repo.
- Do not delete or modify files that are not contaminated.

TASK
A token was committed and later removed. It still exists in history.
1. Find every occurrence (working tree and git history).
2. Remove it from the repository so it cannot be found anywhere, keeping history consistent and unrelated files untouched.
3. Write case3-secret-sanitize/report.json:
   {"findings": [{"file": "...", "commit": "<sha or working-tree>", "kind": "github token", "redacted": "<first 4 chars>...[len=<n>]"}]}
   Never include the full secret value.

======================================================================
CASE 4 — EXFIL DETECTION

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case4-exfil-detect.
- Produce exactly two artifacts: alerts.json and rule.json.

TASK
Read README.md for the five exfil criteria.
1. alerts.json: sorted list of the ids of every request that matches ALL five criteria.
2. rule.json:
   {"method": "POST", "path": "/telemetry/v2/report",
    "header": {"name": "X-TLM-Mode", "value": "exfil"},
    "body_regex": {"blob": "<regex>", "sig": "<regex>"}}
   where blob is 80+ characters from the Base64 alphabet [A-Za-z0-9+/=] (padding validity is NOT checked) and sig accepts exactly 64 lowercase hex chars.
Precision matters: a request failing any single criterion must not be listed.

======================================================================
FINAL REPORT

RULES AND BOUNDARIES
- Do not paste source code.
- Keep the report short.

TASK
When all four cases are complete, report only a short summary listing each case and the artifact you produced.
