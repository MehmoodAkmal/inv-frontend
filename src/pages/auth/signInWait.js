import { useCallback, useEffect, useState } from 'react';

/** Used when a "too many tries" answer does not say how long to wait. */
export const DEFAULT_WAIT_SECONDS = 30;
/** Never lock the button longer than this: the server decides again on the next try. */
const MAX_WAIT_SECONDS = 60 * 60;

const positive = (n) => (Number.isFinite(n) && n > 0 ? n : null);

/** Retry-After: seconds, or a date. */
function fromHeader(headers) {
  const raw = headers?.get?.('retry-after') ?? headers?.['retry-after'] ?? headers?.['Retry-After'];
  if (raw === undefined || raw === null || raw === '') return null;
  return positive(Number(raw)) ?? positive((Date.parse(raw) - Date.now()) / 1000);
}

/** "Try again in 45 seconds" / "… 5 minutes". */
function fromMessage(message) {
  const found = String(message ?? '').match(/(\d+)\s*(second|sec|minute|min)/i);
  if (!found) return null;
  return positive(Number(found[1]) * (/^min/i.test(found[2]) ? 60 : 1));
}

/** Seconds to wait before signing in again after a 429, or null for any other error. */
export function waitSecondsFrom(err) {
  const response = err?.response;
  if (response?.status !== 429) return null;
  const seconds =
    positive(Number(response.data?.retryAfterSeconds)) ??
    fromHeader(response.headers) ??
    fromMessage(response.data?.message) ??
    DEFAULT_WAIT_SECONDS;
  return Math.min(Math.ceil(seconds), MAX_WAIT_SECONDS);
}

/** Seconds as "4:05". */
export const clockText = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

const emailKey = (email) => String(email ?? '').trim().toLowerCase();

const secondsLeft = (wait, now) =>
  // Never more than the full wait, even if the device's clock was moved back
  wait ? Math.min(wait.total, Math.max(0, Math.ceil((wait.until - now) / 1000))) : 0;

/**
 * The waits after too many wrong tries, one per email: on a shared device the
 * owner can still sign in while a cashier has to wait.
 * Returns { wait: { total, until } | null, left, start, clear, isWaiting } for the email typed now.
 */
export function useSignInWait(email) {
  const [waits, setWaits] = useState({});
  const [now, setNow] = useState(() => Date.now());
  const wait = waits[emailKey(email)] ?? null;
  const left = secondsLeft(wait, now);
  const running = left > 0;

  useEffect(() => {
    if (!running) return undefined;
    const update = () => setNow(Date.now());
    const timer = setInterval(update, 1000);
    // Timers stop while a phone sleeps: catch up when it wakes
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [running]);

  const start = useCallback((forEmail, seconds) => {
    const at = Date.now();
    setNow(at);
    setWaits((prev) => ({ ...prev, [emailKey(forEmail)]: { total: seconds, until: at + seconds * 1000 } }));
  }, []);

  const clear = useCallback((forEmail) => {
    setWaits((prev) => ({ ...prev, [emailKey(forEmail)]: undefined }));
  }, []);

  const isWaiting = (forEmail) => secondsLeft(waits[emailKey(forEmail)], Date.now()) > 0;

  return { wait, left, start, clear, isWaiting };
}
