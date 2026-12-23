import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './i18n';
import './pwa/installPrompt'; // early: the browser sends its install prompt only once
import { startUpdates } from './pwa/updates';
import App from './App.jsx';

// One-time cleanup: settings the removed old design kept in this browser.
try {
  ['ui-design', 'sidebar-collapsed', 'onboarding-checklist-dismissed', 'onboarding-checklist-steps'].forEach((key) =>
    window.localStorage.removeItem(key)
  );
} catch {
  // storage blocked: nothing to clean
}

// After a new deploy, an open tab may ask for page files that no longer exist.
// Reload once to get the new files; never twice within a minute (no reload loop).
const PRELOAD_RELOAD_KEY = 'preload-error-reload-at';
window.addEventListener('vite:preloadError', (event) => {
  try {
    const last = Number(window.sessionStorage.getItem(PRELOAD_RELOAD_KEY)) || 0;
    if (Date.now() - last < 60_000) return; // just reloaded: let the error screen show
    window.sessionStorage.setItem(PRELOAD_RELOAD_KEY, String(Date.now()));
  } catch {
    return; // sessionStorage blocked: cannot guard against a loop, so do not reload
  }
  event.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// Offline app shell (vite-plugin-pwa): production builds only, so development
// always loads fresh files.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  import('virtual:pwa-register')
    .then(({ registerSW }) => startUpdates(registerSW))
    .catch(() => {});
}
