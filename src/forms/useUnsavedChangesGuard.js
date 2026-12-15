import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

const SENTINEL = '__unsavedGuard';

/**
 * Ask before leaving a page with unsaved changes (only while `when` is true).
 *
 * - Closing the tab, reloading or typing a new URL: the browser's own
 *   "Leave site?" prompt (beforeunload).
 * - Clicking an in-app link (<a href> / <Link>): the click is stopped and the
 *   page asks with a dialog.
 * - The browser Back button / Android back gesture: while dirty, one extra
 *   "sentinel" history entry (same URL) sits on top of the page's real entry.
 *   Back pops the sentinel, we put it back and ask. Works with <BrowserRouter>
 *   (no data router / useBlocker needed).
 *
 * Not caught: jumping several steps from the browser's history menu, and
 * navigation started from code (navigate()).
 *
 *   const guard = useUnsavedChangesGuard({ when: dirty, onSave: save });
 *   <UnsavedChangesDialog guard={guard} count={n} errorText={…} />
 *
 * `onSave` is async and returns true only when everything was saved.
 * Returns { open, saving, error, stay, leave, saveAndLeave }.
 */
export default function useUnsavedChangesGuard({ when = false, onSave } = {}) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // One id per mounted page (random, so a reload never mistakes an old entry for ours)
  const [mountId] = useState(
    () => `g${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`
  );
  // { type: 'back' } or { type: 'href', href }
  const [pending, setPending] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  // Latest values for the popstate listener, which lives as long as the page
  const live = useRef({ when, pending, saving });
  useEffect(() => {
    live.current = { when, pending, saving };
  });
  const onSaveRef = useRef(onSave);
  useEffect(() => {
    onSaveRef.current = onSave;
  });
  // Our own silent history.back() (dropping the sentinel): its popstate is not a user Back
  const ignorePop = useRef(false);
  // Leaving on purpose: never arm or ask again
  const leaving = useRef(false);
  // The page's real entry, right under our sentinel: { key, idx }
  const armedFrom = useRef(null);

  const sentinelOnTop = useCallback(() => window.history.state?.[SENTINEL] === mountId, [mountId]);
  const pushSentinel = useCallback(() => {
    if (sentinelOnTop()) return; // StrictMode runs effects twice: one entry only
    const state = window.history.state ?? {};
    const idx = typeof state.idx === 'number' ? state.idx : 0;
    armedFrom.current = { key: state.key ?? null, idx };
    // Keep key/usr so React Router reads the same location; idx + 1 like a real push
    window.history.pushState({ ...state, idx: idx + 1, [SENTINEL]: mountId }, '');
  }, [mountId, sentinelOnTop]);

  // Nothing to protect any more: a question that is still open goes away
  if (!when && pending && !saving) {
    setPending(null);
    setError(null);
  }

  // Arm while dirty; once clean again, quietly drop our sentinel
  useEffect(() => {
    if (leaving.current) return;
    if (when) {
      pushSentinel();
    } else if (sentinelOnTop()) {
      ignorePop.current = true;
      window.history.back();
    }
  }, [when, pushSentinel, sentinelOnTop]);

  useEffect(() => {
    const onPopState = () => {
      if (leaving.current) return;
      if (ignorePop.current) {
        ignorePop.current = false;
        // Became dirty again before our silent back() landed: arm again
        if (live.current.when) pushSentinel();
        return;
      }
      if (!live.current.when) return;
      const state = window.history.state;
      // Only the real entry right under OUR sentinel: a Forward onto an old
      // sentinel, or a jump to another page, is left alone
      if (state?.[SENTINEL]) return;
      if (!popWasOntoOurEntry(state)) return;
      pushSentinel();
      if (live.current.saving) return; // the save carries on; its buttons are disabled
      // Back while the question is open counts as Stay
      setPending(live.current.pending ? null : { type: 'back' });
      setError(null);
    };
    // The real entry = the sentinel minus our marker, one step lower
    const popWasOntoOurEntry = (state) => {
      const sentinel = armedFrom.current;
      if (!sentinel) return false;
      return (state?.key ?? null) === sentinel.key && (state?.idx ?? 0) === sentinel.idx;
    };
    window.addEventListener('popstate', onPopState);
    // Unmount: remove listeners only. Never call back() here (the page is already going).
    return () => window.removeEventListener('popstate', onPopState);
  }, [pushSentinel]);

  useEffect(() => {
    if (!when) return undefined;
    const onBeforeUnload = (event) => {
      event.preventDefault();
      // Older browsers need returnValue set to show the prompt
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [when]);

  useEffect(() => {
    if (!when) return undefined;
    const onClick = (event) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!anchor) return;
      const target = anchor.getAttribute('target');
      if ((target && target !== '_self') || anchor.hasAttribute('download')) return;
      let url;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (url.pathname === pathname) return;
      event.preventDefault();
      setError(null);
      setPending({ type: 'href', href: `${url.pathname}${url.search}${url.hash}` });
    };
    // Capture phase: runs before React Router's <Link> handler, which then
    // sees defaultPrevented and does not navigate.
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [when, pathname]);

  const stay = useCallback(() => {
    setPending(null);
    setError(null);
  }, []);

  const go = useCallback(
    (target) => {
      setPending(null);
      setError(null);
      if (!target) return;
      leaving.current = true;
      if (target.type === 'href') {
        // Replaces the sentinel: no extra entry is left behind
        if (sentinelOnTop()) navigate(target.href, { replace: true });
        else navigate(target.href);
      } else {
        // Sentinel → this page's real entry → the page before it
        window.history.go(sentinelOnTop() ? -2 : -1);
      }
    },
    [navigate, sentinelOnTop]
  );

  const leave = useCallback(() => go(live.current.pending), [go]);

  const saveAndLeave = useCallback(async () => {
    if (live.current.saving) return;
    const target = live.current.pending;
    // Set before saving: a page that turns clean must not drop the sentinel
    // while we are about to leave through it
    leaving.current = true;
    live.current = { ...live.current, saving: true };
    setSaving(true);
    setError(null);
    let ok = false;
    let failure = null;
    try {
      ok = (await onSaveRef.current?.()) === true;
    } catch (err) {
      failure = err;
    }
    setSaving(false);
    live.current = { ...live.current, saving: false };
    if (ok) {
      go(target);
      return;
    }
    leaving.current = false;
    setError(failure ?? true);
  }, [go]);

  return {
    open: Boolean(pending) && (when || saving),
    saving,
    error,
    stay,
    leave,
    saveAndLeave,
  };
}
