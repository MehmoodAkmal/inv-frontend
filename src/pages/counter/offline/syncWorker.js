/**
 * Sends queued Counter sales to the server, oldest first.
 *
 * Each sale goes to POST /sales with offline: true, its soldAt and its own
 * Idempotency-Key, so sending the same sale twice (lost answer, two tabs) never
 * records it twice: the server answers 200 with the sale it already has.
 *
 *  201 / 200          → sent, removed from the queue
 *  401                → signed out: stop, keep everything
 *  408 / 429 / 5xx    → server busy or failing: stop, try again later
 *  no answer          → offline: stop, try again later
 *  other 4xx          → the server refused this sale: keep it as "needs attention"
 *                       with the server's message and go on with the next one
 */

export const RETRY_BASE_MS = 15_000;
export const RETRY_MAX_MS = 5 * 60_000;

/** 'sent' outcomes are handled by the caller; this sorts the failures. */
export function classifyError(err) {
  if (!err?.response) return 'retry';
  const status = err.response.status;
  if (status === 401) return 'auth';
  if (status === 408 || status === 425 || status === 429 || status >= 500) return 'retry';
  return 'attention';
}

export function errorText(err) {
  return err?.response?.data?.message || err?.message || 'Could not reach the server';
}

/** Wait before the next automatic try: 15 s, 30 s, 1 min … up to 5 min. */
export function retryDelay(failures, { base = RETRY_BASE_MS, max = RETRY_MAX_MS } = {}) {
  return Math.min(max, base * 2 ** Math.max(0, failures));
}

/** The request body for a queued sale. */
export function offlineBody(entry) {
  return { ...entry.payload, offline: true, soldAt: entry.soldAt };
}

/**
 * Send every 'waiting' entry once.
 * deps: { post(body, key) → axios response, update(key, patch), remove(key), onSent?(entry, sale, replayed) }
 * Returns { sent: [{ key, sale, replayed }], attention: [{ key, message }], stopped: null | 'retry' | 'auth', noResponse }
 */
export async function syncQueue(entries, { post, update, remove, onSent, now = () => new Date().toISOString() }) {
  const result = { sent: [], attention: [], stopped: null, noResponse: false };
  const waiting = (entries ?? []).filter((e) => e && e.status !== 'attention');

  for (const entry of waiting) {
    try {
      const res = await post(offlineBody(entry), entry.key);
      const sale = res?.data?.data ?? null;
      const replayed = res?.status === 200;
      await remove(entry.key);
      result.sent.push({ key: entry.key, sale, replayed });
      onSent?.(entry, sale, replayed);
    } catch (err) {
      const kind = classifyError(err);
      const patch = {
        attempts: (entry.attempts ?? 0) + 1,
        lastError: errorText(err),
        lastTriedAt: now(),
      };
      if (kind === 'attention') {
        await update(entry.key, { ...patch, status: 'attention' });
        result.attention.push({ key: entry.key, message: patch.lastError });
        continue;
      }
      await update(entry.key, patch);
      result.stopped = kind;
      result.noResponse = !err?.response;
      break;
    }
  }
  return result;
}
