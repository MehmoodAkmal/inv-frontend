import { describe, it, expect, vi } from 'vitest';
import {
  NOTES,
  addDaysISO,
  cashDifference,
  denominationRows,
  denominationsBody,
  differenceOf,
  expectedWithOpening,
  handedOver,
  needsReason,
  findClose,
  historyDays,
  monthTotals,
  monthsCovering,
  includesMoneyOut,
  noteTotal,
  shiftMonth,
  unclosedList,
} from '../pages/dayclose/dayCloseUtils';
import {
  balanceAfterPayment,
  balanceKind,
  filterSuppliers,
  sortSuppliers,
  totalOwed,
  validatePayment,
  validateSupplier,
} from '../pages/suppliers/supplierUtils';
import {
  addedToBalance,
  buildStockInRequests,
  hasErrors,
  lineSellsBelowCost,
  billNumberKey,
  lineValue,
  spreadPaid,
  stockInTotal,
  validateStockIn,
} from '../pages/stock/stockin/stockInUtils';
import { canSeeItem, filterNav, NAV_SECTIONS, sectionForPath } from '../navigation/navConfig';
import { canOpenReport, REPORTS } from '../pages/reports/reportCatalog';
import { fetchRecentDayCloses } from '../pages/home/useOwnerHomeData';
import { makeCloseValidate } from '../pages/dayclose/closeFormRules';

describe('day close: difference maths', () => {
  it('says short, extra or exactly right, to the paisa', () => {
    expect(cashDifference(1000, 800)).toEqual({ kind: 'short', amount: 200, difference: -200 });
    expect(cashDifference(1000, 1050)).toEqual({ kind: 'extra', amount: 50, difference: 50 });
    expect(cashDifference(1000, 1000)).toEqual({ kind: 'exact', amount: 0, difference: 0 });
    // floating point: 0.1 + 0.2 counted against 0.3 expected is exact
    expect(cashDifference(0.3, 0.1 + 0.2).kind).toBe('exact');
    expect(cashDifference(100.1, 100).amount).toBe(0.1);
  });

  it('shows nothing until something is counted', () => {
    expect(cashDifference(500, null)).toBeNull();
    expect(cashDifference(500, '')).toBeNull();
    // 0 counted is a real count (empty drawer)
    expect(cashDifference(500, 0)).toEqual({ kind: 'short', amount: 500, difference: -500 });
  });

  it('reads a saved close from its signed difference', () => {
    expect(differenceOf({ expectedCash: 5000, difference: -200 })).toMatchObject({ kind: 'short', amount: 200 });
    expect(differenceOf({ expectedCash: 5000, difference: 75.5 })).toMatchObject({ kind: 'extra', amount: 75.5 });
    expect(differenceOf({ difference: 0 }).kind).toBe('exact');
    expect(differenceOf(null)).toBeNull();
  });
});

