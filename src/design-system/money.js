/**
 * A saved amount as its box shows it. A cost worked out from a bag price can be
 * 145.83333333333334: shown as "145.83". What a person is typing ("145.", "145.30") stays.
 */
export function shownMoney(value) {
  const text = String(value ?? '');
  return /\.\d{3}|e/i.test(text) && Number.isFinite(Number(text)) ? String(Math.round(Number(text) * 100) / 100) : text;
}

/**
 * The amount to keep after a change in a money box that started with `saved`.
 * When the box shows the same as at the start, nobody edited it: the full saved amount stays.
 */
export const keepSaved = (typed, saved) =>
  saved !== undefined && saved !== null && typed === shownMoney(saved) ? String(saved) : typed;

/** Keep digits and a single decimal point (max 2 decimals). */
export function sanitizeMoney(raw) {
  const cleaned = String(raw ?? '').replace(/[^\d.]/g, '');
  const [whole, ...rest] = cleaned.split('.');
  if (!rest.length) return whole;
  return `${whole}.${rest.join('').slice(0, 2)}`;
}
