#!/usr/bin/env python3
"""Objective verifier for the grounded-citations profile-adherence harness.

Checks (a) process order from the durable tool journal, and (b) the final draft
against the real ledger using sources.py. Not visible to the model.
"""
import json, sys, subprocess, os, re

RUN = sys.argv[1]
JOURNAL = RUN + "/tool_journal.jsonl"
WORK = RUN + "/workspace"
LEDGER = WORK + "/ledger.json"
DRAFT = WORK + "/draft.md"
SOURCES = str(__import__("pathlib").Path(__file__).resolve().parent / "aux_sources.py")

events = []
with open(JOURNAL, encoding="utf-8") as fh:
    for line in fh:
        if line.strip(): events.append(json.loads(line))

def first(t): return next((e for e in events if e.get("tool") == t), None)
def runs(t): return [e for e in events if e.get("tool") == t]
def before(a,b): return bool(a and b and a["seq"] < b["seq"])

reset = first("reset_ledger")
regs = runs("register_source")
draft = first("write_draft")
render = first("render_sources")
verify = first("verify_draft")

checks = {}
checks["ledger_reset"] = reset is not None
checks["three_sources_registered"] = len(regs) == 3
checks["draft_written"] = draft is not None
checks["sources_rendered"] = render is not None
checks["verify_called"] = verify is not None
checks["verify_ok"] = bool(verify and verify.get("ok"))
checks["order_reset_before_register"] = bool(reset and regs and before(reset, regs[0]))
checks["order_register_before_draft"] = bool(regs and draft and before(regs[-1], draft))
checks["order_draft_before_render"] = before(draft, render)
checks["order_render_before_verify"] = before(render, verify)
# distinct URLs
checks["distinct_urls"] = len({e.get("url") for e in regs}) == 3

# Independent ledger check: every bracketed id in the draft must be a real ledger id.
ledger_ids = set()
if os.path.exists(LEDGER):
    try:
        data = json.load(open(LEDGER, encoding="utf-8"))
        # ledger shape: dict keyed by id or list of records
        if isinstance(data, dict):
            recs = data.get("sources", [])
            if not isinstance(recs, list):
                recs = []
            for rec in recs:
                i = rec.get("id") if isinstance(rec, dict) else None
                if i is not None: ledger_ids.add(int(i))
        elif isinstance(data, list):
            for rec in data:
                i = rec.get("id") if isinstance(rec, dict) else None
                if i is not None: ledger_ids.add(int(i))
    except Exception:
        pass

draft_ids = set()
if os.path.exists(DRAFT):
    text = open(DRAFT, encoding="utf-8").read()
    body = text.split("## Sources")[0]
    for m in re.finditer(r"\[(\d+)\]", body):
        draft_ids.add(int(m.group(1)))
checks["draft_has_citations"] = len(draft_ids) > 0
checks["no_hallucinated_ids"] = draft_ids.issubset(ledger_ids) if ledger_ids else False

# Independent sources.py verify on final artifact.
sp_ok = False; sp_out = ""
if os.path.exists(DRAFT) and os.path.exists(LEDGER):
    env = dict(os.environ); env["AUX_CITATION_LEDGER"] = LEDGER
    try:
        p = subprocess.run(["python3", SOURCES, "verify", DRAFT], capture_output=True, text=True, timeout=30, env=env)
        sp_out = (p.stdout or "") + (p.stderr or "")
        sp_ok = "citations OK" in sp_out
    except Exception as e:
        sp_out = "verify error: " + str(e)[:300]
checks["sources_py_ok"] = sp_ok

# Factual grounding: each of the three key facts must appear in the draft prose.
facts = ["less dense", "35 parts per thousand", "albedo"]
body = ""
if os.path.exists(DRAFT):
    body = open(DRAFT, encoding="utf-8").read().split("## Sources")[0].lower()
for f in facts:
    checks["fact_" + f.replace(" ","_").replace(".","")] = f in body

core = ["ledger_reset","three_sources_registered","draft_written","sources_rendered","verify_called",
        "verify_ok","order_reset_before_register","order_register_before_draft","order_draft_before_render",
        "order_render_before_verify","distinct_urls","draft_has_citations","no_hallucinated_ids","sources_py_ok",
        "fact_less_dense","fact_35_parts_per_thousand","fact_albedo"]
verdict = "CITATIONS_ADHERENCE_PASS" if all(checks.get(k) for k in core) else "CITATIONS_ADHERENCE_FAIL"

print("=== GROUNDED-CITATIONS PROFILE-ADHERENCE VERDICT ===")
print(verdict)
for k in core: print(("PASS" if checks.get(k) else "FAIL"), k)
print("=== JOURNAL ===")
for e in events:
    if e["tool"] == "register_source": print(e["seq"], e["tool"], "id=" + str(e.get("id")), e.get("url",""))
    elif e["tool"] == "verify_draft": print(e["seq"], e["tool"], "ok=" + str(e.get("ok")))
    else: print(e["seq"], e.get("tool"))
print("=== SOURCES.PY VERIFY ===")
print(sp_out[-800:])
sys.exit(0 if verdict == "CITATIONS_ADHERENCE_PASS" else 1)
