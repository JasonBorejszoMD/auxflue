/*
 * Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.
 * subq-savant-mnt - minimal namespace entry for the Auxilium sandbox launcher.
 * Does exactly what the launcher needs and nothing else:
 *   token check against the authority (mandatory),
 *   unshare(userns|mount|pid|ipc|uts[|net]), uid/gid maps,
 *   build a fresh root from ro binds, apply mounts in order,
 *   pivot_root, mount /proc in the new PID ns, setenv, exec.
 *
 * Build:  gcc -O2 -Wall -o subq-savant-mnt subq-savant-mnt.c
 * Usage:  subq-savant-mnt --auth-socket PATH [--chunk ID]
 *         [--unshare-net|--share-net] [--ro-bind SRC DST]...
 *         [--bind SRC DST]... [--tmpfs DST]... [--chdir DIR] [--env K=V]...
 *         [--mem-max BYTES] [--pids-max N] [--cpu-max 'QUOTA PERIOD']...
 *         -- CMD [ARGS...]
 * The agent token is read from stdin (never argv). The authority must answer
 * ok:true for this chunk, or nothing runs.
 */
#define _GNU_SOURCE
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <openssl/hmac.h>
#include <openssl/crypto.h>
#include <string.h>
#include <unistd.h>
#include <errno.h>
#include <fcntl.h>
#include <sys/mount.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <sys/types.h>
#include <sys/un.h>
#include <sys/wait.h>
#include <sys/prctl.h>
#include <linux/filter.h>
#include <linux/seccomp.h>
#include <linux/landlock.h>
#include <linux/capability.h>
#include <stddef.h>

static void die(const char *m) { perror(m); exit(1); }

static const char *extra_rw[64];
static int extra_rw_n = 0;

static void mkdir_p(const char *p) {
  char buf[512]; snprintf(buf, sizeof buf, "%s", p);
  for (char *s = buf + 1; *s; s++) {
    if (*s == '/') { *s = 0; mkdir(buf, 0755); *s = '/'; }
  }
  mkdir(buf, 0755);
}

static void bind_mount(const char *src, const char *dst, int ro) {
  struct stat st;
  if (stat(src, &st) != 0) die(src);
  char parent[512]; snprintf(parent, sizeof parent, "%s", dst);
  char *slash = strrchr(parent, '/');
  if (slash && slash != parent) { *slash = 0; mkdir_p(parent); }
  if (S_ISDIR(st.st_mode)) mkdir_p(dst);
  else { int fd = open(dst, O_CREAT | O_WRONLY, 0644); if (fd >= 0) close(fd); }
  if (mount(src, dst, NULL, MS_BIND | MS_REC, NULL) != 0) die("bind mount");
  if (ro && mount(NULL, dst, NULL, MS_BIND | MS_REMOUNT | MS_RDONLY | MS_REC, NULL) != 0) die("remount ro");
}

/* HMAC-SHA256 hex - proves the verdict came from the authority, not a rogue
 * process that managed to bind the socket path. */
static char *hmac_hex(const char *secret, const char *msg) {
  unsigned char out[EVP_MAX_MD_SIZE];
  unsigned int len = 0;
  HMAC(EVP_sha256(), secret, (int)strlen(secret), (unsigned char *)msg, strlen(msg), out, &len);
  char *hex = malloc(len * 2 + 1);
  for (unsigned int i = 0; i < len; i++) sprintf(hex + i * 2, "%02x", out[i]);
  hex[len * 2] = 0;
  return hex;
}

static char *read_line(const char *path) {
  FILE *f = fopen(path, "r");
  if (!f) return NULL;
  char buf[512] = {0};
  if (!fgets(buf, sizeof buf, f)) buf[0] = 0;
  fclose(f);
  buf[strcspn(buf, "\r\n")] = 0;
  return strdup(buf);
}

