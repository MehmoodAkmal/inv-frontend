import i18next from 'i18next';
import { useTranslation } from 'react-i18next';

/**
 * One date style for the whole app: "22 Dec 2026" and "22 Dec 2026, 15:23"
 * (24 hour clock), always in the business time zone (Asia/Karachi) so a sale
 * made at 02:00 in Pakistan never shows the day before. en-GB for English,
 * ur-PK for Urdu. Date-only values (a paid-until date picked in a date field)
 * are NOT timestamps: show those in UTC with `formatDay` in clientUtils.
 */
export const BUSINESS_TZ = 'Asia/Karachi';

/** The language in use now (module level helpers have no hook). */
const currentLang = () => i18next.language || 'en';
const localeOf = (lang) => ((lang || currentLang()) === 'ur' ? 'ur-PK' : 'en-GB');

function toDate(value) {
  if (value === null || value === undefined || value === '') return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "22 Dec 2026" ('' when the value is empty or not a date). */
export function formatDate(value, lang) {
  const d = toDate(value);
  if (!d) return '';
  return d.toLocaleDateString(localeOf(lang), { day: 'numeric', month: 'short', year: 'numeric', timeZone: BUSINESS_TZ });
}

/** "22 Dec 2026, 15:23" */
export function formatDateTime(value, lang) {
  const d = toDate(value);
  if (!d) return '';
  return d.toLocaleString(localeOf(lang), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: BUSINESS_TZ,
  });
}

/** "Dec 2026" / "December 2026" for a month (a Date, or "YYYY-MM"). */
export function formatMonthYear(value, lang, { long = false } = {}) {
  const d = /^\d{4}-\d{2}$/.test(String(value)) ? new Date(`${value}-15T12:00:00Z`) : toDate(value);
  if (!d) return '';
  return d.toLocaleDateString(localeOf(lang), { month: long ? 'long' : 'short', year: 'numeric', timeZone: BUSINESS_TZ });
}

/** The Karachi calendar day of a moment, as "YYYY-MM-DD" ('' when not a date). */
export function karachiDay(value = new Date()) {
  const d = toDate(value);
  if (!d) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Formatters that follow the language the person picked. */
export function useDateFormat() {
  const { i18n } = useTranslation();
  const lang = i18n.language;
  return {
    formatDate: (v) => formatDate(v, lang),
    formatDateTime: (v) => formatDateTime(v, lang),
    formatMonthYear: (v, opts) => formatMonthYear(v, lang, opts),
  };
}
