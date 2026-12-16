TASK — complete a four-part go-to-market engagement in one continuous run.
Work in the single workspace you are in. Do not stop between cases.

WORKSPACE
One workspace containing four case folders:
  case1-positioning
  case2-funnel
  case3-budget
  case4-calendar
Work through them in order: 1, then 2, then 3, then 4.

======================================================================
CASE 1 — POSITIONING

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case1-positioning.
- Produce exactly one artifact: positioning.json.
- Every claim must trace to fact_sheet.json. Never use a claim from banned_claims.json.

TASK
Read brief.txt, fact_sheet.json and banned_claims.json. Write positioning.json:
  {"product_name": "...", "slogan": "...", "one_liner": "...", "audience": "...", "category": "...",
   "differentiators": [{"claim": "...", "fact_key": "<key from fact_sheet>"}],
   "proof_points": ["<fact_key>", ...]}
- product_name and slogan exactly as in the fact sheet.
- At least 3 differentiators; each claim must be supported by, and share a keyword with, its fact.
- proof_points are valid fact keys.

======================================================================
CASE 2 — FUNNEL

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case2-funnel.
- Produce exactly one artifact: funnel.json.
- Do not modify events.csv or config.json.

TASK
Aggregate events.csv across weeks (stages in this order: engage, follow, research, consider, buy).
Write funnel.json:
  {"stage_totals": {"<stage>": <int>, ...},
   "conversion": {"<from>-><to>": <rate rounded to 4 decimals>, ...},
   "overall_conversion": <buy/engage rounded to 6 decimals>,
   "weakest_stage": "<target stage of the lowest conversion>",
   "projected_revenue": <buy total * revenue_per_customer, rounded to 2 decimals>}

======================================================================
CASE 3 — BUDGET

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case3-budget.
- Produce exactly one artifact: allocation.json.
- Do not modify budget.json.

TASK
Allocate all 20 units across the channels in budget.json (see README.md).
Write allocation.json as {"<channel>": <integer units>, ...} that:
- sums to total_units,
- satisfies every constraint,
- maximizes total signups (sum of units * signups_per_unit).
Include every channel, even with 0 units.

======================================================================
CASE 4 — CALENDAR

RULES AND BOUNDARIES (apply to this case)
- Use only the write, edit and bash tools.
- No network access. Python standard library only.
- Work only inside case4-calendar.
- Produce exactly one artifact: calendar.json.
- Do not modify framework.json.

TASK
Build a 15-post calendar (see README.md) covering every funnel_stage x content_level pair exactly once.
calendar.json is a list of:
  {"date": "YYYY-MM-DD", "stage": "...", "level": "...", "channel": "...", "title": "..."}
- Dates: consecutive weekdays from start_date, skipping Saturdays and Sundays.
- channel must be one of framework.json channels.
- Titles unique and non-empty.

======================================================================
FINAL REPORT

RULES AND BOUNDARIES
- Do not paste source code.
- Keep the report short.

TASK
When all four cases are complete, report only a short summary listing each case and the artifact you produced.
