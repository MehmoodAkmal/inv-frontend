import { useSyncExternalStore } from 'react';

// Follows the `dark` class on <html>, whichever control set it (ThemeProvider,
// ThemeSwitch without a provider, or another tab's choice applied on load).
function subscribe(callback) {
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  return () => observer.disconnect();
}

const getSnapshot = () => document.documentElement.classList.contains('dark');

/** True while the page is in dark mode. */
export function useIsDark() {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
