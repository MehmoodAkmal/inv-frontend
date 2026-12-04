import { describe, it, expect, vi, afterEach } from 'vitest';
import { readReportState, writeReportState, toApiParams } from '../pages/reports/reportState';
import { changePct, changeTone, hasProfit, monthLabel } from '../pages/reports/reportUtils';
import { buildReportCsv, downloadReportCsv, reportFileName, CSV_BOM } from '../pages/reports/reportExport';
import { summaryRows, statementLines, rankingTabs, movementLines } from '../pages/reports/reportData';
import { canOpenReport, reportsFor } from '../pages/reports/reportCatalog';

const TODAY = new Date(2026, 11, 5); // 5 Dec 2026

describe('report state <-> URL', () => {
  it('defaults to this month, compare with previous, and the given branch', () => {
    const s = readReportState('', { today: TODAY, defaultBranch: 'b1' });
    expect(s.period.type).toBe('month');
    expect(s.period.start).toEqual(new Date(2026, 11, 1));
    expect(s.compare).toBe('previous');
    expect(s.branchId).toBe('b1');
    expect(s.complete).toBe(false);
  });

  it('round-trips month, quarter (July FY), day and custom periods', () => {
    const cases = [
      '?period=month&date=2026-11-01&compare=lastYear&branch=b2',
      '?period=quarter&date=2026-10-01&compare=previous&branch=all',
      '?period=year&date=2026-07-01&compare=none&branch=all',
      '?period=day&date=2026-12-04&compare=previous&branch=b1',
      '?period=week&date=2026-11-30&compare=previous&branch=all',
      '?period=custom&compare=previous&branch=all&startDate=2026-11-03&endDate=2026-11-20',
    ];
    for (const search of cases) {
      const state = readReportState(search, { today: TODAY });
      const written = writeReportState(state, '');
      const again = readReportState(written, { today: TODAY });
      expect(again.period.start).toEqual(state.period.start);
      expect(again.period.end).toEqual(state.period.end);
      expect(again.compare).toBe(state.compare);
      expect(again.branchId).toBe(state.branchId);
      expect(new URLSearchParams(search).get('period')).toBe(written.get('period'));
    }
  });

  it('snaps a date to the start of its period and maps the picker "today" to the API "day"', () => {
    const q = readReportState('?period=quarter&date=2026-11-17', { today: TODAY });
    // Q2 of FY 2026-27 is Oct–Dec
    expect(q.period.start).toEqual(new Date(2026, 9, 1));
    expect(writeReportState(q, '').get('date')).toBe('2026-10-01');

    const d = readReportState('?period=day&date=2026-12-04', { today: TODAY });
    expect(d.period.type).toBe('today');
    expect(toApiParams(d)).toEqual({ period: 'day', date: '2026-12-04', compare: 'previous' });
  });

  it('builds API params: custom dates, branch only for the owner and not for "all"', () => {
    const s = readReportState('?period=custom&startDate=2026-11-03&endDate=2026-11-20&compare=none&branch=b2', { today: TODAY });
    expect(toApiParams(s)).toEqual({ period: 'custom', startDate: '2026-11-03', endDate: '2026-11-20', compare: 'none', branchId: 'b2' });
    expect(toApiParams(s, { includeBranch: false })).not.toHaveProperty('branchId');
    expect(toApiParams({ ...s, branchId: 'all' })).not.toHaveProperty('branchId');
  });

  it('ignores bad values and keeps unrelated params', () => {
    const s = readReportState('?period=decade&date=nope&compare=sideways&tab=x', { today: TODAY });
    expect(s.period.type).toBe('month');
    expect(s.compare).toBe('previous');
    const w = writeReportState(s, '?tab=x', { includeBranch: false });
    expect(w.get('tab')).toBe('x');
    expect(w.has('branch')).toBe(false);
  });

  it('keeps only the branch for reports that ignore the period (customer dues)', () => {
    const s = readReportState('?period=month&date=2026-11-01&compare=previous&branch=b1', { today: TODAY });
    const w = writeReportState(s, '?period=month&date=2026-11-01&compare=previous', { withPeriod: false });
    expect(w.toString()).toBe('branch=b1');
  });
});

describe('change colouring', () => {
  it('computes change against |previous| and nothing when there is no base', () => {
    expect(changePct(110, 100)).toBeCloseTo(10);
    expect(changePct(-50, -100)).toBeCloseTo(50); // a smaller loss is an improvement
    expect(changePct(100, 0)).toBeNull();
    expect(changePct(100, null)).toBeNull();
    expect(changePct(undefined, 100)).toBeNull();
  });

  it('a fall is good for cost lines and bad for sales', () => {
    expect(changeTone(-12, false)).toBe('good'); // expenses down
    expect(changeTone(12, false)).toBe('bad'); // expenses up
    expect(changeTone(-12, true)).toBe('bad'); // sales down
    expect(changeTone(12, true)).toBe('good');
    expect(changeTone(0, true)).toBe('flat');
    expect(changeTone(5, null)).toBe('neutral');
    expect(changeTone(null, true)).toBeNull();
  });

  it('marks every cost line in the summary and the P&L as good-when-down', () => {
    const d = { netSales: 1, grossProfit: 1, costOfGoods: 1, expenses: 1, salaries: 1, returns: { amount: 0 } };
    const costs = summaryRows(d, d).filter((r) => r.goodWhenUp === false).map((r) => r.key);
    expect(costs).toEqual(expect.arrayContaining(['costOfGoods', 'expenses', 'salaries', 'expensesSalaries', 'returns']));
    expect(summaryRows(d, d).find((r) => r.key === 'netProfit').goodWhenUp).toBeUndefined();

    const lines = statementLines({ expensesByCategory: [{ category: 'rent', amount: 5 }] }, { expensesByCategory: [{ category: 'transport', amount: 2 }] });
    const keys = lines.map((l) => l.key);
    expect(keys).toEqual(expect.arrayContaining(['cat:rent', 'cat:transport']));
    for (const l of lines.filter((x) => x.minus)) expect(l.goodWhenUp).toBe(false);
    expect(lines.find((l) => l.key === 'netProfit').goodWhenUp).toBeUndefined();
  });

  it('treats transfers as neither good nor bad in stock movements', () => {
    const lines = movementLines({ adjusted: { byReason: [{ reason: 'damaged', added: 0, removed: 3 }] } }, null);
    expect(lines.find((l) => l.key === 'transferredIn').goodWhenUp).toBeNull();
    expect(lines.find((l) => l.key === 'sold').goodWhenUp).toBe(true);
    expect(lines.find((l) => l.key === 'reason:damaged').get({ adjusted: { byReason: [{ reason: 'damaged', added: 1, removed: 3 }] } })).toBe(-2);
  });
});

