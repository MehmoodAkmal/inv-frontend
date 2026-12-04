/** Small pure helpers shared by the report screens. */

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);

/**
 * Percent change from `previous` to `current`. Null when there is nothing to
 * compare with (no compare data, or the previous value was 0). Uses |previous|
 * so a loss that shrinks shows as an improvement.
 */
export function changePct(current, previous) {
  if (previous === null || previous === undefined || current === null || current === undefined) return null;
  const prev = num(previous);
  if (prev === 0) return null;
  return ((num(current) - prev) / Math.abs(prev)) * 100;
}

/**
 * 'good' | 'bad' | 'flat' | 'neutral' | null for a change. goodWhenUp=false for cost lines
 * (cost of goods, expenses, salaries, money owed): a fall is good.
 */
export function changeTone(pct, goodWhenUp = true) {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return null;
  if (Math.abs(pct) < 0.05) return 'flat';
  if (goodWhenUp === null) return 'neutral'; // neither good nor bad (e.g. transfers)
  return pct > 0 === goodWhenUp ? 'good' : 'bad';
}

export const TONE_CLASS = { good: 'text-success', bad: 'text-danger', flat: 'text-muted', neutral: 'text-muted' };

/** Profit figures are only sent to people with reports.profitLoss. */
export const hasProfit = (data) => Boolean(data) && typeof data.grossProfit === 'number';

export const formatPct = (v, digits = 1) =>
  typeof v === 'number' && Number.isFinite(v) ? `${v.toFixed(digits)}%` : '–';

export const formatNumber = (v) => num(v).toLocaleString('en-US');

/** The server's message, else the fallback. */
export const errorMessage = (err, fallback) => err?.response?.data?.message || fallback;

/** Sort rows by a value getter; strings compare by locale, numbers numerically. */
export function sortRows(rows, getValue, dir = 'desc') {
  const sign = dir === 'asc' ? 1 : -1;
  return [...(rows ?? [])].sort((a, b) => {
    const x = getValue(a);
    const y = getValue(b);
    if (typeof x === 'string' || typeof y === 'string') {
      return sign * String(x ?? '').localeCompare(String(y ?? ''));
    }
    return sign * (num(x) - num(y));
  });
}

/** Month name + year for a { year, month } (month 1-12) in the current language. */
export function monthLabel({ year, month } = {}, lang = 'en') {
  if (!year || !month) return '';
  return new Intl.DateTimeFormat(lang === 'ur' ? 'ur-PK' : 'en-GB', { month: 'long', year: 'numeric' }).format(
    new Date(year, month - 1, 1)
  );
}

/** Label for a server period ({ startDate, endDate, label, type }) in the current language. */
export function periodText(p, lang = 'en') {
  if (!p) return '';
  if (lang === 'en' || !p.startDate) return p.label ?? '';
  const [y, m] = p.startDate.split('-').map(Number);
  if (p.type === 'month') return monthLabel({ year: y, month: m }, lang);
  return p.label ?? '';
}

/** Export cells for tables that mix money, counts and percents. */
export const moneyCell = (value) => ({ value, kind: 'money' });
export const pctCell = (value) => ({ value, kind: 'pct' });
export const countCell = (value) => ({ value, kind: 'number' });
