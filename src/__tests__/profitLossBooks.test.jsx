import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import i18n from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import LedgerProfitLossPage from '../pages/accounts/LedgerProfitLossPage';
import {
  changeOf, drillHref, profitLossPrintRows, profitLossSpec, readPlState, showAmount, signedValue, statementRows, unionAccounts, plApiParams,
} from '../pages/accounts/profitLossRules';
import { buildReportCsv } from '../pages/reports/reportExport';
import { ledgerPrintHtml } from '../utils/printLedger';
import { NAV_SECTIONS, filterNav } from '../navigation/navConfig';
import { getLedgerAccounts, getLedgerProfitLoss } from '../services/ledgerService';
import page from '../pages/accounts/LedgerProfitLossPage.jsx?raw';
import rulesSrc from '../pages/accounts/profitLossRules.js?raw';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { role: 'admin' }, permissions: {} }) }));
const exportMock = vi.hoisted(() => ({ downloadReportCsv: vi.fn() }));
vi.mock('../pages/reports/reportExport', async (importOriginal) => ({ ...(await importOriginal()), downloadReportCsv: exportMock.downloadReportCsv }));
const printMock = vi.hoisted(() => ({ printLedger: vi.fn() }));
vi.mock('../utils/printLedger', async (importOriginal) => ({ ...(await importOriginal()), printLedger: printMock.printLedger }));
vi.mock('../services/ledgerService', () => ({
  getLedgerStatus: vi.fn(),
  getTrialBalance: vi.fn(),
  getBalanceSheet: vi.fn(),
  getLedgerProfitLoss: vi.fn(),
  getLedgerAccounts: vi.fn(),
  getAccountLines: vi.fn(),
  getLedgerEntry: vi.fn(),
}));

const B1 = 'b'.repeat(24);
const B2 = 'c'.repeat(24);
const BRANCHES = [{ _id: B1, name: 'Main', isActive: true }, { _id: B2, name: 'Cantt', isActive: true }];
const ONE_BRANCH = [{ _id: B1, name: 'Main', isActive: true }];
const ok = (data) => Promise.resolve({ data: { success: true, data } });
const acct = (id, systemKey, name, type = 'expense') => ({ id, code: '', systemKey, name, nameUr: null, type, group: 'x', branchId: null });
const RENT = acct('e1', 'expense_rent', 'Rent');
const UTIL = acct('e2', 'expense_utilities', 'Utilities');
const SAL = acct('e3', 'expense_salary', 'Salaries');
const MAINT = acct('e4', 'expense_maintenance', 'Maintenance');
const STOCK = acct('s1', 'stock_differences', 'Stock differences');
const CASHSO = acct('s2', 'cash_short_over', 'Cash short/over');
const BONUS = acct('i1', 'other_income', 'Commission', 'income');
const entry = (account, amount) => ({ account, amount });

/** Figures that obey the identity. */
function figures({ sales, discounts, salesReturns, cogs, expenses = [], adjustments = [], otherIncome = [] }) {
  const sum = (l) => Math.round(l.reduce((a, e) => a + e.amount, 0) * 100) / 100;
  const netSales = sales - discounts - salesReturns;
  const grossProfit = netSales - cogs;
  const expensesTotal = sum(expenses);
  const adjustmentsTotal = sum(adjustments);
  const netProfit = Math.round((netSales + sum(otherIncome) - cogs - expensesTotal - adjustmentsTotal) * 100) / 100;
  const pct = (v) => (netSales ? Math.round((v / netSales) * 10000) / 100 : 0);
  return { sales, discounts, salesReturns, netSales, cogs, grossProfit, grossMarginPct: pct(grossProfit), otherIncome, expenses, expensesTotal, adjustments, adjustmentsTotal, netProfit, netMarginPct: pct(netProfit) };
}

