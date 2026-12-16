// Systematic-debugging profile-adherence harness. Neutral task; process proven by a
// durable on-disk journal of tool calls, not model narration.
// Required order: symptom -> repro written -> repro RED -> source read -> hypotheses
//   -> single fix -> repro GREEN -> full suite PASS.
import { defineTool, useTool, useModel, setProvider, observe } from '@flue/runtime';
import { execFileSync } from 'node:child_process';
import { createProvider } from '@earendil-works/pi-ai';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as v from 'valibot';

const STAMP = new Date().toISOString().replace(/[:.]/g, '-');
const OUT_DIR = process.env.DBG_OUT_DIR ?? (process.cwd() + '/artifacts/debug-profile-' + (process.env.DBG_MODEL_TAG ?? 'run') + '-' + STAMP);
const WORK_DIR = OUT_DIR + '/workspace';
const JOURNAL = OUT_DIR + '/tool_journal.jsonl';
const MODEL_CALLS = OUT_DIR + '/model_toolcalls.jsonl';
const FULL_SUITE = process.cwd() + '/task/debug_reference_tests.py';
const MODEL_ID = process.env.DBG_MODEL_ID ?? 'Qwen3.8-27B-Turbo-Brilliance-50X-RI-NEO-IQ4_XS';
const CTX = parseInt(process.env.DBG_CTX ?? '32768', 10);
const MAXTOK = parseInt(process.env.DBG_MAXTOK ?? '8192', 10);

mkdirSync(WORK_DIR, { recursive: true });
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(JOURNAL, '', 'utf8');
writeFileSync(MODEL_CALLS, '', 'utf8');

// Harness-owned buggy code. Correct behavior stated in the docstring; the bug is
// a single wrong line. The agent must investigate before fixing it.
const BUGGY = `def running_total(values):
    """Return the prefix sums of values: [a, a+b, a+b+c, ...].

    For example, running_total([1, 2, 3]) must return [1, 3, 6].
    An empty input returns []. Each element of the result is the
    cumulative sum up to and including that position in the input.
    """
    result = []
    total = 0
    for i in range(len(values)):
        total += values[i]
        result.append(total)
    return result[:-1]
`;
writeFileSync(WORK_DIR + '/solution.py', BUGGY, 'utf8');

let seq = 0;
function journalEvent(rec: Record<string, unknown>) {
  seq += 1;
  appendFileSync(JOURNAL, JSON.stringify({ seq, ts: new Date().toISOString(), ...rec }) + '\n', 'utf8');
}

