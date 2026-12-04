import { useEffect, useRef } from 'react';

const isEditable = (el) =>
  Boolean(el) && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

/**
 * Counter keyboard:
 *  F2 search · F4 take payment · + / − change the selected line (when the
 *  search box is empty) · any character typed while no box has focus goes to
 *  the search box (so a scanner works even after tapping a button).
 * handlers: { searchRef, onTakePayment, onStep, onTypeChar, enabled }
 */
export function useCounterKeys(handlers) {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });

  useEffect(() => {
    const onKey = (e) => {
      const h = ref.current;
      if (!h.enabled || e.defaultPrevented) return;
      const target = e.target;
      const inSearch = target === h.searchRef.current;

      if (e.key === 'F2') {
        e.preventDefault();
        h.searchRef.current?.focus();
        return;
      }
      if (e.key === 'F4') {
        e.preventDefault();
        h.onTakePayment();
        return;
      }
      if ((e.key === '+' || e.key === '-') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if ((inSearch && !target.value) || !isEditable(target)) {
          e.preventDefault();
          h.onStep(e.key === '+' ? 1 : -1);
        }
        return;
      }
      if (
        !isEditable(target) &&
        e.key.length === 1 &&
        e.key !== ' ' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !target?.closest?.('[role="dialog"], [role="menu"], [role="listbox"]')
      ) {
        e.preventDefault();
        h.searchRef.current?.focus();
        h.onTypeChar(e.key, e.timeStamp);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
