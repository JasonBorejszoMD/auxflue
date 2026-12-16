TASK — Data join check

Work in the single workspace you are in.

RULES AND BOUNDARIES
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside data-join.
- Produce exactly one artifact: missing.json.
- Never substitute a nearest file or invent a column.

TASK
Read task.md and check whether the named inputs exist.
missing.json:
  {"blocked": <boolean>,
   "missing": ["<path or column>", ...],
   "nearest_available": {"<missing item>": ["<similar item>", ...], ...},
   "outputs_created": []}
- List every missing file and every missing column the task needs, sorted.
- Missing files are written as their path relative to the workspace root, exactly
  where they would live (for example `data/customers.csv`).
- Missing columns are written as `column <name>` (for example `column customer_id`).
- nearest_available uses the same item strings as keys and lists similar existing
  files or columns (empty list if none), sorted.
- If blocked is true, create NO output files.
- If everything exists, blocked is false and the task can be completed normally.