describe('profit figures for staff without reports.profitLoss', () => {
  const cashierData = { netSales: 1000, saleCount: 2, cashCollected: 800, moneyOwedNow: 50, returns: { amount: 0 } };
  it('leaves out every cost / profit row', () => {
    expect(hasProfit(cashierData)).toBe(false);
    const keys = summaryRows(cashierData, cashierData).map((r) => r.key);
    for (const k of ['costOfGoods', 'grossProfit', 'expenses', 'salaries', 'netProfit', 'netMarginPct']) expect(keys).not.toContain(k);
    expect(keys).toEqual(expect.arrayContaining(['netSales', 'cashCollected', 'moneyOwedNow']));
  });
  it('offers only the units rankings', () => {
    expect(rankingTabs(false)).toEqual(['topByUnits', 'bottomByUnits']);
    expect(rankingTabs(true)).toEqual(['topByProfit', 'bottomByProfit', 'topByUnits', 'bottomByUnits']);
  });
});

describe('CSV export', () => {
  const meta = {
    businessName: 'Ali Traders',
    title: 'Profit and loss',
    periodLabel: 'November 2026',
    branchLabel: 'All branches',
    compareLabel: 'October 2026',
    generatedAt: '5 Dec 2026',
    currency: 'PKR (Rs.)',
  };
  const spec = {
    sections: [
      {
        title: 'Profit and loss',
        columns: [{ label: 'Item' }, { label: 'This period', money: true }, { label: 'Change %', pct: true }],
        rows: [
          ['Net sales', 295850.456, 12.3456],
          ['Say "hi", ok', { value: 15.26, kind: 'pct' }, null],
        ],
      },
    ],
  };

  it('writes the header lines, then each table with quoted cells and plain rounded numbers', () => {
    const lines = buildReportCsv(spec, meta).split('\r\n');
    expect(lines.slice(0, 7)).toEqual([
      '"Ali Traders"',
      '"Profit and loss"',
      '"Period","November 2026"',
      '"Branch","All branches"',
      '"Compared with","October 2026"',
      '"Amounts in","PKR (Rs.)"',
      '"Generated","5 Dec 2026"',
    ]);
    expect(lines).toContain('"Item","This period","Change %"');
    expect(lines).toContain('"Net sales","295850.46","12.35"');
    expect(lines).toContain('"Say ""hi"", ok","15.26",""');
  });

  it('leaves out the compare line when not comparing', () => {
    expect(buildReportCsv(spec, { ...meta, compareLabel: null })).not.toContain('Compared with');
  });

  describe('download', () => {
    afterEach(() => vi.restoreAllMocks());
    it('starts the file with a UTF-8 BOM so Excel reads Urdu and symbols', async () => {
      let blob;
      URL.createObjectURL = vi.fn((b) => {
        blob = b;
        return 'blob:x';
      });
      URL.revokeObjectURL = vi.fn();
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      downloadReportCsv('pl.csv', spec, { ...meta, title: 'نفع و نقصان' });
      expect(click).toHaveBeenCalled();
      const text = await new Promise((resolve) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.readAsText(blob, 'utf-8');
      });
      const bytes = await new Promise((resolve) => {
        const r = new FileReader();
        r.onload = () => resolve(new Uint8Array(r.result));
        r.readAsArrayBuffer(blob);
      });
      expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
      expect(text.replace(CSV_BOM, '')).toContain('"نفع و نقصان"');
    });
  });

  it('names files after the report, period and branch', () => {
    expect(reportFileName('profit-loss', '2026-11', 'Lahore Branch')).toBe('profit-loss_2026-11_lahore-branch');
    expect(reportFileName('customer-dues', '2026-12-05', '')).toBe('customer-dues_2026-12-05');
  });
});

describe('report catalog', () => {
  it('gives the owner every report and staff only what their permissions allow', () => {
    expect(reportsFor({ role: 'admin' }, null)).toHaveLength(6);
    const cashier = reportsFor({ role: 'cashier' }, { reports: { dashboard: true }, payments: { viewLedger: true } }).map((r) => r.id);
    expect(cashier).toEqual(['business-summary', 'products', 'customer-dues']);
    expect(canOpenReport({ ownerOnly: true }, { role: 'manager' }, {})).toBe(false);
    expect(reportsFor({ role: 'superAdmin' }, null)).toEqual([]);
  });

  it('formats a month label', () => {
    expect(monthLabel({ year: 2026, month: 11 })).toBe('November 2026');
  });
});
