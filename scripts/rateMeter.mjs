// Keeps Screeps API use inside the server's limits.
//
// The server says how much of a limit is left in the headers of each metered
// answer. That count includes every user of the same quota, so it is more
// trustworthy than counting our own calls. The last answer per limit is kept
// in a small file, so separate runs of the tool share it.
//
// Limits: https://docs.screeps.com/auth-tokens.html
import { readFileSync, writeFileSync } from "node:fs";

// Calls with a limit of their own. Everything else counts as "global".
const OWN_LIMIT = new Set([
  "GET user/code",
  "POST user/code",
  "POST user/set-active-branch",
  "GET user/memory",
  "POST user/memory",
  "GET user/memory-segment",
  "POST user/memory-segment",
  "POST user/console",
]);

// Ordinary calls stop when this share of a limit is left. The rest is kept
// for deploying, going live and rolling back ("essential" calls).
export const RESERVE = 0.25;
// Wait for a limit to reset only if it is this close; otherwise refuse.
export const MAX_WAIT_MS = 60_000;

export class RateMeter {
  constructor(file, now = () => Date.now()) {
    this.file = file;
    this.now = now;
    try {
      this.windows = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      this.windows = {}; // first run, or an unreadable file: learn again
    }
  }

  static keyFor(method, path) {
    const key = `${method} ${path}`;
    return OWN_LIMIT.has(key) ? key : "global";
  }

  // May this call be made now? Returns how long to wait first (0 for not at
  // all), or a refusal explaining when to try again.
  check(method, path, essential = false) {
    const now = this.now();
    let wait = 0;
    for (const key of new Set([RateMeter.keyFor(method, path), "global"])) {
      const w = this.windows[key];
      if (!w || w.reset <= now) continue; // unknown, or already renewed
      const keep = essential ? 0 : Math.ceil(w.limit * RESERVE);
      if (w.remaining > keep) continue;
      const ms = w.reset - now;
      if (ms > MAX_WAIT_MS) {
        const why = essential ? "none left" : `${w.remaining} of ${w.limit} left, kept for deploys and rollback`;
        return { refuse: `${key} limit: ${why}. It renews in ${Math.ceil(ms / 60_000)} min.` };
      }
      wait = Math.max(wait, ms);
    }
    return { wait };
  }

  // Learn from an answer. `header` looks a header up by name.
  record(method, path, status, header) {
    const now = this.now();
    const key = RateMeter.keyFor(method, path);
    const number = (name) => {
      const value = header(name);
      return value === null || value === undefined || value === "" ? NaN : Number(value);
    };
    const limit = number("x-ratelimit-limit");
    const remaining = number("x-ratelimit-remaining");
    const reset = number("x-ratelimit-reset") * 1000;
    if ([limit, remaining, reset].every(Number.isFinite)) this.windows[key] = { limit, remaining, reset };
    // A refusal means nothing is left, whatever the headers say.
    if (status === 429) {
      const w = this.windows[key];
      this.windows[key] = { limit: w?.limit ?? 1, remaining: 0, reset: Math.max(w?.reset ?? 0, now + 60_000) };
    }
    // Calls with their own limit do not report the global one. Assume they
    // count towards it.
    const all = this.windows.global;
    if (key !== "global" && all && all.reset > now) all.remaining = Math.max(0, all.remaining - 1);
    try {
      writeFileSync(this.file, JSON.stringify(this.windows));
    } catch {
      // Losing the file only means learning the numbers again.
    }
  }

  describe() {
    const now = this.now();
    const lines = Object.entries(this.windows)
      .filter(([, w]) => w.reset > now)
      .map(([key, w]) => `${key}: ${w.remaining} of ${w.limit} left, renews in ${Math.ceil((w.reset - now) / 60_000)} min`);
    return lines.length > 0 ? lines : ["nothing known yet: each metered call reports its own limit"];
  }
}
