import { dateRange } from '../../forms';

/**
 * The i18n message when "to" is before "from" (both "YYYY-MM-DD"), else
 * undefined. Uses the same rule as the forms (validation.dateRange).
 */
export function dateRangeProblem(from, to) {
  return dateRange('from', 'to')({ from, to }).to;
}

/** True when the dates can be sent to the server (empty dates are fine). */
export const rangeIsValid = (from, to) => !dateRangeProblem(from, to);