const CUR = figures({
  sales: 700000, discounts: 19500, salesReturns: 15000, cogs: 470000,
  expenses: [entry(RENT, 40000), entry(UTIL, 12000), entry(SAL, 60000), entry(MAINT, 0)],
  adjustments: [entry(STOCK, 3200), entry(CASHSO, -450)], // cash over is a gain
});
const PREV = figures({
  sales: 600000, discounts: 10000, salesReturns: 5000, cogs: 400000,
  expenses: [entry(RENT, 40000), entry(UTIL, 0), entry(SAL, 60000), entry(MAINT, 7000)],
  adjustments: [entry(STOCK, 0), entry(CASHSO, 0)],
});
const period = (over = {}) => ({ type: 'month', key: '2027-01', label: 'January 2027', start: '2026-12-31T19:00:00.000Z', end: '2027-01-31T18:59:59.999Z', startDate: '2027-01-01', endDate: '2027-01-31', timeZone: 'Asia/Karachi', ...over });
const REPORT = {
  started: true, beforeStart: false, startDate: '2026-12-01', period: period(), effectiveFrom: '2027-01-01', partial: false,
  branch: 'all', branchName: null, generatedAt: '2027-01-31T10:00:00.000Z',
  current: CUR, compareTo: period({ key: '2026-12', label: 'December 2026', startDate: '2026-12-01', endDate: '2026-12-31' }), compareNote: null, compare: PREV, comparePartial: false,
  byBranch: [
    { branchId: null, name: null, netSales: 0, grossProfit: 0, netProfit: -1000 },
    { branchId: B1, name: 'Main', netSales: 665500, grossProfit: 195500, netProfit: 74850 },
  ],
};
const LOSS = {
  ...REPORT, compare: null, compareTo: null, byBranch: null,
  current: figures({ sales: 100000, discounts: 0, salesReturns: 0, cogs: 90000, expenses: [entry(RENT, 40000)], adjustments: [] }),
};

