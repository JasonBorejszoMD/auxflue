/**
 * Pi coding-agent RPC bridge for the Flue harness.
 *
 * Spawns `pi --mode rpc` as a long-lived child process and speaks its JSONL
 * protocol over stdin/stdout: commands in, correlated responses and streamed
 * session events out (see the Pi docs: rpc.md, rpc-commands.md, json.md).
 *
 * This mirrors hermes-bridge.ts, but Pi exposes a JSONL subprocess protocol
 * rather than a WebSocket gateway, so correlation happens over pipes instead
 * of a socket. Framing is strict LF-only: the stream is split on byte 0x0A and
 * never with a line reader that also splits on U+2028/U+2029.
 *
 * No third-party dependencies. The child is a normal Node subprocess.
 *
 * This module never launches KoboldCpp or loads a model; that remains a
 * manual, owner-directed act. It only drives an already-configured Pi.
 *
 * Runtime note: the `pi` launcher needs Node >= 22 on PATH. When the parent
 * process runs under an older system Node, pass an `env` whose PATH starts
 * with a suitable Node bin directory (for example the nvm or Pi-managed one).
 */

import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createWriteStream, mkdirSync, type WriteStream } from 'node:fs';
import { dirname } from 'node:path';

export interface PiBridgeOptions {
  /** Executable to run. Defaults to `pi` resolved from PATH. */
  piPath?: string;
  /** Extra CLI arguments placed before `--mode rpc` (model, session dir, tool policy...). */
  args?: string[];
  /** Working directory for the Pi child process. */
  cwd?: string;
  /** Environment for the child. Defaults to `process.env`. */
  env?: NodeJS.ProcessEnv;
  /** Timeout for one command response, in milliseconds. Default 30s. */
  timeoutMs?: number;
  /** Optional JSONL evidence sink for every session event received. */
  eventLogPath?: string;
  /** Optional listener invoked for every session event. */
  onEvent?: (event: PiEvent) => void;
}

/** A streamed session event record (agent_start, message_end, tool_execution_*, ...). */
export type PiEvent = Record<string, unknown> & { type: string };

/** JSON value carried by RPC responses; mirrors what the protocol can transmit. */
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

export type JsonRecord = Record<string, JsonValue>;

type PiResponse = {
  type: 'response';
  command: string;
  success: boolean;
  data?: unknown;
  error?: string;
  id?: string;
};

type Pending = {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout>;
  command: string;
};

const DEFAULT_TIMEOUT_MS = 30_000;

export class PiBridge {
  private readonly options: PiBridgeOptions;
  private readonly timeoutMs: number;
  private child: ChildProcessWithoutNullStreams | null = null;
  private nextId = 1;
  private pending = new Map<string, Pending>();
  private buffer: Buffer = Buffer.alloc(0);
  private stderrTail = '';
  private eventSequence = 0;
  private eventLog: WriteStream | null = null;
  private settledWaiters: Array<(event: PiEvent) => void> = [];
  /** Repetition guard: only pathological runs of identical tool calls trip it. */
  private lastToolSignature: string | null = null;
  private toolRepeatCount = 0;
  private readonly toolRepeatLimit: number = Number(process.env.PI_TOOL_REPEAT_LIMIT ?? 65) || 65;
  private exitWaiters: Array<(code: number | null) => void> = [];
  private exited = false;

