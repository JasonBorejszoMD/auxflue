/*
 * subq-savant-mnt - minimal namespace entry for the Auxilium sandbox launcher.
 * Does exactly what the launcher needs and nothing else:
 *   unshare(userns|mount|pid|ipc|uts[|net]), uid/gid maps,
 *   build a fresh root from ro binds, apply mounts in order,
 *   pivot_root, mount /proc in the new PID ns, setenv, exec.
 *
 * Build:  gcc -O2 -Wall -o subq-savant-mnt subq-savant-mnt.c
 * Usage:  subq-savant-mnt [--unshare-net|--share-net] [--ro-bind SRC DST]...
 *         [--bind SRC DST]... [--tmpfs DST]... [--chdir DIR] [--env K=V]...
 *         -- CMD [ARGS...]
 */
#define _GNU_SOURCE
#include <sched.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <errno.h>
#include <fcntl.h>
#include <sys/mount.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <sys/types.h>
#include <sys/wait.h>

static void die(const char *m) { perror(m); exit(1); }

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

struct mop { int kind; const char *src, *dst; }; /* 0 ro-bind, 1 bind, 2 tmpfs */

int main(int argc, char **argv) {
  int unshare_net = 1, nm = 0, ne = 0;
  struct mop mounts[64];
  const char *envs[64], *chdir_to = NULL;
  int i;
  for (i = 1; i < argc; i++) {
    if (!strcmp(argv[i], "--unshare-net")) unshare_net = 1;
    else if (!strcmp(argv[i], "--share-net")) unshare_net = 0;
    else if (!strcmp(argv[i], "--ro-bind")) { mounts[nm].kind = 0; mounts[nm].src = argv[++i]; mounts[nm].dst = argv[++i]; nm++; }
    else if (!strcmp(argv[i], "--bind")) { mounts[nm].kind = 1; mounts[nm].src = argv[++i]; mounts[nm].dst = argv[++i]; nm++; }
    else if (!strcmp(argv[i], "--tmpfs")) { mounts[nm].kind = 2; mounts[nm].src = NULL; mounts[nm].dst = argv[++i]; nm++; }
    else if (!strcmp(argv[i], "--chdir")) chdir_to = argv[++i];
    else if (!strcmp(argv[i], "--env")) envs[ne++] = argv[++i];
    else if (!strcmp(argv[i], "--")) { i++; break; }
    else { fprintf(stderr, "subq-savant-mnt: unknown arg %s\n", argv[i]); return 2; }
  }
  if (i >= argc) { fprintf(stderr, "subq-savant-mnt: no command\n"); return 2; }
  char **cmd = &argv[i];

  int flags = CLONE_NEWUSER | CLONE_NEWNS | CLONE_NEWIPC | CLONE_NEWUTS | CLONE_NEWPID;
  if (unshare_net) flags |= CLONE_NEWNET;
  if (unshare(flags) != 0) die("unshare");

  uid_t uid = getuid(); gid_t gid = getgid();
  char map[64]; int fd;
  fd = open("/proc/self/setgroups", O_WRONLY);
  if (fd >= 0) { write(fd, "deny", 4); close(fd); }
  snprintf(map, sizeof map, "%d %d 1", uid, uid);
  fd = open("/proc/self/uid_map", O_WRONLY); if (fd < 0) die("uid_map");
  write(fd, map, strlen(map)); close(fd);
  snprintf(map, sizeof map, "%d %d 1", gid, gid);
  fd = open("/proc/self/gid_map", O_WRONLY); if (fd < 0) die("gid_map");
  write(fd, map, strlen(map)); close(fd);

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

  snprintf(p, sizeof p, "%s/bin", root); symlink("usr/bin", p);
  snprintf(p, sizeof p, "%s/sbin", root); symlink("usr/sbin", p);
  snprintf(p, sizeof p, "%s/lib", root); symlink("usr/lib", p);
  snprintf(p, sizeof p, "%s/lib64", root); symlink("usr/lib64", p);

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

  if (chdir(root) != 0) die("chdir root");
  if (syscall(SYS_pivot_root, ".", ".") != 0) die("pivot_root");
  if (umount2(".", MNT_DETACH) != 0) die("umount old root");
  if (chdir("/") != 0) die("chdir /");

  pid_t pid = fork();
  if (pid < 0) die("fork");
  if (pid > 0) { int st; waitpid(pid, &st, 0); return WIFEXITED(st) ? WEXITSTATUS(st) : 1; }

  if (mount("proc", "/proc", "proc", 0, NULL) != 0) die("mount proc");
  for (int k = 0; k < ne; k++) {
    char *kv = strdup(envs[k]); char *eq = strchr(kv, '=');
    if (!eq) continue; *eq = 0; setenv(kv, eq + 1, 1); free(kv);
  }
  if (chdir_to && chdir(chdir_to) != 0) die("chdir");
  execvp(cmd[0], cmd);
  die("execvp");
}
