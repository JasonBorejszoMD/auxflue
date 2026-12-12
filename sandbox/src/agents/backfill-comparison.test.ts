/**
 * Model comparison run: the backfill long-horizon task through the Flue-side Pi bridge.
 *
 * Chain:  Flue agent (model under test) -> pi_backfill tool -> PiBridge -> `pi --mode rpc`
 *         (Pi worker, same model) -> read-only clone + corpus -> proposals.jsonl
 *
 * Run from AuxFlue/sandbox:
 *   BACKFILL_RUN_DIR=<dir> ./node_modules/.bin/flue run src/agents/backfill-comparison.test.ts \
 *     -m "Run the backfill comparison: call pi_backfill once."
 *
 * The run directory must contain prompt.md, ids.txt and pgpass (read-only clone credentials).
 */
import { setProvider, useModel, useTool } from '@flue/runtime';
import { createProvider } from '@earendil-works/pi-ai';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import { readFileSync } from 'node:fs';
import * as v from 'valibot';
import { PiBridge } from '../../../bridge/pi/pi-bridge.js';

setProvider(
  createProvider({
    id: 'koboldcpp',
    auth: {
      apiKey: {
        name: 'KoboldCpp local',
        resolve: async () => ({ auth: { apiKey: process.env.KOBOLD_API_KEY } }),
      },
    },
    models: [
      {
        id: 'local',
        name: 'KoboldCpp local model',
        api: 'openai-completions',
        provider: 'koboldcpp',
        baseUrl: 'http://127.0.0.1:5001/v1',
        reasoning: true,
        input: ['text'],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: 131072,
        maxTokens: 8192,
      },
    ],
    api: openAICompletionsApi(),
  }),
);

const RUN_DIR = process.env.BACKFILL_RUN_DIR ?? '/srv/auxilium/projects/AuxMemory/rebuild/backfill/model-comparison-20261208/runs/adhoc';
const MODEL = process.env.PI_CHILD_MODEL ?? 'koboldcpp/Qwen3.6-40B-Deck-Opus-NEO-CODE-HERE-2T-OT-IQ3_M';
const PROVIDER = process.env.PI_CHILD_PROVIDER ?? 'koboldcpp';
const RPC_TIMEOUT = Number(process.env.PI_RPC_TIMEOUT_MS ?? 3_600_000);
const SETTLE_TIMEOUT = Number(process.env.PI_SETTLE_TIMEOUT_MS ?? 3_600_000);
const TOOL_TIMEOUT = Number(process.env.PI_TOOL_TIMEOUT_MS ?? 3_900_000);

export function BackfillComparison() {
  useModel('koboldcpp/local');
  useTool({
    name: 'pi_backfill',
    description: 'Run the backfill task on the local Pi worker and return its final answer.',
    input: v.object({}),
    timeoutMs: TOOL_TIMEOUT,
    async run({ log }) {
      const prompt = readFileSync(`${RUN_DIR}/prompt.md`, 'utf8');
      const bridge = new PiBridge({
        cwd: RUN_DIR,
        timeoutMs: RPC_TIMEOUT,
        eventLogPath: `${RUN_DIR}/pi-events.jsonl`,
        args: ['--session-dir', `${RUN_DIR}/pi-sessions`, '--exclude-tools', 'codemode', '--provider', PROVIDER, '--model', MODEL],
      });
      try {
        await bridge.start();
        const run = await bridge.promptAndWaitSettled(prompt, { settleTimeoutMs: SETTLE_TIMEOUT });
        const text = await bridge.getLastAssistantText();
        log.info('backfill run settled', { disposition: run.disposition, aborted: run.settled.aborted === true });
        return { output: { disposition: run.disposition, aborted: run.settled.aborted === true, text } };
      } finally {
        await bridge.stop();
      }
    },
  });
  return 'Run the backfill comparison by calling pi_backfill exactly once, then report its disposition.';
}
