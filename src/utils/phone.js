/**
 * Pakistani mobile numbers, the same rule as the server (backend/src/utils/phone.js).
 * Spaces, dashes, dots and brackets are ignored; a leading +92, 0092 or 92
 * becomes 0. A good number is "03" plus 9 digits (11 digits), saved as 03XXXXXXXXX.
 * Landlines are not accepted.
 */

/** "03XXXXXXXXX" for a good mobile number, or null. Empty also gives null. */
export function normalizePkMobile(raw) {
  let s = String(raw ?? '').replace(/[\s\-.()]/g, '');
  if (!s) return null;
  if (s.startsWith('+92')) s = `0${s.slice(3)}`;
  else if (s.startsWith('0092')) s = `0${s.slice(4)}`;
  else if (s.startsWith('92') && s.length === 12) s = `0${s.slice(2)}`;
  return /^03\d{9}$/.test(s) ? s : null;
}

/** True for an empty value or a good mobile number. */
export const isValidPkMobile = (raw) => String(raw ?? '').trim() === '' || normalizePkMobile(raw) !== null;

const digitsOf = (raw) => String(raw ?? '').replace(/\D/g, '');
const PREFIX = /^(?:0092|92|0)/;

/**
 * Does a typed search match a saved phone number, whatever the spaces and
 * dashes, and with 0300 = +92 300? The same idea as the server's customer
 * search (backend/src/utils/personSearch.js), for lists filtered on the device.
 */
export function phoneMatches(saved, typed) {
  const text = String(typed ?? '').trim();
  const digits = digitsOf(text);
  if (!digits || !/^[\d\s\-+().[\]]*$/.test(text)) return false;
  const phone = digitsOf(saved);
  if (phone.includes(digits)) return true;
  const start = digits.replace(PREFIX, '');
  return start !== digits && start !== '' && phone.replace(PREFIX, '').startsWith(start);
}
