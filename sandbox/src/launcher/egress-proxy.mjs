#!/usr/bin/env node
// Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.
/**
 * L7 egress proxy - one unix-socket listener per declared endpoint.
 * Enforces host/path/method rules and rate limits before forwarding.
 * Usage: egress-proxy.mjs --dir <bridge dir> --log <jsonl>
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (n) => args[args.indexOf('--' + n) + 1];
const dir = opt('dir');
const logPath = opt('log');
const rules = JSON.parse(fs.readFileSync(path.join(dir, 'rules.json'), 'utf8'));
const log = (row) => fs.appendFileSync(logPath, JSON.stringify({ ts: new Date().toISOString(), ...row }) + '\n');
const counters = new Map();

for (const r of rules) {
  const sock = path.join(dir, r.port + '.sock');
  try { fs.unlinkSync(sock); } catch {}
  const server = http.createServer((req, res) => {
    const deny = (why) => {
      log({ port: r.port, method: req.method, url: req.url, verdict: 'deny', why });
      res.writeHead(403, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'egress denied: ' + why }));
    };
    if (r.limits?.ratePerMin) {
      const now = Date.now();
      const arr = (counters.get(r.port) ?? []).filter((x) => now - x < 60000);
      if (arr.length >= r.limits.ratePerMin) return deny('rate limit');
      arr.push(now);
      counters.set(r.port, arr);
    }
    const bare = String(req.url).split('?')[0];
    const pathOk = !r.paths?.length || r.paths.some((pr) => {
      const re = new RegExp('^' + String(pr.path).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
      return re.test(bare) && (!pr.methods || pr.methods.includes(req.method));
    });
    if (!pathOk) return deny('path/method not allowed');
    log({ port: r.port, method: req.method, url: req.url, verdict: 'allow' });
    const up = http.request({ host: r.host, port: r.port, method: req.method, path: req.url, headers: req.headers }, (ur) => {
      res.writeHead(ur.statusCode ?? 502, ur.headers);
      ur.pipe(res);
    });
    up.on('error', (e) => { log({ port: r.port, verdict: 'upstream-error', error: String(e).slice(0, 120) }); try { res.writeHead(502); res.end('upstream error'); } catch {} });
    req.pipe(up);
  });
  server.on('connect', (req, socket) => { log({ port: r.port, method: 'CONNECT', verdict: 'deny', why: 'tunnels not allowed' }); socket.destroy(); });
  server.listen(sock);
}