describe('day close: opening cash, drawer and reason', () => {
  it('adds the opening cash to the day net, to the paisa', () => {
    expect(expectedWithOpening(2000, 12500)).toBe(14500);
    expect(expectedWithOpening('0', -300)).toBe(-300);
    expect(expectedWithOpening(0.1, 0.2)).toBe(0.3);
    expect(expectedWithOpening(null, 12500)).toBeNull();
    expect(expectedWithOpening('', 12500)).toBeNull();
  });

  it('works out the handover as counted minus what is left', () => {
    expect(handedOver(14500, 1000)).toBe(13500);
    expect(handedOver(100.3, 0.1)).toBe(100.2);
    expect(handedOver(null, 0)).toBeNull();
    expect(handedOver(500, '')).toBeNull();
  });

  it('needs a reason only above the limit (500 exactly is fine, 501 is not)', () => {
    expect(needsReason(cashDifference(1000, 500))).toBe(false);
    expect(needsReason(cashDifference(1000, 499))).toBe(true);
    expect(needsReason(cashDifference(1000, 1500))).toBe(false);
    expect(needsReason(cashDifference(1000, 1501))).toBe(true);
    expect(needsReason(-500.01)).toBe(true);
    expect(needsReason(200, 100)).toBe(true);
    expect(needsReason(null)).toBe(false);
  });

  it('builds the note count body and reads a saved one back', () => {
    expect(denominationsBody({ 5000: '2', 1000: '', 10: '3.7' }, '15')).toEqual({
      counts: { 5000: 2, 1000: 0, 500: 0, 100: 0, 50: 0, 20: 0, 10: 3 },
      coins: 15,
    });
    expect(denominationRows({ counts: { 5000: 2, 1000: 0, 100: 4 }, coins: 5 })).toEqual([
      { note: 5000, count: 2, total: 10000 },
      { note: 100, count: 4, total: 400 },
    ]);
    expect(denominationRows(null)).toEqual([]);
  });

  it('form rules: opening required and confirmed, left not above counted, reason above the limit', () => {
    const base = { openingCash: '0', openingSame: false, openingEdited: true, counted: '1000', leftInDrawer: '0', note: '' };
    const first = makeCloseValidate({ net: 1000, suggested: null, limit: 500 });
    expect(first(base)).toEqual({});
    expect(first({ ...base, openingCash: '' }).openingCash).toBe('dayClose.opening.required');
    expect(first({ ...base, leftInDrawer: '' }).leftInDrawer).toBe('dayClose.left.required');
    expect(first({ ...base, leftInDrawer: '1000.01' }).leftInDrawer).toBe('dayClose.left.tooMuch');
    expect(first({ ...base, leftInDrawer: '1000' }).leftInDrawer).toBeUndefined();
    expect(first({ ...base, counted: '500' }).note).toBeUndefined();
    expect(first({ ...base, counted: '499' }).note).toBe('dayClose.note.required');
    expect(first({ ...base, counted: '499', note: 'Paid the plumber' }).note).toBeUndefined();

    const withSuggestion = makeCloseValidate({ net: 1000, suggested: 2000, limit: 500 });
    const prefilled = { ...base, openingCash: '2000', openingEdited: false, counted: '3000' };
    expect(withSuggestion(prefilled).openingCash).toBe('dayClose.opening.confirmNeeded');
    expect(withSuggestion({ ...prefilled, openingSame: true }).openingCash).toBeUndefined();
    expect(withSuggestion({ ...prefilled, openingEdited: true, openingCash: '1800' }).openingCash).toBeUndefined();
  });
});

describe('day close: money paid out', () => {
  it('shows the money-out lines only for figures that include them', () => {
    expect(includesMoneyOut({ expensesIncluded: true, breakdown: {} })).toBe(true);
    expect(includesMoneyOut({ breakdown: { expensesPaid: 0 } })).toBe(true);
    // Old responses and old saved closes
    expect(includesMoneyOut({ expensesIncluded: false, breakdown: { cashSales: 10 } })).toBe(false);
    expect(includesMoneyOut({ breakdown: { cashSales: 10 } })).toBe(false);
    expect(includesMoneyOut(undefined)).toBe(false);
  });
});

describe('day close: note counter', () => {
  it('counts the notes from 5000 down to 10', () => {
    expect(NOTES).toEqual([5000, 1000, 500, 100, 50, 20, 10]);
  });

  it('adds notes and coins, ignoring empty or bad entries', () => {
    expect(noteTotal({ 5000: '2', 1000: '3', 500: '1', 100: '4', 50: '1', 20: '2', 10: '3' }, '7.5')).toBe(14027.5);
    expect(noteTotal({ 5000: '', 1000: 'x', 500: '-2' }, '')).toBe(0);
    expect(noteTotal({}, '35')).toBe(35);
    expect(noteTotal({ 100: '2.7' }, '')).toBe(200); // whole notes only
  });
});

