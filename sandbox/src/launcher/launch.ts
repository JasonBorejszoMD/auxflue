/**
 * Sandbox launcher - materializes a SandboxPolicy into a real sandbox.
 * Phase 1: bwrap enters the namespaces; every policy decision is made here.
 * Spec: /srv/auxilium/projects/SATOR/AGENT-SANDBOX-SPEC-DRAFT-20261216.md
 *
 * Usage:
 *   node launch.ts --profile standard --token <tok|@file> --socket <unix> \
 *     --chunk chunk-001 --task task-001 --artifacts <dir> --workspace <dir> \
 *     -- node script.mjs arg1
 */
import { spawnSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { resolvePolicy, validatePolicy, type Profile, type SandboxPolicy } from './policy.ts';
import { TokenClient } from './token-client.ts';

const argv = process.argv.slice(2);
function opt(name: string, def?: string): string | undefined {
  const i = argv.indexOf('--' + name);
  return i >= 0 ? argv[i + 1] : def;
}
function optAll(name: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < argv.length; i++) if (argv[i] === '--' + name) out.push(argv[i + 1]);
  return out;
}
const sep = argv.indexOf('--');
const cmd = sep >= 0 ? argv.slice(sep + 1) : [];
const profile = (opt('profile', 'standard') as Profile);
const workspace = path.resolve(opt('workspace', process.cwd())!);
const artifacts = path.resolve(opt('artifacts', path.join(workspace, '.aux-artifacts'))!);
const chunkId = opt('chunk', 'chunk-000')!;
const taskId = opt('task', 'task-000')!;
const socketPath = opt('socket')!;
const tokenArg = opt('token')!;
if (!socketPath || !tokenArg || !cmd.length) {
  console.error('usage: launch.ts --token <tok|@file> --socket <unix> --chunk <id> -- task...');
  process.exit(2);
}
const agentToken = tokenArg.startsWith('@') ? fs.readFileSync(tokenArg.slice(1), 'utf8').trim() : tokenArg;
fs.mkdirSync(artifacts, { recursive: true });

const policyFile = opt('policy');
const policy: SandboxPolicy = policyFile
  ? validatePolicy(JSON.parse(fs.readFileSync(policyFile, 'utf8')))
  : resolvePolicy({ profile, tokenRef: 'agent-token' });

// --env KEY=VALUE or KEY=@file (the file's content becomes the value)
const extraEnv: [string, string][] = optAll('env').map((s) => {
  const i = s.indexOf('=');
  const k = s.slice(0, i);
  let v = s.slice(i + 1);
  if (v.startsWith('@')) v = fs.readFileSync(v.slice(1), 'utf8').trim();
  return [k, v];
});

const client = new TokenClient(socketPath, agentToken);
const chal = await client.challenge(chunkId, taskId);
if (!chal.ok) {
  fs.writeFileSync(path.join(artifacts, 'chunk.json'), JSON.stringify({ chunkId, taskId, verdict: 'denied', reason: chal.reason, ts: new Date().toISOString() }, null, 2));
  console.error('DENIED: ' + chal.reason);
  process.exit(3);
}

const policyHash = crypto.createHash('sha256').update(JSON.stringify(policy)).digest('hex');
const record = {
  chunkId, taskId, profile: policy.profile, policyHash,
  tokenId: chal.claims?.id, claimVersion: chal.version, role: chal.claims?.role,
  scopes: chal.claims?.scopes, startedAt: new Date().toISOString(),
};
fs.writeFileSync(path.join(artifacts, 'chunk.json'), JSON.stringify(record, null, 2));
const logLine = (row: object) => fs.appendFileSync(path.join(artifacts, 'sandbox-audit.jsonl'), JSON.stringify({ ts: new Date().toISOString(), ...row }) + '\n');
logLine({ event: 'launch', ...record });

// --- runtime bind plan (allowlist) ---
const nodeDir = path.dirname(path.dirname(process.execPath)); // .../node/x.y.z
const runtimeBinds = [{ src: nodeDir, dst: '/opt/node' }];
const pathDirs = ['/opt/node/bin'];
if (policy.environment.languages.includes('shell')) pathDirs.push('/usr/bin', '/bin');

function bwrapBase(): string[] {
  const a: string[] = ['--die-with-parent', '--new-session'];
  a.push('--ro-bind', '/usr', '/usr', '--ro-bind', '/etc', '/etc');
  a.push('--symlink', 'usr/bin', '/bin', '--symlink', 'usr/sbin', '/sbin');
  a.push('--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64');
  for (const b of runtimeBinds) a.push('--ro-bind', b.src, b.dst);
  a.push('--proc', '/proc', '--dev', '/dev', '--dir', '/tmp', '--tmpfs', '/tmp');
  a.push('--dir', '/run', '--dir', '/run/auxilium');
  a.push('--bind', socketPath, '/run/auxilium/token.sock');
  a.push('--dir', '/home', '--tmpfs', '/home');
  a.push('--unshare-pid', '--unshare-ipc', '--unshare-uts');
  const sealed = policy.network.filter((r) => r.direction === 'egress').length === 0;
  a.push(sealed ? '--unshare-net' : '--share-net');
  a.push('--dir', '/workspace', '--bind', workspace, '/workspace', '--chdir', '/workspace');
  a.push('--setenv', 'PATH', pathDirs.join(':'));
  a.push('--setenv', 'AUX_CHUNK_ID', chunkId);
  a.push('--setenv', 'AUX_PROFILE', policy.profile);
  for (const [k, v] of extraEnv) a.push('--setenv', k, v);
  return a;
}

function run(extra: string[], c: string[], env: Record<string, string>): number {
  const r = spawnSync('bwrap', [...bwrapBase(), ...extra, '--', ...c], { stdio: 'inherit', env: { ...process.env, ...env } });
  if (r.error) { console.error('spawn failed: ' + r.error.message); return 1; }
  return r.status ?? 1;
}

// --- 1. boundary probe (own invocation, artifacts bound rw) ---
const probe = path.join(import.meta.dirname, 'boundary-probe.mjs');
const posture = {
  workspace: '/workspace',
  sealed: policy.network.filter((r) => r.direction === 'egress').length === 0,
  languages: policy.environment.languages,
  chunkId,
};
const probeCode = run(
  ['--dir', '/opt/aux', '--ro-bind', probe, '/opt/aux/boundary-probe.mjs', '--dir', '/artifacts', '--bind', artifacts, '/artifacts'],
  ['/opt/node/bin/node', '/opt/aux/boundary-probe.mjs', '--out', '/artifacts/boundary.json'],
  { AUX_POSTURE: JSON.stringify(posture) },
);
if (probeCode !== 0) {
  logLine({ event: 'probe-failed', code: probeCode });
  console.error('boundary probe failed - not running the chunk');
  process.exit(4);
}
logLine({ event: 'probe-passed' });

// --- 2. the actual chunk ---
const code = run([], cmd, {});
logLine({ event: 'chunk-exit', code, endedAt: new Date().toISOString() });
process.exit(code);
