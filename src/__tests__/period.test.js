import { describe, it, expect } from 'vitest';
import {
  getFinancialQuarter,
  getFinancialYearStart,
  financialYearLabel,
  getPeriod,
  getPreviousPeriod,
  shiftPeriod,
  periodLengthInDays,
  toISODate,
  fromISODate,
  describePeriod,
} from '../design-system/period';

const d = (y, m, day) => new Date(y, m - 1, day);
const iso = (p) => [toISODate(p.start), toISODate(p.end)];

describe('period.js — July financial year', () => {
  it('maps months to financial quarters (Q1 = Jul–Sep … Q4 = Apr–Jun)', () => {
    expect(getFinancialQuarter(d(2026, 7, 1))).toBe(1);
    expect(getFinancialQuarter(d(2026, 9, 30))).toBe(1);
    expect(getFinancialQuarter(d(2026, 10, 1))).toBe(2);
    expect(getFinancialQuarter(d(2026, 12, 31))).toBe(2);
    expect(getFinancialQuarter(d(2027, 1, 1))).toBe(3);
    expect(getFinancialQuarter(d(2027, 3, 31))).toBe(3);
    expect(getFinancialQuarter(d(2027, 4, 1))).toBe(4);
    expect(getFinancialQuarter(d(2027, 6, 30))).toBe(4);
  });

  it('finds the financial year across the calendar year boundary', () => {
    expect(getFinancialYearStart(d(2026, 6, 30))).toBe(2025);
    expect(getFinancialYearStart(d(2026, 7, 1))).toBe(2026);
    expect(getFinancialYearStart(d(2027, 1, 15))).toBe(2026);
    expect(financialYearLabel(2026)).toBe('2026-27');
    expect(financialYearLabel(2099)).toBe('2099-00');
  });

  it('builds quarter ranges', () => {
    expect(iso(getPeriod('quarter', d(2026, 12, 3)))).toEqual(['2026-10-01', '2026-12-31']);
    expect(iso(getPeriod('quarter', d(2027, 2, 14)))).toEqual(['2027-01-01', '2027-03-31']);
    expect(iso(getPeriod('quarter', d(2026, 5, 20)))).toEqual(['2026-04-01', '2026-06-30']);
    expect(iso(getPeriod('quarter', d(2026, 7, 1)))).toEqual(['2026-07-01', '2026-09-30']);
  });

  it('builds the financial year Jul–Jun', () => {
    expect(iso(getPeriod('year', d(2026, 12, 3)))).toEqual(['2026-07-01', '2027-06-30']);
    expect(iso(getPeriod('year', d(2026, 3, 1)))).toEqual(['2025-07-01', '2026-06-30']);
  });

  it('builds today, week (Monday start) and month ranges with inclusive ends', () => {
    const today = getPeriod('today', d(2026, 12, 3));
    expect(iso(today)).toEqual(['2026-12-03', '2026-12-03']);
    expect(today.start.getHours()).toBe(0);
    expect(today.end.getHours()).toBe(23);
    expect(today.end.getMilliseconds()).toBe(999);
    // 3 Dec 2026 is a Thursday
    expect(iso(getPeriod('week', d(2026, 12, 3)))).toEqual(['2026-11-30', '2026-12-06']);
    expect(iso(getPeriod('week', d(2026, 12, 3), { weekStartsOn: 0 }))).toEqual(['2026-11-29', '2026-12-05']);
    expect(iso(getPeriod('month', d(2028, 2, 10)))).toEqual(['2028-02-01', '2028-02-29']);
  });

  it('orders custom ranges and rejects unknown types', () => {
    const p = getPeriod('custom', new Date(), { start: d(2026, 12, 10), end: d(2026, 12, 1) });
    expect(iso(p)).toEqual(['2026-12-01', '2026-12-10']);
    expect(periodLengthInDays(p)).toBe(10);
    expect(() => getPeriod('decade')).toThrow();
  });

  it('gives the previous period of the same kind', () => {
    expect(iso(getPreviousPeriod(getPeriod('today', d(2026, 1, 1))))).toEqual(['2025-12-31', '2025-12-31']);
    expect(iso(getPreviousPeriod(getPeriod('week', d(2026, 12, 3))))).toEqual(['2026-11-23', '2026-11-29']);
    expect(iso(getPreviousPeriod(getPeriod('month', d(2026, 3, 31))))).toEqual(['2026-02-01', '2026-02-28']);
    expect(iso(getPreviousPeriod(getPeriod('month', d(2026, 1, 15))))).toEqual(['2025-12-01', '2025-12-31']);
    // Q3 (Jan–Mar 2027) → Q2 (Oct–Dec 2026), crossing the calendar year
    expect(iso(getPreviousPeriod(getPeriod('quarter', d(2027, 2, 1))))).toEqual(['2026-10-01', '2026-12-31']);
    // Q1 (Jul–Sep 2026) → Q4 of the previous financial year (Apr–Jun 2026)
    expect(iso(getPreviousPeriod(getPeriod('quarter', d(2026, 8, 1))))).toEqual(['2026-04-01', '2026-06-30']);
    expect(iso(getPreviousPeriod(getPeriod('year', d(2026, 12, 3))))).toEqual(['2025-07-01', '2026-06-30']);
    const custom = getPeriod('custom', new Date(), { start: d(2026, 12, 1), end: d(2026, 12, 10) });
    expect(iso(getPreviousPeriod(custom))).toEqual(['2026-11-21', '2026-11-30']);
  });

  it('moves forward too', () => {
    expect(iso(shiftPeriod(getPeriod('quarter', d(2026, 11, 1)), 1))).toEqual(['2027-01-01', '2027-03-31']);
    expect(iso(shiftPeriod(getPeriod('year', d(2026, 11, 1)), 1))).toEqual(['2027-07-01', '2028-06-30']);
  });

  it('describes quarters and years with financial-year labels', () => {
    expect(describePeriod(getPeriod('quarter', d(2027, 5, 1)))).toEqual({ kind: 'quarter', quarter: 4, fy: '2026-27' });
    expect(describePeriod(getPeriod('year', d(2026, 8, 1)))).toEqual({ kind: 'year', fy: '2026-27' });
  });

  it('round-trips ISO dates in local time', () => {
    expect(toISODate(fromISODate('2026-07-01'))).toBe('2026-07-01');
    expect(fromISODate('nonsense')).toBeNull();
  });
});