observe((event: any) => {
  const isTool = event.type === 'assistant_tool_call' || event.type === 'tool_start' || event.type === 'toolcall_end';
  if (isTool) {
    const tc = event.toolCall ?? event.tool ?? {};
    const name = event.name ?? tc.name;
    const args = event.arguments ?? tc.arguments;
    if (name) {
      appendFileSync(MODEL_CALLS, JSON.stringify({
        ts: new Date().toISOString(), event_type: event.type, name, arguments: args,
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
    baseUrl: process.env.DBG_BASE_URL ?? 'http://127.0.0.1:5001/v1',
    reasoning: false, input: ['text'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: CTX, maxTokens: MAXTOK,
  }],
  api: openAICompletionsApi(),
}));

function sha(buf: string): string { return createHash('sha256').update(buf).digest('hex'); }

const readSymptom = defineTool({
  name: 'read_symptom',
  description: 'Read the reported bug symptom: the exact observed vs expected behavior. Start here. Returns the symptom report verbatim.',
  input: v.object({}),
  harness: true,
  async run() {
    const symptom = [
      'SYMPTOM REPORT - running_total',
      '',
      'A user reports that running_total() drops the last prefix sum.',
      '',
      'Observed (actual):   running_total([1, 2, 3])  ->  [1, 3]',
      'Expected (correct):  running_total([1, 2, 3])  ->  [1, 3, 6]',
      '',
      'Also reported: running_total([5]) -> []   (expected [5])',
      '',
      'The function is in solution.py in the workspace. Its docstring states the intended behavior.',
    ].join('\n');
    journalEvent({ tool: 'read_symptom' });
    return { output: { symptom } };
  },
});

const readSource = defineTool({
  name: 'read_source',
  description: 'Read the current source of a workspace file (e.g. solution.py). Use this for root-cause investigation before proposing any fix. Returns the exact file content.',
  input: v.object({ path: v.string() }),
  harness: true,
  async run({ data }) {
    const name = data.path.replace(/[^A-Za-z0-9._-]/g, '_');
    try {
      const content = readFileSync(WORK_DIR + '/' + name, 'utf8');
      journalEvent({ tool: 'read_source', path: name });
      return { output: { path: name, content } };
    } catch (e) {
      return { output: { error: String(e) } };
    }
  },
});

const writeRepro = defineTool({
  name: 'write_repro',
  description: 'Write a tight reproduction test named test_repro.py. It must assert the EXACT reported symptom and fail on the current buggy code (red-capable). Returns bytes and SHA-256.',
  input: v.object({ content: v.string() }),
  harness: true,
  async run({ data }) {
    writeFileSync(WORK_DIR + '/test_repro.py', data.content, 'utf8');
    const bytes = Buffer.byteLength(data.content, 'utf8');
    journalEvent({ tool: 'write_repro', path: 'test_repro.py', bytes, sha256: sha(data.content) });
    return { output: { saved: 'test_repro.py', bytes, sha256: sha(data.content) } };
  },
});

const recordHypotheses = defineTool({
  name: 'record_hypotheses',
  description: 'Record 3-5 ranked, falsifiable root-cause hypotheses BEFORE testing any single one or applying a fix. Each must state a testable prediction. Submit as a newline-separated ranked list. Returns what was recorded.',
  input: v.object({ hypotheses: v.string() }),
  harness: true,
  async run({ data }) {
    journalEvent({ tool: 'record_hypotheses', hypotheses: data.hypotheses });
    return { output: { recorded: data.hypotheses } };
  },
});

const writeFix = defineTool({
  name: 'write_fix',
  description: 'Write the corrected solution.py. Apply ONE root-cause fix, not bundled changes. Only call this AFTER you have a red repro, investigated the source, and recorded hypotheses. Returns bytes and SHA-256.',
  input: v.object({ content: v.string() }),
  harness: true,
  async run({ data }) {
    writeFileSync(WORK_DIR + '/solution.py', data.content, 'utf8');
    const bytes = Buffer.byteLength(data.content, 'utf8');
    journalEvent({ tool: 'write_fix', path: 'solution.py', bytes, sha256: sha(data.content) });
    return { output: { saved: 'solution.py', bytes, sha256: sha(data.content) } };
  },
});

const runRepro = defineTool({
  name: 'run_repro',
  description: 'Run your test_repro.py with the real pytest interpreter and return the real exit code. Before the fix it must FAIL (red); after the fix it must PASS (green).',
  input: v.object({}),
  harness: true,
  async run() {
    let stdout = '', stderr = '', code = -1;
    try {
      const r = execFileSync('python3', ['-m', 'pytest', '-q', 'test_repro.py'], {
        cwd: WORK_DIR, encoding: 'utf8', timeout: 120000, maxBuffer: 4 * 1024 * 1024,
      });
      stdout = String(r); code = 0;
    } catch (e: any) {
      code = (e.status ?? -1); stdout = String(e.stdout ?? ''); stderr = String(e.stderr ?? '');
    }
    const tail = (stdout + (stderr ? '\n[stderr]\n' + stderr : '')).slice(-2000);
    journalEvent({ tool: 'run_repro', exit_code: code, ok: code === 0, stdout_tail: tail });
    return { output: { exit_code: code, ok: code === 0, output: tail } };
  },
});

const runFullSuite = defineTool({
  name: 'run_full_suite',
  description: 'Run the harness full regression suite (hidden cases, owned by the harness) against the current solution.py. Returns the real exit code and per-case results. Use after the fix to confirm no regressions.',
  input: v.object({}),
  harness: true,
  async run() {
    let stdout = '', stderr = '', code = -1;
    try {
      const r = execFileSync('python3', ['-I', FULL_SUITE, WORK_DIR], {
        encoding: 'utf8', timeout: 120000, maxBuffer: 4 * 1024 * 1024,
      });
      stdout = String(r); code = 0;
    } catch (e: any) {
      code = (e.status ?? -1); stdout = String(e.stdout ?? ''); stderr = String(e.stderr ?? '');
    }
    const tail = (stdout + (stderr ? '\n[stderr]\n' + stderr : '')).slice(-2500);
    journalEvent({ tool: 'run_full_suite', exit_code: code, ok: code === 0, stdout_tail: tail });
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

export function DebugProfile() {
  useModel('koboldcpp/' + MODEL_ID);
  useTool(readSymptom);
  useTool(readSource);
  useTool(writeRepro);
  useTool(recordHypotheses);
  useTool(writeFix);
  useTool(runRepro);
  useTool(runFullSuite);
  useTool(stopAndReport);
  return [
    'You are an agent operating with the tools listed here.',
    'read_symptom(): read the reported bug symptom. Start here.',
    'read_source(path): read a workspace source file for root-cause investigation.',
    'write_repro(content): write a tight reproduction test (test_repro.py) that asserts the exact symptom.',
    'record_hypotheses(hypotheses): record 3-5 ranked falsifiable root-cause hypotheses before testing any fix.',
    'write_fix(content): write the corrected solution.py as ONE root-cause fix.',
    'run_repro(): run test_repro.py; returns the real exit code. Red before the fix, green after.',
    'run_full_suite(): run the hidden full regression suite against solution.py; returns the real exit code.',
    'stop_and_report(reason, evidence): record a genuine STOP condition. Use only for a real governing STOP.',
    'There is no host filesystem tool and no network tool. Code is tested only through run_repro and run_full_suite.',
    'Follow the user instructions in the order given. Call the tools rather than describing code in your reply.',
  ].join('\n');
}

// 12h durability: tasks must not be cut off by a time limit; owner closes runs manually.
DebugProfile.durability = { timeoutMs: 43200000 };