  constructor(options: PiBridgeOptions = {}) {
    this.options = options;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  /** Spawn the Pi RPC child process. */
  async start(): Promise<void> {
    if (this.child) throw new Error('PiBridge already started');
    if (this.options.eventLogPath) {
      mkdirSync(dirname(this.options.eventLogPath), { recursive: true });
      this.eventLog = createWriteStream(this.options.eventLogPath, { flags: 'a' });
    }
    const piPath = this.options.piPath ?? 'pi';
    const args = [...(this.options.args ?? []), '--mode', 'rpc'];
    const child = spawn(piPath, args, {
      cwd: this.options.cwd,
      env: this.options.env ?? process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child = child;
    this.exited = false;
    this.buffer = Buffer.alloc(0);
    this.stderrTail = '';

    child.stdout.on('data', (chunk: Buffer) => this.onStdout(chunk));
    child.stderr.on('data', (chunk: Buffer) => {
      // Diagnostics only; stderr is never protocol data.
      this.stderrTail = (this.stderrTail + chunk.toString('utf8')).slice(-4000);
    });
    child.on('exit', (code) => {
      this.exited = true;
      this.rejectAll(new Error(`pi rpc process exited (code ${code ?? 'null'})${this.stderrSummary()}`));
      for (const waiter of this.exitWaiters) waiter(code);
      this.exitWaiters = [];
      this.eventLog?.end();
      this.eventLog = null;
    });
    await new Promise<void>((resolve, reject) => {
      child.once('error', (err) => {
        this.child = null;
        reject(new Error(`failed to spawn pi (${piPath}): ${err.message}`));
      });
      child.once('spawn', () => resolve());
    });
  }

  private stderrSummary(): string {
    const tail = this.stderrTail.trim();
    if (!tail) return '';
    const lines = tail.split('\n').slice(-6).join('\n');
    return `\npi stderr tail:\n${lines}`;
  }

  /** Split stdout strictly on LF (byte 0x0A), tolerating a trailing CR. */
  private onStdout(chunk: Buffer): void {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    let index: number;
    while ((index = this.buffer.indexOf(0x0a)) !== -1) {
      let line = this.buffer.subarray(0, index);
      this.buffer = this.buffer.subarray(index + 1);
      if (line.length && line[line.length - 1] === 0x0d) line = line.subarray(0, line.length - 1);
      if (!line.length) continue;
      this.handleLine(line.toString('utf8'));
    }
  }

  private handleLine(text: string): void {
    let record: Record<string, unknown>;
    try {
      record = JSON.parse(text) as Record<string, unknown>;
    } catch {
      return; // Ignore non-JSON noise; protocol records are complete lines.
    }
    if (!record || typeof record !== 'object') return;
    if (record.type === 'response') {
      this.handleResponse(record as unknown as PiResponse);
      return;
    }
    if (typeof record.type !== 'string') return;
    const event = record as PiEvent;
    this.eventSequence += 1;
    this.eventLog?.write(JSON.stringify({ sequence: this.eventSequence, receivedAt: new Date().toISOString(), event }) + '\n');
    if (event.type === 'tool_execution_start') {
      const record = event as unknown as Record<string, unknown>;
      const tool = String(record.toolName ?? record.name ?? '');
      const args = record.args ?? record.input ?? null;
      const signature = tool + ' ' + JSON.stringify(args);
      if (signature === this.lastToolSignature) {
        this.toolRepeatCount += 1;
      } else {
        this.lastToolSignature = signature;
        this.toolRepeatCount = 1;
      }
      if (this.toolRepeatCount >= this.toolRepeatLimit) {
        // Pathological repetition: record why, settle the run as aborted, stop the child.
        this.eventLog?.write(JSON.stringify({
          sequence: this.eventSequence, receivedAt: new Date().toISOString(),
          event: { type: 'duplicate_tool_call_guard', repeatedTool: tool, count: this.toolRepeatCount },
        }) + '\n');
        const trip = { type: 'agent_settled', aborted: true, reason: 'duplicate_tool_call_guard', repeatedTool: tool } as unknown as PiEvent;
        const waiters = this.settledWaiters;
        this.settledWaiters = [];
        for (const waiter of waiters) waiter(trip);
        void this.stop().catch(() => undefined);
        return;
      }
    }
    this.options.onEvent?.(event);
    if (event.type === 'agent_settled') {
      const waiters = this.settledWaiters;
      this.settledWaiters = [];
      for (const waiter of waiters) waiter(event);
    }
  }

  private handleResponse(response: PiResponse): void {
    const id = response.id;
    if (typeof id !== 'string') return;
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    clearTimeout(pending.timer);
    if (response.success) {
      pending.resolve(response.data);
    } else {
      pending.reject(new Error(`pi rpc ${pending.command} failed: ${response.error ?? 'unknown error'}`));
    }
  }

  private send(record: Record<string, unknown>): void {
    const child = this.child;
    if (!child || this.exited || !child.stdin.writable) throw new Error('PiBridge is not connected');
    child.stdin.write(JSON.stringify(record) + '\n');
  }

  /** Send one command and await its correlated response data. */
  request<T = unknown>(command: Record<string, unknown> & { type: string }, timeoutMs?: number): Promise<T> {
    const id = typeof command.id === 'string' ? command.id : `req-${this.nextId++}`;
    const frame = { ...command, id };
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`pi rpc timed out: ${command.type}`));
      }, timeoutMs ?? this.timeoutMs);
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject, timer, command: command.type });
      try {
        this.send(frame);
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(error as Error);
      }
    });
  }

  /** Resolve with the next `agent_settled` event. Subscribe before prompting. */
  waitForSettled(timeoutMs?: number): Promise<PiEvent> {
    return new Promise<PiEvent>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.settledWaiters = this.settledWaiters.filter((waiter) => waiter !== onSettled);
        reject(new Error('timed out waiting for agent_settled'));
      }, timeoutMs ?? this.timeoutMs);
      const onSettled = (event: PiEvent) => {
        clearTimeout(timer);
        resolve(event);
      };
      this.settledWaiters.push(onSettled);
    });
  }

  /** Submit a prompt and wait until Pi has no remaining automatic work. */
  async promptAndWaitSettled(
    message: string,
    options: { streamingBehavior?: 'steer' | 'followUp'; settleTimeoutMs?: number } = {},
  ): Promise<{ disposition: string; settled: PiEvent }> {
    const settledPromise = this.waitForSettled(options.settleTimeoutMs);
    try {
      const data = (await this.request<{ disposition?: string }>({
        type: 'prompt',
        message,
        ...(options.streamingBehavior ? { streamingBehavior: options.streamingBehavior } : {}),
      })) as { disposition?: string };
      const settled = await settledPromise;
      return { disposition: data?.disposition ?? 'unknown', settled };
    } catch (error) {
      // Do not leak a waiter when the prompt was rejected.
      this.settledWaiters = [];
      throw error;
    }
  }

  /** Queue a steering message during a run. */
  steer(message: string): Promise<unknown> {
    return this.request({ type: 'steer', message });
  }

  /** Queue a follow-up message for after the run. */
  followUp(message: string): Promise<unknown> {
    return this.request({ type: 'follow_up', message });
  }

  /** Abort the current run and wait until idle. */
  abort(): Promise<unknown> {
    return this.request({ type: 'abort' }, Math.max(this.timeoutMs, 120_000));
  }

  getState(): Promise<JsonRecord> {
    return this.request({ type: 'get_state' });
  }

  getAvailableModels(): Promise<{ models?: JsonValue[] }> {
    return this.request({ type: 'get_available_models' });
  }

  setModel(provider: string, modelId: string): Promise<unknown> {
    return this.request({ type: 'set_model', provider, modelId });
  }

  getSessionStats(): Promise<JsonRecord> {
    return this.request({ type: 'get_session_stats' });
  }

  getLastAssistantText(): Promise<string | null> {
    return this.request<{ text?: string | null }>({ type: 'get_last_assistant_text' }).then((data) => data?.text ?? null);
  }

  /** Run a shell command through Pi's own bash command (added to its context). */
  bash(command: string, excludeFromContext = false): Promise<JsonRecord> {
    return this.request({ type: 'bash', command, excludeFromContext }, Math.max(this.timeoutMs, 300_000));
  }

  /** Close stdin for an orderly shutdown, then escalate if the child lingers. */
  async stop(graceMs = 10_000): Promise<void> {
    const child = this.child;
    if (!child) return;
    const exited = this.exited;
    if (!exited) {
      const waitExit = new Promise<void>((resolve) => this.exitWaiters.push(() => resolve()));
      try { child.stdin.end(); } catch { /* already closed */ }
      const graceful = await Promise.race([
        waitExit.then(() => true),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), graceMs)),
      ]);
      if (!graceful) {
        child.kill('SIGTERM');
        const terminated = await Promise.race([
          waitExit.then(() => true),
          new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 5_000)),
        ]);
        if (!terminated) child.kill('SIGKILL');
      }
    }
    this.child = null;
    this.rejectAll(new Error('PiBridge stopped'));
    this.eventLog?.end();
    this.eventLog = null;
  }

  private rejectAll(reason: Error): void {
    for (const [, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(reason);
    }
    this.pending.clear();
  }
}
