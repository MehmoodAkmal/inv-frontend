import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { formatDate, formatDateTime, formatMonthYear, karachiDay } from '../utils/dates';
import { formatCurrency } from '../utils/currency';
import { formatDay } from '../pages/superadmin/clients/clientUtils';

// 21 Dec 2026, 20:00 UTC is already 22 Dec, 01:00 in Karachi (UTC+5)
const LATE_UTC = '2026-12-21T20:00:00Z';

describe('utils/dates (Karachi time, one style)', () => {
  it('formats a day as "22 Dec 2026" in English, never US style', () => {
    expect(formatDate(LATE_UTC, 'en')).toBe('22 Dec 2026');
    expect(formatDate('2026-12-05T10:00:00Z', 'en')).toBe('5 Dec 2026');
  });

  it('cuts the day at Karachi midnight (19:00 UTC)', () => {
    expect(karachiDay('2026-12-21T18:59:00Z')).toBe('2026-12-21');
    expect(karachiDay('2026-12-21T19:00:00Z')).toBe('2026-12-22');
    expect(formatDate('2026-12-21T18:59:00Z', 'en')).toBe('21 Dec 2026');
    expect(formatDate('2026-12-21T19:00:00Z', 'en')).toBe('22 Dec 2026');
  });

  it('shows date and time on a 24 hour clock', () => {
    expect(formatDateTime(LATE_UTC, 'en')).toBe('22 Dec 2026, 01:00');
    expect(formatDateTime('2026-12-22T10:23:00Z', 'en')).toBe('22 Dec 2026, 15:23');
    expect(formatDateTime('2026-12-22T10:23:00Z', 'en')).not.toMatch(/AM|PM/i);
  });

  it('uses the ur-PK locale for Urdu', () => {
    const ur = formatDate(LATE_UTC, 'ur');
    expect(ur).toContain('2026');
    expect(ur).not.toBe(formatDate(LATE_UTC, 'en'));
    expect(ur).toContain('دسمبر');
  });

  it('empty or bad values give an empty string, not "Invalid Date"', () => {
    expect(formatDate(null, 'en')).toBe('');
    expect(formatDate('nope', 'en')).toBe('');
    expect(formatDateTime(undefined, 'en')).toBe('');
    expect(karachiDay('nope')).toBe('');
  });

  it('formats a month from a "YYYY-MM" key or a date', () => {
    expect(formatMonthYear('2026-12', 'en', { long: true })).toBe('December 2026');
    expect(formatMonthYear('2026-12', 'en')).toBe('Dec 2026');
  });

  it('super admin created-at timestamps show the Karachi day, date-only values keep UTC', () => {
    expect(formatDate(LATE_UTC, 'en')).toBe('22 Dec 2026');
    // paidUntil style: midnight UTC of the picked day stays that day
    expect(formatDay('2026-12-22T00:00:00Z', 'en')).toBe('22 Dec 2026');
    expect(formatDay(LATE_UTC, 'en')).toBe('21 Dec 2026');
  });
});

describe('formatCurrency minus style', () => {
  it('puts one minus before the symbol: −Rs. 67,550.00', () => {
    expect(formatCurrency(-67550, 'Rs.')).toBe('−Rs. 67,550.00');
    expect(formatCurrency(-67550, 'Rs.', 0)).toBe('−Rs. 67,550');
    expect(formatCurrency(-5, '$')).toBe('−$5.00');
    expect(formatCurrency(-5, '')).toBe('−5.00');
  });

  it('never shows the hyphen minus or a negative zero', () => {
    expect(formatCurrency(-67550, 'Rs.')).not.toContain('-');
    expect(formatCurrency(-0.001, 'Rs.')).toBe('Rs. 0.00');
    expect(formatCurrency(-0, 'Rs.')).toBe('Rs. 0.00');
  });

  it('positive values are unchanged', () => {
    expect(formatCurrency(1250, 'Rs.')).toBe('Rs. 1,250.00');
  });
});

// Guard: no page or util may format a date on its own without a time zone
describe('no US dates or zone-less date formatting in pages and utils', () => {
  const root = path.resolve(__dirname, '..');
  const files = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) {
        if (name === '__tests__' || name === 'offline') continue;
        walk(full);
      } else if (/\.(js|jsx)$/.test(name)) files.push(full);
    }
  };
  walk(path.join(root, 'pages'));
  walk(path.join(root, 'utils'));

  it('toLocaleDateString / toLocaleTimeString always name a timeZone', () => {
    const bad = [];
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf8');
      for (const m of src.matchAll(/toLocale(Date|Time)String\(/g)) {
        const call = src.slice(m.index, m.index + 400);
        if (!/timeZone/.test(call)) bad.push(`${path.relative(root, f)}: ${call.slice(0, 60)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('a Date is never printed with a bare toLocaleString()', () => {
    const bad = [];
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf8');
      for (const m of src.matchAll(/new Date\([^)]*\)\s*\.toLocaleString\(/g)) bad.push(`${path.relative(root, f)}: ${m[0]}`);
    }
    expect(bad).toEqual([]);
  });

  it("no 'en-US' date formatting", () => {
    const bad = [];
    for (const f of files) {
      const src = fs.readFileSync(f, 'utf8');
      if (/toLocale(Date|Time)?String\('en-US'/.test(src) && /Date/.test(src)) {
        for (const m of src.matchAll(/(\w+\))?\.toLocaleDate(Time)?String\('en-US'/g)) bad.push(`${path.relative(root, f)}: ${m[0]}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
