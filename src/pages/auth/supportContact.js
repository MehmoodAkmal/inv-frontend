/**
 * The Smart Counter POS support WhatsApp number from VITE_SUPPORT_WHATSAPP (set at
 * build time), as { number, href } with a wa.me link; null when it is not set
 * or cannot be a full number (the page then says "contact the Smart Counter POS
 * team" in plain text).
 *
 * wa.me needs the country code: "00…" loses the 00 and a local Pakistani
 * "0…" number gets 92 in place of the 0.
 */
export function supportWhatsApp(raw = import.meta.env.VITE_SUPPORT_WHATSAPP) {
  const number = String(raw ?? '').trim();
  let digits = number.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0')) digits = `92${digits.slice(1)}`;
  if (digits.length < 11 || digits.length > 15) return null;
  return { number, href: `https://wa.me/${digits}` };
}
