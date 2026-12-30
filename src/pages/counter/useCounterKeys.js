import { useEffect, useRef } from 'react';

const isEditable = (el) =>
  Boolean(el) && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

/**
 * Counter keyboard:
 *  F2 search · F4 take payment · F8 price and F9 weight of the selected line · + / − change the selected line (when the
 *  search box is empty) · ↑ / ↓ choose the line · Delete removes it · Esc search · any character typed while no box has focus goes to
 *  the search box (so a scanner works even after tapping a button).
 * handlers: { searchRef, onTakePayment, onStep, onSelectStep, onRemove, onPrice, onWeight, onTypeChar, enabled }
 * onSelectStep, onRemove, onPrice and onWeight return true when they did something.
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
      if (e.key === 'F8' || e.key === 'F9') {
        // Not over a question or another form; the phone's cart sheet is fine from one of its lines
        if (target?.closest?.('[role="dialog"], [role="alertdialog"]') && !target.closest('[data-testid="cart-line"]')) return;
        if (e.key === 'F8' ? h.onPrice?.() : h.onWeight?.()) e.preventDefault();
        return;
      }
      if ((e.key === '+' || e.key === '-') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if ((inSearch && !target.value) || !isEditable(target)) {
          e.preventDefault();
          h.onStep(e.key === '+' ? 1 : -1);
        }
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'Delete', 'Escape'].includes(e.key)) {
        if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        const emptySearch = inSearch && !target.value && e.key !== 'Escape';
        if (isEditable(target) && !emptySearch) return;
        if (target?.closest?.('[role="menu"], [role="listbox"], [role="radiogroup"]')) return;
        // In a dialog only the cart's own lines (the phone cart sheet) answer; Esc stays with the dialog
        if (target?.closest?.('[role="dialog"], [role="alertdialog"]')) {
          if (e.key === 'Escape' || !target.closest('[data-testid="cart-line"]')) return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          h.searchRef.current?.focus();
          return;
        }
        const done = e.key === 'Delete' ? h.onRemove?.() : h.onSelectStep?.(e.key === 'ArrowUp' ? -1 : 1);
        if (done) e.preventDefault();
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
