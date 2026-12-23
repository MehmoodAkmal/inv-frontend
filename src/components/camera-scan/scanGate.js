/**
 * Decides when a code seen by the camera counts as one scan. The camera sees the
 * same packet many times a second, and can misread it once.
 *  - a code counts after `reads` agreeing reads;
 *  - it counts again only after it was out of view for `awayMs`.
 * Each code is followed on its own.
 */
export function createScanGate({ reads = 2, awayMs = 1500 } = {}) {
  const codes = new Map(); // code -> { reads, last, counted }
  return {
    /** The camera read `code` at time `now` (ms). True when it counts. */
    see(code, now) {
      let entry = codes.get(code);
      if (!entry || now - entry.last >= awayMs) {
        entry = { reads: 0, counted: false, last: now };
        codes.set(code, entry);
      }
      entry.last = now;
      if (entry.counted) return false;
      entry.reads += 1;
      entry.counted = entry.reads >= reads;
      return entry.counted;
    },
    /** Reading stopped for a while: a counted code still in front of the camera must not count again. */
    hold(now) {
      for (const entry of codes.values()) {
        if (entry.counted) entry.last = now;
      }
    },
  };
}
