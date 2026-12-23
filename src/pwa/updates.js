import { useSyncExternalStore } from 'react';

/**
 * New versions of the app. The app never reloads by itself: a new version waits
 * until the person presses "Update now", and only that window reloads (other
 * open windows keep what is typed in them).
 */

const CHECK_EVERY_MS = 60 * 60 * 1000;
// If the new version has not taken over by then, let the person press again.
const BUSY_TIMEOUT_MS = 15_000;

const INITIAL = { ready: false, busy: false };

let state = INITIAL;
let registration = null;
let sendSkipWaiting = null;
let stopChecking = null;
let reload = () => window.location.reload();
const listeners = new Set();

function setState(patch) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}

/** Ask the server for a new version every hour and when the app is opened again. */
function watchForUpdates(reg) {
  const check = () => {
    if (navigator.onLine === false) return;
    reg.update().catch(() => {});
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible') check();
  };
  const timer = setInterval(check, CHECK_EVERY_MS);
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

/** `registerSW` comes from virtual:pwa-register (registerType "prompt"). */
export function startUpdates(registerSW) {
  sendSkipWaiting = registerSW({
    immediate: true,
    onNeedRefresh: () => setState({ ready: true }),
    // Without this the plugin reloads this window when the new version takes
    // over, even when "Update now" was pressed in another window.
    onNeedReload: () => {},
    onRegisteredSW: (_url, reg) => {
      if (!reg) return;
      registration = reg;
      stopChecking?.();
      stopChecking = watchForUpdates(reg);
    },
  });
}

/** "Update now": switch to the waiting version, then reload this window. */
export async function updateNow() {
  const worker = registration?.waiting;
  // Another window already switched to the new version: a reload is enough.
  if (!worker) {
    reload();
    return;
  }
  setState({ busy: true });
  const timer = setTimeout(() => setState({ busy: false }), BUSY_TIMEOUT_MS);
  const onStateChange = () => {
    if (worker.state !== 'activated' && worker.state !== 'redundant') return;
    worker.removeEventListener('statechange', onStateChange);
    clearTimeout(timer);
    // Ready again in case the person stays on the page ("Leave site?" prompt).
    setState({ busy: false });
    reload();
  };
  worker.addEventListener('statechange', onStateChange);
  await sendSkipWaiting?.();
}

/** "Later": hide the banner until another new version is found or the app is opened again. */
export function updateLater() {
  setState({ ready: false });
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useAppUpdate() {
  return useSyncExternalStore(subscribe, () => state);
}

/** For tests. */
export function resetUpdates(reloadFn) {
  stopChecking?.();
  stopChecking = null;
  registration = null;
  sendSkipWaiting = null;
  reload = reloadFn ?? (() => window.location.reload());
  setState(INITIAL);
}
