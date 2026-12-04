import { useSyncExternalStore } from 'react';

/** True while the CSS media query matches (re-renders when it changes). */
export function useMediaQuery(query) {
  return useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia?.(query);
      mql?.addEventListener?.('change', cb);
      return () => mql?.removeEventListener?.('change', cb);
    },
    () => Boolean(window.matchMedia?.(query).matches),
    () => false
  );
}

/** Tablets and up show the cart beside the products; phones use a bottom sheet. */
export const SIDE_CART_QUERY = '(min-width: 768px)';