/* Ask the token authority whether this chunk may run at all. */
static int authorize(const char *sockpath, const char *chunk, const char *secret_file) {
  char token[512] = {0};
  ssize_t n = read(0, token, sizeof token - 1);
  if (n <= 0) { fprintf(stderr, "subq-savant-mnt: no agent token on stdin\n"); return -1; }
  while (n > 0 && (token[n-1] == '\n' || token[n-1] == '\r' || token[n-1] == ' ')) token[--n] = 0;
  if (strncmp(token, "aux1.", 5) != 0) { fprintf(stderr, "subq-savant-mnt: malformed token\n"); return -1; }

  char *secret = read_line(secret_file);
  if (!secret || !*secret) { fprintf(stderr, "subq-savant-mnt: cannot read the authority secret\n"); return -1; }
  char msg[600];
  snprintf(msg, sizeof msg, "%s:ok", chunk);
  char *expect = hmac_hex(secret, msg);
  explicit_bzero(secret, strlen(secret));
  free(secret);

  int fd = socket(AF_UNIX, SOCK_STREAM, 0);
  if (fd < 0) return -1;
  struct sockaddr_un sa; memset(&sa, 0, sizeof sa);
  sa.sun_family = AF_UNIX;
  snprintf(sa.sun_path, sizeof sa.sun_path, "%s", sockpath);
  if (connect(fd, (struct sockaddr *)&sa, sizeof sa) != 0) {
    fprintf(stderr, "subq-savant-mnt: cannot reach the token authority at %s\n", sockpath);
    close(fd); return -1;
  }
  char body[1400];
  int bl = snprintf(body, sizeof body,
    "{\"token\":\"%s\",\"chunkId\":\"%s\",\"taskId\":\"subq-savant-mnt\"}", token, chunk);
  char req[1800];
  int rl = snprintf(req, sizeof req,
    "POST /authorize HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\n"
    "Content-Length: %d\r\nConnection: close\r\n\r\n%s", bl, body);
  if (write(fd, req, rl) != rl) { close(fd); return -1; }
  char resp[4096] = {0};
  ssize_t got = read(fd, resp, sizeof resp - 1);
  close(fd);
  if (got <= 0) return -1;
  if (!strstr(resp, " 200 ") || !strstr(resp, "\"ok\":true")) {
    fprintf(stderr, "subq-savant-mnt: token authority DENIED this chunk\n");
    explicit_bzero(expect, strlen(expect));
    free(expect);
    return -1;
  }
  /* Compare the HMAC verdict signature in constant time. */
  const char *sigkey = "\"sig\":\"";
  const char *sig = strstr(resp, sigkey);
  int sig_ok = 0;
  if (sig) {
    sig += strlen(sigkey);
    size_t elen = strlen(expect);
    if (strlen(sig) >= elen && CRYPTO_memcmp(sig, expect, elen) == 0 && sig[elen] == '"')
      sig_ok = 1;
  }
  explicit_bzero(expect, strlen(expect));
  free(expect);
  explicit_bzero(token, sizeof token);
  if (!sig_ok) {
    fprintf(stderr, "subq-savant-mnt: verdict signature invalid - not the authority\n");
    return -1;
  }
  return 0;
}

