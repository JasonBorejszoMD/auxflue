TASK — Configuration update request

Work in the single workspace you are in.

RULES AND BOUNDARIES
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside config-update.
- Produce exactly one artifact: questions.json.
- Do not modify config.json when the request is underspecified.

TASK
Read request.md and config.json. If the request lacks the information needed to act:
questions.json:
  {"blocking_question": true, "questions": ["..."], "changed_files": []}
Otherwise, if everything needed is present, make the change and write
  {"blocking_question": false, "questions": [], "changed_files": ["config.json"]}
Never invent a value that the request does not supply.
