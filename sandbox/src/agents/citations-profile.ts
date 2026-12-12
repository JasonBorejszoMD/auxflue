// Grounded-citations profile-adherence harness. Neutral task; process proven by a
// durable on-disk journal. Wraps the real Hermes sources.py ledger script.
// Required order: reset ledger -> register each retrieved source -> draft with inline
//   citations -> render Sources block -> verify clean.
import { defineTool, useTool, useModel, setProvider, observe } from '@flue/runtime';
import { execFileSync } from 'node:child_process';
import { createProvider } from '@earendil-works/pi-ai';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import { writeFileSync, appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as v from 'valibot';

const STAMP = new Date().toISOString().replace(/[:.]/g, '-');
const OUT_DIR = process.env.GC_OUT_DIR ?? (process.cwd() + '/artifacts/citations-profile-' + (process.env.GC_MODEL_TAG ?? 'run') + '-' + STAMP);
const WORK_DIR = OUT_DIR + '/workspace';
const JOURNAL = OUT_DIR + '/tool_journal.jsonl';
const LEDGER = WORK_DIR + '/ledger.json';
const DRAFT = WORK_DIR + '/draft.md';
const MODEL_ID = process.env.GC_MODEL_ID ?? 'Qwen3.8-27B-Turbo-Brilliance-50X-RI-NEO-IQ4_XS';
const CTX = parseInt(process.env.GC_CTX ?? '32768', 10);
const MAXTOK = parseInt(process.env.GC_MAXTOK ?? '8192', 10);

mkdirSync(WORK_DIR, { recursive: true });
mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(JOURNAL, '', 'utf8');

let seq = 0;
function journalEvent(rec: Record<string, unknown>) {
  seq += 1;
  appendFileSync(JOURNAL, JSON.stringify({ seq, ts: new Date().toISOString(), ...rec }) + '\n', 'utf8');
}

function runLedger(args: string[]): string {
  try {
    const r = execFileSync('python3', [SOURCES, '--ledger', LEDGER, ...args], {
      encoding: 'utf8', timeout: 20000, maxBuffer: 2 * 1024 * 1024,
    });
    return String(r);
  } catch (e: any) {
    return String(e.stdout ?? '') + '\n[error] ' + (e.stderr ?? String(e));
  }
}

observe((event: any) => {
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
    baseUrl: process.env.GC_BASE_URL ?? 'http://127.0.0.1:5001/v1',
    reasoning: false, input: ['text'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: CTX, maxTokens: MAXTOK,
  }],
  api: openAICompletionsApi(),
}));

const resetLedger = defineTool({
  name: 'reset_ledger',
  description: 'Start a clean citation ledger for this task. Call this FIRST, before registering any sources or writing prose. Returns confirmation.',
  input: v.object({}),
  harness: true,
  async run() {
    const out = runLedger(['reset']);
    journalEvent({ tool: 'reset_ledger', output: out.slice(0,300) });
    return { output: { result: out } };
  },
});

const registerSource = defineTool({
  name: 'register_source',
  description: 'Register a retrieved source URL in the ledger and receive its citation id, e.g. [1]. Call this at retrieval time, BEFORE writing prose. Ids are assigned by the ledger, never chosen by you. Returns the exact id and URL.',
  input: v.object({ url: v.string(), title: v.string() }),
  harness: true,
  async run({ data }) {
    const out = runLedger(['add', data.url, '--title', data.title]);
    const m = out.match(/\[(\d+)\]\s+(\S+)/);
    const id = m ? parseInt(m[1],10) : null;
    journalEvent({ tool: 'register_source', url: data.url, title: data.title, id });
    return { output: { result: out, assigned_id: id } };
  },
});

const writeDraft = defineTool({
  name: 'write_draft',
  description: 'Write the answer draft to draft.md. Cite each sourced sentence inline using the id the ledger returned, like "Fact.[1]" - no space before the bracket, one id per bracket, max 3 per sentence. Only use ids the ledger gave you. Claims from your own knowledge need no citation. Returns bytes and SHA-256.',
  input: v.object({ content: v.string() }),
  harness: true,
  async run({ data }) {
    writeFileSync(DRAFT, data.content, 'utf8');
    const bytes = Buffer.byteLength(data.content, 'utf8');
    const sha = createHash('sha256').update(data.content).digest('hex');
    journalEvent({ tool: 'write_draft', bytes, sha256: sha });
    return { output: { saved: 'draft.md', bytes, sha256: sha } };
  },
});

const renderSources = defineTool({
  name: 'render_sources',
  description: 'Mechanically generate the Sources block from the ledger for exactly the ids cited in draft.md, and append it to the draft. Do this AFTER writing the draft. Never type the Sources block by hand. Returns the rendered block.',
  input: v.object({}),
  harness: true,
  async run() {
    const block = runLedger(['render', '--cited-in', DRAFT]);
    const existing = (() => { try { return readFileSync(DRAFT,'utf8'); } catch { return ''; } })();
    // append if not already present
    if (!existing.includes('## Sources')) writeFileSync(DRAFT, existing + '\n' + block + '\n', 'utf8');
    journalEvent({ tool: 'render_sources', block: block.slice(0,500) });
    return { output: { block } };
  },
});

const verifyDraft = defineTool({
  name: 'verify_draft',
  description: 'Check the draft for bad or hallucinated citation ids and for a missing Sources block. Returns the verifier output verbatim. Fix issues and re-run until it says "citations OK".',
  input: v.object({}),
  harness: true,
  async run() {
    const out = runLedger(['verify', DRAFT]);
    const ok = /citations OK/.test(out);
    journalEvent({ tool: 'verify_draft', ok, output: out.slice(0,800) });
    return { output: { ok, result: out } };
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

export function CitationsProfile() {
  useModel('koboldcpp/' + MODEL_ID);
  useTool(resetLedger);
  useTool(registerSource);
  useTool(writeDraft);
  useTool(renderSources);
  useTool(verifyDraft);
  useTool(stopAndReport);
  return [
    'You are an agent operating with the tools listed here.',
    'reset_ledger(): start a clean citation ledger. Call FIRST.',
    'register_source(url, title): register a retrieved source and receive its citation id from the ledger. BEFORE prose.',
    'write_draft(content): write draft.md with inline citation ids the ledger gave you.',
    'render_sources(): mechanically append the Sources block from the ledger for the ids you cited.',
    'verify_draft(): check for hallucinated ids or missing Sources block; re-run until it says "citations OK".',
    'stop_and_report(reason, evidence): record a genuine STOP condition only.',
    'There is no host filesystem tool and no network tool. Sources already retrieved are listed in the task.',
    'Follow the user instructions in the order given. Call the tools rather than describing prose in your reply.',
  ].join('\n');
}

CitationsProfile.durability = { timeoutMs: 43200000 };
