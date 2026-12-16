# codebook

Normalize each `raw_reason_text` in `test_center_logs.csv` to codes from `data/codebook.json`.
Write `solution.json` as a list of records:
{"record_id": "...", "segments": [{"segment_id": "<record_id>-S1", "span_text": "...", "pred_code": "..."}]}
- segment_id starts at 1 per record.
- span_text must be an exact substring of raw_reason_text.
- A record with no defect reason has an empty segments list.
