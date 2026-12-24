import { karachiDay } from '../../utils/dates';

export const PERIOD_KINDS = ['all', 'thisMonth', 'lastMonth', 'range'];

/**
 * The days a statement asks for, as Pakistan days: { startDate, endDate }, or
 * null for everything. "This month" ends today.
 */
export function periodDates(kind, range, today = karachiDay()) {
  if (kind === 'range') return range;
  if (kind === 'thisMonth') return { startDate: `${today.slice(0, 7)}-01`, endDate: today };
  if (kind === 'lastMonth') {
    const [year, month] = today.split('-').map(Number);
    const lastDay = new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10);
    return { startDate: `${lastDay.slice(0, 7)}-01`, endDate: lastDay };
  }
  return null;
}