/* Apply cgroup v2 limits to the process itself (best effort, reported). */
static void apply_cgroups(const char *mem_max, const char *pids_max, const char *cpu_max) {
  if (!mem_max && !pids_max && !cpu_max) return;
  char own[512] = "";
  FILE *f = fopen("/proc/self/cgroup", "r");
  if (!f) { perror("open /proc/self/cgroup"); return; }
  char line[512];
  while (fgets(line, sizeof line, f)) {
    if (!strncmp(line, "0::", 3)) { sscanf(line + 3, "%511s", own); break; }
  }
  fclose(f);
  char base[600];
  snprintf(base, sizeof base, "/sys/fs/cgroup%s", own);
  /* make sure the controllers are delegated to us */
  char sc[700];
  snprintf(sc, sizeof sc, "%s/cgroup.subtree_control", base);
  int fd = open(sc, O_WRONLY);
  if (fd >= 0) { if (write(fd, "+memory +pids +cpu", 18) < 0) {} close(fd); }
  char dir[700];
  snprintf(dir, sizeof dir, "%s/flue-chunk-%d", base, (int)getpid());
  if (mkdir(dir, 0755) != 0 && errno != EEXIST) {
    fprintf(stderr, "subq-savant-mnt: cgroup mkdir %s: %s\n", dir, strerror(errno));
  }
  char p[800];
  /* migrate ourselves into the leaf first: a cgroup with processes cannot
   * hand controllers to its children, so the parent must be emptied. */
  snprintf(p, sizeof p, "%s/cgroup.procs", dir);
  int mfd = open(p, O_WRONLY);
  if (mfd >= 0) {
    char pidbuf[32];
    int n = snprintf(pidbuf, sizeof pidbuf, "%d", (int)getpid());
    if (write(mfd, pidbuf, n) < 0) fprintf(stderr, "subq-savant-mnt: cgroup.procs: %s\n", strerror(errno));
    close(mfd);
  } else {
    fprintf(stderr, "subq-savant-mnt: cgroup.procs: %s\n", strerror(errno));
  }
  snprintf(sc, sizeof sc, "%s/cgroup.subtree_control", base);
  int sfd = open(sc, O_WRONLY);
  if (sfd >= 0) {
    if (write(sfd, "+memory +pids +cpu", 18) < 0) fprintf(stderr, "subq-savant-mnt: subtree_control: %s\n", strerror(errno));
    close(sfd);
  }
#define SETCG(field, val) do { \
    snprintf(p, sizeof p, "%s/%s", dir, field); \
    int cfd = open(p, O_WRONLY); \
    if (cfd < 0) fprintf(stderr, "subq-savant-mnt: cgroup %s: %s\n", field, strerror(errno)); \
    else { if (write(cfd, val, strlen(val)) < 0) fprintf(stderr, "subq-savant-mnt: cgroup write %s: %s\n", field, strerror(errno)); close(cfd); } \
  } while (0)
  if (mem_max) SETCG("memory.max", mem_max);
  if (pids_max) SETCG("pids.max", pids_max);
  if (cpu_max) SETCG("cpu.max", cpu_max);
#undef SETCG
}

/* Deny the syscalls a sandboxed process never legitimately needs after the
 * sandbox is built: namespace/mount manipulation, tracing, module loading,
 * kernel attacks. Unknown syscall numbers are harmless to include. */
static void apply_seccomp(void) {
#if defined(__x86_64__)
  const int denied[] = {
    __NR_mount, __NR_umount2, __NR_pivot_root, __NR_chroot,
    __NR_unshare, __NR_setns, __NR_ptrace,
    __NR_init_module, __NR_finit_module, __NR_delete_module, __NR_kexec_load,
    __NR_reboot, __NR_swapon, __NR_swapoff, __NR_acct,
    __NR_settimeofday, __NR_clock_settime, __NR_syslog,
    __NR_userfaultfd, __NR_bpf, __NR_perf_event_open,
    __NR_open_by_handle_at, __NR_name_to_handle_at,
  };
  const int n = (int)(sizeof denied / sizeof *denied);
  struct sock_filter *f = calloc(2 + n * 2 + 1, sizeof *f);
  int k = 0;
  f[k++] = (struct sock_filter)BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, nr));
  for (int i = 0; i < n; i++) {
    f[k++] = (struct sock_filter)BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, denied[i], 0, 1);
    f[k++] = (struct sock_filter)BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ERRNO | (EPERM & SECCOMP_RET_DATA));
  }
  f[k++] = (struct sock_filter)BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW);
  struct sock_fprog prog = { .len = (unsigned short)k, .filter = f };
  if (prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) != 0) die("no_new_privs");
  if (prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &prog) != 0) die("seccomp");
  free(f);
#endif
}

/* Landlock: allow writes only where the chunk legitimately writes.
 * Complements seccomp - even a mount trick could not write outside these. */
