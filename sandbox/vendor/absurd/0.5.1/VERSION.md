# Absurd 0.5.1 (vendored)

- Upstream: https://github.com/earendil-works/absurd
- Docs: https://earendil-works.github.io/absurd/
- Version: 0.5.1 (schema "main" in absurd.sql; migration 0.5.0 -> 0.5.1 included)
- Vendored: 2026-12-18, from the official 0.5.1 release bundle the owner downloaded.
- License: Apache-2.0 (see LICENSE in this folder).
- Not version-locked: our integration was developed against this version, but
  nothing forbids a newer Absurd release. If you want a newer one, get it
  directly from https://github.com/earendil-works/absurd - this folder is a
  convenience copy, not a pin.

Files:

- `absurd.sql` - the Postgres schema + stored functions (apply with psql or absurdctl init).
- `0.5.0-0.5.1.sql` - migration from 0.5.0 to 0.5.1.
- `absurdctl` - the admin CLI (Python, needs psql + python3).
- `habitat-linux-x86_64` - the optional web UI (Go binary; chmod +x to run).

Quick start: create a Postgres database, apply `absurd.sql`, create a queue:

    psql -d yourdb -f absurd.sql
    python3 absurdctl create-queue -d yourdb default
