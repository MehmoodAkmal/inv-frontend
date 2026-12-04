/**
 * Barcode scanners act like a keyboard that types very fast and presses Enter.
 * A "burst" is at least SCAN_MIN_LENGTH characters with no gap longer than
 * SCAN_MAX_GAP_MS between keys (people need 100 ms+ per key).
 */

export const SCAN_MAX_GAP_MS = 50;
export const SCAN_MIN_LENGTH = 3;

/** times: key-down timestamps of the characters, then of Enter. */
export function isScannerBurst(times, { maxGap = SCAN_MAX_GAP_MS, minLength = SCAN_MIN_LENGTH } = {}) {
  if (!Array.isArray(times) || times.length < minLength + 1) return false;
  for (let i = 1; i < times.length; i += 1) {
    if (times[i] - times[i - 1] > maxGap) return false;
  }
  return true;
}

/** Remembers key times since the search box was last empty. */
export function createScanTracker(options) {
  let times = [];
  return {
    key(time) {
      times.push(time);
      if (times.length > 64) times = times.slice(-64);
    },
    reset() {
      times = [];
    },
    /** Was the text typed by a scanner? `count` = characters in the box. */
    isBurst(enterTime, count) {
      const recent = count > 0 ? times.slice(-count) : [];
      return recent.length === count && isScannerBurst([...recent, enterTime], options);
    },
  };
}

const norm = (s) => String(s ?? '').trim().toLowerCase();

/** Item whose barcode, else SKU, is exactly the code (any case). */
export function findByCode(items, code) {
  const c = norm(code);
  if (!c) return null;
  return items.find((i) => i.barcode && norm(i.barcode) === c) ?? items.find((i) => i.sku && norm(i.sku) === c) ?? null;
}

/** Items matching the search text (name, SKU or barcode) and the category chip. */
export function filterItems(items, query, categoryId = 'all') {
  const q = norm(query);
  return items.filter((i) => {
    if (categoryId !== 'all' && String(i.categoryId) !== String(categoryId)) return false;
    if (!q) return true;
    return norm(i.name).includes(q) || norm(i.sku).includes(q) || norm(i.barcode).includes(q);
  });
}