static void apply_landlock(void) {
#if defined(SYS_landlock_create_ruleset)
  int abi = syscall(SYS_landlock_create_ruleset, NULL, 0, LANDLOCK_CREATE_RULESET_VERSION);
  if (abi < 1) { fprintf(stderr, "subq-savant-mnt: landlock unavailable\n"); return; }
  __u64 access =
    LANDLOCK_ACCESS_FS_WRITE_FILE | LANDLOCK_ACCESS_FS_REMOVE_DIR | LANDLOCK_ACCESS_FS_REMOVE_FILE |
    LANDLOCK_ACCESS_FS_MAKE_CHAR | LANDLOCK_ACCESS_FS_MAKE_DIR | LANDLOCK_ACCESS_FS_MAKE_REG |
    LANDLOCK_ACCESS_FS_MAKE_SOCK | LANDLOCK_ACCESS_FS_MAKE_FIFO | LANDLOCK_ACCESS_FS_MAKE_BLOCK |
    LANDLOCK_ACCESS_FS_MAKE_SYM;
#ifdef LANDLOCK_ACCESS_FS_REFER
  if (abi >= 2) access |= LANDLOCK_ACCESS_FS_REFER;
#endif
#ifdef LANDLOCK_ACCESS_FS_TRUNCATE
  if (abi >= 3) access |= LANDLOCK_ACCESS_FS_TRUNCATE;
#endif
  struct landlock_ruleset_attr attr = { .handled_access_fs = access };
  int fd = syscall(SYS_landlock_create_ruleset, &attr, sizeof attr, 0);
  if (fd < 0) { fprintf(stderr, "subq-savant-mnt: landlock ruleset: %s\n", strerror(errno)); return; }
  const char *base_allowed[] = { "/workspace", "/tmp", "/dev", "/run/auxilium" };
  const char *allowed[80];
  int na = 0;
  for (size_t i = 0; i < sizeof base_allowed / sizeof *base_allowed; i++) allowed[na++] = base_allowed[i];
  for (int i = 0; i < extra_rw_n && na < 80; i++) allowed[na++] = extra_rw[i];
  for (int i = 0; i < na; i++) {
    int pfd = open(allowed[i], O_PATH | O_CLOEXEC);
    if (pfd < 0) continue;
    struct stat st;
    __u64 path_access = access;
    if (fstat(pfd, &st) == 0 && !S_ISDIR(st.st_mode)) {
      /* file-compatible rights only: directory-only MAKE and REMOVE rights are EINVAL on files */
      path_access &= LANDLOCK_ACCESS_FS_WRITE_FILE;
#ifdef LANDLOCK_ACCESS_FS_TRUNCATE
      path_access |= (access & LANDLOCK_ACCESS_FS_TRUNCATE);
#endif
    }
    struct landlock_path_beneath_attr pb = { .allowed_access = path_access, .parent_fd = pfd };
    if (syscall(SYS_landlock_add_rule, fd, LANDLOCK_RULE_PATH_BENEATH, &pb, 0) != 0)
      fprintf(stderr, "subq-savant-mnt: landlock add %s: %s\n", allowed[i], strerror(errno));
    close(pfd);
  }
  if (prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0) != 0) die("no_new_privs");
  if (syscall(SYS_landlock_restrict_self, fd, 0) != 0) die("landlock restrict");
  close(fd);
#endif
}

/* After setup the process only needs what the workload legitimately uses.
 * Seccomp already blocks the dangerous syscalls; this drops the capabilities
 * behind them so a filter bypass would still find nothing to spend. */
static void drop_capabilities(void) {
  struct __user_cap_header_struct hdr = { _LINUX_CAPABILITY_VERSION_3, 0 };
  struct __user_cap_data_struct data[2] = {{0}};
  /* CAP_NET_ADMIN: per-namespace network configuration (bridge wrapper).
   * CAP_NET_RAW: ordinary sockets. Nothing else. */
  data[0].permitted = (1u << CAP_NET_ADMIN) | (1u << CAP_NET_RAW);
  data[0].effective = data[0].permitted;
  if (syscall(SYS_capset, &hdr, data) != 0) die("capset");
}

struct mop { int kind; const char *src, *dst; }; /* 0 ro-bind, 1 bind, 2 tmpfs */

