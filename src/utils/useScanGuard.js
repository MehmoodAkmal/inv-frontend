import { useEffect, useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { SCAN_MAX_GAP_MS, SCAN_MIN_LENGTH, isScannerBurst } from '../pages/counter/scanner';

/**
 * Barcode scanner guard for forms outside the Counter.
 *
 * A scanner types very fast and presses Enter. This listens before anything
 * else on the page (capture phase). When it sees such a burst it:
 *  - stops the Enter, so it cannot save a form or click a focused button;
 *  - puts the focused box back to what it held before the code was typed into
 *    it (or, for a `data-scan="field"` box, replaces the text with the code);
 *  - gives the code to `onScan(code)`.
 *
 * People type much slower, so their keys are left alone. Only the guard that
 * was turned on last is active (a dialog's guard wins over its page's).
 * A scan while another dialog is open on top of `scopeRef` is thrown away.
 *
 * @param {object} options
 * @param {boolean} [options.enabled]
 * @param {(code: string) => void} [options.onScan]
 * @param {{ current: HTMLElement|null }} [options.scopeRef] the guarded form or page
 * @param {boolean} [options.blockEnter] a slow Enter in a text box in the scope does not submit
 * @param {() => (() => void)} [options.snapshot] called before a possible scan; the returned
 *   function undoes side effects of the typed characters (e.g. a reset request key)
 */
export function useScanGuard({ enabled = true, onScan, scopeRef, blockEnter = false, snapshot } = {}) {
  const latest = useRef(null);
  useLayoutEffect(() => {
    latest.current = { onScan, scopeRef, blockEnter, snapshot };
  });

  useEffect(() => {
    if (!enabled) return undefined;
    const me = {};
    guards.push(me);
    let buffer = null;

    const onKeyDown = (e) => {
      if (guards[guards.length - 1] !== me) {
        buffer = null;
        return;
      }
      if (MODIFIERS.has(e.key)) return;
      const target = e.target;

      if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.repeat) {
          buffer = null; // a key held down repeats fast, but it is not a scan
        } else {
          if (!buffer || e.timeStamp - buffer.times[buffer.times.length - 1] > SCAN_MAX_GAP_MS) {
            buffer = {
              chars: '',
              times: [],
              target,
              value: isTextBox(target) ? target.value : null,
              undo: latest.current.snapshot?.(),
            };
          }
          buffer.chars += scannedChar(e);
          buffer.times.push(e.timeStamp);
        }
        // A closed dropdown changes its value when letters are typed on it
        if (target.matches?.('button[role="combobox"]') && (e.key !== ' ' || buffer?.chars.length > 1)) {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }

      const typed = buffer;
      buffer = null;
      if (e.key !== 'Enter') return;

      if (typed && typed.chars.length >= SCAN_MIN_LENGTH && isScannerBurst([...typed.times, e.timeStamp])) {
        e.preventDefault();
        e.stopPropagation();
        finish(typed, latest);
        return;
      }

      // Enter pressed by a person. Not stopped, so search boxes can still use it.
      const { scopeRef: scope, blockEnter: block } = latest.current;
      if (target.tagName !== 'INPUT' || NOT_TEXT.has(target.type)) return;
      if (target.dataset.scan === 'field' || (block && scope?.current?.contains(target))) e.preventDefault();
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      guards.splice(guards.indexOf(me), 1);
    };
  }, [enabled]);
}

const guards = [];
const MODIFIERS = new Set(['Shift', 'CapsLock', 'NumLock']);
const NOT_TEXT = new Set(['button', 'submit', 'reset', 'checkbox', 'radio', 'file']);

const isTextBox = (el) => (el?.tagName === 'INPUT' && !NOT_TEXT.has(el.type)) || el?.tagName === 'TEXTAREA';

/**
 * With an Urdu keyboard layout on the PC the scanner's keys arrive as Urdu
 * characters. Barcodes are plain English letters and digits, so read the key.
 */
function scannedChar(e) {
  if (/^[\x20-\x7e]$/.test(e.key)) return e.key;
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code ?? '');
  if (digit) return digit[1];
  const letter = /^Key([A-Z])$/.exec(e.code ?? '');
  if (letter) return e.shiftKey ? letter[1] : letter[1].toLowerCase();
  return e.key;
}

/** Set a box's value so that React sees it (its onChange runs). */
function setValue(el, value) {
  const proto = el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

/** True when some other dialog is open over the guarded form. */
function covered(scope) {
  return [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].some(
    (dialog) => !scope || !dialog.contains(scope)
  );
}

function finish({ chars, target, value, undo }, latest) {
  const code = chars.trim();
  const blocked = covered(latest.current.scopeRef?.current);
  const box = isTextBox(target) && target.isConnected;

  if (box && !blocked && target.dataset.scan === 'field') {
    setValue(target, target.maxLength > 0 ? code.slice(0, target.maxLength) : code);
    return;
  }
  // Render the box's old value now, so onScan does not read the form with the code still in it
  if (box && target.value !== value) flushSync(() => setValue(target, value));
  undo?.();
  if (!blocked && code) latest.current.onScan?.(code);
}
