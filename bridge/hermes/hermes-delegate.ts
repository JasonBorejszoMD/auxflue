'use agent';
import { useModel, useTool } from '@flue/runtime';
import * as v from 'valibot';
import { HermesBridge } from './hermes-bridge.js';

/**
 * Long-horizon delegation: hands a task to the Hermes gateway bridge and
 * returns the submitted turn for follow-up in the Flue conversation.
 *
 * This agent does not itself run the Hermes turn to completion here — the
 * gateway owns that session. It creates the session and submits the prompt;
 * the owner observes results through Hermes' own client surfaces.
 */
export function HermesDelegate() {
	useModel('anthropic/claude-haiku-4-5');
	useTool({
		name: 'hermes_delegate',
		description:
			'Delegate a long-horizon task to Hermes via the gateway bridge. ' +
			'Creates a fresh Hermes session and submits the task text.',
		input: v.object({ task: v.pipe(v.string(), v.minLength(1)) }),
		timeoutMs: 60_000,
		async run({ data, log }) {
			const task = data.task.trim();
			if (!task) throw new Error('task must be a non-empty string');
			const bridge = new HermesBridge({ timeoutMs: 30_000 });
			try {
				await bridge.connect();
				const sessionId = await bridge.createSession({ source: 'tui', title: 'flue-delegation' });
				await bridge.submit(sessionId, task);
				log.info('hermes delegation submitted', { sessionId });
				return { output: { sessionId, submitted: true } };
			} finally {
				bridge.close();
			}
		},
	});
	return 'When a task is long-horizon, call `hermes_delegate` with the task text and report the session id.';
}
