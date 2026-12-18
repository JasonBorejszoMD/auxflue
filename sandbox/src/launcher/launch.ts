/*
 * Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.*
 * Sandbox launcher - materializes a SandboxPolicy into a real sandbox.
 * Phase 1: subq-savant-mnt enters the namespaces; every policy decision is made here.
 * Spec: /srv/auxilium/projects/SATOR/AGENT-SANDBOX-SPEC-DRAFT-20261216.md
 *
 * Usage:
 *   node launch.ts --profile standard --token <tok|@file> --socket <unix> \
 *     --chunk chunk-001 --task task-001 --artifacts <dir> --workspace <dir> \
 *     -- node script.mjs arg1
 */
import { spawnSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { resolvePolicy, validatePolicy, type Profile, type SandboxPolicy } from './policy.ts';
import { TokenClient } from './token-client.ts';
import { runSandboxed, type ExecOptions, type MountSpec } from './sandbox-exec.ts';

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

// --mount ro:SRC:DST | rw:SRC:DST | tmpfs:DST
const cliMounts: MountSpec[] = optAll('mount').map((m) => {
  const i = m.indexOf(':');
  const kind = m.slice(0, i);
  const rest = m.slice(i + 1);
  if (kind === 'tmpfs') return { kind: 'tmpfs' as const, dst: rest };
  const j = rest.indexOf(':');
  return { kind: kind as 'ro' | 'rw', src: rest.slice(0, j), dst: rest.slice(j + 1) };
});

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

// --- mounts derived from the token's fs rights ---
const pathsFile = opt('paths');
const rightMounts: MountSpec[] = [];
if (chal.rights?.fs && pathsFile) {
  const registry = JSON.parse(fs.readFileSync(pathsFile, 'utf8'));
  const reg = registry.paths ?? registry;
  const ordered = Object.fromEntries(Object.keys(reg).sort().map((k) => [k, reg[k]]));
  const hash = crypto.createHash('sha256').update(JSON.stringify(ordered)).digest('hex').slice(0, 16);
  if (chal.pathsHash && hash !== chal.pathsHash) {
    console.error('path registry hash mismatch - token was minted against a different registry');
    process.exit(5);
  }
  for (const [n, mode] of Object.entries(chal.rights.fs)) {
    if (mode === 'x') continue;
    const src = reg[n];
    if (!src) continue;
    rightMounts.push({ kind: mode === 'rw' ? 'rw' : 'ro', src, dst: '/paths/' + n });
  }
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

// --- granular network: declared endpoints bridged over unix sockets ---
// The netns stays sealed; each declared REST endpoint gets a host-side socat
// listener on a unix socket, and an in-sandbox socat forwards 127.0.0.1:<port>
// to it. nftables default-deny inside the namespace keeps everything else shut.
const egress = policy.network.filter((r) => r.direction === 'egress');
const bridgeable = egress.length > 0 && egress.every((r) => r.port && (r.transport === 'rest' || ['ssh', 'stream', 'tunnel', 'websocket', 'reticulum'].includes(r.transport)));
const bridgeDir = path.join(artifacts, 'bridge');
const bridgeProcs: ChildProcess[] = [];
if (bridgeable) {
  fs.rmSync(bridgeDir, { recursive: true, force: true });
  fs.mkdirSync(bridgeDir, { recursive: true });
  const restRules = egress.filter((r) => r.transport === 'rest');
  if (restRules.length) {
    fs.writeFileSync(path.join(bridgeDir, 'rules.json'), JSON.stringify(restRules.map((r) => ({ port: r.port, host: r.host, paths: r.paths, limits: r.limits }))));
    const proxy = spawn(process.execPath, [path.join(import.meta.dirname, 'egress-proxy.mjs'), '--dir', bridgeDir, '--log', path.join(bridgeDir, 'requests.jsonl')], { stdio: 'ignore', detached: true });
    proxy.unref();
    bridgeProcs.push(proxy);
  }
  for (const r of egress.filter((x) => x.transport !== 'rest')) {
    const sp = path.join(bridgeDir, r.port + '.sock');
    const c = spawn('socat', ['UNIX-LISTEN:' + sp + ',fork', 'TCP:' + r.host + ':' + r.port], { stdio: 'ignore', detached: true });
    c.unref();
    bridgeProcs.push(c);
  }
}
const cleanupBridge = () => {
  for (const c of bridgeProcs) { try { process.kill(-(c.pid as number), 'SIGTERM'); } catch {} }
  bridgeProcs.length = 0;
};
process.on('exit', cleanupBridge);

// --- sandbox execution (shared implementation) ---
const execOpts: ExecOptions = {
  workspace,
  chunkId,
  socketPath,
  extraEnv,
  authToken: agentToken,
  authSecretFile: opt('auth-secret'),
  mounts: [...cliMounts, ...(bridgeable ? [{ kind: 'rw' as const, src: bridgeDir, dst: '/run/auxilium/bridge' }] : []), ...rightMounts],

  sealedOverride: bridgeable ? true : undefined,
};

function run(mounts: MountSpec[], c: string[], env: Record<string, string>): number {
  const r = runSandboxed(policy, { ...execOpts, mounts: [...(execOpts.mounts ?? []), ...mounts], extraEnv: [...extraEnv, ...Object.entries(env)] }, c);
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  return r.status;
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
  [{ kind: 'ro', src: probe, dst: '/opt/aux/boundary-probe.mjs' }, { kind: 'rw', src: artifacts, dst: '/artifacts' }],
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
let finalCmd = cmd;
if (bridgeable) {
  const wrapper = [
    '/usr/sbin/ip link set lo up 2>/dev/null || true',
    '/usr/sbin/nft add table inet aux 2>/dev/null || true',
    '/usr/sbin/nft add chain inet aux out \'{ type filter hook output priority 0; policy drop; }\' 2>/dev/null || true',
    '/usr/sbin/nft add rule inet aux out oifname "lo" accept 2>/dev/null || true',
    ...egress.map((r) => 'socat TCP-LISTEN:' + r.port + ',fork,bind=127.0.0.1 UNIX-CONNECT:/run/auxilium/bridge/' + r.port + '.sock &'),
    'sleep 0.5',
    'exec "$@"',
  ].join('\n');
  finalCmd = ['/bin/bash', '-c', wrapper, 'sandbox-entry', ...cmd];
}
const code = run([], finalCmd, {});
cleanupBridge();
logLine({ event: 'chunk-exit', code, endedAt: new Date().toISOString() });
process.exit(code);
