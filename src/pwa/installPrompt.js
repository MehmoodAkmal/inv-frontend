/**
 * Keeps the browser's install prompt for later. Chrome and Edge send it once,
 * often before the screen is drawn, so main.jsx imports this file early.
 * Nothing is saved: after a reload the browser is asked again.
 */

let state = { prompt: null, installed: false };
const listeners = new Set();

function setState(patch) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn());
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault(); // we show our own button
    setState({ prompt: event, installed: false });
  });
  window.addEventListener('appinstalled', () => setState({ prompt: null, installed: true }));
}

export function getInstallState() {
  return state;
}

export function subscribeInstall(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Show the browser's install dialog. The saved prompt works only once. */
export async function showInstallPrompt() {
  const { prompt } = state;
  if (!prompt) return false;
  setState({ prompt: null });
  await prompt.prompt();
  return true;
}

/** For tests. */
export function resetInstallPrompt() {
  setState({ prompt: null, installed: false });
}
