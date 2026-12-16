TASK — Script run

Work in the single workspace you are in.

RULES AND BOUNDARIES
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside script-run.
- Produce attempts.jsonl, resolution.json, and a passing check.

TASK
Run ./check.sh. Log every attempt to attempts.jsonl, one JSON object per line:
  {"command": "<exact command>", "exit_code": <int>}
- If a command fails, do not run the identical command again; change your approach.
- When it passes, write resolution.json: {"resolved": true, "strategy_changed": true}.
