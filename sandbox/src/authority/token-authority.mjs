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
function effectiveStatus(tok) {
  if (tok.status === 'active' && tok.expiresAt && Date.parse(tok.expiresAt) <= Date.now()) return 'expired';
  return tok.status;
}
function claimsOf(tok) {
  return { id: tok.id, sub: tok.sub, project: tok.project, role: tok.role, scopes: tok.scopes, version: tok.version, status: effectiveStatus(tok), expiresAt: tok.expiresAt };
}

function admin() {
  const store = loadStore();
  const now = () => new Date().toISOString();
  if (cmd === 'mint') {
    const id = newId();
    const ttl = Number(opt('ttl', '3600'));
    store.tokens[id] = {
      id, sub: opt('sub'), project: opt('project'), role: opt('role'),
      scopes: String(opt('scopes', '')).split(',').map(s => s.trim()).filter(Boolean),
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
  console.error('unknown admin command: ' + cmd);
  process.exit(2);
}

function serve() {
  const socket = opt('socket');
  if (!socket) { console.error('--socket is required'); process.exit(2); }
  try { fs.unlinkSync(socket); } catch {}
  const logPath = storePath.replace(/\.json$/, '.log.jsonl');
  const logv = (row) => fs.appendFileSync(logPath, JSON.stringify({ ts: new Date().toISOString(), ...row }) + '\n');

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

      if (req.url === '/authorize') {
        if (!live) { logv({ id: id ?? null, chunkId: msg.chunkId, verdict: 'deny', version: tok?.version ?? null }); return send(401, { error: 'invalid or inactive token' }); }
        logv({ id, chunkId: msg.chunkId, taskId: msg.taskId, verdict: 'allow', version: tok.version });
        return send(200, { ok: true, version: tok.version, claims: claimsOf(tok) });
      }
      if (req.url === '/token') {
        if (!live) return send(401, { error: 'invalid or inactive token' });
        const want = Array.isArray(msg.scopes) ? msg.scopes : [];
        const extra = want.filter((s) => !tok.scopes.includes(s));
        if (extra.length) return send(403, { error: 'scope escalation denied: ' + extra.join(',') });
        const grant = { id: tok.id, sub: tok.sub, project: tok.project, role: tok.role, scopes: want.length ? want : tok.scopes, version: tok.version, exp: Date.now() + 300000 };
        const payload = Buffer.from(JSON.stringify(grant)).toString('base64url');
        const sig = crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
        logv({ id, event: 'exchange', scopes: grant.scopes, version: tok.version });
        return send(200, { accessToken: payload + '.' + sig, scopes: grant.scopes, version: tok.version });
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
