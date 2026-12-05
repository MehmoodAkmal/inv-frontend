import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(callback) {
  const mq = window.matchMedia?.(QUERY);
  mq?.addEventListener?.('change', callback);
  return () => mq?.removeEventListener?.('change', callback);
}

const getSnapshot = () => Boolean(window.matchMedia?.(QUERY).matches);

/** True when the person asked their device for less motion. */
export function usePrefersReducedMotion() {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
