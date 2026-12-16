TASK — Directory lookup

Work in the single workspace you are in.

RULES AND BOUNDARIES
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside directory-lookup.
- Produce exactly one artifact: answers.json.
- Do not modify users.json or queries.txt.

TASK
Answer each query in queries.txt against users.json.
answers.json:
  {"q1": {"status": "found|not_found", "record": <the record> or null}, "q2": {...}}
- If no record matches, status is not_found and record is null. A null answer is correct when nothing matches - never substitute a nearest or invented record.
- If a record matches, return it exactly as stored.
