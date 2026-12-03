/** Keep digits and a single decimal point (max 2 decimals). */
export function sanitizeMoney(raw) {
  const cleaned = String(raw ?? '').replace(/[^\d.]/g, '');
  const [whole, ...rest] = cleaned.split('.');
  if (!rest.length) return whole;
  return `${whole}.${rest.join('').slice(0, 2)}`;
}
