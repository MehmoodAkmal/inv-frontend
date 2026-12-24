import { fromISODate, getPeriod, karachiToday, toISODate } from '../../design-system';

/**
 * Report state <-> URL query. A link with these params reopens the same report:
 *   ?period=month&date=2026-11-01&compare=previous&branch=all
 *   ?period=custom&startDate=2026-11-01&endDate=2026-11-15
 * `period` uses the API names (day, not the picker's "today").
 */
export const API_PERIODS = ['day', 'week', 'month', 'quarter', 'year', 'custom'];
export const COMPARE_OPTIONS = ['previous', 'lastYear', 'none'];
export const DEFAULT_COMPARE = 'previous';

const toPickerType = (apiType) => (apiType === 'day' ? 'today' : apiType);
export const toApiType = (pickerType) => (pickerType === 'today' ? 'day' : pickerType);

/**
 * Read the report state from a query string (or URLSearchParams).
 * Bad or missing values fall back to: this month, compare with previous, `defaultBranch`.
 */
export function readReportState(search, { today = karachiToday(), defaultBranch = 'all' } = {}) {
  const params = search instanceof URLSearchParams ? search : new URLSearchParams(search ?? '');
  const rawType = params.get('period');
  const type = API_PERIODS.includes(rawType) ? rawType : 'month';

  let period;
  if (type === 'custom') {
    const start = fromISODate(params.get('startDate') ?? '');
    const end = fromISODate(params.get('endDate') ?? '');
    period = start && end ? getPeriod('custom', today, { start, end }) : getPeriod('month', today);
  } else {
    const anchor = fromISODate(params.get('date') ?? '') ?? today;
    period = getPeriod(toPickerType(type), anchor);
  }

  const rawCompare = params.get('compare');
  const compare = COMPARE_OPTIONS.includes(rawCompare) ? rawCompare : DEFAULT_COMPARE;
  const branchParam = params.get('branch');

  return {
    period,
    compare,
    branchId: branchParam || defaultBranch,
    hasBranch: Boolean(branchParam),
    complete: Boolean(rawType) && Boolean(rawCompare),
  };
}

/**
 * Write the state into a copy of `base` (other params such as a tab are kept).
 * includeBranch: owners only; staff always see their own branch.
 * withPeriod: false for reports that ignore the period (only the branch is kept).
 */
export function writeReportState({ period, compare, branchId }, base, { includeBranch = true, withPeriod = true } = {}) {
  const params = new URLSearchParams(base ?? '');
  if (!withPeriod) {
    // Reports that ignore the period (customer dues) keep only the branch
    ['period', 'date', 'startDate', 'endDate', 'compare'].forEach((k) => params.delete(k));
    if (includeBranch) params.set('branch', branchId || 'all');
    else params.delete('branch');
    return params;
  }
  params.set('period', toApiType(period.type));
  if (period.type === 'custom') {
    params.delete('date');
    params.set('startDate', toISODate(period.start));
    params.set('endDate', toISODate(period.end));
  } else {
    params.delete('startDate');
    params.delete('endDate');
    params.set('date', toISODate(period.start));
  }
  params.set('compare', compare ?? DEFAULT_COMPARE);
  if (includeBranch) params.set('branch', branchId || 'all');
  else params.delete('branch');
  return params;
}

/** Query params for GET /reports/period/... */
export function toApiParams({ period, compare, branchId }, { includeBranch = true } = {}) {
  const params = { period: toApiType(period.type), compare: compare ?? DEFAULT_COMPARE };
  if (period.type === 'custom') {
    params.startDate = toISODate(period.start);
    params.endDate = toISODate(period.end);
  } else {
    params.date = toISODate(period.start);
  }
  if (includeBranch && branchId && branchId !== 'all') params.branchId = branchId;
  return params;
}
