import { findByCode } from '../../pages/counter/scanner';

/**
 * A camera may read a 12-digit UPC-A packet as a 13-digit EAN with a 0 in
 * front. Try the code as read first, then without that 0.
 */
export function codeVariants(code) {
  const text = String(code ?? '').trim();
  return /^0\d{12}$/.test(text) ? [text, text.slice(1)] : [text];
}

/** findByCode for a code read by the camera. */
export function findByCameraCode(items, code) {
  for (const variant of codeVariants(code)) {
    const item = findByCode(items, variant);
    if (item) return item;
  }
  return null;
}