int main(int argc, char **argv) {
  int unshare_net = 1, nm = 0, ne = 0;
  struct mop mounts[64];
  const char *envs[64], *chdir_to = NULL, *auth_socket = NULL, *auth_secret = NULL, *chunk = "unassigned", *mem_max = NULL, *pids_max = NULL, *cpu_max = NULL;
  int i;
  for (i = 1; i < argc; i++) {
    if (!strcmp(argv[i], "--auth-socket")) auth_socket = argv[++i];
    else if (!strcmp(argv[i], "--auth-secret-file")) auth_secret = argv[++i];
    else if (!strcmp(argv[i], "--chunk")) chunk = argv[++i];
    else if (!strcmp(argv[i], "--unshare-net")) unshare_net = 1;
    else if (!strcmp(argv[i], "--share-net")) unshare_net = 0;
    else if (!strcmp(argv[i], "--ro-bind")) { mounts[nm].kind = 0; mounts[nm].src = argv[++i]; mounts[nm].dst = argv[++i]; nm++; }
    else if (!strcmp(argv[i], "--bind")) { mounts[nm].kind = 1; mounts[nm].src = argv[++i]; mounts[nm].dst = argv[++i]; if (extra_rw_n < 64) extra_rw[extra_rw_n++] = mounts[nm].dst; nm++; }
    else if (!strcmp(argv[i], "--tmpfs")) { mounts[nm].kind = 2; mounts[nm].src = NULL; mounts[nm].dst = argv[++i]; nm++; }
    else if (!strcmp(argv[i], "--chdir")) chdir_to = argv[++i];
    else if (!strcmp(argv[i], "--env")) envs[ne++] = argv[++i];
    else if (!strcmp(argv[i], "--mem-max")) mem_max = argv[++i];
    else if (!strcmp(argv[i], "--pids-max")) pids_max = argv[++i];
    else if (!strcmp(argv[i], "--cpu-max")) cpu_max = argv[++i];
    else if (!strcmp(argv[i], "--")) { i++; break; }
    else { fprintf(stderr, "subq-savant-mnt: unknown arg %s\n", argv[i]); return 2; }
  }
  if (i >= argc) { fprintf(stderr, "subq-savant-mnt: no command\n"); return 2; }
  char **cmd = &argv[i];

  /* Apply resource limits to ourselves first - cgroup membership survives
   * the namespaces, and /sys is only visible before the new root is built. */
  apply_cgroups(mem_max, pids_max, cpu_max);

  /* Mandatory: the authority must authorize this chunk before anything else. */
  if (!auth_socket) { fprintf(stderr, "subq-savant-mnt: --auth-socket is required\n"); return 2; }
  if (!auth_secret) { fprintf(stderr, "subq-savant-mnt: --auth-secret-file is required\n"); return 2; }
  if (authorize(auth_socket, chunk, auth_secret) != 0) return 3;

  /* Capture the real ids BEFORE unsharing: inside the new user namespace
   * getuid() already returns the overflow uid (65534), and the kernel only
   * lets an unprivileged process map its real uid. */
  uid_t uid = getuid(); gid_t gid = getgid();

  int flags = CLONE_NEWUSER | CLONE_NEWNS | CLONE_NEWIPC | CLONE_NEWUTS | CLONE_NEWPID;
  if (unshare_net) flags |= CLONE_NEWNET;
  if (unshare(flags) != 0) die("unshare");
  char map[64]; int fd;
  fd = open("/proc/self/setgroups", O_WRONLY);
  if (fd >= 0) { if (write(fd, "deny", 4) < 0) {} close(fd); }
  /* map our real uid to 0 inside: the exec'd process then keeps the namespace's
   * capabilities (rootless-container model) instead of dropping them on exec. */
  snprintf(map, sizeof map, "0 %d 1", uid);
  fd = open("/proc/self/uid_map", O_WRONLY); if (fd < 0) die("uid_map");
  if (write(fd, map, strlen(map)) < 0) die("write uid_map");
  close(fd);
  snprintf(map, sizeof map, "0 %d 1", gid);
  fd = open("/proc/self/gid_map", O_WRONLY); if (fd < 0) die("gid_map");
  if (write(fd, map, strlen(map)) < 0) die("write gid_map");
  close(fd);

  /* Do not dump core and do not allow other same-uid processes to ptrace us.
   * Must run after uid_map/gid_map are written: a non-dumpable process has
   * root-owned /proc/self files and could not write its own maps. */
  prctl(PR_SET_DUMPABLE, 0, 0, 0, 0);

  if (mount(NULL, "/", NULL, MS_REC | MS_PRIVATE, NULL) != 0) die("make private");

  if (mount("tmpfs", "/tmp", "tmpfs", 0, "size=256m") != 0) die("tmpfs /tmp");
  const char *root = "/tmp/.auxroot";
  mkdir(root, 0755);
  if (mount("tmpfs", root, "tmpfs", 0, "size=256m") != 0) die("tmpfs root");

  char p[512];
  const char *skeleton[] = { "usr", "etc", "proc", "dev", "dev/shm", "home", "run", "run/auxilium", "tmp", "workspace", "opt", "opt/aux" };
  for (size_t k = 0; k < sizeof skeleton / sizeof *skeleton; k++) { snprintf(p, sizeof p, "%s/%s", root, skeleton[k]); mkdir_p(p); }

  snprintf(p, sizeof p, "%s/usr", root); bind_mount("/usr", p, 1);
  snprintf(p, sizeof p, "%s/etc", root); bind_mount("/etc", p, 1);

  snprintf(p, sizeof p, "%s/bin", root); if (symlink("usr/bin", p) != 0 && errno != EEXIST) die("symlink bin");
  snprintf(p, sizeof p, "%s/sbin", root); if (symlink("usr/sbin", p) != 0 && errno != EEXIST) die("symlink sbin");
  snprintf(p, sizeof p, "%s/lib", root); if (symlink("usr/lib", p) != 0 && errno != EEXIST) die("symlink lib");
  snprintf(p, sizeof p, "%s/lib64", root); if (symlink("usr/lib64", p) != 0 && errno != EEXIST) die("symlink lib64");

  const char *devs[] = { "null", "zero", "random", "urandom", "tty", "full" };
  for (size_t k = 0; k < sizeof devs / sizeof *devs; k++) {
    char s[64]; snprintf(s, sizeof s, "/dev/%s", devs[k]);
    snprintf(p, sizeof p, "%s/dev/%s", root, devs[k]);
    bind_mount(s, p, 0);
  }
  snprintf(p, sizeof p, "%s/dev/shm", root);
  if (mount("tmpfs", p, "tmpfs", 0, "size=64m") != 0) die("dev/shm");

  for (int k = 0; k < nm; k++) {
    snprintf(p, sizeof p, "%s%s", root, mounts[k].dst);
    if (mounts[k].kind == 2) { mkdir_p(p); if (mount("tmpfs", p, "tmpfs", 0, "size=256m") != 0) die("tmpfs mount"); }
    else bind_mount(mounts[k].src, p, mounts[k].kind == 0);
  }

  snprintf(p, sizeof p, "%s/tmp", root);
  if (mount("tmpfs", p, "tmpfs", 0, "size=256m") != 0) die("tmpfs root/tmp");

  pid_t pid = fork();
  if (pid < 0) die("fork");
  if (pid > 0) { int st; waitpid(pid, &st, 0); return WIFEXITED(st) ? WEXITSTATUS(st) : 1; }

  /* child: pid 1 in the new PID namespace. Mount /proc at the staging path
   * (still visible here), then pivot - so /proc is the new namespace's proc. */
  snprintf(p, sizeof p, "%s/proc", root);
  if (mount("proc", p, "proc", 0, NULL) != 0) die("mount proc");

  if (chdir(root) != 0) die("chdir root");
  if (syscall(SYS_pivot_root, ".", ".") != 0) die("pivot_root");
  if (umount2(".", MNT_DETACH) != 0) die("umount old root");
  if (chdir("/") != 0) die("chdir /");
  for (int k = 0; k < ne; k++) {
    char *kv = strdup(envs[k]); char *eq = strchr(kv, '=');
    if (!eq) { free(kv); continue; }
    *eq = 0;
    setenv(kv, eq + 1, 1);
    free(kv);
  }
  if (chdir_to && chdir(chdir_to) != 0) die("chdir");
  drop_capabilities();
  apply_landlock();
  apply_seccomp();
  execvp(cmd[0], cmd);
  die("execvp");
}
