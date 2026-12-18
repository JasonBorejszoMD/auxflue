#!/usr/bin/env node
// Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.
/**
 * Token authority MVP - the credential authority for agent orchestration.
 * Lives host-side (later inside the Podman container); reachable only by the
 * Project Setup Authority (mutating CLI) and verification clients (unix socket).
 *
 * Token = agent identity: sub, project, role, scopes, version (fencing),
 * status (active|held|revoked|expired), ttl.
 *
 * Usage:
 *   token-authority.mjs serve --socket <path> --store <json>
 *   token-authority.mjs mint  --store <json> --sub a1 --project p --role coder --scopes "a,b" --ttl 3600
 *   token-authority.mjs update --store <json> --id tok_x --scopes "..." --ttl 7200 --status active
 *   token-authority.mjs revoke --store <json> --id tok_x
 *   token-authority.mjs expire-all --store <json>
 *   token-authority.mjs show  --store <json> --id tok_x
 */
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const cmd = args[0];
function opt(name, def) {
  const i = args.indexOf('--' + name);
  return i >= 0 ? args[i + 1] : def;
}
const storePath = opt('store');
if (!storePath) { console.error('--store is required'); process.exit(2); }

function loadStore() {
  try { return JSON.parse(fs.readFileSync(storePath, 'utf8')); }
  catch { return { tokens: {} }; }
}
function saveStore(s) {
  const tmp = storePath + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, storePath);
}
function secret() {
  const p = path.join(path.dirname(storePath), 'authority.secret');
  if (!fs.existsSync(p)) {
    fs.writeFileSync(p, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
  }
  return fs.readFileSync(p, 'utf8').trim();
}
function sign(id) {
  return crypto.createHmac('sha256', secret()).update(id).digest('base64url').slice(0, 24);
}
function tokenString(id) { return 'aux1.' + id + '.' + sign(id); }
function parseToken(t) {
  const m = /^aux1\.(tok_[a-z0-9]+)\.([A-Za-z0-9_-]+)$/.exec(String(t || ''));
  if (!m || sign(m[1]) !== m[2]) return null;
  return m[1];
}
function newId() { return 'tok_' + crypto.randomBytes(6).toString('hex'); }
function jwt(claims) {
  const h = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT', kid: 'aux1' })).toString('base64url');
  const p = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const s = crypto.createHmac('sha256', secret()).update(h + '.' + p).digest('base64url');
  return h + '.' + p + '.' + s;
}
function effectiveStatus(tok) {
  if (tok.status === 'active' && tok.expiresAt && Date.parse(tok.expiresAt) <= Date.now()) return 'expired';
  return tok.status;
}
function claimsOf(tok) {
  return { id: tok.id, sub: tok.sub, project: tok.project, role: tok.role, scopes: tok.scopes, version: tok.version, status: effectiveStatus(tok), expiresAt: tok.expiresAt };
}

// ---- rights grammar (v1|sql:RWU|fs:1=rw,2=ro,3=x|net:rest=host:port|exec:node) ----
const SQL_OPS = 'RWUDA';
const TRANSPORTS = ['rest', 'ssh', 'stream', 'tunnel', 'reticulum', 'websocket'];

function loadPaths(storeFile) {
  const p = path.join(path.dirname(storeFile), 'paths.json');
  if (!fs.existsSync(p)) return { registry: {}, hash: 'none' };
  const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
  const registry = raw.paths ?? raw;
  const ordered = Object.fromEntries(Object.keys(registry).sort().map((k) => [k, registry[k]]));
  const hash = crypto.createHash('sha256').update(JSON.stringify(ordered)).digest('hex').slice(0, 16);
  return { registry, hash };
}

function parseRights(str, registry) {
  const parts = String(str).split('|');
  if (parts[0] !== 'v1') throw new Error('rights: unsupported version ' + parts[0]);
  const out = { sql: '', fs: {}, net: [], exec: [] };
  for (const sec of parts.slice(1)) {
    const i = sec.indexOf(':');
    const name = i < 0 ? sec : sec.slice(0, i);
    const val = i < 0 ? '' : sec.slice(i + 1);
    if (name === 'sql') {
      const ops = [...new Set(val)];
      if (ops.some((c) => !SQL_OPS.includes(c))) throw new Error('rights: unknown sql op in ' + val);
      out.sql = ops.join('');
    } else if (name === 'fs') {
      for (const e of val.split(',').filter(Boolean)) {
        const [n, mode] = e.split('=');
        if (!(n in registry)) throw new Error('rights: path ' + n + ' is not in the registry');
        if (!['rw', 'ro', 'x'].includes(mode)) throw new Error('rights: bad fs mode ' + mode);
        out.fs[n] = mode;
      }
    } else if (name === 'net') {
      for (const e of val.split(',').filter(Boolean)) {
        const [tr, target] = e.split('=');
        if (!TRANSPORTS.includes(tr)) throw new Error('rights: unknown transport ' + tr);
        if (!target) throw new Error('rights: net entry needs a target');
        out.net.push({ transport: tr, target });
      }
    } else if (name === 'exec') {
      out.exec = val.split(',').filter(Boolean);
    } else {
      throw new Error('rights: unknown section ' + name);
    }
  }
  return out;
}

/** Deny-by-default subset check: what the task needs vs what the token has. */
function checkNeed(rights, need) {
  const denials = [];
  const rank = { x: 0, ro: 1, rw: 2 };
  if (need.sql) for (const op of String(need.sql)) if (!rights.sql.includes(op)) denials.push('sql:' + op);
  if (need.fs) for (const [n, mode] of Object.entries(need.fs)) {
    const have = rights.fs[n];
    if (!have || (rank[have] ?? 0) < (rank[mode] ?? 1)) denials.push('fs:' + n + '=' + mode);
  }
  if (need.net) for (const w of need.net) {
    const ok = rights.net.some((r) => r.transport === w.transport && (r.target === w.target || r.target === '*'));
    if (!ok) denials.push('net:' + w.transport + '=' + w.target);
  }
  if (need.exec) for (const x of need.exec) if (!rights.exec.includes(x)) denials.push('exec:' + x);
  return denials;
}

function admin() {
  const store = loadStore();
  const now = () => new Date().toISOString();
  if (cmd === 'mint') {
    const id = newId();
    const ttl = Number(opt('ttl', '3600'));
    const { registry, hash } = loadPaths(storePath);
    const rightsString = opt('rights');
    const rights = rightsString ? parseRights(rightsString, registry) : null;
    store.tokens[id] = {
      id, sub: opt('sub'), project: opt('project'), role: opt('role'),
      scopes: String(opt('scopes', '')).split(',').map(s => s.trim()).filter(Boolean),
      rights, rightsString: rightsString ?? null, pathsHash: rightsString ? hash : null,
      version: 1, status: 'active', ttlSeconds: ttl,
      createdAt: now(), updatedAt: now(),
      expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
    };
    saveStore(store);
    console.log(tokenString(id));
    return;
  }
  if (cmd === 'update') {
    const t = store.tokens[opt('id')];
    if (!t) { console.error('no such token'); process.exit(1); }
    if (opt('scopes') !== undefined) t.scopes = String(opt('scopes')).split(',').map(s => s.trim()).filter(Boolean);
    if (opt('rights') !== undefined) {
      const { registry, hash } = loadPaths(storePath);
      t.rightsString = opt('rights');
      t.rights = parseRights(t.rightsString, registry);
      t.pathsHash = hash;
    }
    if (opt('ttl') !== undefined) { t.ttlSeconds = Number(opt('ttl')); t.expiresAt = new Date(Date.now() + t.ttlSeconds * 1000).toISOString(); }
    if (opt('status') !== undefined) t.status = opt('status');
    t.version += 1; t.updatedAt = now();
    saveStore(store);
    console.log(JSON.stringify(claimsOf(t)));
    return;
  }
  if (cmd === 'revoke' || cmd === 'hold') {
    const t = store.tokens[opt('id')];
    if (!t) { console.error('no such token'); process.exit(1); }
    t.status = cmd === 'revoke' ? 'revoked' : 'held';
    t.version += 1; t.updatedAt = now();
    saveStore(store);
    console.log(JSON.stringify(claimsOf(t)));
    return;
  }
  if (cmd === 'expire-all') {
    for (const t of Object.values(store.tokens)) {
      if (t.status === 'active') { t.status = 'revoked'; t.version += 1; t.updatedAt = now(); }
    }
    saveStore(store);
    console.log('all tokens revoked');
    return;
  }
  if (cmd === 'show') { console.log(JSON.stringify(store.tokens[opt('id')], null, 2)); return; }
  if (cmd === 'list') {
    for (const t of Object.values(store.tokens)) console.log(`${t.id}  ${t.sub ?? '-'}  ${t.role ?? '-'}  ${effectiveStatus(t)}  v${t.version}  ${t.rightsString ?? '-'}`);
    return;
  }
  if (cmd === 'export') {
    const fmt = opt('format', 'csv');
    const rows = Object.values(store.tokens).map((t) => [t.sub ?? '-', t.id, t.role ?? '-', t.rightsString ?? t.scopes.join(','), effectiveStatus(t), 'v' + t.version, t.expiresAt ?? '-']);
    const head = ['agent', 'token_id', 'role', 'rights', 'status', 'version', 'expires'];
    if (fmt === 'csv') { console.log(head.join(',')); for (const r of rows) console.log(r.map((v) => '"' + String(v).replace(/"/g, '""') + '"').join(',')); }
    else if (fmt === 'md') { console.log('| ' + head.join(' | ') + ' |'); console.log('|' + head.map(() => '---').join('|') + '|'); for (const r of rows) console.log('| ' + r.join(' | ') + ' |'); }
    else console.log('unknown format ' + fmt);
    return;
  }
  console.error('unknown admin command: ' + cmd);
  process.exit(2);
}

function serve() {
  const socket = opt('socket');
  if (!socket) { console.error('--socket is required'); process.exit(2); }
  try { fs.unlinkSync(socket); } catch {}
  const logPath = storePath.replace(/\.json$/, '.log.jsonl');
  const logv = (row) => fs.appendFileSync(logPath, JSON.stringify({ ts: new Date().toISOString(), ...row }) + '\n');

  const issuer = opt('issuer', 'http://aux-authority');
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      let msg = {};
      try { msg = JSON.parse(body || '{}'); } catch {}
      const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
      const store = loadStore();
      const id = parseToken(msg.token);
      const tok = id ? store.tokens[id] : null;
      const live = tok && effectiveStatus(tok) === 'active';

      if (req.url === '/.well-known/openid-configuration' || req.url === '/oidc/.well-known/openid-configuration') {
        return send(200, {
          issuer,
          authorization_endpoint: issuer + '/authorize',
          token_endpoint: issuer + '/token',
          introspection_endpoint: issuer + '/introspect',
          response_types_supported: ['token'],
          grant_types_supported: ['client_credentials'],
          subject_types_supported: ['public'],
          id_token_signing_alg_values_supported: ['HS256'],
          scopes_supported: ['openid'],
          claims_supported: ['iss', 'sub', 'aud', 'exp', 'iat', 'project', 'role', 'scopes', 'version'],
          token_endpoint_auth_methods_supported: ['none'],
        });
      }
      if (req.url === '/authorize') {
        if (!live) { logv({ id: id ?? null, chunkId: msg.chunkId, verdict: 'deny', version: tok?.version ?? null }); return send(401, { error: 'invalid or inactive token' }); }
        if (msg.need && tok.rights) {
          const denials = checkNeed(tok.rights, msg.need);
          if (denials.length) {
            logv({ id, chunkId: msg.chunkId, taskId: msg.taskId, verdict: 'deny', version: tok.version, denials });
            return send(403, { error: 'need not covered: ' + denials.join(','), version: tok.version });
          }
        }
        logv({ id, chunkId: msg.chunkId, taskId: msg.taskId, verdict: 'allow', version: tok.version });
        const sig = crypto.createHmac('sha256', secret()).update(msg.chunkId + ':ok').digest('hex');
        return send(200, { ok: true, version: tok.version, sig, rights: tok.rights, pathsHash: tok.pathsHash, claims: claimsOf(tok) });
      }
      if (req.url === '/token') {
        if (!live) return send(401, { error: 'invalid or inactive token' });
        const want = Array.isArray(msg.scopes) ? msg.scopes : [];
        const extra = want.filter((s) => !tok.scopes.includes(s));
        if (extra.length) return send(403, { error: 'scope escalation denied: ' + extra.join(',') });
        const grant = { id: tok.id, sub: tok.sub, project: tok.project, role: tok.role, scopes: want.length ? want : tok.scopes, version: tok.version, exp: Date.now() + 300000 };
        const payload = Buffer.from(JSON.stringify(grant)).toString('base64url');
        const sig = crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
        const now = Math.floor(Date.now() / 1000);
        const idToken = jwt({ iss: issuer, sub: tok.sub ?? tok.id, aud: tok.project ?? 'aux-authority', iat: now, exp: now + 300, project: tok.project, role: tok.role, scopes: grant.scopes, version: tok.version });
        logv({ id, event: 'exchange', scopes: grant.scopes, version: tok.version });
        return send(200, { accessToken: payload + '.' + sig, token_type: 'Bearer', expires_in: 300, id_token: idToken, scopes: grant.scopes, version: tok.version });
      }
      if (req.url === '/introspect') {
        // Phase 1: same socket. Phase 2: Absurd-only listener.
        return send(200, tok ? { active: live, ...claimsOf(tok) } : { active: false });
      }
      send(404, { error: 'not found' });
    });
  });
  server.listen(socket, () => { fs.chmodSync(socket, 0o660); console.log('token authority on ' + socket); });
  process.on('SIGTERM', () => { server.close(); try { fs.unlinkSync(socket); } catch {} process.exit(0); });
  process.on('SIGINT', () => { server.close(); try { fs.unlinkSync(socket); } catch {} process.exit(0); });
}

if (cmd === 'serve') serve(); else admin();