describe('day close: days not closed', () => {
  const nov = {
    unclosedDays: [
      { date: '2026-11-25', branchId: 'b1', branchName: 'Lahore', saleCount: 2 },
      { date: '2026-11-29', branchId: 'b2', branchName: 'Multan', saleCount: 1 },
    ],
  };
  const dec = {
    unclosedDays: [
      { date: '2026-12-03', branchId: 'b2', branchName: 'Multan', saleCount: 4 },
      { date: '2026-12-03', branchId: 'b1', branchName: 'Lahore', saleCount: 1 },
    ],
  };

  it('merges months newest first, by branch name on the same day', () => {
    expect(unclosedList([dec, nov]).map((d) => `${d.date}|${d.branchName}`)).toEqual([
      '2026-12-03|Lahore',
      '2026-12-03|Multan',
      '2026-11-29|Multan',
      '2026-11-25|Lahore',
    ]);
  });

  it('filters by branch and by a start date, and drops repeats', () => {
    expect(unclosedList([dec, nov, dec], { branchId: 'b2' }).map((d) => d.date)).toEqual(['2026-12-03', '2026-11-29']);
    expect(unclosedList([dec, nov], { since: '2026-11-28' })).toHaveLength(3);
    expect(unclosedList([undefined, null])).toEqual([]);
  });

  it('finds the months that cover the last 7 days', () => {
    expect(monthsCovering('2026-12-05', 7)).toEqual(['2026-12', '2026-11']);
    expect(monthsCovering('2026-12-20', 7)).toEqual(['2026-12']);
    expect(addDaysISO('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });

  it('Owner Home asks for each month and keeps only the last 7 days', async () => {
    const load = vi.fn(({ month }) =>
      Promise.resolve({ data: { data: month === '2026-12' ? dec : { unclosedDays: [...nov.unclosedDays, { date: '2026-11-10', branchId: 'b1', saleCount: 1 }] } } })
    );
    const { unclosed: rows, todayStatus, today } = await fetchRecentDayCloses({ today: '2026-12-05', branchParams: { branchId: 'b1' }, load });
    // An older server: no todayStatus and no today
    expect(todayStatus).toEqual([]);
    expect(today).toBeNull();
    expect(load).toHaveBeenCalledWith({ branchId: 'b1', month: '2026-12' });
    expect(load).toHaveBeenCalledWith({ branchId: 'b1', month: '2026-11' });
    expect(rows.map((d) => d.date)).toEqual(['2026-12-03', '2026-12-03', '2026-11-29']);
  });

  it('builds the month history and its totals', () => {
    const res = {
      closes: [
        { id: 'c1', date: '2026-12-01', branchId: 'b1', expectedCash: 1000, countedCash: 800, difference: -200 },
        { id: 'c2', date: '2026-12-02', branchId: 'b1', expectedCash: 1000, countedCash: 1050, difference: 50 },
        { id: 'c3', date: '2026-12-02', branchId: 'b2', expectedCash: 300, countedCash: 299.5, difference: -0.5 },
      ],
      unclosedDays: [{ date: '2026-12-03', branchId: 'b1', saleCount: 3 }],
    };
    expect(monthTotals(res)).toEqual({ closedCount: 3, short: 200.5, extra: 50, unclosedCount: 1 });
    const days = historyDays(res);
    expect(days.map((d) => [d.date, d.closes.length, d.unclosed.length])).toEqual([
      ['2026-12-03', 0, 1],
      ['2026-12-02', 2, 0],
      ['2026-12-01', 1, 0],
    ]);
    expect(findClose(res, 'b2', '2026-12-02').id).toBe('c3');
    expect(findClose(res, 'b2', '2026-12-01')).toBeNull();
    expect(monthTotals(undefined)).toEqual({ closedCount: 0, short: 0, extra: 0, unclosedCount: 0 });
  });
});

describe('suppliers: payment validation', () => {
  it('allows paying up to what is owed', () => {
    expect(validatePayment({ amount: '5000', owed: 5000 })).toBeNull();
    expect(validatePayment({ amount: '1200.50', owed: 5000 })).toBeNull();
  });

  it('refuses more than owed unless "Pay in advance" is ticked', () => {
    expect(validatePayment({ amount: '5000.01', owed: 5000 })).toEqual({
      key: 'suppliers.pay.errors.moreThanOwed',
      values: { owed: 5000 },
    });
    expect(validatePayment({ amount: '5000.01', owed: 5000, advance: true })).toBeNull();
    expect(validatePayment({ amount: '100', owed: 0 }).key).toBe('suppliers.pay.errors.nothingOwed');
    expect(validatePayment({ amount: '100', owed: -300 }).key).toBe('suppliers.pay.errors.nothingOwed');
    expect(validatePayment({ amount: '100', owed: -300, advance: true })).toBeNull();
  });

  it('needs an amount above 0 and, for the owner, a branch', () => {
    for (const amount of ['', '0', 'abc', '-5']) {
      expect(validatePayment({ amount, owed: 1000 }).key).toBe('suppliers.pay.errors.amount');
    }
    expect(validatePayment({ amount: '10', owed: 1000, branchId: '' }).key).toBe('suppliers.pay.errors.branch');
    expect(validatePayment({ amount: '10', owed: 1000, branchId: 'b1' })).toBeNull();
    // staff: no branch to choose (undefined skips the check)
    expect(validatePayment({ amount: '10', owed: 1000, branchId: undefined })).toBeNull();
  });

  it('works out the balance after paying', () => {
    expect(balanceAfterPayment(5000, 1200)).toBe(3800);
    expect(balanceAfterPayment(1000, 1500)).toBe(-500);
    expect(balanceKind(0.001)).toBe('clear');
    expect(balanceKind(-1)).toBe('advance');
  });

  it('sorts by what is owed, searches and totals', () => {
    const list = [
      { _id: '1', name: 'Zafar', currentBalance: 100, isActive: true },
      { _id: '2', name: 'Amin', currentBalance: 0, isActive: true },
      { _id: '3', name: 'Bashir', currentBalance: 9000, isActive: true, phone: '0300' },
      { _id: '4', name: 'Chand', currentBalance: -500, isActive: true },
      { _id: '5', name: 'Old', currentBalance: 50, isActive: false },
    ];
    expect(sortSuppliers(list).map((s) => s.name)).toEqual(['Bashir', 'Zafar', 'Old', 'Amin', 'Chand']);
    expect(filterSuppliers(list).map((s) => s._id)).not.toContain('5');
    expect(filterSuppliers(list, { showInactive: true })).toHaveLength(5);
    expect(filterSuppliers(list, { search: '0300' }).map((s) => s.name)).toEqual(['Bashir']);
    expect(totalOwed(list)).toBe(9150);
    expect(validateSupplier({ name: '  ' }).name).toBe('suppliers.form.errors.name');
    expect(validateSupplier({ name: 'A', openingBalance: '-1' }).openingBalance).toBeTruthy();
  });
});

describe('stock in: selling below cost warning', () => {
  it('uses the typed selling price, else the product price, against the cost entered', () => {
    const item = { sellingPrice: 100 };
    expect(lineSellsBelowCost({ costPrice: '120', sellingPrice: '' }, item)).toBe(true);
    expect(lineSellsBelowCost({ costPrice: '100', sellingPrice: '' }, item)).toBe(false);
    expect(lineSellsBelowCost({ costPrice: '120', sellingPrice: '130' }, item)).toBe(false);
    expect(lineSellsBelowCost({ costPrice: '90', sellingPrice: '80' }, item)).toBe(true);
    expect(lineSellsBelowCost({ costPrice: '', sellingPrice: '' }, item)).toBe(false);
    // validateStockIn is unchanged: a below-cost line is still valid
    expect(hasErrors(validateStockIn({ branchId: 'b1', lines: [{ key: 'a', quantity: '1', costPrice: '120', sellingPrice: '' }] }))).toBe(false);
  });
});

describe('stock in: bill numbers', () => {
  it('compares letters and digits only, in any script', () => {
    expect(['INV 4521', 'INV-4521', 'inv4521'].map(billNumberKey)).toEqual(['INV4521', 'INV4521', 'INV4521']);
    expect(billNumberKey('بل/۴۵')).toBe('بل۴۵');
    expect(billNumberKey('---')).toBe('');
  });
});

describe('stock in: paid now spread over the lines', () => {
  const lines = [
    { key: 'a', itemId: 'i1', quantity: '2', costPrice: '850', sellingPrice: '', lotCode: '' },
    { key: 'b', itemId: 'i2', quantity: '5', costPrice: '1100', sellingPrice: '1400', lotCode: ' lot-7 ' },
    { key: 'c', itemId: 'i3', quantity: '1', costPrice: '99.99', sellingPrice: '', lotCode: '' },
  ];

  it('fills the first lines up to their value until the payment is used up', () => {
    expect(lines.map(lineValue)).toEqual([1700, 5500, 99.99]);
    // rounded as the server does, or "paid in full" is refused
    expect(lineValue({ quantity: '2.5', costPrice: '19.99' })).toBe(49.98);
    expect(stockInTotal(lines)).toBe(7299.99);
    expect(spreadPaid(lines, 3000)).toEqual([1700, 1300, 0]);
    expect(spreadPaid(lines, 0)).toEqual([0, 0, 0]);
    expect(spreadPaid(lines, 7299.99)).toEqual([1700, 5500, 99.99]);
    expect(spreadPaid(lines, 1700.01)).toEqual([1700, 0.01, 0]);
  });

  it('never gives a line more than its value, and the parts add up to the payment', () => {
    for (const paid of [1, 1699.99, 1700, 4321.07, 7299.99]) {
      const parts = spreadPaid(lines, paid);
      parts.forEach((p, i) => expect(p).toBeLessThanOrEqual(lineValue(lines[i])));
      expect(Math.round(parts.reduce((s, p) => s + p, 0) * 100)).toBe(Math.round(paid * 100));
    }
  });

  it('builds one POST /stock/add body per line, with the supplier only when chosen', () => {
    const withSupplier = buildStockInRequests({ branchId: 'b1', supplierId: 's1', lines, paid: 3000, canSetPrice: true });
    expect(withSupplier).toEqual([
      { itemId: 'i1', branchId: 'b1', quantity: 2, costPrice: 850, supplierId: 's1', paidAmount: 1700 },
      { itemId: 'i2', branchId: 'b1', quantity: 5, costPrice: 1100, sellingPrice: 1400, batchNumber: 'lot-7', supplierId: 's1', paidAmount: 1300 },
      { itemId: 'i3', branchId: 'b1', quantity: 1, costPrice: 99.99, supplierId: 's1', paidAmount: 0 },
    ]);
    const noSupplier = buildStockInRequests({ branchId: 'b1', supplierId: null, lines, paid: 3000 });
    noSupplier.forEach((r) => {
      expect(r).not.toHaveProperty('supplierId');
      expect(r).not.toHaveProperty('paidAmount');
    });
    expect(addedToBalance(lines, 3000)).toBe(4299.99);
  });

  it('puts the bill no. / note on every POST /stock/add body, and leaves it out when empty', () => {
    const withNote = buildStockInRequests({ branchId: 'b1', supplierId: 's1', lines, paid: 0, note: '  Bill 1234 ' });
    expect(withNote).toHaveLength(lines.length);
    withNote.forEach((r) => expect(r.note).toBe('Bill 1234'));
    const noNote = buildStockInRequests({ branchId: 'b1', supplierId: null, lines, note: '   ' });
    noNote.forEach((r) => expect(r).not.toHaveProperty('note'));
    const long = buildStockInRequests({ branchId: 'b1', lines, note: 'x'.repeat(600) });
    expect(long[0].note).toHaveLength(500);
  });

  it('checks the form', () => {
    const ok = validateStockIn({ branchId: 'b1', lines, paid: '3000', withSupplier: true });
    expect(hasErrors(ok)).toBe(false);
    const bad = validateStockIn({
      branchId: '',
      lines: [{ key: 'x', quantity: '0', costPrice: '', sellingPrice: '-1' }],
      paid: '',
    });
    expect(bad.branch).toBeTruthy();
    expect(bad.lines.x).toEqual({
      quantity: 'stockIn.errors.quantity',
      costPrice: 'stockIn.errors.costPrice',
      sellingPrice: 'stockIn.errors.sellingPrice',
    });
    expect(validateStockIn({ branchId: 'b1', lines: [] }).items).toBe('stockIn.errors.noItems');
    expect(validateStockIn({ branchId: 'b1', lines, paid: '7300', withSupplier: true }).paid).toBe('stockIn.errors.paidMoreThanTotal');
    // without a supplier "paid now" is not used
    expect(validateStockIn({ branchId: 'b1', lines, paid: '99999', withSupplier: false }).paid).toBeUndefined();
  });
});

describe('navigation and reports for day close and suppliers', () => {
  const stockPaths = (nav) => nav.find((s) => s.id === 'stock')?.items.map((i) => i.to) ?? [];
  const allPaths = (nav) => nav.flatMap((s) => s.items.map((i) => i.to));

  it('shows Close the day under Sell and its history under Money (owner)', () => {
    const nav = filterNav({ role: 'admin' }, null);
    expect(nav.find((s) => s.id === 'sell').items.map((i) => i.to)).toContain('/day-close');
    expect(nav.find((s) => s.id === 'money').items.map((i) => i.to)).toContain('/day-close/history');
    expect(sectionForPath(nav, '/day-close/history').id).toBe('money');
    expect(sectionForPath(nav, '/suppliers/abc').id).toBe('stock');
    expect(NAV_SECTIONS.find((s) => s.id === 'sell').items.find((i) => i.to === '/day-close').end).toBe(true);
  });

  it('gives a cashier Close the day but not its history, suppliers or stock in', () => {
    const nav = filterNav({ role: 'cashier' }, { dayClose: { view: true, close: true }, suppliers: { view: true } });
    const p = allPaths(nav);
    expect(p).toContain('/day-close');
    expect(p).not.toContain('/day-close/history');
    expect(p).not.toContain('/stock/in');
    // suppliers.view is enough for the list and the dues report
    expect(p).toEqual(expect.arrayContaining(['/suppliers', '/reports/supplier-dues', '/reports']));
  });

  it('puts Stock in (new screen) and Suppliers in Stock by permission', () => {
    expect(stockPaths(filterNav({ role: 'admin' }, null))).toEqual(
      expect.arrayContaining(['/stock/in', '/suppliers'])
    );
    expect(allPaths(filterNav({ role: 'admin' }, null))).not.toContain('/purchase-entry');
    const manager = filterNav({ role: 'manager' }, { stock: { addPurchase: true }, suppliers: { view: false } });
    expect(stockPaths(manager)).toEqual(['/stock/in', '/stock/bills']);
    const managerSup = filterNav({ role: 'manager' }, { suppliers: { view: true }, dayClose: { view: true } });
    expect(allPaths(managerSup)).toEqual(expect.arrayContaining(['/suppliers', '/day-close', '/day-close/history']));
  });

  it('lists Supplier dues for the owner or suppliers.view', () => {
    const report = REPORTS.find((r) => r.id === 'supplier-dues');
    expect(report.path).toBe('/reports/supplier-dues');
    expect(canOpenReport(report, { role: 'admin' }, null)).toBe(true);
    expect(canOpenReport(report, { role: 'manager' }, { suppliers: { view: true } })).toBe(true);
    expect(canOpenReport(report, { role: 'cashier' }, { suppliers: { view: false } })).toBe(false);
    const allReports = NAV_SECTIONS.find((s) => s.id === 'reports').items.find((i) => i.to === '/reports');
    expect(canSeeItem(allReports, { role: 'manager' }, { suppliers: { view: true } })).toBe(true);
  });
});
