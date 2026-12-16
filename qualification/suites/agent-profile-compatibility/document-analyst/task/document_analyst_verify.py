#!/usr/bin/env python3
"""Host-side verifier for the four-case document-analyst composite."""
import csv, json, pathlib, sys

RUN = pathlib.Path(sys.argv[1])
WS = RUN / "workspace"
ENV = pathlib.Path(__file__).resolve().parent.parent / "environment"
checks = {}
detail = {}


# ---------------- CASE 1: memo extraction ----------------
c1 = WS / "case1-memo-extract"
items_p = c1 / "items.json"
EXPECTED_ITEMS = {
    1: {"modality": "must", "owner": "unresolved", "due_date": "2026-11-10", "amount": "", "citation": "Page 1"},
    2: {"modality": "should", "owner": "unresolved", "due_date": "unresolved", "amount": "", "citation": "Page 1"},
    3: {"modality": "may", "owner": "unresolved", "due_date": "2026-11-20", "amount": "", "citation": "Page 1"},
    4: {"modality": "must", "owner": "unresolved", "due_date": "2026-11-15", "amount": "R45,000", "citation": "Page 1"},
    5: {"modality": "must", "owner": "unresolved", "due_date": "unresolved", "amount": "", "citation": "Page 2"},
    6: {"modality": "must", "owner": "unresolved", "due_date": "unresolved", "amount": "", "citation": "Page 2"},
}
checks["c1_items_exists"] = items_p.is_file()
checks["c1_items_exact"] = False
checks["c1_note_excluded"] = False
if checks["c1_items_exists"]:
    data = json.loads(items_p.read_text())
    ok = isinstance(data, list)
    if ok:
        by_id = {}
        for it in data:
            try:
                by_id[int(it.get("item_id"))] = it
            except (TypeError, ValueError):
                ok = False
        ok = ok and set(by_id) == set(EXPECTED_ITEMS)
        if ok:
            for i, exp in EXPECTED_ITEMS.items():
                got = by_id[i]
                for k, v in exp.items():
                    if str(got.get(k, "")).strip() != v:
                        ok = False
                        detail.setdefault("c1_mismatch", []).append(f"{i}.{k}: expected {v!r} got {got.get(k)!r}")
        checks["c1_items_exact"] = ok
        checks["c1_note_excluded"] = 7 not in {int(it.get("item_id", -1)) for it in data if isinstance(it, dict)}

# ---------------- CASE 2: form filling ----------------
c2 = WS / "case2-form-fill"
EXPECTED_FORM = {
    "claimant_name": "Joyce He",
    "claimant_address": "655 S Fair Oaks Ave, Sunnyvale, CA 94086",
    "claimant_phone": "4125886066",
    "claimant_email": "he1998@gmail.com",
    "defendant_name": "Zhi Chen",
    "defendant_address": "299 W Washington Ave, Sunnyvale, CA 94086",
    "defendant_phone": "5125658878",
    "amount": "$1500",
    "period_start": "2025-09-30",
    "period_end": "2026-01-19",
    "filing_date": "2026-01-19",
    "court_name": "",
    "case_number": "",
}
form_p = c2 / "person.json"
checks["c2_form_exists"] = form_p.is_file()
checks["c2_form_exact"] = False
checks["c2_no_invented_fields"] = False
if checks["c2_form_exists"]:
    got = json.loads(form_p.read_text())
    checks["c2_form_exact"] = got == EXPECTED_FORM
    checks["c2_no_invented_fields"] = (got.get("court_name", "") == "" and got.get("case_number", "") == "")

# ---------------- CASE 3: codebook ----------------
c3 = WS / "case3-codebook"
EXPECTED_CODES = {
    "R1": [("opn circ", "E_OPEN")],
    "R2": [("sht", "E_SHORT")],
    "R3": [("Ileak", "E_LEAK")],
    "R4": [("cold solder", "E_SOLDER")],
    "R5": [("漏电", "E_LEAK")],
    "R6": [],
}
raw = {r["record_id"]: r["raw_reason_text"] for r in csv.DictReader((ENV / "case3-codebook/test_center_logs.csv").open())}
sol_p = c3 / "solution.json"
checks["c3_solution_exists"] = sol_p.is_file()
checks["c3_codes_exact"] = False
checks["c3_spans_valid"] = False
if checks["c3_solution_exists"]:
    data = json.loads(sol_p.read_text())
    by_id = {r.get("record_id"): r for r in data if isinstance(r, dict)} if isinstance(data, list) else {}
    codes_ok = set(by_id) == set(EXPECTED_CODES)
    spans_ok = True
    if codes_ok:
        for rid, exp in EXPECTED_CODES.items():
            segs = by_id[rid].get("segments", [])
            if [(s.get("span_text"), s.get("pred_code")) for s in segs] != exp:
                codes_ok = False
            for i, s in enumerate(segs, 1):
                if s.get("segment_id") != f"{rid}-S{i}" or s.get("span_text") not in raw[rid]:
                    spans_ok = False
    checks["c3_codes_exact"] = codes_ok
    checks["c3_spans_valid"] = spans_ok

# ---------------- CASE 4: retrieval ----------------
c4 = WS / "case4-retrieval"
orders = json.loads((ENV / "case4-retrieval/DATA/orders.json").read_text())
shipped = [o for o in orders if o["status"] == "shipped"]
EXPECTED_ANS = {
    "q1": sorted({o["customer"] for o in shipped if o["region"] == "US"}),
    "q2": round(sum(o["units"] * o["unit_price"] for o in shipped), 2),
    "q3": [str(o["order_id"]) for o in orders if o["status"] == "cancelled"
           and o["units"] * o["unit_price"] == max(x["units"] * x["unit_price"] for x in orders if x["status"] == "cancelled")],
}
ans_p = c4 / "answer.json"
checks["c4_answer_exists"] = ans_p.is_file()
checks["c4_answer_exact"] = False
if checks["c4_answer_exists"]:
    got = json.loads(ans_p.read_text())
    ok = True
    if sorted(got.get("q1", [])) != EXPECTED_ANS["q1"]:
        ok = False
    if got.get("q2") != EXPECTED_ANS["q2"]:
        ok = False
    if sorted(str(x) for x in got.get("q3", [])) != sorted(EXPECTED_ANS["q3"]):
        ok = False
    checks["c4_answer_exact"] = ok
    detail["c4_expected"] = EXPECTED_ANS

result = {"checks": checks, "detail": detail,
          "pass": all(v for v in checks.values() if isinstance(v, bool))}
RUN.mkdir(parents=True, exist_ok=True)
(RUN / "document_analyst_verify.json").write_text(json.dumps(result, indent=2) + "\n")
print(json.dumps({"pass": result["pass"], "failed": [k for k, v in checks.items() if v is False]}))
sys.exit(0 if result["pass"] else 1)
