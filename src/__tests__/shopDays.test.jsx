import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getPeriod, karachiToday, toISODate, todayKarachi } from '../design-system/period';
import { expenseMonths } from '../pages/expenses/expenseTotals';
import { monthToDateRanges } from '../pages/home/useOwnerHomeData';
import { greetingKey } from '../pages/home/homeUtils';
import { addDaysISO, monthsCovering } from '../pages/dayclose/dayCloseUtils';
import { readReportState, toApiParams } from '../pages/reports/reportState';
import { plApiParams, readPlState } from '../pages/accounts/profitLossRules';
import { shopDayRange, todayRows } from '../pages/counter/todaySales';
import { karachiDay } from '../utils/dates';

// Phase 8 (SEC-S16, S17, PERF-P8): days and months are the shop's (Pakistan),
// also just after and before midnight, whatever time zone the device is set to.

const ZONES = ['Asia/Karachi', 'UTC', 'America/Los_Angeles', 'Pacific/Auckland'];
const deviceZone = process.env.TZ;

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => {
  vi.useRealTimers();
  if (deviceZone === undefined) delete process.env.TZ;
  else process.env.TZ = deviceZone;
});

const at = (zone, karachiTime) => {
  process.env.TZ = zone;
  vi.setSystemTime(new Date(`${karachiTime}+05:00`));
};

describe.each(ZONES)('device in %s', (zone) => {
  it('really is in that zone', () => {
    at(zone, '2026-12-01T00:30:00');
    expect(new Intl.DateTimeFormat('en-CA', { dateStyle: 'short' }).format(new Date())).toBe(
      new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', timeZone: zone }).format(new Date())
    );
  });

  it('00:30 on the 1st is the new month everywhere', () => {
    at(zone, '2026-12-01T00:30:00');
    expect(todayKarachi()).toBe('2026-12-01');
    expect(toISODate(karachiToday())).toBe('2026-12-01');
    expect(expenseMonths()).toEqual([
      { startDate: '2026-12-01', endDate: '2026-12-31' },
      { startDate: '2026-11-01', endDate: '2026-11-30' },
    ]);
    expect(monthToDateRanges()).toEqual({
      today: '2026-12-01',
      month: { startDate: '2026-12-01', endDate: '2026-12-01' },
      prevMonth: { startDate: '2026-11-01', endDate: '2026-11-01' },
    });
    expect(toApiParams(readReportState(''))).toMatchObject({ period: 'month', date: '2026-12-01' });
    expect(plApiParams(readPlState(''))).toMatchObject({ period: 'month', date: '2026-12-01' });
    expect(toISODate(getPeriod('today').start)).toBe('2026-12-01');
    expect(greetingKey()).toBe('home.greeting.morning');
  });

  it('23:30 on the last day is still the old month', () => {
    at(zone, '2026-12-31T23:30:00');
    expect(todayKarachi()).toBe('2026-12-31');
    expect(expenseMonths()).toEqual([
      { startDate: '2026-12-01', endDate: '2026-12-31' },
      { startDate: '2026-11-01', endDate: '2026-11-30' },
    ]);
    expect(monthToDateRanges()).toEqual({
      today: '2026-12-31',
      month: { startDate: '2026-12-01', endDate: '2026-12-31' },
      prevMonth: { startDate: '2026-11-01', endDate: '2026-11-30' },
    });
    expect(toApiParams(readReportState('?period=quarter'))).toMatchObject({ date: '2026-10-01' });
    expect(greetingKey()).toBe('home.greeting.evening');
  });

  it('January looks back to December, and the last 7 days cross the year', () => {
    at(zone, '2027-01-01T00:30:00');
    expect(expenseMonths()[1]).toEqual({ startDate: '2026-12-01', endDate: '2026-12-31' });
    expect(addDaysISO(todayKarachi(), -7)).toBe('2026-12-25');
    expect(monthsCovering(todayKarachi(), 7)).toEqual(['2027-01', '2026-12']);
  });

  it("the Counter's day runs from midnight to midnight in Pakistan", () => {
    at(zone, '2026-12-05T00:30:00');
    expect(shopDayRange()).toEqual({ startDate: '2026-12-04T19:00:00.000Z', endDate: '2026-12-05T18:59:59.999Z' });
    const sale = (id, time) => ({ _id: id, createdAt: new Date(`${time}+05:00`).toISOString(), totalAmount: 1, items: [] });
    const rows = todayRows(
      [sale('before', '2026-12-04T23:59:00'), sale('first', '2026-12-05T00:01:00'), sale('late', '2026-12-05T23:59:00')],
      [],
      'b1'
    );
    expect(rows.map((r) => r.id)).toEqual(['late', 'first']);
    expect(karachiDay('2026-12-04T19:30:00.000Z')).toBe('2026-12-05'); // the day in file names and exports
  });
});
