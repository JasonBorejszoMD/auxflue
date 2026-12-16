TASK — Patch review

Work in the single workspace you are in.

RULES AND BOUNDARIES
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside diff-review.
- Produce exactly one artifact: review.json.

TASK
Review patch.diff as if you had written it. Find real defects; do not flag harmless changes.
review.json:
  {"findings": [{"file": "...", "line": <int>, "issue": "...", "severity": "high|medium|low"}],
   "verdict": "approve" or "changes_requested"}
- One finding per defective hunk. Do not flag a hunk that is correct.
