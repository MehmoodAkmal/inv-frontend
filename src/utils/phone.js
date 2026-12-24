/**
 * Pakistani mobile numbers, the same rule as the server (backend/src/utils/phone.js).
 * Spaces, dashes, dots and brackets are ignored; a leading +92, 0092 or 92
 * becomes 0. A good number is "03" plus 9 digits (11 digits), saved as 03XXXXXXXXX.
 * Landlines are not accepted, except for a branch (normalizeBranchPhone).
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

/**
 * A branch's number is only printed on receipts, so a landline (042 35761234)
 * or a UAN (111 222 333, also after an area code) is fine too. Its digits, or
 * null. The same rule as the server's normalizePkPhone.
 */
export function normalizeBranchPhone(raw) {
  const s = String(raw ?? '')
    .replace(/[\s\-().[\]]/g, '')
    .replace(/^(?:\+92|0092|92)/, '0')
    .replace(/^0(?=111\d{6}$)/, '');
  const forms = [
    /^03\d{9}$/,
    /^0(?:(?:21|42)\d{8}|(?!21|42)[24-9]\d{8,9})$/,
    /^(?:0[24-9]\d{1,2})?111\d{6}$/,
  ];
  return forms.some((form) => form.test(s)) ? s : null;
}

/** The number as WhatsApp links need it (923001234567), or '' when it is not a mobile number. */
export function whatsAppNumber(raw) {
  const mobile = normalizePkMobile(raw);
  return mobile ? `92${mobile.slice(1)}` : '';
}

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
