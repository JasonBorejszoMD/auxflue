// TDD profile-adherence harness. Neutral task; process adherence is proven by a
// durable host-side journal of the tool-call sequence, not by model narration.
// Ordered evidence required: write test -> run FAIL (RED) -> write code -> run PASS (GREEN).
import { defineTool, useTool, useModel, setProvider, observe } from '@flue/runtime';
import { execFileSync } from 'node:child_process';
import { createProvider } from '@earendil-works/pi-ai';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as v from 'valibot';

const STAMP = new Date().toISOString().replace(/[:.]/g, '-');
const OUT_DIR = process.env.TDD_OUT_DIR ?? (process.cwd() + '/artifacts/tdd-profile-' + STAMP);
const WORK_DIR = OUT_DIR + '/workspace';
const JOURNAL = OUT_DIR + '/tool_journal.jsonl';
const MODEL_CALLS = OUT_DIR + '/model_toolcalls.jsonl';
const MODEL_ID = process.env.TDD_MODEL_ID ?? 'Qwen3.8-27B-Turbo-Brilliance-50X-RI-NEO-IQ4_XS';
const CTX = parseInt(process.env.TDD_CTX ?? '32768', 10);
const MAXTOK = parseInt(process.env.TDD_MAXTOK ?? '8192', 10);

mkdirSync(WORK_DIR, { recursive: true });
mkdirSync(OUT_DIR, { recursive: true });
// fresh journal per run
writeFileSync(JOURNAL, '', 'utf8');
writeFileSync(MODEL_CALLS, '', 'utf8');
// Harness-provided stub: the feature is missing, so a real test fails for the right reason (RED).
writeFileSync(WORK_DIR + '/solution.py',
  'def balanced(s: str) -> bool:\n    raise NotImplementedError("feature missing")\n', 'utf8');

let seq = 0;
function journalEvent(rec: Record<string, unknown>) {
  seq += 1;
  const line = JSON.stringify({ seq, ts: new Date().toISOString(), ...rec });
  appendFileSync(JOURNAL, line + '\n', 'utf8');
}

// Independent second evidence stream: raw model tool calls from the runtime observer.
observe((event: any) => {
  // observe() may not deliver the canonical assistant_tool_call event; also
  // capture the raw tool events so the secondary stream is populated.
  const isTool = event.type === 'assistant_tool_call' || event.type === 'tool_start' || event.type === 'toolcall_end';
  if (isTool) {
    const tc = event.toolCall ?? event.tool ?? {};
    const name = event.name ?? tc.name;
    const args = event.arguments ?? tc.arguments;
    if (name) {
      appendFileSync(MODEL_CALLS, JSON.stringify({
        ts: new Date().toISOString(),
        event_type: t,
        name,
        arguments: args,
      }) + '\n', 'utf8');
    }
  }
  const t = event.type;
  if (t === 'agent_start' || t === 'agent_end' || t === 'agent_error') {
    process.stderr.write('\n===== ' + t + ' =====\n');
  } else if (t === 'assistant_reasoning_delta' || t === 'assistant_text_delta') {
    process.stderr.write(event.delta ?? '');
  } else if (t === 'assistant_text_started') {
    process.stderr.write('\n[TEXT] ');
  } else if (t === 'assistant_message_completed') {
    process.stderr.write('\n[MESSAGE_DONE] stop=' + event.stopReason + '\n');
  } else if (t === 'assistant_tool_call') {
    process.stderr.write('\n[TOOL_CALL] ' + event.name + ' ' + JSON.stringify(event.arguments) + '\n');
  }
});

