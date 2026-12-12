/**
 * Smoke test for PiBridge against a real Pi installation.
 *
 * Gates, each printed as PASS/FAIL:
 *   G1  spawn `pi --mode rpc` and complete the start handshake
 *   G2  get_state returns a state record
 *   G3  get_available_models returns a model list
 *   G4  promptAndWaitSettled: submit a prompt, get a correlated response, wait for agent_settled
 *   G5  get_session_stats and get_last_assistant_text after the run
 *   G6  orderly stop (stdin closed, child exits)
 *
 * Run with: tsx test/pi-bridge.smoke.ts   (Node >= 22 on PATH)
 * Exit code 0 only if every gate passed.
 */
import { PiBridge } from '../pi-bridge.js';

const results: Array<{ gate: string; ok: boolean; detail?: string }> = [];

function gate(name: string, ok: boolean, detail = ''): void {
  results.push({ gate: name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' - ' + detail : ''}`);
}

const eventTypes = new Map<string, number>();
const assistantTexts: string[] = [];
const bridge = new PiBridge({
  args: [
    '--no-session',
    ...(process.env.SMOKE_PROVIDER ? ['--provider', process.env.SMOKE_PROVIDER] : []),
    ...(process.env.SMOKE_MODEL ? ['--model', process.env.SMOKE_MODEL] : []),
  ],
  timeoutMs: 60_000,
  onEvent: (event) => {
    eventTypes.set(event.type, (eventTypes.get(event.type) ?? 0) + 1);
    if (event.type === 'message_end') {
      const message = (event as { message?: { role?: string; content?: Array<{ type?: string; text?: string }> } }).message;
      if (message?.role === 'assistant') {
        const text = (message.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('');
        if (text) assistantTexts.push(text);
      }
    }
  },
});

try {
  await bridge.start();
  gate('G1 spawn + start handshake', true);

  const state = await bridge.getState();
  gate('G2 get_state', !!state && typeof state === 'object', JSON.stringify(state).slice(0, 200));

  const models = await bridge.getAvailableModels();
  gate('G3 get_available_models', Array.isArray(models.models), `models: ${Array.isArray(models.models) ? models.models.length : 'n/a'}`);

  try {
    const run = await bridge.promptAndWaitSettled('Reply with exactly the word OK and nothing else.', { settleTimeoutMs: 180_000 });
    const text = await bridge.getLastAssistantText();
    const captured = assistantTexts.join(' ').trim();
    const answer = (text ?? captured).trim();
    gate('G4 prompt + settle', true, `disposition=${run.disposition}`);
    gate('G4b assistant text is non-empty', answer.length > 0, `text=${JSON.stringify(answer).slice(0, 120)}`);

    const stats = await bridge.getSessionStats();
    gate('G5 session stats', !!stats, JSON.stringify(stats).slice(0, 150));
  } catch (error) {
    gate('G4 prompt + settle', false, String(error).slice(0, 300));
  }
} catch (error) {
  gate('G1 spawn + start handshake', false, String(error).slice(0, 300));
} finally {
  console.log('event types seen:', JSON.stringify(Object.fromEntries([...eventTypes.entries()].sort())));
  await bridge.stop();
  gate('G6 orderly stop', true);
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} gates passed`);
process.exit(failed ? 1 : 0);
