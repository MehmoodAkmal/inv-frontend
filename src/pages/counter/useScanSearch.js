import { useEffect, useRef, useState } from 'react';
import { findByCameraCode } from '../../components/camera-scan/cameraCodes';
import { createScanTracker, filterItems, findByCode } from './scanner';

const GRID_DELAY_MS = 150;
const MESSAGE_MS = 2500;

/**
 * The Counter search box. Typing filters the product grid (after a short
 * pause, so a scanner burst never makes the grid jump); Enter adds the item
 * whose barcode or SKU matches exactly. A scanner burst with an unknown code
 * shows "not found" and clears the box, ready for the next scan.
 *
 * onAdd(item, { scanned }) → message to show ({ tone, text }) or null.
 */
export function useScanSearch({ items, categoryId, onAdd, notFoundText }) {
  const [query, setQuery] = useState('');
  const [gridQuery, setGridQuery] = useState('');
  const [message, setMessage] = useState(null);
  const [tracker] = useState(() => createScanTracker());
  const gridTimer = useRef(null);
  const msgTimer = useRef(null);

  useEffect(
    () => () => {
      clearTimeout(gridTimer.current);
      clearTimeout(msgTimer.current);
    },
    []
  );

  const show = (msg) => {
    clearTimeout(msgTimer.current);
    setMessage(msg ? { ...msg, at: Date.now() } : null);
    if (msg) msgTimer.current = setTimeout(() => setMessage(null), MESSAGE_MS);
  };

  const change = (value) => {
    setQuery(value);
    clearTimeout(gridTimer.current);
    if (!value) {
      tracker.reset();
      setGridQuery('');
    } else {
      gridTimer.current = setTimeout(() => setGridQuery(value), GRID_DELAY_MS);
    }
  };

  const clear = () => change('');

  /** A character typed while the box was not focused (scanner / keyboard). */
  const typeChar = (char, time) => {
    tracker.key(time);
    change(query + char);
  };

  const submit = (time) => {
    const code = query.trim();
    if (!code) return;
    const scanned = tracker.isBurst(time, query.length);
    const hit = findByCode(items, code);
    if (hit) {
      show(onAdd(hit, { scanned }));
      clear();
      return;
    }
    if (!scanned) {
      const matches = filterItems(items, code, categoryId);
      if (matches.length === 1) {
        show(onAdd(matches[0], { scanned }));
        clear();
        return;
      }
      if (matches.length > 1) return; // pick from the grid
    }
    show({ tone: 'danger', text: notFoundText(code) });
    if (scanned) clear();
  };

  /** A code read by the camera: exact barcode or SKU only. Returns { item, message }. */
  const handleCode = (code) => {
    const item = findByCameraCode(items, code);
    const msg = item ? onAdd(item, { scanned: true }) : { tone: 'danger', text: notFoundText(code) };
    show(msg);
    return { item, message: msg };
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      submit(e.timeStamp);
    } else if (e.key === 'Escape') {
      if (query) {
        e.preventDefault();
        e.stopPropagation();
      }
      clear();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      tracker.key(e.timeStamp);
    }
  };

  return { query, gridQuery, message, show, change, clear, typeChar, onKeyDown, handleCode };
}
