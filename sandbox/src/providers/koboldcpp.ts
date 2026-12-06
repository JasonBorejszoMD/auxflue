import { createProvider } from '@earendil-works/pi-ai';
import { openAICompletionsApi } from '@earendil-works/pi-ai/api/openai-completions.lazy';
import { setProvider } from '@flue/runtime';

// Local KoboldCpp LLM endpoint (stage-1 qualification). Keyless, local-only.
const BASE_URL = process.env.KOBOLDCPP_BASE_URL ?? 'http://127.0.0.1:5001/v1';
const MODEL_ID = 's1-mini-cleanup';

setProvider(
  createProvider({
    id: 'koboldcpp',
    auth: {
      apiKey: {
        name: 'KoboldCpp (keyless local)',
        resolve: async () => ({ auth: {} }),
      },
    },
    models: [
      {
        id: MODEL_ID,
        name: 's1-mini-cleanup (KoboldCpp local)',
        api: 'openai-completions',
        provider: 'koboldcpp',
        baseUrl: BASE_URL,
        reasoning: false,
        input: ['text'],
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
        contextWindow: 4096,
        maxTokens: 512,
      },
    ],
    api: openAICompletionsApi(),
  }),
);
