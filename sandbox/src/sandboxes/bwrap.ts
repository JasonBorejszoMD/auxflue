/**
 * bwrap sandbox adapter for the Flue harness.
 *
 * A SandboxFactory backed by bubblewrap (unprivileged Linux namespaces):
 * every exec runs in a fresh mount/PID/net/IPC/UTS namespace with the
 * workspace bind-mounted read-write, the rest of the home directory hidden,
 * system paths read-only, and no network unless explicitly shared.
 *
 * File verbs are implemented with Node fs and every path is confined to the
 * workspace before use - the model can never name a path outside it.
 */
import { execFile } from "node:child_process";
import { promises as fsp, existsSync } from "node:fs";
import path from "node:path";
import { sandboxFromDriver } from "@flue/runtime";
import type { SandboxDriver, SandboxFactory } from "@flue/runtime";

export interface BwrapSandboxOptions {
  /** Absolute workspace directory: the only writable area inside the sandbox. */
  workspace: string;
  /** Default working directory; must be inside the workspace. Defaults to it. */
  cwd?: string;
  /** Directories to hide with a tmpfs inside the sandbox (e.g. the home dir). */
  hide?: string[];
  /** Keep the host network namespace. Default false: no network. */
  shareNetwork?: boolean;
  /** Extra environment variables for sandboxed commands. */
  env?: Record<string, string>;
}

interface ShellResult { stdout: string; stderr: string; exitCode: number }

const BASE_ENV: Record<string, string> = {
  PATH: "/usr/local/bin:/usr/bin:/bin",
  LANG: "C.UTF-8",
  TERM: "dumb",
  TMPDIR: "/tmp",
};

function resolveWithin(root: string, p: string): string {
  const abs = path.resolve(root, p);
  const rel = path.relative(root, abs);
  if (rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel)) {
    throw new Error(`path escapes sandbox workspace: ${p}`);
  }
  return abs;
}

export function bwrap(options: BwrapSandboxOptions): SandboxFactory {
  const workspace = path.resolve(options.workspace);
  const cwd = path.resolve(options.cwd ?? workspace);
  if (!existsSync(workspace)) throw new Error(`workspace does not exist: ${workspace}`);
  resolveWithin(workspace, cwd);

  function sandboxArgs(execCwd: string): string[] {
    const args = ["--unshare-all", "--die-with-parent", "--new-session", "--cap-drop", "ALL"];
    args.push("--ro-bind", "/usr", "/usr");
    if (existsSync("/etc")) args.push("--ro-bind", "/etc", "/etc");
    args.push("--symlink", "usr/lib", "/lib");
    if (existsSync("/usr/lib64")) args.push("--symlink", "usr/lib64", "/lib64");
    args.push("--symlink", "usr/bin", "/bin", "--symlink", "usr/sbin", "/sbin");
    args.push("--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp");
    for (const hidden of options.hide ?? []) {
      const h = path.resolve(hidden);
      if (existsSync(h)) args.push("--tmpfs", h);
    }
    args.push("--bind", workspace, workspace, "--chdir", execCwd);
    if (options.shareNetwork) args.push("--share-net");
    return args;
  }

  const driver: SandboxDriver = {
    exec(command, execOptions = {}) {
      const execCwd = execOptions.cwd ? resolveWithin(workspace, execOptions.cwd) : cwd;
      const env: Record<string, string> = {
        ...BASE_ENV,
        HOME: workspace,
        ...options.env,
        ...(execOptions.env ?? {}),
      };
      const args = [...sandboxArgs(execCwd), "--", "/bin/bash", "-lc", command];
      return new Promise<ShellResult>((resolve, reject) => {
        execFile(
          "bwrap",
          args,
          {
            env,
            timeout: execOptions.timeoutMs,
            maxBuffer: 8 * 1024 * 1024,
            signal: execOptions.signal as AbortSignal | undefined,
          },
          (error, stdout, stderr) => {
            if (execOptions.signal?.aborted) return reject(error);
            const out = String(stdout ?? "");
            const errText = String(stderr ?? "");
            if (!error) return resolve({ stdout: out, stderr: errText, exitCode: 0 });
            const code = typeof (error as any).code === "number" ? (error as any).code : null;
            if ((error as any).killed && code === null) {
              return resolve({
                stdout: out,
                stderr: errText + `\n[timed out after ${execOptions.timeoutMs}ms]`,
                exitCode: 124,
              });
            }
            resolve({ stdout: out, stderr: errText, exitCode: code ?? 1 });
          },
        );
      });
    },
    readFile: (p) => fsp.readFile(resolveWithin(workspace, p), "utf8"),
    async readFileBuffer(p) {
      return new Uint8Array(await fsp.readFile(resolveWithin(workspace, p)));
    },
    writeFile: (p, content) => fsp.writeFile(resolveWithin(workspace, p), content as any),
    async stat(p) {
      const abs = resolveWithin(workspace, p);
      const link = await fsp.lstat(abs);
      const target = await fsp.stat(abs);
      return {
        isFile: target.isFile(),
        isDirectory: target.isDirectory(),
        isSymbolicLink: link.isSymbolicLink(),
        size: target.size,
        mtime: target.mtime,
      };
    },
    readdir: (p) => fsp.readdir(resolveWithin(workspace, p)),
    async exists(p) {
      try { await fsp.access(resolveWithin(workspace, p)); return true; } catch { return false; }
    },
    async mkdir(p, opts) { await fsp.mkdir(resolveWithin(workspace, p), { recursive: opts?.recursive }); },
    async rm(p, opts) { await fsp.rm(resolveWithin(workspace, p), { recursive: opts?.recursive, force: opts?.force }); },
  };

  return {
    createSandbox: async () => sandboxFromDriver(driver, cwd),
  };
}