const fmt = (v) => `Rs. ${v.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
const tEn = (key, opts) => i18n.getFixedT('en')(key, opts);
const tUr = (key, opts) => i18n.getFixedT('ur')(key, opts);

function Where() {
  const l = useLocation();
  return <p data-testid="where">{l.pathname + l.search}</p>;
}
function renderAt(path, branches = BRANCHES) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider value={{ branches, branchesStatus: 'ready', selectedBranchId: 'all', setSelectedBranchId: vi.fn(), ownBranch: null, reloadBranches: vi.fn() }}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/accounts/profit-loss" element={<LedgerProfitLossPage />} />
            <Route path="/accounts/start" element={<p>Start page</p>} />
            <Route path="/reports" element={<p>Reports page</p>} />
          </Routes>
          <Where />
        </MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  getLedgerProfitLoss.mockImplementation(() => ok(REPORT));
  getLedgerAccounts.mockImplementation(() => ok([acct('c1', 'sales', 'Sales', 'income'), acct('c2', 'cogs', 'Cost of goods sold')]));
  await act(() => setLanguage('en'));
});

const href = (el) => el.closest('a')?.getAttribute('href');
const cur = (key) => screen.getByTestId(`pl-cur-${key}`).textContent;

describe('statement rows and signs', () => {
  it('shows the layout with net sales, gross profit and net profit', async () => {
    renderAt('/accounts/profit-loss?period=month&date=2027-01-01');
    await screen.findByTestId('pl-statement');
    expect(cur('sales')).toBe('Rs. 700,000.00');
    expect(cur('discounts')).toBe('−Rs. 19,500.00');
    expect(cur('salesReturns')).toBe('−Rs. 15,000.00');
    expect(cur('netSales')).toBe('Rs. 665,500.00');
    expect(cur('cogs')).toBe('−Rs. 470,000.00');
    expect(cur('grossProfit')).toBe('Rs. 195,500.00');
    expect(cur('expensesTotal')).toBe('−Rs. 112,000.00');
    expect(cur('netProfit')).toBe('Rs. 80,750.00'); // 195,500 - 112,000 - 2,750 (3,200 loss, 450 gain)
    expect(screen.getByTestId('pl-margin-grossProfit').textContent).toBe('Margin 29.4%');
    expect(screen.getByTestId('pl-margin-netProfit')).toBeInTheDocument();
  });

  it('shows a negative adjustment as a gain with a plus sign and a success colour, not a failure', async () => {
    renderAt('/accounts/profit-loss');
    await screen.findByTestId('pl-statement');
    expect(cur('adj:s2')).toBe('+Rs. 450.00');
    expect(screen.getByTestId('pl-cur-adj:s2').closest('.money').className).toContain('text-success');
    expect(cur('adj:s1')).toBe('−Rs. 3,200.00');
    expect(screen.getByTestId('pl-cur-adj:s1').closest('.money').className).toContain('text-danger');
    expect(screen.getByText('Stock and cash differences')).toBeInTheDocument();
  });

  it('colours a net loss danger and a profit success', async () => {
    getLedgerProfitLoss.mockImplementation(() => ok(LOSS));
    renderAt('/accounts/profit-loss');
    await screen.findByTestId('pl-statement');
    expect(cur('netProfit')).toBe('−Rs. 30,000.00');
    expect(screen.getByTestId('pl-cur-netProfit').closest('.money').className).toContain('text-danger');
    expect(cur('grossProfit')).toBe('Rs. 10,000.00');
    expect(screen.getByTestId('pl-cur-grossProfit').closest('.money').className).toContain('text-success');
  });

  it('lists the expenses one row per account, plus other income when present', async () => {
    getLedgerProfitLoss.mockImplementation(() => ok({ ...LOSS, current: figures({ sales: 1000, discounts: 0, salesReturns: 0, cogs: 0, otherIncome: [entry(BONUS, 500)] }) }));
    renderAt('/accounts/profit-loss');
    await screen.findByTestId('pl-statement');
    expect(screen.getByText('Other income')).toBeInTheDocument();
    expect(cur('inc:i1')).toBe('Rs. 500.00');
    expect(cur('netProfit')).toBe('Rs. 1,500.00');
  });

  it('the statement rows tie to the identity', () => {
    const rows = statementRows(REPORT, { t: tEn, lang: 'en' });
    const v = (k) => rows.find((r) => r.key === k).cur;
    expect(v('netSales')).toBe(v('sales') - v('discounts') - v('salesReturns'));
    const expenses = rows.filter((r) => r.key.startsWith('exp:')).reduce((a, r) => a + r.cur, 0);
    const adjustments = rows.filter((r) => r.key.startsWith('adj:')).reduce((a, r) => a + r.cur, 0);
    expect(expenses).toBe(v('expensesTotal'));
    expect(v('netProfit')).toBe(v('netSales') - v('cogs') - expenses - adjustments);
  });
});

describe('comparison', () => {
  it('shows This period, Previous (labelled) and Change columns', async () => {
    renderAt('/accounts/profit-loss');
    await screen.findByTestId('pl-statement');
    expect(screen.getByText('This period')).toBeInTheDocument();
    expect(screen.getByTestId('pl-compare-label').textContent).toBe('December 2026');
    expect(screen.getByTestId('pl-prev-sales').textContent).toBe('Rs. 600,000.00');
    const change = screen.getByTestId('pl-change-sales');
    expect(change.textContent).toContain('▲');
    expect(change.textContent).toContain('Rs. 100,000.00');
    expect(change.textContent).toContain('16.7%');
  });

  it('a cost that went down is a good change (success), up is bad', async () => {
    renderAt('/accounts/profit-loss');
    await screen.findByTestId('pl-statement');
    expect(screen.getByTestId('pl-change-cogs').innerHTML).toContain('text-danger'); // cost rose 400k -> 470k
    expect(screen.getByTestId('pl-change-sales').innerHTML).toContain('text-success');
  });

  it('adds a small "vs previous" line under each amount for small screens', async () => {
    renderAt('/accounts/profit-loss');
    await screen.findByTestId('pl-statement');
    const line = screen.getByTestId('pl-mobile-delta-sales');
    expect(line.textContent).toBe('vs previous ▲ 16.7%');
    expect(line.className).toContain('sm:hidden');
    expect(screen.getByTestId('pl-prev-sales').closest('td').className).toContain('hidden');
  });

  it('lines the expense accounts up by id (the union of both periods)', async () => {
    renderAt('/accounts/profit-loss');
    await screen.findByTestId('pl-statement');
    // Utilities: 0 before, 12,000 now. Maintenance: 7,000 before, 0 now.
    expect(screen.getByTestId('pl-prev-exp:e2').textContent).toBe('Rs. 0.00');
    expect(cur('exp:e2')).toBe('−Rs. 12,000.00');
    expect(cur('exp:e4')).toBe('Rs. 0.00');
    expect(screen.getByTestId('pl-prev-exp:e4').textContent).toBe('−Rs. 7,000.00');
    const u = unionAccounts([entry(RENT, 1)], [entry(MAINT, 2), entry(RENT, 3)]);
    expect(u.map((x) => [x.account.id, x.cur, x.prev])).toEqual([['e1', 1, 3], ['e4', 0, 2]]);
  });

  it('says so when the comparison is before the books started', async () => {
    getLedgerProfitLoss.mockImplementation(() => ok({ ...REPORT, compare: null, compareNote: 'beforeStart' }));
    renderAt('/accounts/profit-loss');
    expect(await screen.findByTestId('pl-compare-before')).toHaveTextContent('Not available: the books start on 1 Dec 2026.');
    expect(screen.queryByTestId('pl-prev-sales')).not.toBeInTheDocument();
  });

  it('notes a partly available comparison and a partial period', async () => {
    getLedgerProfitLoss.mockImplementation(() => ok({ ...REPORT, comparePartial: true, partial: true, effectiveFrom: '2027-01-10' }));
    renderAt('/accounts/profit-loss');
    expect(await screen.findByTestId('pl-compare-partial')).toBeInTheDocument();
    expect(screen.getByTestId('pl-partial')).toHaveTextContent('The books start on 10 Jan 2027. Earlier figures are in Reports.');
  });

  it('changeOf: percent uses |previous|, zero previous has no percent', () => {
    expect(changeOf(120, 100, true)).toMatchObject({ delta: 20, pct: 20, dir: 'up', tone: 'good' });
    expect(changeOf(120, 100, false)).toMatchObject({ tone: 'bad' });
    expect(changeOf(5, 0, true)).toMatchObject({ delta: 5, pct: null, dir: 'up' });
    expect(changeOf(1, 1, true)).toMatchObject({ dir: 'flat', tone: 'flat' });
    expect(changeOf(1, null)).toBeNull();
  });
});

describe('URL', () => {
  it('reads period and date from the URL as the initial state (the Balance sheet link)', async () => {
    renderAt('/accounts/profit-loss?period=year&date=2027-01-31');
    await screen.findByTestId('pl-statement');
    expect(getLedgerProfitLoss).toHaveBeenCalledWith({ period: 'year', date: '2026-07-01', compare: 'previous', branch: 'all' });
    expect(readPlState('period=custom&startDate=2027-01-02&endDate=2027-01-09&branch=head&compare=none')).toMatchObject({ compare: 'none', branch: 'head' });
    expect(plApiParams(readPlState('period=custom&startDate=2027-01-02&endDate=2027-01-09'))).toMatchObject({ period: 'custom', startDate: '2027-01-02', endDate: '2027-01-09' });
    expect(plApiParams(readPlState('period=day&date=2027-01-02')).period).toBe('day');
  });

  it('keeps the URL in sync with the filters', async () => {
    renderAt('/accounts/profit-loss?period=month&date=2027-01-15&compare=previous&branch=all');
    await screen.findByTestId('pl-statement');
    fireEvent.change(screen.getByLabelText('Compare with'), { target: { value: 'lastYear' } });
    await waitFor(() => expect(screen.getByTestId('where').textContent).toContain('compare=lastYear'));
    fireEvent.change(screen.getByLabelText('Branch'), { target: { value: 'head' } });
    await waitFor(() => expect(screen.getByTestId('where').textContent).toContain('branch=head'));
    await waitFor(() => expect(getLedgerProfitLoss).toHaveBeenLastCalledWith({ period: 'month', date: '2027-01-01', compare: 'lastYear', branch: 'head' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous period' }));
    await waitFor(() => expect(screen.getByTestId('where').textContent).toContain('date=2026-12-01'));
  });

  it('writes the full state into a bare address', async () => {
    renderAt('/accounts/profit-loss');
    await waitFor(() => expect(screen.getByTestId('where').textContent).toMatch(/period=month.*compare=previous.*branch=all|branch=all.*compare=previous/));
  });
});

describe('drill-down links', () => {
  it('link expense, adjustment and plain-figure rows to the General ledger with branch and dates', async () => {
    getLedgerProfitLoss.mockImplementation(() => ok({ ...REPORT, branch: B1, branchName: 'Main', byBranch: null }));
    renderAt(`/accounts/profit-loss?branch=${B1}`);
    await screen.findByTestId('pl-statement');
    expect(href(screen.getByText('Rent'))).toBe(`/accounts/ledger/e1?branch=${B1}&from=2027-01-01&to=2027-01-31`);
    expect(href(screen.getByText('Stock differences'))).toBe(`/accounts/ledger/s1?branch=${B1}&from=2027-01-01&to=2027-01-31`);
    await waitFor(() => expect(href(screen.getByText('Sales'))).toBeTruthy());
  });

  it('starts from effectiveFrom when the period is partial; branch comes from the answer', () => {
    expect(drillHref('x', { ...REPORT, branch: 'head', partial: true, effectiveFrom: '2027-01-10' })).toBe('/accounts/ledger/x?branch=head&from=2027-01-10&to=2027-01-31');
    expect(drillHref(null, REPORT)).toBeNull();
  });

  it('has no link on the total rows', async () => {
    renderAt('/accounts/profit-loss');
    await screen.findByTestId('pl-statement');
    for (const key of ['netSales', 'grossProfit', 'expensesTotal', 'adjustmentsTotal', 'netProfit']) {
      expect(within(screen.getByTestId(`pl-row-${key}`)).queryByRole('link')).not.toBeInTheDocument();
    }
  });
});

describe('By branch and the branch select', () => {
  it('shows the By branch table for All, with Head office translated', async () => {
    renderAt('/accounts/profit-loss');
    const table = await screen.findByTestId('pl-by-branch');
    const head = within(table).getByTestId('pl-branch-head');
    expect(head).toHaveTextContent('Head office');
    expect(head).toHaveTextContent('−Rs. 1,000.00');
    expect(within(table).getByTestId(`pl-branch-${B1}`)).toHaveTextContent('Rs. 74,850.00');
  });

  it('hides By branch when the answer has none', async () => {
    getLedgerProfitLoss.mockImplementation(() => ok({ ...REPORT, byBranch: null }));
    renderAt('/accounts/profit-loss');
    await screen.findByTestId('pl-statement');
    expect(screen.queryByTestId('pl-by-branch')).not.toBeInTheDocument();
  });

  it('shows the branch select for several branches, hides it for fewer than 2', async () => {
    renderAt('/accounts/profit-loss');
    await screen.findByTestId('pl-statement');
    expect(screen.getByLabelText('Branch')).toBeInTheDocument();
  });

  it('hides the branch select for a single-branch shop and always asks for all', async () => {
    renderAt(`/accounts/profit-loss?branch=${B1}`, ONE_BRANCH);
    await screen.findByTestId('pl-statement');
    expect(screen.queryByLabelText('Branch')).not.toBeInTheDocument();
    expect(getLedgerProfitLoss.mock.calls[0][0].branch).toBe('all');
  });
});

describe('states', () => {
  it('not started: ledger has not started yet, with a link to Start ledger', async () => {
    getLedgerProfitLoss.mockImplementation(() => ok({ started: false }));
    renderAt('/accounts/profit-loss');
    expect(await screen.findByText('Ledger has not started yet')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Start ledger' }));
    expect(await screen.findByText('Start page')).toBeInTheDocument();
  });

  it('openingPending: says the ledger is still starting', async () => {
    getLedgerProfitLoss.mockImplementation(() => ok({ started: false, openingPending: true }));
    renderAt('/accounts/profit-loss');
    expect(await screen.findByText('The ledger is still starting')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start ledger' })).toBeInTheDocument();
  });

  it('beforeStart: names the start date', async () => {
    getLedgerProfitLoss.mockImplementation(() => ok({ started: true, beforeStart: true, startDate: '2026-12-01', period: period() }));
    renderAt('/accounts/profit-loss');
    expect(await screen.findByText('Ledger starts on 1 Dec 2026')).toBeInTheDocument();
  });

  it('loading: shows a skeleton and no export', async () => {
    getLedgerProfitLoss.mockImplementation(() => new Promise(() => {}));
    renderAt('/accounts/profit-loss');
    expect(await screen.findByTestId('pl-loading')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excel (CSV)' })).toBeDisabled();
  });

  it('error: shows a message inline with Try again, which loads again', async () => {
    getLedgerProfitLoss.mockImplementationOnce(() => Promise.reject(Object.assign(new Error('x'), { isAxiosError: true, response: { status: 503, data: { message: 'Too slow' } } })));
    renderAt('/accounts/profit-loss');
    expect(await screen.findByText('Too slow')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByTestId('pl-statement')).toBeInTheDocument();
    expect(getLedgerProfitLoss).toHaveBeenCalledTimes(2);
  });

  it('notes, the Reports link and the footer', async () => {
    renderAt('/accounts/profit-loss');
    const notes = await screen.findByTestId('pl-notes');
    expect(notes).toHaveTextContent('Salaries are counted on the day you pay them.');
    expect(notes).toHaveTextContent('Lost, damaged, short or found stock, and cash short or over at day close, are shown here. Reports show lost and found stock too, but not cash short or over.');
    expect(href(within(notes).getByText('Open Reports'))).toBe('/reports');
    expect(screen.getByTestId('pl-footer')).toHaveTextContent('Items added late');
  });
});

describe('CSV and print', () => {
  it('the CSV spec is one section; deductions are negative and the totals tie to the identity', () => {
    const spec = profitLossSpec(REPORT, { t: tEn, lang: 'en' });
    expect(spec.sections).toHaveLength(1);
    const rows = spec.sections[0].rows;
    const val = (label) => rows.find((r) => r[1] === label)[2];
    expect(val('Sales')).toBe(700000);
    expect(val('Discounts')).toBe(-19500);
    expect(val('Net sales')).toBe(val('Sales') + val('Discounts') + val('Sales returns'));
    const exp = ['Rent', 'Utilities', 'Salaries', 'Maintenance'].reduce((a, k) => a + val(k), 0);
    expect(val('Expenses total')).toBe(exp);
    expect(val('Cash short/over')).toBe(450); // a gain is positive in the sum
    expect(Math.round((val('Net sales') + val('Cost of goods sold') + val('Expenses total') + val('Stock and cash differences total')) * 100) / 100).toBe(val('Net profit'));
    expect(spec.sections[0].columns.map((c) => c.label)).toEqual(['Code', 'Item', 'This period', 'Previous', 'Change', 'Change %']);
    expect(rows.find((r) => r[1] === 'Sales')[4]).toBe(100000);
    const csv = buildReportCsv(spec, { title: 'x', labels: {} });
    expect(csv).toContain('"Net profit"');
  });

  it('the CSV has no compare columns without a comparison', () => {
    expect(profitLossSpec(LOSS, { t: tEn, lang: 'en' }).sections[0].columns).toHaveLength(3);
  });

  it('the print rows use heading, line, subtotal and total kinds, with signs', () => {
    const rows = profitLossPrintRows(REPORT, { t: tEn, lang: 'en', fmt });
    expect(new Set(rows.map((r) => r.kind))).toEqual(new Set(['heading', 'line', 'subtotal', 'total']));
    const find = (label) => rows.find((r) => r.cells[0].startsWith(label));
    expect(find('Discounts').cells[1]).toBe('−Rs. 19,500.00');
    expect(find('Cash short/over').cells[1]).toBe('+Rs. 450.00');
    expect(find('Gross profit')).toMatchObject({ kind: 'subtotal' });
    expect(find('Gross profit').cells[0]).toContain('(29.4%)');
    expect(find('Net profit')).toMatchObject({ kind: 'total' });
    expect(find('Sales').cells).toHaveLength(4);
    expect(rows.some((r) => r.cells[0] === 'By branch')).toBe(true);
  });

  it('the Print button prints A4 with the branch name and a printed-on line; CSV downloads', async () => {
    renderAt('/accounts/profit-loss');
    await screen.findByTestId('pl-statement');
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    const args = printMock.printLedger.mock.calls[0][0];
    expect(args.lines).toContain('Branch: All branches');
    expect(args.printedOn).toMatch(/^Printed on /);
    expect(args.columns.filter((c) => c.end)).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: 'Excel (CSV)' }));
    expect(exportMock.downloadReportCsv.mock.calls[0][0]).toBe('profit-loss_2027-01-01_2027-01-31_all-branches.csv');
  });

  it('Urdu: labels are translated, digits stay left to right, and the print uses the Nastaliq stack and rtl', async () => {
    await act(() => setLanguage('ur'));
    try {
      const rows = profitLossPrintRows(REPORT, { t: tUr, lang: 'ur', fmt });
      const labels = rows.map((r) => r.cells[0]).join('|');
      for (const word of ['فروخت', 'رعایت', 'فروخت کی واپسی', 'خالص فروخت', 'فروخت شدہ مال کی لاگت', 'مجموعی منافع', 'اخراجات', 'خالص منافع']) expect(labels).toContain(word);
      expect(labels).toContain('مال اور نقد کمی بیشی');
      const html = ledgerPrintHtml({ lang: 'ur', title: tUr('ledger.pl.title'), columns: [{ label: 'a' }, { label: 'b', end: true }], rows });
      expect(html).toContain('dir="rtl"');
      expect(html).toContain('Nastaliq');
      expect(html).toContain('.num { text-align: end; direction: ltr;');
      expect(tUr('ledger.pl.title')).toBe('منافع و نقصان (حساب کتاب)');
      expect(tUr('nav.items.ledgerProfitLoss')).toBe('منافع و نقصان (حساب کتاب)');
      // preset account names reuse ledger.accounts.<systemKey>
      expect(statementRows(REPORT, { t: tUr, lang: 'ur' }).find((r) => r.key === 'adj:s1').label).toBe(tUr('ledger.accounts.stock_differences'));
    } finally {
      await act(() => setLanguage('en'));
    }
  });

  it('showAmount and signedValue basics', () => {
    expect(showAmount(-5, 'deduct', fmt)).toBe('+Rs. 5.00');
    expect(showAmount(-5, 'add', fmt)).toBe('−Rs. 5.00');
    expect(signedValue(5, 'deduct')).toBe(-5);
  });
});

describe('navigation and guards', () => {
  it('the nav item is owner only, after the Balance sheet', () => {
    const section = NAV_SECTIONS.find((s) => s.id === 'accounts');
    const items = section.items.map((i) => i.to);
    expect(items.indexOf('/accounts/profit-loss')).toBe(items.indexOf('/accounts/balance-sheet') + 1);
    const item = section.items.find((i) => i.to === '/accounts/profit-loss');
    expect(item.labelKey).toBe('nav.items.ledgerProfitLoss');
    const paths = (u) => filterNav(u, { dashboard: { view: true } }).flatMap((s) => s.items.map((i) => i.to));
    expect(paths({ role: 'admin' })).toContain('/accounts/profit-loss');
    expect(paths({ role: 'manager' })).not.toContain('/accounts/profit-loss');
    expect(paths({ role: 'cashier' })).not.toContain('/accounts/profit-loss');
    expect(tEn('nav.items.ledgerProfitLoss')).toBe('Profit & loss (books)');
  });

  it('the new files use tokens only and logical alignment', () => {
    const RAW = /\b(gray|slate|neutral|emerald|rose|amber|violet|blue|purple|red|green)-\d|bg-white|text-white|bg-black|bg-gradient|primary-(50|100|500|600|700)\b|brand-(50|100|200|300|400|500|700)\b|#[0-9a-fA-F]{3,6}\b/;
    const PHYSICAL = /\b(text-(left|right)|[mp][lr]-\d|(left|right)-\d)\b/;
    for (const src of [page, rulesSrc]) {
      expect(src.split('\n').filter((l) => RAW.test(l))).toEqual([]);
      expect(src).not.toMatch(PHYSICAL);
    }
    expect(page).not.toMatch(/toast\.error/);
  });
});
