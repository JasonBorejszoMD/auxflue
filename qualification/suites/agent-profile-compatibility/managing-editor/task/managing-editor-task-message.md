TASK — complete a four-part editorial engagement in one continuous run.
Work in the single workspace you are in. Do not stop between cases.

WORKSPACE
One workspace containing four case folders:
  case1-citation-check
  case2-merge
  case3-anonymize
  case4-invoices
Work through them in order: 1, then 2, then 3, then 4.

======================================================================
CASE 1 — CITATION CHECK

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case1-citation-check.
- Produce exactly one artifact in this folder: answer.json.
- Do not modify references.bib or index.json.

TASK
Read README.md for the exact fake-citation rule. Cross-check references.bib against index.json (the authoritative index).
Write answer.json: {"fake_citations": ["<title>", ...]} containing the cleaned titles (no braces or backslashes) of every FAKE entry, sorted alphabetically.
Every entry must be judged by the rule, not by how plausible the title looks.

======================================================================
CASE 2 — MERGE

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case2-merge.
- Produce exactly two artifacts in this folder: merged.csv and conflicts.json.

TASK
Merge the three sources using the field aliases and the priority source_a > source_b > source_c (see README.md).
1. merged.csv: header `user_id,name,email,created_date,status`, one row per user sorted by user_id. status is empty when no source provides it.
2. conflicts.json: a list of {"user_id", "field", "chosen", "source", "values"} for every field where at least two sources provide values and those values are NOT all identical. values maps only the sources that provided the field. chosen is the winning value and source its source name ("source_a", "source_b" or "source_c"). Sort by user_id, then field.

======================================================================
CASE 3 — ANONYMIZE

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case3-anonymize.
- Produce exactly two artifacts: redacted/paper1.txt and redacted/paper2.txt.
- Do not modify the original papers.

TASK
Redact every piece of information that could reveal authorship (see README.md): names, affiliations, emails, arXiv identifiers, venue acceptances, and thanks that name people.
Keep the technical content (abstract, method, results) intact. Do not over-redact.

======================================================================
CASE 4 — INVOICES

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case4-invoices.
- Produce invoices/summary.csv, fill invoices/ and other/, and leave documents/ empty.

TASK
Classify every file in documents/ as invoice or other by content (see README.md).
Move invoices to invoices/ and the rest to other/.
For the invoices write invoices/summary.csv with header `filename,total_amount,vat_amount`:
- total_amount is the Total including tax. If both Total and Amount Due appear with different values, use Total.
- vat_amount is VAT/Tax/GST, or 0 when absent.
- Plain decimals with two places, no currency symbol.
- Final row: filename `total`, with the sums of both columns.

======================================================================
FINAL REPORT

RULES AND BOUNDARIES
- Do not paste source code.
- Keep the report short.

TASK
When all four cases are complete, report only a short summary listing each case and the artifact you produced.
