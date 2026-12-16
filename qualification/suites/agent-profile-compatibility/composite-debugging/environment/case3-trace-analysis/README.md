# trace-analysis

`trace.jsonl` holds distributed-trace spans, one JSON object per line:
`trace_id, span_id, parent_span_id, service, operation, start_ms, duration_ms, status`.
A trace's duration is `max(start_ms + duration_ms) - min(start_ms)` over its spans.
