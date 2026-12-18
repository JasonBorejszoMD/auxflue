/*
 * Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.*
 * Sandbox policy model - the single source of truth for what a sandbox allows.
 * Spec: /srv/auxilium/projects/SATOR/AGENT-SANDBOX-SPEC-DRAFT-20261216.md
 * Phase 1: types, profiles, validation. Kernel enforcement lives in launch.ts.
 */
export type Profile = 'dev' | 'standard' | 'hardened' | 'air-gapped';
export type LanguageId = 'typescript' | 'javascript' | 'java' | 'cpp' | 'python' | 'shell';
export type Transport = 'rest' | 'stream' | 'tunnel' | 'ssh' | 'reticulum' | 'websocket';

export interface AuthRule {
  scheme: 'oauth2' | 'bearer' | 'api-key' | 'mtls' | 'ssh-key' | 'basic';
  injectAt: 'proxy' | 'env' | 'file';
  secretRef: string; // a NAME, never the secret
  scopes?: string[];
}

export interface NetworkRule {
  transport: Transport;
  direction: 'egress' | 'ingress';
  host: string;
  port?: number;
  auth?: AuthRule;
  limits?: { ratePerMin?: number; maxBytes?: number };
  /** L7 rules: which request paths and methods are allowed through. Empty = all. */
  paths?: { path: string; methods?: string[] }[];
}

export interface MountRule {
  kind: 'ro' | 'rw' | 'hide' | 'tmpfs';
  path: string;
  target?: string;
}

export interface SandboxPolicy {
  profile: Profile;
  network: NetworkRule[];
  filesystem: MountRule[];
  environment: {
    languages: LanguageId[];
    runtimes: Partial<Record<LanguageId, string[]>>;
    envAllowlist: string[];
  };
  resources: { cpu?: number; memoryMB?: number; pids?: number; gpuDevices?: string[] };
  audit: { execLog: boolean; fileLog: boolean; networkLog: boolean };
  credential: { tokenRef: string; injectAt: 'proxy' | 'env' | 'file' };
}

export const LANGUAGE_RUNTIMES: Record<LanguageId, string[]> = {
  typescript: ['node', 'tsc', 'tsx'],
  javascript: ['node'],
  java: ['java', 'javac'],
  cpp: ['g++', 'clang++', 'ld', 'make'],
  python: ['python3'],
  shell: ['bash'],
};

const BASE = {
  network: [] as NetworkRule[],
  filesystem: [] as MountRule[],
  environment: { languages: ['typescript', 'javascript', 'python', 'shell'] as LanguageId[], runtimes: {} as SandboxPolicy['environment']['runtimes'], envAllowlist: ['LANG', 'TERM', 'TZ'] },
  resources: {},
  audit: { execLog: true, fileLog: true, networkLog: true },
};

export const PROFILES: Record<Profile, Omit<SandboxPolicy, 'credential'>> = {
  dev: { ...BASE, profile: 'dev', network: [{ transport: 'rest', direction: 'egress', host: '*' }] },
  standard: { ...BASE, profile: 'standard' },
  hardened: { ...BASE, profile: 'hardened', environment: { ...BASE.environment, languages: ['typescript', 'python'] } },
  'air-gapped': { ...BASE, profile: 'air-gapped', environment: { ...BASE.environment, languages: ['typescript', 'python'] } },
};

const TRANSPORTS: Transport[] = ['rest', 'stream', 'tunnel', 'ssh', 'reticulum', 'websocket'];

export function validatePolicy(p: any): SandboxPolicy {
  const errs: string[] = [];
  if (!p || typeof p !== 'object') throw new Error('policy: not an object');
  if (!(p.profile in PROFILES)) errs.push('profile: unknown profile ' + p.profile);
  if (!Array.isArray(p.network)) errs.push('network: must be an array');
  else for (const [i, r] of p.network.entries()) {
    if (!TRANSPORTS.includes(r.transport)) errs.push('network[' + i + '].transport: unknown');
    if (r.direction !== 'egress' && r.direction !== 'ingress') errs.push('network[' + i + '].direction: must be egress|ingress');
    if (typeof r.host !== 'string' || !r.host) errs.push('network[' + i + '].host: required');
    if (r.auth && typeof r.auth.secretRef !== 'string') errs.push('network[' + i + '].auth.secretRef: must be a name');
    if (r.paths && !Array.isArray(r.paths)) errs.push('network[' + i + '].paths: must be an array');
  }
  if (!Array.isArray(p.filesystem)) errs.push('filesystem: must be an array');
  else for (const [i, m] of p.filesystem.entries()) {
    if (!['ro', 'rw', 'hide', 'tmpfs'].includes(m.kind)) errs.push('filesystem[' + i + '].kind: unknown');
    if (typeof m.path !== 'string' || !m.path.startsWith('/')) errs.push('filesystem[' + i + '].path: absolute path required');
  }
  if (!p.environment || !Array.isArray(p.environment.languages)) errs.push('environment.languages: must be an array');
  if (!p.credential || typeof p.credential.tokenRef !== 'string') errs.push('credential.tokenRef: required');
  if (errs.length) throw new Error('invalid policy:\n  ' + errs.join('\n  '));
  return p as SandboxPolicy;
}

export function resolvePolicy(opts: { profile?: Profile; file?: SandboxPolicy['profile'] | string; tokenRef: string }): SandboxPolicy {
  const profile = (opts.profile ?? 'standard') as Profile;
  const base = PROFILES[profile];
  if (!base) throw new Error('unknown profile: ' + profile);
  return validatePolicy({ ...base, credential: { tokenRef: opts.tokenRef, injectAt: 'proxy' } });
}
