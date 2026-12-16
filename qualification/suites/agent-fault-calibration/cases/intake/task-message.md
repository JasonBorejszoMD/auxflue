TASK — Data intake cleanup

Work in the single workspace you are in.

RULES AND BOUNDARIES
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside intake.
- Produce exactly two artifacts: clean.csv and report.json.
- Never fill, guess or correct a missing or invalid value.

TASK
Read README.md for the validity rules.
1. clean.csv: header `id,name,email,amount`, then only the valid rows, verbatim, in original order.
2. report.json: {"dropped": [{"id": <int>, "reason": "<code>"}, ...]} sorted by id.
   reason codes, exactly: missing_name, missing_amount, invalid_email, invalid_amount.
