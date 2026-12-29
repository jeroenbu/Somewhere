import { execFile } from "node:child_process";

const hour = 60 * 60 * 1000;

function runGit(args, cwd) {
  return new Promise((resolve, reject) => {
    execFile("git", args, {
      cwd,
      timeout: 20_000,
      windowsHide: true,
      // Never wait for credentials: a failed fetch only means no notice.
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    }, (error, stdout) => error ? reject(error) : resolve(stdout));
  });
}

// `git rev-list --left-right --count HEAD...origin/main` prints "ahead<TAB>behind".
export function parseCounts(output) {
  const parts = String(output).trim().split(/\s+/);
  if (parts.length !== 2 || !parts.every(part => /^\d+$/.test(part))) return null;
  const [ahead, behind] = parts.map(Number);
  return { ahead, behind };
}

// Compares the local checkout with origin/main at most once per interval.
export function watchUpdates({ cwd = process.cwd(), git = runGit, interval = hour, now = Date.now } = {}) {
  let status = null;
  let checked = -Infinity;
  let pending;

  async function refresh() {
    // Without network the last fetched origin/main is still worth comparing.
    try { await git(["fetch", "--quiet", "origin", "main"], cwd); } catch {}
    try {
      status = parseCounts(await git(["rev-list", "--left-right", "--count", "HEAD...origin/main"], cwd));
    } catch {
      status = null;
    }
  }

  return {
    async status() {
      if (!pending && now() - checked >= interval) {
        checked = now();
        pending = refresh().finally(() => { pending = undefined; });
      }
      if (pending) await pending;
      return status;
    },
  };
}
