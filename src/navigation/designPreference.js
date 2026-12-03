import { useSyncExternalStore } from 'react';

/**
 * "Use old design" switch. New design is the default; choosing the old one is
 * remembered in localStorage (if available). Components re-render when it changes.
 */
export const DESIGN_STORAGE_KEY = 'ui-design';

function readStored() {
  try {
    return window.localStorage.getItem(DESIGN_STORAGE_KEY) !== 'old';
  } catch {
    return true;
  }
}

let current = null; // null = not read yet
const listeners = new Set();

function notify() {
  listeners.forEach((fn) => fn());
}

export function setUseNewDesign(useNew) {
  current = useNew;
  try {
    window.localStorage.setItem(DESIGN_STORAGE_KEY, useNew ? 'new' : 'old');
  } catch {
    // storage blocked — the choice lasts until the page reloads
  }
  notify();
}

function subscribe(callback) {
  listeners.add(callback);
  const onStorage = (e) => {
    if (e.key === DESIGN_STORAGE_KEY) {
      current = readStored();
      callback();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(callback);
    window.removeEventListener('storage', onStorage);
  };
}

function getSnapshot() {
  if (current === null) current = readStored();
  return current;
}

/** True when the new design should be shown. */
export function useNewDesign() {
  return useSyncExternalStore(subscribe, getSnapshot, () => true);
}

/** For tests: forget the cached value so localStorage is read again. */
export function resetDesignPreferenceCache() {
  current = null;
}
