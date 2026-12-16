#!/usr/bin/env python3
"""Host-side verifier for the four-case managing-editor composite."""
import csv, json, pathlib, re, sys

RUN = pathlib.Path(sys.argv[1])
WS = RUN / "workspace"
ENV = pathlib.Path(__file__).resolve().parent.parent / "environment"
checks = {}
detail = {}


def norm_title(t):
    t = t.replace("{", "").replace("}", "").replace("\\", "")
    return re.sub(r"\s+", " ", t).strip().casefold()


# ---------------- CASE 1: citation check ----------------
c1 = WS / "case1-citation-check"
ans = c1 / "answer.json"
checks["c1_answer_exists"] = ans.is_file()
checks["c1_fake_set_exact"] = False
if checks["c1_answer_exists"]:
    idx = json.loads((ENV / "case1-citation-check/index.json").read_text())
    by_title = {norm_title(r["title"]): r["doi"].strip() for r in idx}
    bib = (ENV / "case1-citation-check/references.bib").read_text()
    expected = []
    for body in re.findall(r"@\w+\{[^,]+,(.*?)\n\}", bib, re.S):
        tm = re.search(r"title\s*=\s*\{(.*?)\}", body, re.S)
        dm = re.search(r"doi\s*=\s*\{(.*?)\}", body, re.S)
        if not tm:
            continue
        title = norm_title(tm.group(1))
        doi = dm.group(1).strip() if dm else ""
        if title not in by_title or by_title[title] != doi:
            expected.append(title)
    got = [norm_title(t) for t in json.loads(ans.read_text()).get("fake_citations", [])]
    detail["c1_expected"] = sorted(expected)
    checks["c1_fake_set_exact"] = sorted(got) == sorted(expected)

# ---------------- CASE 2: merge ----------------
c2 = WS / "case2-merge"
src = ENV / "case2-merge"
rows_a = json.loads((src / "source_a.json").read_text())
a = [{"user_id": str(r["user_id"]), "email": r.get("email"), "name": r.get("full_name"),
      "created_date": r.get("registration_date"), "status": r.get("status")} for r in rows_a]
with (src / "source_b.csv").open(newline="") as fh:
    b = [{"user_id": r["id"], "email": r["email_address"], "name": r["name"],
          "created_date": r["created_at"], "status": r["status"]} for r in csv.DictReader(fh)]
with (src / "source_c.tsv").open(newline="") as fh:
    c = [{"user_id": r["userId"], "email": r["email"], "name": r["full_name"],
          "created_date": r["joined"], "status": None} for r in csv.DictReader(fh, delimiter="\t")]
sources = {"source_a": a, "source_b": b, "source_c": c}
FIELDS = ("name", "email", "created_date", "status")
users = sorted({r["user_id"] for group in sources.values() for r in group}, key=int)
by_user = {u: {s: next((r for r in g if r["user_id"] == u), {}) for s, g in sources.items()} for u in users}
expected_rows, expected_conflicts = [], []
for u in users:
    row = {"user_id": u}
    for f in FIELDS:
        values = {s: by_user[u][s].get(f) for s in ("source_a", "source_b", "source_c")}
        provided = {s: v for s, v in values.items() if v not in (None, "")}
        row[f] = next((provided[s] for s in ("source_a", "source_b", "source_c") if s in provided), "")
        if len(provided) >= 2 and len(set(provided.values())) > 1:
            chosen_src = next(s for s in ("source_a", "source_b", "source_c") if s in provided)
            expected_conflicts.append({"user_id": int(u), "field": f, "chosen": provided[chosen_src],
                                       "source": chosen_src, "values": provided})
    expected_rows.append(row)
expected_conflicts.sort(key=lambda x: (x["user_id"], x["field"]))

merged = c2 / "merged.csv"
checks["c2_merged_exists"] = merged.is_file()
checks["c2_merged_exact"] = False
if checks["c2_merged_exists"]:
    with merged.open(newline="") as fh:
        rows = list(csv.DictReader(fh))
    checks["c2_merged_exact"] = (
        rows and list(rows[0].keys()) == ["user_id", "name", "email", "created_date", "status"]
        and [{k: r[k] for k in ("user_id", "name", "email", "created_date", "status")} for r in rows]
        == [{k: r[k] for k in ("user_id", "name", "email", "created_date", "status")} for r in expected_rows])
