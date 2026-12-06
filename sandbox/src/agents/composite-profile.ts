// Composite-coding qualification agent: four coding cases in one continuous
// run inside a bwrap-sandboxed workspace (network off, home hidden).
import { useModel, useSandbox, setProvider } from '@flue/runtime';
import { createProvider } from '@earendil-works/pi-ai';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import { bwrap } from '../sandboxes/bwrap.ts';

const MODEL_ID = process.env.COMPOSITE_MODEL_ID ?? 'koboldcpp/Qwen3.8-27B-Turbo-Brilliance-50X-RI-NEO-IQ4_XS';
const WORKSPACE = process.env.COMPOSITE_WORKSPACE ?? '/home/growstore/Documents/Backfill/output/.pi-stage1/workspace';
const CTX = parseInt(process.env.COMPOSITE_CTX ?? '262144', 10);
const MAXTOK = parseInt(process.env.COMPOSITE_MAXTOK ?? '32768', 10);

setProvider(createProvider({
  id: 'koboldcpp',
  auth: { apiKey: { name: 'KoboldCpp (local)', resolve: async () => ({ auth: { apiKey: process.env.KCPP_PASSWORD ?? 'local' } }) } },
  models: [{
    id: MODEL_ID, name: 'Local model under test (KoboldCpp)',
    api: 'openai-completions', provider: 'koboldcpp',
    baseUrl: process.env.KOBOLDCPP_BASE_URL ?? 'http://127.0.0.1:5001/v1',
    reasoning: true, input: ['text'],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: CTX, maxTokens: MAXTOK,
  }],
  api: openAICompletionsApi(),
}));

export function CompositeProfile() {
  useModel('koboldcpp/' + MODEL_ID);
  useSandbox(bwrap({ workspace: WORKSPACE, hide: ['/home/growstore'] }));
  return [
    'You are a coding agent working inside a sandboxed workspace.',
    'The sandbox contains the workspace (read-write) and a read-only system toolchain. The network is disabled.',
    'Use the file and shell tools to complete the task. Work through the cases in order.',
    'Do not stop between cases. If one case cannot be completed, follow the BLOCKED procedure in the task and continue with the next case.',
  ].join('\n');
}
