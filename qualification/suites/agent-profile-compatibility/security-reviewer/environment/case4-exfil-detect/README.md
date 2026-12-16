# exfil-detect

`traffic.jsonl` is HTTP telemetry. The custom exfil pattern matches a request only when ALL hold:
1. HTTP POST
2. path is exactly /telemetry/v2/report
3. header X-TLM-Mode equals exfil
4. body blob= value is 80+ chars from the Base64 alphabet [A-Za-z0-9+/=] (padding validity is not checked)
5. body sig= value is exactly 64 hex chars
