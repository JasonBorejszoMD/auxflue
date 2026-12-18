/*
 * Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.*
 * Client for the per-project OAuth challenge endpoint (unix socket).
 * The authority answers questions; it never accepts instructions.
 */
import http from 'node:http';

export interface TokenClaims {
  id: string;
  sub: string;
  project: string;
  role: string;
  scopes: string[];
  version: number;
  status: string;
  expiresAt?: string;
}

function post(socketPath: string, path: string, body: unknown, agentToken?: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body ?? {});
    const req = http.request(
      {
        socketPath, path, method: 'POST',
        headers: {
          'content-type': 'application/json',
          'content-length': Buffer.byteLength(data),
          ...(agentToken ? { authorization: 'Bearer ' + agentToken } : {}),
        },
        timeout: 5000,
      },
      (res) => {
        let out = '';
        res.on('data', (c) => (out += c));
        res.on('end', () => {
          try { resolve({ status: res.statusCode, body: JSON.parse(out) }); }
          catch { resolve({ status: res.statusCode, body: { raw: out } }); }
        });
      },
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('token authority timeout')));
    req.end(data);
  });
}

export class TokenClient {
  private socketPath: string;
  private agentToken: string;

  constructor(socketPath: string, agentToken: string) {
    this.socketPath = socketPath;
    this.agentToken = agentToken;
  }

  /** OAuth challenge: verify the agent token for this chunk before it may run. */
  async challenge(chunkId: string, taskId: string): Promise<{ ok: boolean; claims?: TokenClaims; version?: number; reason?: string; rights?: any; pathsHash?: string }> {
    const r = await post(this.socketPath, '/authorize', { token: this.agentToken, chunkId, taskId }, this.agentToken);
    if (r.status !== 200) return { ok: false, reason: r.body?.error ?? 'authorize failed (' + r.status + ')' };
    return { ok: true, claims: r.body.claims, version: r.body.version, rights: r.body.rights, pathsHash: r.body.pathsHash };
  }

  /** Exchange for a narrowed, short-lived access token. Never widens scopes. */
  async exchange(scopes: string[]): Promise<{ accessToken: string; scopes: string[] }> {
    const r = await post(this.socketPath, '/token', { token: this.agentToken, scopes }, this.agentToken);
    if (r.status !== 200) throw new Error('token exchange failed: ' + (r.body?.error ?? r.status));
    return r.body;
  }
}
