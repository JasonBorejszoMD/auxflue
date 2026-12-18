// Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.
/**
 * Absurd auth gate - the enforcement point at task boundaries.
 *
 * Shapes itself to Absurd's hooks API (AbsurdHooks.wrapTaskExecution in the
 * TypeScript SDK): Absurd remains the scheduler/tracker; the token authority
 * remains the only authority. This gate never mutates a token - it only asks,
 * records the verdict, and parks the task when the answer is no.
 */
import { TokenClient, type TokenClaims } from '../../launcher/token-client.ts';

export interface TaskCheckContext {
  taskId: string;
  runId: string;
  queue?: string;
  workerId?: string;
  attempt?: number;
  /** Claim version recorded when this work was first authorized. Mismatch = stale. */
  claimVersion?: number;
}

export interface CheckRow {
  ts: string;
  taskId: string;
  runId: string;
  queue?: string;
  workerId?: string;
  attempt?: number;
  verdict: 'allow' | 'deny';
  tokenId?: string;
  claimVersion?: number;
  reason?: string;
}

/** Thrown instead of running the task. Absurd sees the run fail; the task stays parked. */
export class TaskParked extends Error {
  readonly taskId: string;
  readonly reason: string;
  constructor(taskId: string, reason: string) {
    super('task parked: ' + taskId + ' (' + reason + ')');
    this.name = 'TaskParked';
    this.taskId = taskId;
    this.reason = reason;
  }
}

export class AuthGate {
  private client: TokenClient;
  private record: (row: CheckRow) => void;

  constructor(client: TokenClient, record: (row: CheckRow) => void) {
    this.client = client;
    this.record = record;
  }

  /** AbsurdHooks.wrapTaskExecution - challenge, record, then (maybe) run. */
  async wrapTaskExecution<T>(ctx: TaskCheckContext, execute: () => Promise<T>): Promise<T> {
    const base: Omit<CheckRow, 'verdict'> = {
      ts: new Date().toISOString(),
      taskId: ctx.taskId,
      runId: ctx.runId,
      queue: ctx.queue,
      workerId: ctx.workerId,
      attempt: ctx.attempt,
    };
    let chal: { ok: boolean; claims?: TokenClaims; version?: number; reason?: string };
    try {
      chal = await this.client.challenge(ctx.taskId, ctx.runId);
    } catch (e) {
      // Fail closed: an unreachable authority is a deny, never an allow.
      this.record({ ...base, verdict: 'deny', reason: 'authority unreachable: ' + String(e).slice(0, 160) });
      throw new TaskParked(ctx.taskId, 'authority unreachable');
    }
    if (!chal.ok) {
      this.record({ ...base, verdict: 'deny', tokenId: chal.claims?.id, claimVersion: chal.version, reason: chal.reason });
      throw new TaskParked(ctx.taskId, chal.reason ?? 'denied');
    }
    if (ctx.claimVersion !== undefined && chal.version !== ctx.claimVersion) {
      this.record({ ...base, verdict: 'deny', tokenId: chal.claims?.id, claimVersion: chal.version, reason: 'claim version mismatch (expected ' + ctx.claimVersion + ')' });
      throw new TaskParked(ctx.taskId, 'claim version mismatch');
    }
    this.record({ ...base, verdict: 'allow', tokenId: chal.claims?.id, claimVersion: chal.version });
    return execute();
  }
}
