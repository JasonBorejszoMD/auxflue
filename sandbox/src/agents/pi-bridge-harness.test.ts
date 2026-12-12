/**
 * Harness test: a real Flue agent whose tool drives the real PiBridge.
 *
 * Chain under test:  Flue harness (this agent) -> PiBridge -> `pi --mode rpc` -> model
 *
 * Run with:
 *   flue run src/agents/pi-bridge-harness.test.ts \
 *     -m "Call pi_task once, asking Pi to run: echo HARNESS-BRIDGE-OK > /tmp/user/1000/opencode/harness-proof.txt && cat /tmp/user/1000/opencode/harness-proof.txt . Then report Pi's answer."
 *
 * The local KoboldCpp endpoint is registered as a custom provider; its key comes
 * from KOBOLD_API_KEY in the environment (never hardcoded).
 */
import { setProvider, useModel, useTool } from '@flue/runtime';
import { createProvider } from '@earendil-works/pi-ai';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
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

export function PiBridgeHarnessTest() {
  useModel('koboldcpp/local');
  useTool({
    name: 'pi_task',
    description: "Hand a coding task to the local Pi coding agent and return its final answer.",
    input: v.object({ task: v.pipe(v.string(), v.minLength(1)) }),
    timeoutMs: 600_000,
    async run({ data, log }) {
      const bridge = new PiBridge({
        args: [
          '--no-session',
          '--provider', process.env.PI_CHILD_PROVIDER ?? 'koboldcpp',
          '--model', process.env.PI_CHILD_MODEL ?? 'koboldcpp/Qwen3.8-27B-Turbo-Brilliance-50X-RI-NEO-IQ4_XS',
        ],
        timeoutMs: 120_000,
      });
      try {
        await bridge.start();
        const run = await bridge.promptAndWaitSettled(data.task, { settleTimeoutMs: 300_000 });
        const text = await bridge.getLastAssistantText();
        log.info('pi task settled', { disposition: run.disposition });
        return { output: { text } };
      } finally {
        await bridge.stop();
      }
    },
  });
  return 'You are a harness test. When asked to do something with Pi, call pi_task exactly once with the task text, then report what it returned.';
}
