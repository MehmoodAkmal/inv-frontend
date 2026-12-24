/**
 * Idempotency-Key helpers. The server saves one record per key: the same key
 * again returns the first record, so a save whose answer was lost can be
 * repeated safely.
 */

/** A fresh key. */
export function newIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** Axios options that send the key (none without a key). */
export const withKey = (idempotencyKey) =>
  idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : undefined;

/**
 * 409 IDEMPOTENCY_KEY_REUSED: this key already saved something with other
 * details, and nothing new was saved now. Returns { amount, createdAt } of what
 * was saved (null when the server does not say), or null for any other error.
 */
export function alreadySavedInfo(err) {
  const data = err?.response?.data;
  if (data?.code !== 'IDEMPOTENCY_KEY_REUSED') return null;
  const saved = data.data?.saved ?? {};
  return { amount: typeof saved.amount === 'number' ? saved.amount : null, createdAt: saved.createdAt ?? null };
}
