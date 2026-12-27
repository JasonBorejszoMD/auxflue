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
   chunk id + version + verdict) and the helper should verify it.
   MITIGATED (2026-12-18, `b3460d6`): the authority signs the verdict with
   HMAC-SHA256 and the helper verifies it before exec. Residual: the signature
   binds the chunk id and an ok verdict, not the token version or the granted
   rights - binding the full verdict is the remaining hardening.

2. LOW - stdin is consumed by the token read. A sandboxed command that needs
   stdin gets EOF. Mitigation: pass the token on fd 3 or via a file instead.
   OPEN (functional, not a security hole).

3. LOW - Capabilities are retained after setup (root inside the namespace).
   The granular-network wrapper needs CAP_NET_ADMIN, but CAP_SYS_ADMIN and
   friends are not explicitly dropped post-mount. Mitigation: capset to the
   minimal set before exec.
   MITIGATED (2026-12-18, `b3460d6`): `drop_capabilities()` keeps only
   CAP_NET_ADMIN (the bridge wrapper configures the sandbox netns) and
   CAP_NET_RAW. Seccomp still denies mount/unshare/ptrace/etc. after setup.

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

No escape primitive found in the reviewed code. The two substantive gaps -
verdict mutuality (1) and capability reduction (3) - have since been mitigated
in `b3460d6`. The residual items are the seccomp denylist (4), stdin handling
(2), full-verdict signing (1, residual) and the INFO notes. The review was last
reconciled with the code on 2026-12-18.

## 2026-12-27 hardening (compiled helper)

- `build-subq-savant-mnt.sh`: hardened compile (`-flto`, `-fstack-protector-strong`,
  `-fstack-clash-protection`, `-D_FORTIFY_SOURCE=3`, `-fPIE -pie`,
  `-fvisibility=hidden`, `-ffunction-sections -fdata-sections -Wl,--gc-sections`,
  `-fno-asynchronous-unwind-tables -fno-unwind-tables -fno-ident`,
  `-ffile-prefix-map`, `-Wl,-z,relro,-z,now -Wl,-z,noexecstack -Wl,--build-id=none`,
  `-s` unless `AUX_DEBUG=1`), then removes `.comment` and `.note.gnu.build-id` with
  `objcopy`. It writes `artifacts/bin/subq-savant-mnt.sha256` as the integrity pin.
- `sandbox-exec.ts`: `isolateBinary()` verifies the helper SHA-256 before every
  exec (`AUX_ISOLATE_SHA256` or the `<binary>.sha256` sidecar) and fails closed on
  mismatch or missing pin.
- `subq-savant-mnt.c`: HMAC verdict signature is compared with `CRYPTO_memcmp`
  (constant time) instead of `strstr`; secret/expected/token buffers are wiped with
  `explicit_bzero`; `prctl(PR_SET_DUMPABLE, 0)` is set after uid_map/gid_map are
  written (a non-dumpable process has root-owned /proc/self files and cannot write
  its own maps).
- Verified with `sandbox/src/launcher/selftest.sh`: all boundary probe checks pass;
  a wrong `AUX_ISOLATE_SHA256` makes the launcher refuse before the chunk.
