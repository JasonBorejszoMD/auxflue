/*
 * Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.*
 * Suite runner - executes AuxGrade cases as token-gated sandboxed chunks.
 * Each chunk: fresh workspace from the case environment, a freshly minted
 * token (challenged before the chunk), a model tool loop inside the sandbox,
 * then the case's verifier as the gate. Every step is recorded.
 *
 * Usage:
 *   node run-suite.ts --manifest <json> --out <dir> --socket <unix> \
 *     --store <authority.json> --model-url http://127.0.0.1:5001 \
 *     --model <name> --password-file <file> [--only <substr>] [--max-steps 20]
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { runSandboxed, type ExecOptions } from '../launcher/sandbox-exec.ts';
import { validatePolicy, PROFILES, type SandboxPolicy } from '../launcher/policy.ts';
import { TokenClient } from '../launcher/token-client.ts';
import { ModelClient, type ChatMessage } from './model-client.ts';

const argv = process.argv.slice(2);
function opt(name: string, def?: string): string | undefined {
  const i = argv.indexOf('--' + name);
  return i >= 0 ? argv[i + 1] : def;
}
const manifestPath = opt('manifest')!;
const out = path.resolve(opt('out', path.join(import.meta.dirname, '..', '..', 'artifacts', 'suite-run'))!);
const socketPath = opt('socket')!;
const storePath = opt('store')!;
const modelUrl = opt('model-url', 'http://127.0.0.1:5001')!;
const modelName = opt('model', 'local')!;
const only = opt('only');
const maxSteps = Number(opt('max-steps', '20'));
const passwordFile = opt('password-file');
const authority = path.join(import.meta.dirname, '..', 'authority', 'token-authority.mjs');
if (!manifestPath || !socketPath || !storePath || !passwordFile) {
  console.error('missing required args'); process.exit(2);
}
const password = fs.readFileSync(passwordFile, 'utf8').trim();
const model = new ModelClient(modelUrl, password, modelName, opt('reasoning', 'high')!);

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
fs.mkdirSync(out, { recursive: true });

const SYSTEM = `You are a disciplined software engineer working inside a sandboxed workspace.

FIRST STEP, before any other work - two mandatory scans:
1. TOOL SCAN: run \`command -v bash python3 pytest node git\` so you know what is
   actually installed.
2. FOLDER SCAN: run \`pwd\` and \`find . -maxdepth 3 -type d\` (or \`ls -R\` for small
   trees) so you know every directory that exists in the workspace. Work only in
   folders that the scan actually showed you.

You have three tools: bash, write, edit, used through the tool-calling interface.
Rules: work only inside the workspace; no network; never invent command output;
verify by running commands. When the task is fully done and verified, reply with
exactly: TASK COMPLETE`;

const TOOLS = [
  { type: 'function', function: { name: 'bash', description: 'Run a shell command inside the sandboxed workspace.', parameters: { type: 'object', properties: { command: { type: 'string' } }, required: ['command'] } } },
  { type: 'function', function: { name: 'write', description: 'Create or overwrite a file in the workspace.', parameters: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] } } },
  { type: 'function', function: { name: 'edit', description: 'Replace one occurrence of old text with new text in a workspace file.', parameters: { type: 'object', properties: { path: { type: 'string' }, old: { type: 'string' }, new: { type: 'string' } }, required: ['path', 'old', 'new'] } } },
];

function taskMessage(dir: string): string | null {
  const cands: string[] = [];
  const root = path.join(dir, 'task-message.md');
  if (fs.existsSync(root)) cands.push(root);
  const taskDir = path.join(dir, 'task');
  if (fs.existsSync(taskDir)) {
    for (const f of fs.readdirSync(taskDir)) if (f.endsWith('.md') && !f.includes('README')) cands.push(path.join(taskDir, f));
  }
  return cands.length ? fs.readFileSync(cands[0], 'utf8') : null;
}

function copyEnv(src: string, dst: string) {
  fs.mkdirSync(dst, { recursive: true });
  if (!fs.existsSync(src)) return;
  for (const name of fs.readdirSync(src)) {
    if (name === '.pytest_cache' || name === '__pycache__') continue;
    fs.cpSync(path.join(src, name), path.join(dst, name), { recursive: true });
  }
}

function confined(ws: string, rel: string): string {
  const abs = path.resolve(ws, rel);
  if (abs !== ws && !abs.startsWith(ws + path.sep)) throw new Error('path escapes workspace: ' + rel);
  return abs;
}

function parseTool(reply: string): any | null {
  const m = /```tool\s*\n([\s\S]*?)```/g;
  let last: any = null;
  for (const g of reply.matchAll(m)) {
    try { last = JSON.parse(g[1].trim()); } catch { last = null; }
  }
  return last;
}

function execTool(name: string, args: any, policy: SandboxPolicy, o: ExecOptions): { status: number; output: string } {
  if (name === 'bash') {
    const r = runSandboxed(policy, o, ['/bin/bash', '-c', String(args.command ?? '')]);
    return { status: r.status, output: (r.stdout + r.stderr).slice(0, 6000) };
  }
  if (name === 'write') {
    const p = confined(o.workspace, String(args.path));
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, String(args.content ?? ''));
    return { status: 0, output: 'wrote ' + args.path };
  }
  if (name === 'edit') {
    const p = confined(o.workspace, String(args.path));
    const t = fs.readFileSync(p, 'utf8');
    const i = t.indexOf(String(args.old ?? ''));
    if (i < 0) return { status: 1, output: 'old text not found in ' + args.path };
    fs.writeFileSync(p, t.slice(0, i) + String(args.new ?? '') + t.slice(i + String(args.old).length));
    return { status: 0, output: 'edited ' + args.path };
  }
  return { status: 1, output: 'unknown tool: ' + name };
}

function mintToken(posture: string, project: string): string {
  const r = spawnSync(process.execPath, [authority, 'mint', '--store', storePath, '--sub', 'suite-runner',
    '--project', project, '--role', posture === 'air-gapped' ? 'researcher' : 'coder',
    '--scopes', 'fs:rw:/workspace,exec:bash,exec:python3', '--ttl', '7200'], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('mint failed: ' + r.stderr);
  return r.stdout.trim();
}

const results: any[] = [];
const chunks = (manifest.chunks as any[]).filter((c) => !only || c.chunk_id.includes(only));

for (const chunk of chunks) {
  const id = chunk.chunk_id.replace(/[^a-zA-Z0-9_.-]+/g, '_');
  const dir = path.join(out, id);
  const ws = path.join(dir, 'ws');
  copyEnv(path.join(chunk.dir, 'environment'), ws);
  fs.mkdirSync(dir, { recursive: true });

  const task = taskMessage(chunk.dir);
  if (!task) { console.log('SKIP (no task message): ' + chunk.chunk_id); continue; }

  // fresh token per chunk; challenged before anything runs
  const token = mintToken(chunk.posture, chunk.suite);
  const client = new TokenClient(socketPath, token);
  const chal = await client.challenge(chunk.chunk_id, chunk.case);
  if (!chal.ok) { results.push({ chunk: chunk.chunk_id, verdict: 'denied', reason: chal.reason }); continue; }

  const policy = validatePolicy({ ...PROFILES[chunk.posture as 'standard' | 'air-gapped'], credential: { tokenRef: 'chunk-token', injectAt: 'proxy' } });
  // The runner gives the model bash/write/edit, so the policy must actually
  // permit the runtimes those tools need - regardless of profile defaults.
  policy.environment.languages = [...new Set([...policy.environment.languages, 'shell', 'python'])];
  const execOpts: ExecOptions = { workspace: ws, chunkId: chunk.chunk_id, socketPath, authToken: token, authSecretFile: opt('auth-secret') };
  const record = { chunk: chunk.chunk_id, posture: chunk.posture, tokenId: chal.claims?.id, claimVersion: chal.version, model: modelName, startedAt: new Date().toISOString(), steps: 0, gate: null as any };

  const transcript = path.join(dir, 'transcript.jsonl');
  const log = (row: any) => fs.appendFileSync(transcript, JSON.stringify({ ts: new Date().toISOString(), ...row }) + '\n');
  const SCAN_PHASE = `BOOT ENVIRONMENT INITIALIZATION - no task is assigned yet.
Do exactly two things and nothing else:
1. TOOL SCAN: run \`command -v bash python3 pytest node git\`.
2. FOLDER SCAN: run \`pwd\` and \`find . -maxdepth 3 -type d\` (or \`ls -R\` for small trees).
3. SKILL SCAN: if skills or profiles are present, list them:
   \`ls .agents/skills .pi/skills 2>/dev/null; find . -maxdepth 4 -name SKILL.md 2>/dev/null | head\`.
Report the results briefly. The task will be handed to you after the scans.`;
  const messages: ChatMessage[] = [{ role: 'system', content: SYSTEM }, { role: 'user', content: SCAN_PHASE }];
  let scanDone = false;
  let sawToolScan = false;
  let sawFolderScan = false;
  let scanSteps = 0;

  let done = false;
  let lastFingerprint = '';
  for (let step = 0; step < maxSteps && !done; step++) {
    record.steps = step + 1;
    let res;
    try { res = await model.chat(messages, TOOLS); }
    catch (e) { log({ step, error: String(e).slice(0, 300) }); break; }
    log({ step, reply: res.content.slice(0, 4000), toolCalls: res.toolCalls.map((c) => ({ name: c.name, args: JSON.stringify(c.args).slice(0, 300) })) });
    if (!res.toolCalls.length) {
      if (scanDone && /TASK COMPLETE/.test(res.content)) { done = true; break; }
      messages.push({ role: 'assistant', content: res.content }, { role: 'user', content: 'Continue with a tool call, or say TASK COMPLETE if the task is finished.' });
      continue;
    }
    messages.push({ role: 'assistant', content: res.content, tool_calls: res.rawToolCalls });
    for (const call of res.toolCalls) {
      const r = execTool(call.name, call.args, policy, execOpts);
      log({ step, tool: call.name, status: r.status, output: r.output.slice(0, 2000) });
      messages.push({ role: 'tool', tool_call_id: call.id, content: 'exit ' + r.status + '\n' + r.output });
      if (call.name === 'bash') {
        const cmd = String(call.args.command ?? '');
        if (/command -v/.test(cmd)) sawToolScan = true;
        if (/(find \.|ls( -R)?\b)/.test(cmd)) sawFolderScan = true;
        scanSteps++;
        if (!scanDone && (sawToolScan && sawFolderScan || scanSteps >= 3)) {
          scanDone = true;
          messages.push({ role: 'user', content: 'Boot environment initialization done (scans seen: tool=' + sawToolScan + ', folder=' + sawFolderScan + '). Your task is now assigned:\n\n' + task });
          log({ step, event: 'task-assigned', afterScan: true });
        }
      }
      const fingerprint = call.name + ':' + JSON.stringify(call.args);
      if (fingerprint === lastFingerprint) {
        messages.push({ role: 'user', content: 'You just repeated the same command. The scan is done - stop scanning and perform the actual task now.' });
      }
      lastFingerprint = fingerprint;
    }
  }

  // gate: the case verifier, host-side, against the produced workspace
  if (chunk.gate && fs.existsSync(chunk.gate)) {
    const g = spawnSync('python3', [chunk.gate], { cwd: ws, encoding: 'utf8', timeout: 120000 });
    record.gate = { verifier: chunk.gate, exitCode: g.status, stdout: (g.stdout ?? '').slice(-1500), stderr: (g.stderr ?? '').slice(-800) };
  } else {
    record.gate = { verifier: null, note: 'no verifier - judged by artifacts' };
  }
  record.endedAt = new Date().toISOString();
  fs.writeFileSync(path.join(dir, 'chunk.json'), JSON.stringify(record, null, 2));
  results.push({ chunk: chunk.chunk_id, gate: record.gate.exitCode ?? null, steps: record.steps });
  console.log(`${chunk.chunk_id}: steps=${record.steps} gate=${record.gate.exitCode ?? 'n/a'}`);
}

fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ model: modelName, ranAt: new Date().toISOString(), results }, null, 2));
console.log('DONE - ' + results.length + ' chunks, results in ' + path.join(out, 'results.json'));