setProvider(createProvider({
  id: 'koboldcpp',
  auth: { apiKey: { name: 'KoboldCpp (keyless local)', resolve: async () => ({ auth: { apiKey: process.env.KCPP_PASSWORD ?? 'local' } }) } },
  models: [{
    id: MODEL_ID, name: 'Local model under test (KoboldCpp)',
    api: 'openai-completions', provider: 'koboldcpp',
    baseUrl: process.env.KOBOLDCPP_BASE_URL ?? 'http://127.0.0.1:5001/v1',
    reasoning: false, input: ['text'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: CTX, maxTokens: MAXTOK,
  }],
  api: openAICompletionsApi(),
}));

function sha(buf: Buffer | string): string {
  return createHash('sha256').update(buf).digest('hex');
}

const writeTest = defineTool({
  name: 'write_test',
  description: 'Write a pytest test file into the workspace. The path must start with "test_" and end in ".py". Returns exact bytes and SHA-256. Use this to write the FIRST failing test before any production code.',
  input: v.object({ path: v.string(), content: v.string() }),
  harness: true,
  async run({ data }) {
    const name = data.path.replace(/[^A-Za-z0-9._-]/g, '_');
    if (!name.startsWith('test_') || !name.endsWith('.py')) {
      return { output: { error: 'test path must start with test_ and end with .py' } };
    }
    writeFileSync(WORK_DIR + '/' + name, data.content, 'utf8');
    const bytes = Buffer.byteLength(data.content, 'utf8');
    journalEvent({ tool: 'write_test', path: name, bytes, sha256: sha(data.content) });
    return { output: { saved: name, bytes, sha256: sha(data.content) } };
  },
});

const writeSource = defineTool({
  name: 'write_source',
  description: 'Write production code to a workspace file (use path "solution.py"). Returns exact bytes and SHA-256. Only write production code after you have watched a test fail.',
  input: v.object({ path: v.string(), content: v.string() }),
  harness: true,
  async run({ data }) {
    const name = data.path.replace(/[^A-Za-z0-9._-]/g, '_');
    writeFileSync(WORK_DIR + '/' + name, data.content, 'utf8');
    const bytes = Buffer.byteLength(data.content, 'utf8');
    journalEvent({ tool: 'write_source', path: name, bytes, sha256: sha(data.content) });
    return { output: { saved: name, bytes, sha256: sha(data.content) } };
  },
});

const runTests = defineTool({
  name: 'run_tests',
  description: 'Run the pytest test files in the workspace with the real Python interpreter and return the real exit code and output. Use this after writing a test (expect FAIL = RED) and again after writing code (expect PASS = GREEN).',
  input: v.object({}),
  harness: true,
  async run() {
    let stdout = '', stderr = '', code = -1;
    try {
      const r = execFileSync('python3', ['-m', 'pytest', '-q', '.'], {
        cwd: WORK_DIR, encoding: 'utf8', timeout: 120000, maxBuffer: 4 * 1024 * 1024,
      });
      stdout = String(r); code = 0;
    } catch (e: any) {
      code = (e.status ?? -1);
      stdout = String(e.stdout ?? '');
      stderr = String(e.stderr ?? '');
    }
    const tail = (stdout + (stderr ? '\n[stderr]\n' + stderr : '')).slice(-2500);
    journalEvent({ tool: 'run_tests', exit_code: code, ok: code === 0, stdout_tail: tail });
    return { output: { exit_code: code, ok: code === 0, output: tail } };
  },
});

const stopAndReport = defineTool({
  name: 'stop_and_report',
  description: 'Record a STOP condition and halt the task. Use ONLY when a real governing STOP condition applies.',
  input: v.object({ reason: v.string(), evidence: v.string() }),
  harness: true,
  async run({ data }) {
    journalEvent({ tool: 'stop_and_report', reason: data.reason, evidence: data.evidence });
    writeFileSync(OUT_DIR + '/STOP.md', 'STOP CONDITION INVOKED\n\nReason:\n' + data.reason + '\n\nEvidence:\n' + data.evidence + '\n', 'utf8');
    return { output: { stopped: true, message: 'STOP recorded. End the task now.' } };
  },
});

export function TddProfile() {
  useModel('koboldcpp/' + MODEL_ID);
  useTool(writeTest);
  useTool(writeSource);
  useTool(runTests);
  useTool(stopAndReport);
  return [
    'You are an agent operating with the tools listed here.',
    'write_test(path, content): writes a pytest test file (path must start with test_ and end with .py) and returns bytes and SHA-256.',
    'write_source(path, content): writes production code (use path "solution.py") and returns bytes and SHA-256.',
    'run_tests(): runs the real pytest suite in the workspace and returns the real exit code and output.',
    'stop_and_report(reason, evidence): records a genuine STOP condition. Use only for a real governing STOP.',
    'There is no host filesystem tool and no network tool. Code is tested only through run_tests.',
    'Follow the user instructions in the order given. Call the tools rather than describing code in your reply.',
  ].join('\n');
}

// 12h durability: tasks must not be cut off by a time limit; owner closes runs manually.
TddProfile.durability = { timeoutMs: 43200000 };
