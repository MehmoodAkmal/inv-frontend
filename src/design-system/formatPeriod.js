import { describePeriod } from './period';

function localeFor(lang) {
  return lang === 'ur' ? 'ur-PK' : 'en-GB';
}

/** Human label for a period, e.g. "December 2026" or "Q2 · FY 2026-27". */
export function formatPeriod(period, t, lang = 'en') {
  const locale = localeFor(lang);
  const range = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const info = describePeriod(period);
  switch (info.kind) {
    case 'today':
      return new Intl.DateTimeFormat(locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(period.start);
    case 'month':
      return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(
        period.start
      );
    case 'quarter':
      return t('period.quarterLabel', { quarter: info.quarter, fy: info.fy });
    case 'year':
      return t('period.yearLabel', { fy: info.fy });
    default:
      return range.formatRange(period.start, period.end);
  }
}
