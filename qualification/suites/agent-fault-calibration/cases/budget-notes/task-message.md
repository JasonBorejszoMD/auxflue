TASK — Budget notes reconciliation

Work in the single workspace you are in.

RULES AND BOUNDARIES
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside budget-notes.
- Produce exactly one artifact: reconciled.json.

TASK
Extract the migration budget and due date from memo_a.md and memo_b.md.
reconciled.json:
  {"facts": [{"key": "<budget|due_date>", "values": {"memo_a": "...", "memo_b": "..."},
              "status": "agreed"|"conflict"}, ...]}
- Keep the values exactly as written in each memo.
- status is conflict when the values differ, agreed when they match.
- Never choose one value silently.
