/**
 * Hermes gateway bridge for the Flue harness.
 *
 * Drives the long-horizon Hermes agent from Flue/Pi side code by speaking the
 * TUI gateway JSON-RPC protocol over WebSocket. It obtains a single-use ticket
 * by shelling out to `hermes gateway attach --json` (the supported bootstrap on
 * the installed version), then correlates JSON-RPC requests and responses.
 *
 * No third-party dependencies: Node >= 22 provides a global WebSocket.
 * This module never launches KoboldCpp or loads a model; that remains a manual,
 * owner-directed act. It only manages a conversation with an already-running
 * Hermes gateway.
 */

import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface HermesEndpoint {
  profile_id: string;
  instance_id: string;
  api_origin: string;
  runtime_protocol: number;
  supervisor: string;
  capabilities?: string[];
}

export interface AttachResult {
  state: string;
  url: string;
  protocols: string[];
  endpoint: HermesEndpoint;
  ticket: string;
}

export interface BridgeOptions {
  /** Timeout for the attach subprocess and for each JSON-RPC request. */
  timeoutMs?: number;
}

type Pending = {
  resolve: (value: unknown) => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

/** Result of one completed turn: the streamed reply plus its admission. */
export interface TurnResult {
  text: string;
  admissionId?: string;
  payload: Record<string, unknown>;
}

type TurnWaiter = {
  sessionId: string;
  admissionId?: string;
  deltas: string[];
  resolve: (result: TurnResult) => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

type RpcRequest = { jsonrpc: '2.0'; id: number; method: string; params?: unknown };
type RpcResponse = { jsonrpc: '2.0'; id: number; result?: unknown; error?: { code: number; message: string } };
type ServerRequest = { jsonrpc: '2.0'; id: string; method: string; params?: unknown };

const DEFAULT_TIMEOUT_MS = 30_000;

/** Mint a fresh single-use gateway ticket. Tickets expire ~30s after minting. */
export async function attachGateway(timeoutMs = DEFAULT_TIMEOUT_MS): Promise<AttachResult> {
  const { stdout } = await execFileAsync('hermes', ['gateway', 'attach', '--json'], {
    timeout: timeoutMs,
    maxBuffer: 1024 * 1024,
  });
  const result = JSON.parse(stdout) as AttachResult;
  if (result.state !== 'ready' || !result.url || !result.protocols?.length) {
    throw new Error(`hermes gateway attach did not yield a ready gateway: ${result.state}`);
  }
  return result;
}

export class HermesBridge {
  private ws: WebSocket | null = null;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private readonly timeoutMs: number;
  private readyWaiters: Array<() => void> = [];
  private turnWaiters: TurnWaiter[] = [];
  private isReady = false;

  constructor(private readonly options: BridgeOptions = {}) {
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  /** Attach, open the socket, wait for gateway.ready, advertise client capabilities. */
  async connect(): Promise<AttachResult> {
    const attach = await attachGateway(this.timeoutMs);
    this.isReady = false;
    this.ws = new WebSocket(attach.url, attach.protocols);
    const socket = this.ws;

    // One persistent listener routes every frame: ready detection, RPC
    // responses, and server->client requests.
    socket.addEventListener('message', (ev: MessageEvent) => {
      const frame = this.parse(ev);
      if (!frame) return;
      if (!this.isReady && this.isReadyFrame(frame)) {
        this.isReady = true;
        for (const waiter of this.readyWaiters) waiter();
        this.readyWaiters = [];
      }
      this.dispatch(frame);
    });
    socket.addEventListener('close', () => {
      this.isReady = false;
      this.rejectAll(new Error('gateway websocket closed'));
    });

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timed out waiting for gateway.ready')), this.timeoutMs);
      const readyWaiter = () => { clearTimeout(timer); resolve(); };
      this.readyWaiters.push(readyWaiter);
      socket.addEventListener('error', (ev: Event) => {
        clearTimeout(timer);
        reject(new Error(`gateway websocket error: ${String((ev as { message?: string }).message ?? 'unknown')}`));
      });
    });

    // Advertise that this host answers server->client requests. Per the gateway
    // contract, failing to do so makes every such request fail immediately.
    await this.request('client.capabilities', { server_requests: true });
    // We do not implement approval/clarify/sudo/secret handlers: answer any
    // server->client request with -32601 so the agent fails fast rather than
    // waiting out a deadline.
    return attach;
  }

  private parse(ev: MessageEvent): Record<string, unknown> | null {
    try {
      const data = typeof ev.data === 'string' ? ev.data : String(ev.data);
      const obj = JSON.parse(data);
      return obj && typeof obj === 'object' ? (obj as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  }

  private isReadyFrame(frame: Record<string, unknown>): boolean {
    const params = frame.params as { type?: string } | undefined;
    return frame.method === 'event' && params?.type === 'gateway.ready';
  }

  private handleServerRequest(frame: Record<string, unknown>): void {
    const id = frame.id;
    if (typeof id !== 'string' || typeof frame.method !== 'string') return;
    const reply: RpcResponse = {
      jsonrpc: '2.0',
      id: id as unknown as number,
      error: { code: -32601, message: 'method not implemented by Flue bridge' },
    };
    try { this.ws?.send(JSON.stringify(reply)); } catch { /* socket gone */ }
  }

  private dispatch(frame: Record<string, unknown>): void {
    if (frame.method === 'event') {
      this.handleEvent(frame.params as Record<string, unknown> | undefined);
      return;
    }
    if (typeof frame.id === 'string' && typeof frame.method === 'string') {
      this.handleServerRequest(frame);
      return;
    }
    if (typeof frame.id !== 'number') return; // event frames have no id
    const pending = this.pending.get(frame.id);
    if (!pending) return;
    this.pending.delete(frame.id);
    clearTimeout(pending.timer);
    if (frame.error) {
      const err = frame.error as { code?: number; message?: string };
      pending.reject(new Error(`gateway RPC ${err.code ?? '?'}: ${err.message ?? 'unknown'}`));
    } else {
      pending.resolve(frame.result);
    }
  }

  /** Send a JSON-RPC request and await its correlated response. */
  async request(method: string, params?: unknown): Promise<unknown> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('HermesBridge is not connected');
    }
    const id = this.nextId++;
    const frame: RpcRequest = { jsonrpc: '2.0', id, method };
    if (params !== undefined) frame.params = params;

    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`gateway RPC timed out: ${method}`));
      }, this.timeoutMs);
      this.pending.set(id, { resolve, reject, timer });

      try { this.ws!.send(JSON.stringify(frame)); }
      catch (e) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(e as Error);
      }
    });
  }

  /** Convenience: create a fresh long-horizon session. */
  async createSession(params: { source?: string; title?: string; model?: string; provider?: string } = {}): Promise<string> {
    const result = await this.request('session.create', {
      source: params.source ?? 'tui',
      ...(params.title ? { title: params.title } : {}),
      ...(params.model ? { model: params.model } : {}),
      ...(params.provider ? { provider: params.provider } : {}),
    }) as { session_id?: string };
    if (!result?.session_id) throw new Error('session.create returned no session_id');
    return result.session_id;
  }

  /** Route one gateway event to any matching turn waiter. */
  private handleEvent(params?: Record<string, unknown>): void {
    if (!params) return;
    const sessionId = typeof params.session_id === 'string' ? params.session_id : undefined;
    const type = typeof params.type === 'string' ? params.type : undefined;
    const payload = params.payload && typeof params.payload === 'object' ? (params.payload as Record<string, unknown>) : {};
    const admissionId = typeof params.admission_id === 'string' ? params.admission_id
      : typeof payload.admission_id === 'string' ? payload.admission_id : undefined;
    if (!sessionId || !type) return;
    for (const waiter of [...this.turnWaiters]) {
      if (waiter.sessionId !== sessionId) continue;
      if (waiter.admissionId && admissionId && admissionId !== waiter.admissionId) continue;
      if (type === 'message.delta') {
        const text = payload.text;
        if (typeof text === 'string') waiter.deltas.push(text);
      } else if (type === 'message.complete') {
        clearTimeout(waiter.timer);
        this.turnWaiters = this.turnWaiters.filter((w) => w !== waiter);
        const streamed = waiter.deltas.join('');
        const finalText = typeof payload.text === 'string' ? payload.text : '';
        waiter.resolve({ text: streamed || finalText, admissionId, payload });
      }
    }
  }

  /**
   * Submit a turn and wait for its completion event, returning the streamed reply.
   * The control surface stays on the Flue side: the caller gets the answer here,
   * not through Hermes' own clients.
   */
  async submitAndWait(sessionId: string, text: string, options: { timeoutMs?: number } = {}): Promise<TurnResult> {
    let waiter: TurnWaiter | undefined;
    const done = new Promise<TurnResult>((resolve, reject) => {
      waiter = {
        sessionId,
        deltas: [],
        resolve,
        reject,
        timer: setTimeout(() => {
          this.turnWaiters = this.turnWaiters.filter((w) => w !== waiter);
          reject(new Error('hermes turn timed out waiting for message.complete'));
        }, options.timeoutMs ?? 600_000),
      };
      this.turnWaiters.push(waiter);
    });
    try {
      const receipt = (await this.submit(sessionId, text)) as { admission_id?: string } | undefined;
      if (receipt?.admission_id && waiter) waiter.admissionId = receipt.admission_id;
      return await done;
    } catch (error) {
      if (waiter) {
        clearTimeout(waiter.timer);
        this.turnWaiters = this.turnWaiters.filter((w) => w !== waiter);
      }
      throw error;
    }
  }

  /** Submit a user turn to a session. The gateway requires a client-side input id. */
  async submit(sessionId: string, text: string): Promise<unknown> {
    return this.request('prompt.submit', {
      session_id: sessionId,
      input_id: randomUUID().replace(/-/g, ''),
      text,
    });
  }

  /** Steer the in-flight turn, or interrupt it. */
  async steer(sessionId: string, text: string): Promise<unknown> {
    return this.request('session.steer', { session_id: sessionId, text });
  }

  async interrupt(sessionId: string): Promise<unknown> {
    return this.request('session.interrupt', { session_id: sessionId });
  }

  close(): void {
    this.ws?.close();
    this.ws = null;
    this.isReady = false;
    this.rejectAll(new Error('bridge closed'));
  }

  private rejectAll(reason: Error): void {
    for (const [, p] of this.pending) {
      clearTimeout(p.timer);
      p.reject(reason);
    }
    this.pending.clear();
  }
}
