/**
 * Date maths for the period picker. Pure functions, local time.
 *
 * The financial year starts in JULY:
 *   Q1 = Jul–Sep, Q2 = Oct–Dec, Q3 = Jan–Mar, Q4 = Apr–Jun.
 * "FY 2026-27" runs from 1 Jul 2026 to 30 Jun 2027.
 *
 * A period is { type, start, end }: start is 00:00:00.000 of the first day,
 * end is 23:59:59.999 of the last day (both inclusive).
 */

export const PERIOD_TYPES = ['today', 'week', 'month', 'quarter', 'year', 'custom'];

export const FY_START_MONTH = 6; // July (0-based)

const DAY_MS = 24 * 60 * 60 * 1000;

export function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfDay(date) {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

/** Year in which the financial year containing `date` starts (Dec 2026 → 2026, Mar 2027 → 2026). */
export function getFinancialYearStart(date) {
  const d = new Date(date);
  return d.getMonth() >= FY_START_MONTH ? d.getFullYear() : d.getFullYear() - 1;
}

/** Financial quarter 1-4 for a date (Jul–Sep = 1 … Apr–Jun = 4). */
export function getFinancialQuarter(date) {
  const month = new Date(date).getMonth();
  const monthsIntoFy = (month - FY_START_MONTH + 12) % 12;
  return Math.floor(monthsIntoFy / 3) + 1;
}

/** "2026-27" style label for the financial year that starts in `startYear`. */
export function financialYearLabel(startYear) {
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

function monthRange(year, month, count) {
  return {
    start: new Date(year, month, 1, 0, 0, 0, 0),
    end: endOfDay(new Date(year, month + count, 0)),
  };
}

/**
 * Range for a period type that contains `refDate`.
 * @param {'today'|'week'|'month'|'quarter'|'year'|'custom'} type
 * @param {Date} [refDate] today in Pakistan when left out
 * @param {{ weekStartsOn?: number, start?: Date, end?: Date }} [options]
 *   weekStartsOn: 0 = Sunday, 1 = Monday (default). start/end are used for 'custom'.
 */
export function getPeriod(type, refDate = karachiToday(), options = {}) {
  const ref = new Date(refDate);
  switch (type) {
    case 'today':
      return { type, start: startOfDay(ref), end: endOfDay(ref) };
    case 'week': {
      const weekStartsOn = options.weekStartsOn ?? 1;
      const diff = (ref.getDay() - weekStartsOn + 7) % 7;
      const start = startOfDay(addDays(ref, -diff));
      return { type, start, end: endOfDay(addDays(start, 6)) };
    }
    case 'month':
      return { type, ...monthRange(ref.getFullYear(), ref.getMonth(), 1) };
    case 'quarter': {
      const fyStart = getFinancialYearStart(ref);
      const q = getFinancialQuarter(ref);
      return { type, ...monthRange(fyStart, FY_START_MONTH + (q - 1) * 3, 3) };
    }
    case 'year':
      return { type, ...monthRange(getFinancialYearStart(ref), FY_START_MONTH, 12) };
    case 'custom': {
      const start = startOfDay(options.start ?? ref);
      const end = endOfDay(options.end ?? options.start ?? ref);
      return start <= end
        ? { type, start, end }
        : { type, start: startOfDay(end), end: endOfDay(start) };
    }
    default:
      throw new Error(`Unknown period type: ${type}`);
  }
}

/** Number of calendar days in a period (inclusive). */
export function periodLengthInDays(period) {
  return Math.round((startOfDay(period.end) - startOfDay(period.start)) / DAY_MS) + 1;
}

/**
 * Move a period forwards (steps > 0) or backwards (steps < 0) by whole periods.
 * A custom range moves by its own length.
 */
export function shiftPeriod(period, steps) {
  const { type, start } = period;
  switch (type) {
    case 'today':
      return getPeriod(type, addDays(start, steps));
    case 'week':
      return {
        type,
        start: addDays(start, 7 * steps),
        end: endOfDay(addDays(start, 7 * steps + 6)),
      };
    case 'month':
      return getPeriod(type, new Date(start.getFullYear(), start.getMonth() + steps, 1));
    case 'quarter':
      return getPeriod(type, new Date(start.getFullYear(), start.getMonth() + 3 * steps, 1));
    case 'year':
      return getPeriod(type, new Date(start.getFullYear() + steps, start.getMonth(), 1));
    case 'custom': {
      const days = periodLengthInDays(period) * steps;
      return getPeriod('custom', start, {
        start: addDays(start, days),
        end: addDays(period.end, days),
      });
    }
    default:
      throw new Error(`Unknown period type: ${type}`);
  }
}

/** The period just before this one, of the same kind and length (for "vs last month"). */
export function getPreviousPeriod(period) {
  return shiftPeriod(period, -1);
}

/** YYYY-MM-DD in local time, for API query strings. */
export function toISODate(date) {
  const d = new Date(date);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** Parse YYYY-MM-DD as a local date (new Date('2026-07-01') would be UTC). */
export function fromISODate(value) {
  const [y, m, d] = String(value).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

/**
 * Short human label parts for a period. Returns plain data so the UI can translate it.
 * e.g. { kind: 'quarter', quarter: 2, fy: '2026-27' }
 */
export function describePeriod(period) {
  const { type, start } = period;
  if (type === 'quarter') {
    return {
      kind: 'quarter',
      quarter: getFinancialQuarter(start),
      fy: financialYearLabel(getFinancialYearStart(start)),
    };
  }
  if (type === 'year') {
    return { kind: 'year', fy: financialYearLabel(getFinancialYearStart(start)) };
  }
  return { kind: type };
}

/** The business works in Pakistan time (UTC+5, no daylight saving). */
export const BUSINESS_TIMEZONE = 'Asia/Karachi';

/**
 * Today's date in Pakistan as "YYYY-MM-DD", whatever the device's own timezone.
 * Use it for date field defaults and `max` (e.g. no future expenses).
 */
export function todayKarachi(now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: BUSINESS_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);
    const get = (type) => parts.find((p) => p.type === type)?.value;
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch {
    // Very old browsers without timezone data: shift by +5 hours by hand.
    return new Date(new Date(now).getTime() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
  }
}

/**
 * Today in Pakistan as a local Date (00:00), for the maths above, which reads
 * the device's own calendar. A phone set to another time zone still gets the
 * shop's day, month and year.
 */
export const karachiToday = (now = new Date()) => fromISODate(todayKarachi(now));

/** From this hour (Pakistan time, 24h) Home reminds about days with sales not closed yet. */
export const NUDGE_HOUR = 21;

/** The hour (0-23) in Pakistan right now, whatever the device's own timezone. */
export function karachiHour(now = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      hour: 'numeric',
      hourCycle: 'h23',
      timeZone: BUSINESS_TIMEZONE,
    }).formatToParts(now);
    const hour = Number(parts.find((p) => p.type === 'hour')?.value);
    if (Number.isFinite(hour)) return hour % 24;
  } catch {
    // fall through
  }
  // Very old browsers without timezone data: UTC+5 by hand.
  return (new Date(now).getUTCHours() + 5) % 24;
}
