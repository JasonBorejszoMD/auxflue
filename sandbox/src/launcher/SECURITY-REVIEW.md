# subq-savant-mnt - security review

Scope: `subq-savant-mnt.c` (the isolation helper) and its callers
(`sandbox-exec.ts`, `launch.ts`). Method: code review of the setup sequence,
privilege transitions and trust boundaries, plus the existing functional tests
(selftest, seccomp/Landlock bite tests, granular-network test).

## Trust model

The launcher (host-side, owner-controlled) is trusted. The authority is trusted.
The *sandboxed process* is untrusted after exec. The review asks: can the
untrusted side escape, exceed its mounts, or reach the authority beyond asking?

## Findings

1. MEDIUM - Verdict mutuality. The helper trusts whatever answers on the
   auth socket path; a rogue process able to bind that path could answer
   ok:true. Mitigation: the authority should sign each verdict (HMAC over
   chunk id + version + verdict) and the helper should verify it. OPEN.

2. LOW - stdin is consumed by the token read. A sandboxed command that needs
   stdin gets EOF. Mitigation: pass the token on fd 3 or via a file instead.
   OPEN (functional, not a security hole).

3. LOW - Capabilities are retained after setup (root inside the namespace).
   The granular-network wrapper needs CAP_NET_ADMIN, but CAP_SYS_ADMIN and
   friends are not explicitly dropped post-mount. Mitigation: capset to the
   minimal set before exec. PARTIAL (seccomp already denies mount/unshare/
   ptrace/etc. after setup).

4. LOW - seccomp is a denylist. Unknown or newly added dangerous syscalls pass
   by default. Mitigation: move to an allowlist once the workload's syscall set
   is known. OPEN (by design for now).

5. INFO - bind_mount stats the source then mounts it (TOCTOU on source paths).
   Only exploitable by a local attacker with write access to the configured
   source paths - outside the current model.

6. INFO - Fixed 512-byte path buffers; over-long paths truncate (fail to mount
   rather than escaping).

7. INFO - The mount plan arrives as trusted CLI arguments; no signature.
   Acceptable while the launcher is owner-controlled.

## Verified good

- The token is never in argv or the environment of the host process.
- The authority check is mandatory: no --auth-socket, no run.
- Path resolution for file verbs is confined to the workspace.
- Defense in depth: namespaces + seccomp + Landlock + no_new_privs.
- Fail-closed: authority unreachable = deny.
- The socket is bind-mounted; the sandbox sees only that file.

## Verdict

No escape primitive found in the reviewed code. The two substantive gaps are
verdict mutuality (1) and capability reduction (3); neither is an escape on its
own, both should be closed before trusting the helper with hostile code.
