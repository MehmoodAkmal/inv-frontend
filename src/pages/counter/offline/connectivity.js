import { useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Is the Counter online? navigator.onLine alone is not enough (Wi-Fi with no
 * internet says "online"), so a request that gets no answer marks the server
 * unreachable until the next request succeeds or the browser reconnects.
 *
 * Development only: `?simulateOffline=1` in the address bar forces offline,
 * so offline selling can be tried without stopping the backend.
 */

let reachable = true;
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

export function isSimulatedOffline() {
  if (!import.meta.env.DEV || typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('simulateOffline') === '1';
  } catch {
    return false;
  }
}

export function isOnline() {
  if (isSimulatedOffline()) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  return reachable;
}

/**
 * Worth trying a request? Also true while the server is marked unreachable, so
 * background refreshes and sends double as the check that it is back.
 */
export function mayBeOnline() {
  if (isSimulatedOffline()) return false;
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

/** Record whether the last request reached the server. */
export function markReachable(ok) {
  if (reachable === ok) return;
  reachable = ok;
  notify();
}

/** True when the request failed without any answer from the server (offline, timeout, DNS…). */
export function isNoResponse(err) {
  return Boolean(err) && !err.response && err.code !== 'ERR_CANCELED';
}

function subscribe(fn) {
  listeners.add(fn);
  const onOnline = () => {
    reachable = true;
    fn();
  };
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', fn);
  window.addEventListener('popstate', fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', fn);
    window.removeEventListener('popstate', fn);
  };
}

/** Re-renders when the connection changes (and on route changes, for ?simulateOffline). */
export function useOnline() {
  useLocation();
  return useSyncExternalStore(subscribe, isOnline, () => true);
}

/** For tests. */
export function resetConnectivity() {
  reachable = true;
  notify();
}
