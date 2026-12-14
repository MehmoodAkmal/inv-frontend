import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

/**
 * Warn before leaving a page with unsaved changes (only while `when` is true).
 *
 * - Closing the tab, reloading or typing a new URL: the browser's own
 *   "Leave site?" prompt (beforeunload).
 * - Clicking an in-app link (<a href> / <Link>): the click is stopped and its
 *   target kept in `pendingHref`, so the page can ask with a dialog.
 *   `stay()` forgets it; `leave()` goes there.
 *
 * Not caught (BrowserRouter has no blocker): the browser Back button and
 * navigation started from code.
 *
 *   const guard = useUnsavedChangesGuard(dirty);
 *   <Dialog open={Boolean(guard.pendingHref)} …> … guard.stay / guard.leave
 */
export default function useUnsavedChangesGuard(when) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [pendingHref, setPendingHref] = useState(null);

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
      setPendingHref(`${url.pathname}${url.search}${url.hash}`);
    };
    // Capture phase: runs before React Router's <Link> handler, which then
    // sees defaultPrevented and does not navigate.
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [when, pathname]);

  const stay = useCallback(() => setPendingHref(null), []);
  const leave = useCallback(() => {
    const href = pendingHref;
    setPendingHref(null);
    if (href) navigate(href);
  }, [navigate, pendingHref]);

  // Nothing to protect any more: a question that is still open goes away
  return { pendingHref: when ? pendingHref : null, stay, leave };
}
