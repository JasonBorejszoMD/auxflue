/**
 * Harness test: a real Flue agent whose tool drives the real HermesBridge.
 *
 * Chain under test:  Flue harness (this agent) -> HermesBridge -> Hermes gateway
 *
 * Run with:
 *   flue run src/agents/hermes-bridge-harness.test.ts \
 *     -m "Call hermes_task exactly once with the task: Reply with exactly HERMES-BRIDGE-OK"
 *
 * The local KoboldCpp endpoint is registered as a custom provider; its key comes
 * from KOBOLD_API_KEY in the environment (never hardcoded).
 */
import { setProvider, useModel, useTool } from '@flue/runtime';
import { createProvider } from '@earendil-works/pi-ai';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import * as v from 'valibot';
import { HermesBridge } from '../../../bridge/hermes/hermes-bridge.js';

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

export function HermesBridgeHarnessTest() {
  useModel('koboldcpp/local');
  useTool({
    name: 'hermes_task',
    description: 'Submit a task to the long-horizon Hermes agent through its gateway bridge and return the session id.',
    input: v.object({ task: v.pipe(v.string(), v.minLength(1)) }),
    timeoutMs: 120_000,
    async run({ data, log }) {
      const bridge = new HermesBridge({ timeoutMs: 30_000 });
      try {
        const attach = await bridge.connect();
        // Never log the ticket: it is a single-use credential.
        log.info('gateway attached', { state: attach.state, protocol: attach.endpoint?.runtime_protocol });
        const sessionId = await bridge.createSession({ source: 'tui', title: `flue-harness-test-${Date.now()}` });
        const turn = await bridge.submitAndWait(sessionId, data.task, { timeoutMs: 90_000 });
        return {
          output: {
            sessionId,
            gateway: attach.url ? 'ready' : 'no-url',
            reply: turn.text,
            admissionId: turn.admissionId,
            outcome: turn.payload.outcome ?? null,
            status: turn.payload.status ?? null,
          },
        };
      } finally {
        bridge.close();
      }
    },
  });
  return 'You are a harness test. When asked to do something with Hermes, call hermes_task exactly once with the task text, then report the session id it returned.';
}
