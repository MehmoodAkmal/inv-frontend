/**
 * The Dukaan Plus support WhatsApp number from VITE_SUPPORT_WHATSAPP (set at
 * build time), as { number, href } with a wa.me link; null when it is not set
 * (the page then says "contact the Dukaan Plus team" in plain text).
 */
export function supportWhatsApp(raw = import.meta.env.VITE_SUPPORT_WHATSAPP) {
  const number = String(raw ?? '').trim();
  const digits = number.replace(/\D/g, '');
  if (digits.length < 7) return null;
  return { number, href: `https://wa.me/${digits}` };
}
