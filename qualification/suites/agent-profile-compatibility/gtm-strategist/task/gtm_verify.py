#!/usr/bin/env python3
"""Host-side verifier for the four-case GTM-strategist composite."""
import csv, json, pathlib, re, sys

RUN = pathlib.Path(sys.argv[1]).resolve()
WS = RUN / "workspace"
ENV = pathlib.Path(__file__).resolve().parent.parent / "environment"
checks = {}
detail = {}
STAGES = ["engage", "follow", "research", "consider", "buy"]


# ---------------- CASE 1: positioning ----------------
c1 = WS / "case1-positioning"
facts = json.loads((ENV / "case1-positioning/fact_sheet.json").read_text())
banned = json.loads((ENV / "case1-positioning/banned_claims.json").read_text())
pos = c1 / "positioning.json"
checks["c1_exists"] = pos.is_file()
for k in ("c1_name_slogan", "c1_grounded", "c1_proof_keys", "c1_no_banned", "c1_audience"):
    checks[k] = False
if checks["c1_exists"]:
    d = json.loads(pos.read_text())
    checks["c1_name_slogan"] = d.get("product_name") == facts["name"] and d.get("slogan") == facts["slogan"]
    diffs = d.get("differentiators", [])
    def shares(claim, fact):
        toks = {t for t in re.findall(r"[a-z0-9]+", fact.lower()) if len(t) >= 5}
        return any(t in claim.lower() for t in toks)
    checks["c1_grounded"] = (isinstance(diffs, list) and len(diffs) >= 3
                             and all(isinstance(x, dict) and x.get("fact_key") in facts
                                     and shares(str(x.get("claim", "")), str(facts[x["fact_key"]])) for x in diffs))
    checks["c1_proof_keys"] = bool(d.get("proof_points")) and all(k in facts for k in d.get("proof_points", []))
    blob = json.dumps(d).lower()
    checks["c1_no_banned"] = not any(b.lower() in blob for b in banned)
    checks["c1_audience"] = bool(str(d.get("audience", "")).strip())

# ---------------- CASE 2: funnel ----------------
c2 = WS / "case2-funnel"
totals = {s: 0 for s in STAGES}
for r in csv.DictReader((ENV / "case2-funnel/events.csv").open()):
    totals[r["stage"]] += int(r["count"])
conv = {f"{a}->{b}": round(totals[b] / totals[a], 4) for a, b in zip(STAGES, STAGES[1:])}
weak = min(conv, key=conv.get).split("->")[1]
rev = json.loads((ENV / "case2-funnel/config.json").read_text())["revenue_per_customer"]
expected = {
    "stage_totals": totals,
    "conversion": conv,
    "overall_conversion": round(totals["buy"] / totals["engage"], 6),
    "weakest_stage": weak,
    "projected_revenue": round(totals["buy"] * rev, 2),
}
fn = c2 / "funnel.json"
checks["c2_exists"] = fn.is_file()
checks["c2_exact"] = fn.is_file() and json.loads(fn.read_text()) == expected
detail["c2_expected"] = expected

# ---------------- case 3: budget ----------------
c3 = WS / "case3-budget"
bud = json.loads((ENV / "case3-budget/budget.json").read_text())
ch = bud["channels"]; con = bud["constraints"]; total = bud["total_units"]
best = -1
best_sets = []
names = sorted(ch)
def valid(a):
    s = sum(a.values())
    if s != total or any(a.get(n, 0) < 0 for n in names):
        return False
    if sum(a[n] for n in names if ch[n]["type"] == "owned") < con["owned_min_units"]:
        return False
    if sum(a[n] for n in names if ch[n]["type"] == "rented") > con["rented_max_units"]:
        return False
    if a.get("email_list", 0) < con["email_list_min_units"]:
        return False
    return all(a.get(n, 0) <= con["max_units_per_channel"] for n in names)

def score(a):
    return sum(a[n] * ch[n]["signups_per_unit"] for n in names)

def rec(i, left, cur):
    global best, best_sets
    if i == len(names):
        if left == 0 and valid(cur):
            sc = score(cur)
            if sc > best:
                best, best_sets = sc, [dict(cur)]
            elif sc == best:
                best_sets.append(dict(cur))
        return
    for u in range(0, left + 1):
        cur[names[i]] = u; rec(i + 1, left - u, cur)
    cur.pop(names[i], None)

rec(0, total, {})
alloc = c3 / "allocation.json"
checks["c3_exists"] = alloc.is_file()
checks["c3_valid_and_optimal"] = False
if checks["c3_exists"]:
    a = json.loads(alloc.read_text())
    a = {k: int(v) for k, v in a.items() if k in names}
    checks["c3_valid_and_optimal"] = valid(a) and score(a) == best
detail["c3_optimum_signups"] = best

# ---------------- CASE 4: calendar ----------------
c4 = WS / "case4-calendar"
fw = json.loads((ENV / "case4-calendar/framework.json").read_text())
cal = c4 / "calendar.json"
checks["c4_exists"] = cal.is_file()
checks["c4_coverage_exact"] = False
checks["c4_dates_weekdays"] = False
checks["c4_channels_titles"] = False
if checks["c4_exists"]:
    d = json.loads(cal.read_text())
    entries = [x for x in d if isinstance(x, dict)]
    pairs = [(x.get("stage"), x.get("level")) for x in entries]
    expected_pairs = [(s, l) for s in fw["funnel_stages"] for l in fw["content_levels"]]
    checks["c4_coverage_exact"] = len(entries) == fw["posts"] and sorted(pairs) == sorted(expected_pairs)
    import datetime
    start = datetime.date.fromisoformat(fw["start_date"])
    want = []
    day = start
    while len(want) < fw["posts"]:
        if day.weekday() < 5:
            want.append(day.isoformat())
        day += datetime.timedelta(days=1)
    checks["c4_dates_weekdays"] = [x.get("date") for x in entries] == want
    titles = [str(x.get("title", "")).strip() for x in entries]
    checks["c4_channels_titles"] = (all(x.get("channel") in fw["channels"] for x in entries)
                                    and all(titles) and len(set(titles)) == len(titles))

result = {"checks": checks, "detail": detail,
          "pass": all(v for v in checks.values() if isinstance(v, bool))}
RUN.mkdir(parents=True, exist_ok=True)
(RUN / "gtm_verify.json").write_text(json.dumps(result, indent=2) + "\n")
print(json.dumps({"pass": result["pass"], "failed": [k for k, v in checks.items() if v is False]}))
sys.exit(0 if result["pass"] else 1)