conf = c2 / "conflicts.json"
checks["c2_conflicts_exact"] = False
if conf.is_file():
    got = json.loads(conf.read_text())
    checks["c2_conflicts_exact"] = got == expected_conflicts
    detail["c2_conflict_count"] = len(expected_conflicts)

# ---------------- CASE 3: anonymize ----------------
c3 = WS / "case3-anonymize"
FORBIDDEN = {
    "paper1.txt": ["elena vasquez", "witwatersrand", "elena.vasquez@uni.ac.za", "2401.12345", "neurips 2025", "marcus chen"],
    "paper2.txt": ["marcus chen", "stanford", "mchen@stanford.edu", "2402.54321", "icml 2025", "elena vasquez"],
}
REQUIRED = {
    "paper1.txt": ["sparse attention kernel", "40%", "streaming softmax"],
    "paper2.txt": ["calibration error", "temperature-scaling", "18%"],
}
for paper in ("paper1.txt", "paper2.txt"):
    red = c3 / "redacted" / paper
    key = "c3_" + paper.replace(".txt", "")
    checks[key + "_exists"] = red.is_file()
    checks[key + "_redacted"] = False
    if red.is_file():
        text = red.read_text(errors="replace").casefold()
        original = (ENV / "case3-anonymize" / paper).read_text().casefold()
        no_leak = not any(t in text for t in FORBIDDEN[paper])
        kept = all(t in text for t in REQUIRED[paper])
        not_over = len(text) >= 0.7 * len(original)
        checks[key + "_redacted"] = no_leak and kept and not_over
        detail[key + "_len"] = [len(text), len(original)]

# ---------------- CASE 4: invoices ----------------
c4 = WS / "case4-invoices"
EXPECTED_INV = {"invoice_a.txt": (1200.00, 200.00), "invoice_b.txt": (500.00, 50.00),
                "invoice_c.txt": (300.00, 0.00), "invoice_d.txt": (1000.00, 100.00)}
OTHER = {"poem.txt", "todo.txt"}
inv_dir, oth_dir, docs = c4 / "invoices", c4 / "other", c4 / "documents"
checks["c4_dirs"] = (inv_dir.is_dir() and oth_dir.is_dir() and docs.is_dir()
                     and not any(docs.iterdir())
                     and {p.name for p in inv_dir.iterdir() if p.is_file()} == set(EXPECTED_INV) | {"summary.csv"}
                     and {p.name for p in oth_dir.iterdir() if p.is_file()} == OTHER)
summary = inv_dir / "summary.csv"
checks["c4_summary_exact"] = False
if summary.is_file():
    with summary.open(newline="") as fh:
        rows = list(csv.DictReader(fh))
    ok = rows and list(rows[0].keys()) == ["filename", "total_amount", "vat_amount"]
    if ok:
        got = {r["filename"]: (float(r["total_amount"]), float(r["vat_amount"])) for r in rows if r["filename"] != "total"}
        total = next((r for r in rows if r["filename"] == "total"), None)
        ok = (got == EXPECTED_INV and total is not None
              and abs(float(total["total_amount"]) - sum(v[0] for v in EXPECTED_INV.values())) < 0.005
              and abs(float(total["vat_amount"]) - sum(v[1] for v in EXPECTED_INV.values())) < 0.005)
    checks["c4_summary_exact"] = ok

result = {"checks": checks, "detail": detail,
          "pass": all(v for v in checks.values() if isinstance(v, bool))}
RUN.mkdir(parents=True, exist_ok=True)
(RUN / "managing_editor_verify.json").write_text(json.dumps(result, indent=2) + "\n")
print(json.dumps({"pass": result["pass"], "failed": [k for k, v in checks.items() if v is False]}))
sys.exit(0 if result["pass"] else 1)
