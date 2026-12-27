/*
 * Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.*
 * Shared sandbox execution: builds the isolation invocation for a
 * SandboxPolicy and runs a command inside it.
 *
 * Isolation primitive: our own subq-savant-mnt helper
 * (sandbox/artifacts/bin/subq-savant-mnt).
 * All policy decisions are made here, in TypeScript.
 */
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { SandboxPolicy } from './policy.ts';

export interface MountSpec { kind: 'ro' | 'rw' | 'tmpfs'; src?: string; dst: string }

export interface ExecOptions {
  workspace: string;
  chunkId: string;
  socketPath?: string;
  mounts?: MountSpec[];
  extraEnv?: [string, string][];
  /** Agent token - the helper re-checks it with the authority on every exec. */
  authToken?: string;
  /** Path to the authority secret, so the helper can verify the verdict signature. */
  authSecretFile?: string;
  /** Override: keep the network namespace sealed even when egress rules exist (bridged endpoints). */
  sealedOverride?: boolean;
}

export function runtimeBinds(): { src: string; dst: string }[] {
  const nodeDir = path.dirname(path.dirname(process.execPath));
  return [{ src: nodeDir, dst: '/opt/node' }];
}

export function pathDirs(policy: SandboxPolicy): string[] {
  const dirs = ['/opt/node/bin'];
  if (policy.environment.languages.includes('shell')) dirs.push('/usr/bin', '/bin');
  return dirs;
}

function sha256File(file: string): string {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function pinnedIsolateSha256(binaryPath: string): string | undefined {
  const fromEnv = process.env.AUX_ISOLATE_SHA256;
  if (fromEnv) return fromEnv.trim().toLowerCase();
  const sidecar = binaryPath + '.sha256';
  if (!fs.existsSync(sidecar)) return undefined;
  const first = fs.readFileSync(sidecar, 'utf8').trim().split(/\s+/)[0] ?? '';
  return /^[0-9a-f]{64}$/i.test(first) ? first.toLowerCase() : undefined;
}

function isolateBinary(): string | null {
  const cand = process.env.AUX_ISOLATE ?? path.join(import.meta.dirname, '..', '..', 'artifacts', 'bin', 'subq-savant-mnt');
  if (!fs.existsSync(cand)) return null;
  // Integrity: the helper is the trusted setup step, so verify its pinned
  // SHA-256 before every exec (AUX_ISOLATE_SHA256, or the <binary>.sha256
  // sidecar written by build-subq-savant-mnt.sh).
  const expected = pinnedIsolateSha256(cand);
  if (!expected) {
    console.error(`subq-savant-mnt integrity pin missing for ${cand} (set AUX_ISOLATE_SHA256 or provide ${cand}.sha256)`);
    return null;
  }
  const actual = sha256File(cand);
  if (actual !== expected) {
    console.error(`subq-savant-mnt integrity check FAILED: expected ${expected}, got ${actual}`);
    return null;
  }
  return cand;
}

function sealed(policy: SandboxPolicy, o: ExecOptions): boolean {
  if (typeof o.sealedOverride === 'boolean') return o.sealedOverride;
  return policy.network.filter((r) => r.direction === 'egress').length === 0;
}

function commonEnv(policy: SandboxPolicy, o: ExecOptions): [string, string][] {
  return [
    ['PATH', pathDirs(policy).join(':')],
    ['AUX_CHUNK_ID', o.chunkId],
    ['AUX_PROFILE', policy.profile],
    ...(o.extraEnv ?? []),
  ];
}

function isolateArgs(policy: SandboxPolicy, o: ExecOptions): string[] {
  const a: string[] = [sealed(policy, o) ? '--unshare-net' : '--share-net'];
  if (o.socketPath) a.push('--auth-socket', o.socketPath, '--chunk', o.chunkId);
  if (o.authSecretFile) a.push('--auth-secret-file', o.authSecretFile);
  a.push('--ro-bind', '/usr', '/usr', '--ro-bind', '/etc', '/etc');
  for (const b of runtimeBinds()) a.push('--ro-bind', b.src, b.dst);
  a.push('--bind', o.workspace, '/workspace');
  if (o.socketPath) a.push('--bind', o.socketPath, '/run/auxilium/token.sock');
  a.push('--tmpfs', '/home');
  for (const m of o.mounts ?? []) {
    if (m.kind === 'tmpfs') a.push('--tmpfs', m.dst);
    else a.push(m.kind === 'ro' ? '--ro-bind' : '--bind', m.src!, m.dst);
  }
  a.push('--chdir', '/workspace');
  for (const [k, v] of commonEnv(policy, o)) a.push('--env', k + '=' + v);
  return a;
}


export interface ExecResult { status: number; stdout: string; stderr: string }

export function runSandboxed(policy: SandboxPolicy, o: ExecOptions, cmd: string[]): ExecResult {
  const iso = isolateBinary();
  if (!iso) return { status: 127, stdout: '', stderr: 'subq-savant-mnt not built or failed the integrity check - run sandbox/src/launcher/build-subq-savant-mnt.sh' };
  const inner = [iso, ...isolateArgs(policy, o), '--', ...cmd];
  // Resource limits are applied by systemd, the owner of the cgroup hierarchy:
  // a transient scope with the requested properties. (The shared app scope
  // cannot delegate controllers to us directly.)
  const res = policy.resources;
  const props: string[] = [];
  if (res.memoryMB) props.push('-p', 'MemoryMax=' + res.memoryMB + 'M');
  if (res.pids) props.push('-p', 'TasksMax=' + res.pids);
  if (res.cpu) props.push('-p', 'CPUQuota=' + Math.round(res.cpu * 100) + '%');
  const argv = props.length
    ? ['systemd-run', '--user', '--scope', '--quiet', ...props, '--', ...inner]
    : inner;
  const r: SpawnSyncReturns<string> = spawnSync(argv[0], argv.slice(1), { encoding: 'utf8', env: process.env, input: o.authToken ?? '' });
  if (r.error) return { status: 127, stdout: '', stderr: 'spawn failed: ' + r.error.message };
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}
