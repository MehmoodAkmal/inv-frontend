import { useSyncExternalStore } from 'react';
import { getInstallState, subscribeInstall } from './installPrompt';

const STANDALONE = '(display-mode: standalone)';

/** Opened from the installed app's own icon. */
export function isStandalone() {
  return Boolean(window.matchMedia?.(STANDALONE).matches) || window.navigator.standalone === true;
}

/** How this browser can add the app, from its user agent. */
export function browserKind(nav = window.navigator) {
  const ua = nav.userAgent || '';
  // Browsers inside other apps cannot install
  if (/FBAN|FBAV|FB_IAB|Instagram|WhatsApp|MicroMessenger|Line\/|; wv\)/.test(ua)) return 'inApp';
  // iPads say "Macintosh" but have a touch screen
  if (/iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1)) return 'ios';
  if (/Firefox\//.test(ua)) return /Windows/.test(ua) ? 'firefoxWindows' : 'unsupported';
  if (/Chrome\/|Chromium\/|Edg\//.test(ua)) return 'chromiumManual';
  if (/Macintosh/.test(ua) && /Safari\//.test(ua)) return 'macSafari';
  return 'unsupported';
}

function subscribe(fn) {
  const off = subscribeInstall(fn);
  const query = window.matchMedia?.(STANDALONE);
  query?.addEventListener?.('change', fn);
  return () => {
    off();
    query?.removeEventListener?.('change', fn);
  };
}

/**
 * installed | prompt (one click) | ios | macSafari | firefoxWindows |
 * chromiumManual | inApp | unsupported
 */
function installKind() {
  const { prompt, installed } = getInstallState();
  if (installed || isStandalone()) return 'installed';
  const browser = browserKind();
  if (browser === 'inApp') return browser;
  return prompt ? 'prompt' : browser;
}

export function useInstallApp() {
  return useSyncExternalStore(subscribe, installKind);
}
