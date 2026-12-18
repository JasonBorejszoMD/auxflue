// Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.
/** Self-test: allow -> run; revoke -> park. Uses a live token authority. */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { TokenClient } from '../../launcher/token-client.ts';
import { AuthGate, TaskParked } from './auth-gate.ts';

const root = path.resolve(import.meta.dirname, '..', '..', 'artifacts', 'auth-gate-selftest');
fs.mkdirSync(root, { recursive: true });
const sock = path.join(root, 'token.sock');
const store = path.join(root, 'authority.json');
const authority = path.resolve(import.meta.dirname, '..', 'authority', 'token-authority.mjs');

const auth = spawn(process.execPath, [authority, 'serve', '--socket', sock, '--store', store], { detached: true, stdio: 'ignore' });
auth.unref();
await new Promise((r) => setTimeout(r, 400));
const mint = spawnSync(process.execPath, [authority, 'mint', '--store', store, '--sub', 'absurd-worker', '--project', 'gate-test', '--role', 'coder', '--scopes', 'task:run', '--ttl', '3600'], { encoding: 'utf8' });
const token = mint.stdout.trim();
const tokenId = token.split('.')[1];

const rows: any[] = [];
const gate = new AuthGate(new TokenClient(sock, token), (row) => rows.push(row));
const ctx = { taskId: 'task-001', runId: 'run-001', queue: 'default', workerId: 'w1', attempt: 1 };

let ran = 0;
await gate.wrapTaskExecution(ctx, async () => { ran++; return 'ok'; });
console.log('first run executed:', ran === 1, '| verdict:', rows.at(-1)?.verdict);

spawnSync(process.execPath, [authority, 'revoke', '--store', store, '--id', tokenId], { encoding: 'utf8' });
let parked = false;
try {
  await gate.wrapTaskExecution({ ...ctx, runId: 'run-002', attempt: 2 }, async () => { ran++; return 'ok'; });
} catch (e) {
  parked = e instanceof TaskParked;
  console.log('second run parked:', parked, '| reason:', (e as Error).message.slice(0, 80));
}
console.log('executions total (must be 1):', ran);
console.log('check rows:', rows.map((r) => r.verdict).join(','));
if (!parked || ran !== 1 || rows[0].verdict !== 'allow' || rows[1].verdict !== 'deny') { console.error('SELFTEST FAIL'); process.exit(1); }
console.log('AUTH-GATE SELFTEST PASS');
try { process.kill(-auth.pid!, 'SIGTERM'); } catch {}
