/**
 * Functional test for PiBridge against a real Pi installation.
 *
 * Unlike the smoke test this drives Pi's own tools through the bridge and
 * verifies the side effects:
 *   G7  bash tool: Pi runs a command and reports its output
 *   G8  write/edit tool: Pi creates a file whose content is verified on disk
 *   G9  orderly stop
 *
 * Run with: SMOKE_PROVIDER=koboldcpp SMOKE_MODEL=<model> tsx test/pi-bridge.functional.ts
 */
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PiBridge } from '../pi-bridge.js';

const results: Array<{ gate: string; ok: boolean; detail?: string }> = [];
function gate(name: string, ok: boolean, detail = ''): void {
  results.push({ gate: name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' - ' + detail : ''}`);
}

const workdir = mkdtempSync(join(tmpdir(), 'pi-bridge-proof-'));
const bridge = new PiBridge({
  cwd: workdir,
  timeoutMs: 120_000,
  args: [
    '--no-session',
    ...(process.env.SMOKE_PROVIDER ? ['--provider', process.env.SMOKE_PROVIDER] : []),
    ...(process.env.SMOKE_MODEL ? ['--model', process.env.SMOKE_MODEL] : []),
  ],
});

try {
  await bridge.start();
  gate('G7a start', true, `workdir=${workdir}`);

  try {
    await bridge.promptAndWaitSettled('Run this exact bash command using your bash tool, then report its output verbatim: echo bridge-ok', { settleTimeoutMs: 240_000 });
    const text = (await bridge.getLastAssistantText()) ?? '';
    gate('G7 bash tool through the bridge', text.includes('bridge-ok'), `answer=${JSON.stringify(text).slice(0, 140)}`);
  } catch (error) {
    gate('G7 bash tool through the bridge', false, String(error).slice(0, 300));
  }

  try {
    await bridge.promptAndWaitSettled('Create a file named proof.txt in the current working directory whose content is exactly BRIDGE-PROOF-123 (nothing else).', { settleTimeoutMs: 240_000 });
    const proof = join(workdir, 'proof.txt');
    const ok = existsSync(proof) && readFileSync(proof, 'utf8').includes('BRIDGE-PROOF-123');
    gate('G8 write tool through the bridge', ok, ok ? 'proof.txt verified on disk' : 'proof.txt missing or wrong content');
  } catch (error) {
    gate('G8 write tool through the bridge', false, String(error).slice(0, 300));
  }
} catch (error) {
  gate('G7a start', false, String(error).slice(0, 300));
} finally {
  await bridge.stop();
  gate('G9 orderly stop', true);
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} gates passed`);
process.exit(failed ? 1 : 0);
