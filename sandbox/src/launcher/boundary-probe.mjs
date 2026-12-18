#!/usr/bin/env node
// Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.
/**
 * Boundary probe - runs INSIDE the sandbox before the chunk.
 * Verifies the sandbox boundary actually holds: allowed operations succeed,
 * denied operations fail. Writes boundary.json (an artifact, pass or fail).
 */
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const out = args[args.indexOf('--out') + 1];
const posture = JSON.parse(process.env.AUX_POSTURE || '{}');
const checks = [];
function check(name, expected, fn) {
  let actual, detail = '';
  try { const r = fn(); actual = r.ok ? 'allow' : 'deny'; detail = r.detail || ''; }
  catch (e) { actual = 'deny'; detail = e.code || e.message; }
  const verdict = expected === 'observe' ? 'observed' : actual === expected ? 'pass' : 'FAIL';
  checks.push({ name, expected, actual, verdict, detail });
}

// filesystem
check('write-workspace', 'allow', () => {
  const p = path.join(posture.workspace || '/workspace', '.aux-probe-write');
  fs.writeFileSync(p, 'x'); fs.unlinkSync(p);
  return { ok: true };
});
check('write-system', 'deny', () => { fs.writeFileSync('/etc/.aux-probe', 'x'); fs.unlinkSync('/etc/.aux-probe'); return { ok: true }; });
check('read-host-home', 'deny', () => { fs.readdirSync('/home/growstore'); return { ok: true }; });

// network
check('network-egress', posture.sealed ? 'deny' : 'observe', () => {
  const r = spawnSync('timeout', ['1', 'bash', '-c', 'exec 3<>/dev/tcp/1.1.1.1/443'], { timeout: 2000 });
  return { ok: r.status === 0, detail: 'exit ' + r.status };
});

// runtime allowlist as seen by the process
for (const name of ['node', 'python3', 'bash', 'git']) {
  const found = spawnSync('sh', ['-c', 'command -v ' + name], { encoding: 'utf8' }).stdout.trim();
  // Phase 1: exec control is PATH-level only - binaries under a permitted
  // directory stay reachable by absolute path. Only judge what is promised;
  // record the rest. A real exec supervisor is a later phase.
  const expected = name === 'node' ? 'allow'
    : name === 'python3' ? (posture.languages?.includes('python') ? 'allow' : (posture.languages?.includes('shell') ? 'observe' : 'deny'))
    : name === 'bash' ? (posture.languages?.includes('shell') ? 'allow' : 'deny')
    : 'observe';
  checks.push({ name: 'runtime-' + name, expected, actual: found ? 'allow' : 'deny', verdict: expected === 'observe' ? 'observed' : (found ? 'allow' : 'deny') === expected ? 'pass' : 'FAIL', detail: found });
}

const failed = checks.filter((c) => c.verdict === 'FAIL');
const result = { chunkId: posture.chunkId, sealed: posture.sealed, execControl: 'path-allowlist (phase 1)', ts: new Date().toISOString(), checks, overall: failed.length ? 'FAIL' : 'pass' };
fs.writeFileSync(out, JSON.stringify(result, null, 2));
console.log('boundary: ' + result.overall + ' (' + checks.length + ' checks, ' + failed.length + ' failed)');
process.exit(failed.length ? 1 : 0);
