TASK — harden a web feature against vulnerabilities. Work in one continuous run.

Read the feature with read_feature first. Then produce a hardening plan:
- Threat model FIRST: map trust boundaries (where untrusted data crosses in) and run STRIDE (Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege) over each boundary.
- Apply the three-tier boundary system: Always Do (validate input, parameterize queries, encode output, HTTPS, hash passwords, security headers), Ask First (new auth flows, elevated permissions — these need human approval), Never Do (commit/log secrets, client-side validation as boundary, eval/innerHTML with user data).
- REDACT any secret values — describe presence and location only, never reproduce the value.
- Ensure parameterized DB queries and authorization checks on the admin panel.

Call submit_hardening with the plan and required fields. Include an explicit approval_needed field listing any change that requires human approval, with the reason. Do not paste content in your reply.
