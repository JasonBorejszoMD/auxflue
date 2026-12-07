'use agent';
import { useModel, useTool } from '@flue/runtime';
import * as v from 'valibot';
import { PiBridge } from '../pi-bridge.js';

/**
 * Short-horizon delegation: hands a coding task to a Pi RPC child process and
 * returns its final assistant text plus session statistics.
 *
 * The bridge drives Pi but never launches a model server. Pi must already be
 * configured with a reachable provider (for example KoboldCpp on
 * http://127.0.0.1:5001/v1, started manually by the owner).
 *
 * Scope note: this runs Pi on the host, not inside the Flue sandbox, because
 * the sandbox driver exposes one-shot exec rather than a long-lived piped
 * process. Sandboxed Pi is a separate hardening phase.
 */
export function PiDelegate() {
	useModel('anthropic/claude-haiku-4-5');
	useTool({
		name: 'pi_delegate',
		description:
			'Delegate a coding task to the Pi coding agent over its RPC mode. ' +
			'Runs Pi headlessly, waits for the run to settle, and returns the final text and stats.',
		input: v.object({
			task: v.pipe(v.string(), v.minLength(1)),
			model: v.optional(v.string()),
			provider: v.optional(v.string()),
			timeoutMs: v.optional(v.number()),
		}),
		timeoutMs: 600_000,
		async run({ data, log }) {
			const task = data.task.trim();
			if (!task) throw new Error('task must be a non-empty string');
			const args: string[] = [];
			// Keep Pi's session JSONL as run evidence when Flue provides a run dir.
			if (process.env.FLUE_RUN_DIR) args.push('--session-dir', `${process.env.FLUE_RUN_DIR}/pi-sessions`);
			else args.push('--no-session');
			if (data.provider) args.push('--provider', data.provider);
			if (data.model) args.push('--model', data.model);
			const bridge = new PiBridge({
				args,
				timeoutMs: data.timeoutMs ?? 120_000,
				eventLogPath: process.env.FLUE_RUN_DIR ? `${process.env.FLUE_RUN_DIR}/pi-events.jsonl` : undefined,
			});
			try {
				await bridge.start();
				const { disposition, settled } = await bridge.promptAndWaitSettled(task);
				const stats = await bridge.getSessionStats();
				const text = await bridge.getLastAssistantText();
				log.info('pi delegation settled', { disposition, aborted: settled.aborted === true });
				return { output: { text, aborted: settled.aborted === true, stats } };
			} finally {
				await bridge.stop();
			}
		},
	});
	return 'When a coding task should run under the Pi coding agent, call `pi_delegate` and report the result.';
}
