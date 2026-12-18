// Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.
/**
 * Absurd worker with the auth gate.
 * Pulls tasks from Absurd (Postgres), challenges the chunk token through the
 * AuthGate before executing, records the verdict, completes or fails the run.
 */
import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';
import { TokenClient } from '../../launcher/token-client.ts';
import { AuthGate, TaskParked, type CheckRow } from './auth-gate.ts';

const argv = process.argv.slice(2);
function opt(name: string, def?: string): string | undefined {
  const i = argv.indexOf('--' + name);
  return i >= 0 ? argv[i + 1] : def;
}
const dbUrl = opt('db', process.env.ABSURD_DATABASE_URL ?? 'postgresql://postgres:absurddev@127.0.0.1:5455/absurd_dev')!;
const queue = opt('queue', 'default')!;
const workerId = opt('worker', 'worker-auth')!;
const maxTasks = Number(opt('max-tasks', '1'));
const socketPath = opt('socket')!;
const tokenFile = opt('token-file');
const token = opt('token') ?? (tokenFile ? fs.readFileSync(tokenFile, 'utf8').trim() : '');
const outDir = path.resolve(opt('out', path.join(import.meta.dirname, '..', '..', 'artifacts', 'absurd-worker'))!);
fs.mkdirSync(outDir, { recursive: true });
const checksPath = path.join(outDir, 'checks.jsonl');
fs.writeFileSync(checksPath, '');

const gate = new AuthGate(new TokenClient(socketPath, token), (row: CheckRow) =>
  fs.appendFileSync(checksPath, JSON.stringify(row) + '\n'));

const handlers: Record<string, (params: any) => Promise<any>> = {
  'demo-task': async (params) => ({ echoed: params, handledAt: new Date().toISOString() }),
};

const client = new pg.Client({ connectionString: dbUrl });
await client.connect();
let done = 0;
while (done < maxTasks) {
  const r = await client.query('select * from absurd.claim_task($1, $2, $3, $4)', [queue, workerId, 30, 1]);
  if (!r.rows.length) {
    await new Promise((res) => setTimeout(res, 800));
    continue;
  }
  const task = r.rows[0];
  const cp = await client.query('select state from absurd.get_task_checkpoint_state($1, $2, $3)', [queue, task.task_id, 'aux-auth']);
  const expectedVersion = cp.rows[0]?.state?.version;
  const ctx = { taskId: task.task_id, runId: task.run_id, queue, workerId, attempt: task.attempt, claimVersion: expectedVersion };
  try {
    await gate.wrapTaskExecution(ctx, async () => {
      const h = handlers[task.task_name];
      if (!h) throw new Error('no handler for ' + task.task_name);
      const out = await h(task.params);
      await client.query('select absurd.complete_run($1, $2, $3)', [queue, task.run_id, JSON.stringify(out)]);
    });
    const last = JSON.parse(fs.readFileSync(checksPath, 'utf8').trim().split('\n').at(-1) ?? '{}');
    if (last.claimVersion !== undefined) {
      await client.query('select absurd.set_task_checkpoint_state($1, $2, $3, $4::jsonb, $5)',
        [queue, task.task_id, 'aux-auth', JSON.stringify({ version: last.claimVersion }), task.run_id]);
    }
    console.log('task', task.task_name, 'ran (claim version checked)');
  } catch (e) {
    const reason = e instanceof TaskParked ? 'PARKED: ' + e.reason : 'FAILED: ' + String(e).slice(0, 120);
    await client.query('select absurd.fail_run($1, $2, $3)', [queue, task.run_id, JSON.stringify({ error: reason })]).catch(() => {});
    console.log('task', task.task_name, reason);
  }
  done++;
}
await client.end();
console.log('worker finished; checks in', checksPath);
