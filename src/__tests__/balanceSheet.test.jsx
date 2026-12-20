import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import BalanceSheetPage from '../pages/accounts/BalanceSheetPage';
import GeneralLedgerPage from '../pages/accounts/GeneralLedgerPage';
import { balanceSheetPrintRows, balanceSheetSpec, drillHref, groupLines } from '../pages/accounts/balanceSheetRules';
import * as rules from '../pages/accounts/balanceSheetRules';
import { NAV_SECTIONS, filterNav } from '../navigation/navConfig';
import { getAccountLines, getBalanceSheet, getLedgerStatus } from '../services/ledgerService';
import bs from '../pages/accounts/BalanceSheetPage.jsx?raw';
import bsRules from '../pages/accounts/balanceSheetRules.js?raw';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { role: 'admin' }, permissions: {} }) }));
const exportMock = vi.hoisted(() => ({ downloadReportCsv: vi.fn() }));
vi.mock('../pages/reports/reportExport', async (importOriginal) => ({ ...(await importOriginal()), downloadReportCsv: exportMock.downloadReportCsv }));
const printMock = vi.hoisted(() => ({ printLedger: vi.fn() }));
vi.mock('../utils/printLedger', async (importOriginal) => ({ ...(await importOriginal()), printLedger: printMock.printLedger }));
vi.mock('../services/ledgerService', () => ({
  getLedgerStatus: vi.fn(),
  getTrialBalance: vi.fn(),
  getBalanceSheet: vi.fn(),
  getLedgerAccounts: vi.fn(),
  getAccountLines: vi.fn(),
  getLedgerEntry: vi.fn(),
}));

const B1 = 'b'.repeat(24);
const B2 = 'c'.repeat(24);
const BRANCHES = [{ _id: B1, name: 'Main', isActive: true }, { _id: B2, name: 'Cantt', isActive: true }, { _id: 'd'.repeat(24), name: 'Old', isActive: false }];
const ok = (data) => Promise.resolve({ data: { success: true, data } });
const fail = () => Promise.reject(Object.assign(new Error('x'), { isAxiosError: true, response: { status: 503, data: { message: 'Too slow' } } }));
const acct = (id, systemKey, name, extra = {}) => ({ id, code: extra.code ?? '', systemKey, name, nameUr: null, type: 'asset', group: 'cash', branchId: null, ...extra });
const line = (a, group, amount, extra = {}) => ({ key: `acct:${a.id}`, group, labelKey: null, account: a, amount, drill: { accountId: a.id, branch: 'all' }, ...extra });

const CASH = acct('a1', 'cash_with_owner', 'Cash with owner', { code: '1010' });
const BANK = acct('a2', 'bank:hbl', 'HBL bank', { code: 'BANK-1', group: 'bank' });
const INV = acct('a3', 'inventory', 'Inventory', { code: '1200' });
const AR = acct('a4', 'ar', 'Customers', { code: '1100' });
const HO = acct('a5', 'ho_account', 'Head office account', { code: '1300' });
const AP = acct('a6', 'ap', 'Suppliers', { code: '2100', type: 'liability' });
const OB = acct('a7', 'opening_balance_equity', 'Opening', { code: '3900', type: 'equity' });
const DRAWER = acct('a9', 'drawer:x', 'Cash drawer', { code: 'DRAWER-x' });
const JAZZ = acct('a10', 'wallet:jazz', 'JazzCash', { code: 'JAZZ-1', group: 'wallet' });
const TRANSIT = acct('a11', 'stock_in_transit', 'In transit', { code: '1210' });
const DR = acct('a8', 'drawings', 'Drawings', { code: '3200', type: 'equity' });

const SHEET = {
  started: true, beforeStart: false, startDate: '2026-12-01', asOf: '2027-01-31', branch: 'all', branchName: null,
  generatedAt: '2027-01-31T10:00:00.000Z', branchOpenedOn: null, beforeBranchOpened: false,
  fy: { key: '2026-27', label: 'FY 2026-27', startDate: '2026-07-01' },
  assets: {
    lines: [
      line(CASH, 'cash', 229850), line(DRAWER, 'cash', 63000), line(BANK, 'bank', 650000), line(JAZZ, 'wallet', 14000), line(AR, 'receivable', 265000, { drill: { accountId: 'a4', branch: 'all' } }),
      line(INV, 'inventory', 1770000), line(TRANSIT, 'transit', 30000),
    ],
    total: 3021850,
  },
  liabilities: { lines: [line(AP, 'payable', 410000)], total: 410000 },
  equity: {
    lines: [
      { key: 'opening', account: OB, amount: 2517000, drill: { accountId: 'a7' } },
      { key: 'drawings', account: DR, amount: -10000, drill: { accountId: 'a8' } },
      { key: 'profitEarlier', account: null, amount: 0, drill: null },
      { key: 'profitThisFy', account: null, amount: 104850, drill: { pl: { period: 'year', date: '2027-01-31' } } },
    ],
    total: 2611850,
  },
  difference: 0, balanced: true,
  hoAccount: { side: null, amount: 0, label: 'branches', byBranch: null },
  partitions: [
    { branch: 'head', name: null, isActive: true, totalAssets: 2917000, totalLiabilities: 410000, equity: 2507000, profit: 0, difference: 0 },
    { branch: B1, name: 'Main', isActive: true, totalAssets: 1225000, totalLiabilities: 1150150, equity: 74850, profit: 74850, difference: 0 },
    { branch: B2, name: 'Cantt', isActive: false, totalAssets: 917000, totalLiabilities: 887000, equity: 30000, profit: 30000, difference: 0 },
  ],
  warnings: [],
};
const HO_VIEW = {
  ...SHEET, branch: 'head', branchName: 'Head office', partitions: null,
  assets: {
    lines: [
      line(CASH, 'cash', 229850),
      { key: 'dueFromBranches', group: 'ho', labelKey: 'dueFromBranches', account: HO, amount: 2037150, drill: { accountId: 'a5', branch: 'head' } },
    ],
    total: 2267000,
  },
  hoAccount: { side: 'due_from', amount: 2037150, label: 'branches', byBranch: [{ branchId: B1, name: 'Main', amount: 1150150 }, { branchId: B2, name: 'Cantt', amount: 887000 }] },
};
const BRANCH_VIEW = {
  ...SHEET, branch: B1, branchName: 'Main', partitions: null,
  assets: { lines: [line(INV, 'inventory', 980000, { drill: { accountId: 'a3', branch: B1 } })], total: 980000 },
  liabilities: { lines: [{ key: 'dueToHo', group: 'ho', labelKey: 'dueToHo', account: HO, amount: 1150150, drill: { accountId: 'a5', branch: B1 } }], total: 1150150 },
  hoAccount: { side: 'due_to', amount: 1150150, label: 'branch', byBranch: null },
};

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
            <Route path="/accounts/balance-sheet" element={<BalanceSheetPage />} />
            <Route path="/accounts/ledger/:accountId" element={<GeneralLedgerPage />} />
            <Route path="/accounts/start" element={<p>Start page</p>} />
          </Routes>
          <Where />
        </MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  getBalanceSheet.mockImplementation(() => ok(SHEET));
  getLedgerStatus.mockImplementation(() => ok({ started: true }));
  await act(() => setLanguage('en'));
});

const href = (el) => el.closest('a')?.getAttribute('href');

describe('Balance sheet layout and figures', () => {
  it('shows three summary figures and a success Difference 0 badge', async () => {
    renderAt('/accounts/balance-sheet');
    await screen.findByTestId('bs-summary');
    expect(within(screen.getByTestId('bs-sum-assets')).getByText('What you have')).toBeInTheDocument();
    expect(within(screen.getByTestId('bs-sum-assets')).getByText('Rs. 3,021,850.00')).toBeInTheDocument();
    expect(within(screen.getByTestId('bs-sum-liabilities')).getByText('Rs. 410,000.00')).toBeInTheDocument();
    expect(within(screen.getByTestId('bs-sum-equity')).getByText('Your capital')).toBeInTheDocument();
    const badge = screen.getByText('Difference 0');
    expect(badge.className).toMatch(/success/);
    expect(getBalanceSheet).toHaveBeenCalledWith({ asOf: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), branch: 'all' });
  });

  it('shows a danger badge with the amount when it does not balance', async () => {
    getBalanceSheet.mockImplementation(() => ok({ ...SHEET, balanced: false, difference: 12.5 }));
    renderAt('/accounts/balance-sheet');
    await screen.findByTestId('bs-summary');
    const badge = screen.getAllByText(/^Difference/).find((el) => /danger/.test(el.className));
    expect(badge).toBeTruthy();
    expect(badge).toHaveTextContent('Rs. 12.50');
    expect(screen.queryByText('Difference 0')).not.toBeInTheDocument();
  });

  it('puts Assets on the left and Liabilities plus Equity on the right; stacked in that order on mobile', async () => {
    renderAt('/accounts/balance-sheet');
    await screen.findByTestId('bs-layout');
    const layout = screen.getByTestId('bs-layout');
    expect(layout.className).toMatch(/grid-cols-1/);
    expect(layout.className).toMatch(/lg:grid-cols-2/);
    const left = screen.getByTestId('bs-col-left');
    const right = screen.getByTestId('bs-col-right');
    expect(within(left).getByTestId('bs-assets')).toBeInTheDocument();
    expect(within(right).getByTestId('bs-liabilities')).toBeInTheDocument();
    expect(within(right).getByTestId('bs-equity')).toBeInTheDocument();
    // DOM order = mobile order
    const order = ['bs-assets', 'bs-liabilities', 'bs-equity'].map((id) => screen.getByTestId(id));
    expect(order[0].compareDocumentPosition(order[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(order[1].compareDocumentPosition(order[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // rows are touch sized
    expect(screen.getByTestId('bs-line-acct:a1').firstChild.className).toMatch(/min-h-touch/);
  });

  it('groups lines under headings and shows totals', async () => {
    renderAt('/accounts/balance-sheet');
    const assets = await screen.findByTestId('bs-assets');
    for (const h of ['Money', 'Customer dues', 'Stock']) expect(within(assets).getByRole('heading', { name: h })).toBeInTheDocument();
    expect(within(screen.getByTestId('bs-total-assets')).getByText('Rs. 3,021,850.00')).toBeInTheDocument();
    expect(within(screen.getByTestId('bs-total-equity')).getByText('Rs. 2,611,850.00')).toBeInTheDocument();
  });

  it('shows the equity lines, drawings in parentheses and the FY label', async () => {
    renderAt('/accounts/balance-sheet');
    const eq = await screen.findByTestId('bs-equity');
    expect(within(eq).getByText('Opening capital')).toBeInTheDocument();
    expect(within(screen.getByTestId('bs-eq-drawings')).getByText('(Rs. 10,000.00)')).toBeInTheDocument();
    expect(within(eq).getByText('Profit of earlier years')).toBeInTheDocument();
    expect(within(eq).getByText('Profit this year (FY 2026-27)')).toBeInTheDocument();
  });

  it('keeps digits left to right', async () => {
    renderAt('/accounts/balance-sheet');
    const eq = await screen.findByTestId('bs-eq-opening');
    expect(within(eq).getByText('Rs. 2,517,000.00')).toHaveAttribute('dir', 'ltr');
  });
});

describe('Balance sheet drill-down', () => {
  it('links lines to the General ledger with branch and the as-of day', async () => {
    renderAt('/accounts/balance-sheet');
    await screen.findByTestId('bs-assets');
    expect(href(within(screen.getByTestId('bs-line-acct:a1')).getByText('Cash with owner'))).toBe('/accounts/ledger/a1?branch=all&to=2027-01-31');
    expect(href(within(screen.getByTestId('bs-eq-opening')).getByText('Opening capital'))).toBe('/accounts/ledger/a7?branch=all&to=2027-01-31');
  });

  it('uses the branch of the view in the HO and branch views', async () => {
    getBalanceSheet.mockImplementation(() => ok(HO_VIEW));
    renderAt('/accounts/balance-sheet');
    const l = await screen.findByTestId('bs-line-dueFromBranches');
    expect(href(within(l).getByText('Due from branches'))).toBe('/accounts/ledger/a5?branch=head&to=2027-01-31');
  });

  it('branch view link carries the branch id', async () => {
    getBalanceSheet.mockImplementation(() => ok(BRANCH_VIEW));
    renderAt('/accounts/balance-sheet');
    const l = await screen.findByTestId('bs-line-dueToHo');
    expect(href(within(l).getByText('Due to Head office'))).toBe(`/accounts/ledger/a5?branch=${B1}&to=2027-01-31`);
  });

  it('links Profit this year to the P&L (year, as of date), and never links earlier years', async () => {
    renderAt('/accounts/balance-sheet');
    const line = await screen.findByTestId('bs-eq-profitThisFy');
    expect(rules.PROFIT_LOSS_ROUTE_READY).toBe(true);
    expect(within(line).getByRole('link').getAttribute('href')).toBe('/accounts/profit-loss?period=year&date=2027-01-31');
    expect(within(screen.getByTestId('bs-eq-profitEarlier')).queryByRole('link')).not.toBeInTheDocument();
  });

  it('drillHref builds the P&L link and the account link', () => {
    expect(drillHref({ pl: { period: 'year', date: '2027-01-31' } }, SHEET)).toBe('/accounts/profit-loss?period=year&date=2027-01-31');
    expect(drillHref({ accountId: 'x' }, { branch: B1, asOf: '2027-01-31' })).toBe(`/accounts/ledger/x?branch=${B1}&to=2027-01-31`);
    expect(drillHref(null, SHEET)).toBeNull();
  });

  it('a drill-down opens the General ledger with those filters', async () => {
    getAccountLines.mockImplementation(() => ok({ started: true, account: CASH, from: '2026-12-01', to: '2027-01-31', opening: 0, closing: 0, rows: [], nextCursor: null }));
    renderAt('/accounts/balance-sheet');
    fireEvent.click(await screen.findByText('Cash with owner'));
    await waitFor(() => expect(getAccountLines).toHaveBeenCalledWith('a1', { to: '2027-01-31', branch: 'all' }));
  });
});

describe('Balance sheet filters', () => {
  it('lists All, Head office and each active branch, and sends the choice', async () => {
    renderAt('/accounts/balance-sheet');
    const select = await screen.findByLabelText('Branch');
    expect([...select.options].map((o) => o.textContent)).toEqual(['All branches', 'Head office', 'Main', 'Cantt']);
    fireEvent.change(select, { target: { value: 'head' } });
    await waitFor(() => expect(getBalanceSheet).toHaveBeenLastCalledWith(expect.objectContaining({ branch: 'head' })));
  });

  it('hides the branch select for a shop with fewer than 2 branches', async () => {
    renderAt('/accounts/balance-sheet', [BRANCHES[0]]);
    await screen.findByTestId('bs-summary');
    expect(screen.queryByLabelText('Branch')).not.toBeInTheDocument();
  });

  it('waits about 400 ms after the last keystroke before asking for a new date', async () => {
    renderAt('/accounts/balance-sheet');
    await screen.findByTestId('bs-summary');
    getBalanceSheet.mockClear();
    fireEvent.change(screen.getByLabelText('As of'), { target: { value: '2027-01-10' } });
    fireEvent.change(screen.getByLabelText('As of'), { target: { value: '2027-01-11' } });
    expect(getBalanceSheet).not.toHaveBeenCalled();
    await waitFor(() => expect(getBalanceSheet).toHaveBeenCalledTimes(1));
    expect(getBalanceSheet).toHaveBeenCalledWith({ asOf: '2027-01-11', branch: 'all' });
  });
});

describe('Head office, branch and All views', () => {
  it('Head office view shows Due from branches with a sub-row per branch', async () => {
    getBalanceSheet.mockImplementation(() => ok(HO_VIEW));
    renderAt('/accounts/balance-sheet');
    const subs = await screen.findByTestId('bs-ho-branches');
    expect(within(subs).getByText('Main')).toBeInTheDocument();
    expect(within(screen.getByTestId(`bs-ho-branch-${B1}`)).getByText('Rs. 1,150,150.00')).toBeInTheDocument();
    expect(within(screen.getByTestId(`bs-ho-branch-${B2}`)).getByText('Rs. 887,000.00')).toBeInTheDocument();
    expect(screen.queryByTestId('bs-partitions')).not.toBeInTheDocument();
  });

  it('branch view has an info tip on Due to Head office', async () => {
    getBalanceSheet.mockImplementation(() => ok(BRANCH_VIEW));
    renderAt('/accounts/balance-sheet');
    const l = await screen.findByTestId('bs-line-dueToHo');
    const tip = within(l).getByRole('button', { name: 'What is this?' });
    expect(tip).toHaveAttribute('title', expect.stringMatching(/on behalf of Head office/));
    expect(screen.queryByTestId('bs-ho-branches')).not.toBeInTheDocument();
  });

  it('All view has the collapsible "How the branches add up" card', async () => {
    renderAt('/accounts/balance-sheet');
    const card = await screen.findByTestId('bs-partitions');
    expect(card.tagName).toBe('DETAILS');
    expect(card.open).toBe(false);
    expect(card.querySelector('summary')).toHaveTextContent('How the branches add up');
    const main = within(card).getByTestId(`bs-part-${B1}`);
    expect(within(main).getByText('Main')).toBeInTheDocument();
    expect(within(main).getByText('Rs. 1,225,000.00')).toBeInTheDocument();
    expect(within(main).getAllByText('Rs. 74,850.00')).toHaveLength(2);
    expect(within(card).getByTestId('bs-part-head')).toHaveTextContent('Head office');
    expect(within(card).getByTestId(`bs-part-${B2}`)).toHaveTextContent('closed');
  });
});

describe('Warnings', () => {
  it('shows the three warnings in plain words', async () => {
    getBalanceSheet.mockImplementation(() => ok({
      ...SHEET,
      assets: { ...SHEET.assets, lines: [line(CASH, 'cash', -50, { negative: true }), ...SHEET.assets.lines.slice(1)] },
      warnings: [
        { code: 'NEGATIVE_LINE', accountId: 'a1' },
        { code: 'RECLASSIFIED', accountId: 'a2' },
        { code: 'INACTIVE_BRANCH_BALANCE', branchId: B2 },
      ],
    }));
    renderAt('/accounts/balance-sheet');
    const w = await screen.findByTestId('bs-warnings');
    expect(within(w).getByText(/Cash with owner is below zero/)).toBeInTheDocument();
    expect(within(w).getByText(/moved to the other side/)).toBeInTheDocument();
    expect(within(w).getByText(/Cantt is closed but still has a balance/)).toBeInTheDocument();
  });

  it('shows no warnings list when there are none', async () => {
    renderAt('/accounts/balance-sheet');
    await screen.findByTestId('bs-summary');
    expect(screen.queryByTestId('bs-warnings')).not.toBeInTheDocument();
  });
});

describe('Balance sheet states', () => {
  it('not started: says so and offers Start ledger', async () => {
    getBalanceSheet.mockImplementation(() => ok({ started: false }));
    renderAt('/accounts/balance-sheet');
    expect(await screen.findByText('Ledger has not started yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start ledger' })).toHaveAttribute('href', '/accounts/start');
    expect(screen.getByRole('button', { name: 'Excel (CSV)' })).toBeDisabled();
  });

  it('opening pending: tells the owner to finish from Start ledger', async () => {
    getBalanceSheet.mockImplementation(() => ok({ started: false, openingPending: true }));
    renderAt('/accounts/balance-sheet');
    expect(await screen.findByText('The ledger is still starting. Finish it from Start ledger.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Start ledger' })).toBeInTheDocument();
  });

  it('before the start date', async () => {
    getBalanceSheet.mockImplementation(() => ok({ started: true, beforeStart: true, startDate: '2026-12-01', asOf: '2026-11-01' }));
    renderAt('/accounts/balance-sheet');
    expect(await screen.findByText(/Ledger starts on 1 Dec 2026/)).toBeInTheDocument();
    expect(screen.getByText(/existing reports for earlier dates/)).toBeInTheDocument();
  });

  it('before the branch opened', async () => {
    getBalanceSheet.mockImplementation(() => ok({ ...BRANCH_VIEW, beforeBranchOpened: true, branchOpenedOn: '2027-01-15' }));
    renderAt('/accounts/balance-sheet');
    expect(await screen.findByText('This branch opened on 15 Jan 2027')).toBeInTheDocument();
    expect(screen.queryByTestId('bs-layout')).not.toBeInTheDocument();
  });

  it('loading shows a busy skeleton', () => {
    getBalanceSheet.mockImplementation(() => new Promise(() => {}));
    renderAt('/accounts/balance-sheet');
    expect(screen.getByTestId('bs-loading')).toHaveAttribute('aria-busy', 'true');
  });

  it('an error shows inline with Try again, never a toast', async () => {
    getBalanceSheet.mockImplementationOnce(fail);
    renderAt('/accounts/balance-sheet');
    expect(await screen.findByRole('alert')).toHaveTextContent('Too slow');
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByTestId('bs-summary')).toBeInTheDocument();
  });

  it('footer: figures as of the time you opened the page, with the late-items note', async () => {
    renderAt('/accounts/balance-sheet');
    const f = await screen.findByTestId('bs-footer');
    expect(f).toHaveTextContent('Figures as of the time you opened this page');
    expect(f).toHaveTextContent('can change past dates');
    expect(f).not.toHaveTextContent('Printed on');
  });
});

describe('CSV and print', () => {
  it('downloads a CSV with Assets, Liabilities, Equity and Totals sections', async () => {
    renderAt('/accounts/balance-sheet');
    await screen.findByTestId('bs-summary');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Excel (CSV)' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Excel (CSV)' }));
    const [filename, spec] = exportMock.downloadReportCsv.mock.calls[0];
    expect(filename).toMatch(/^balance-sheet_2027-01-31_all-branches\.csv$/);
    expect(spec.sections.map((s) => s.title)).toEqual(['Assets', 'Liabilities', 'Equity (your capital)', 'Totals']);
  });

  it('prints with the printed-on line and the branch name', async () => {
    getBalanceSheet.mockImplementation(() => ok(BRANCH_VIEW));
    renderAt('/accounts/balance-sheet');
    await screen.findByTestId('bs-summary');
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    const args = printMock.printLedger.mock.calls[0][0];
    expect(args.printedOn).toMatch(/^Printed on /);
    expect(args.lines.join(' ')).toContain('Main');
    expect(args.rows.map((r) => r.kind)).toContain('heading');
  });

  const t = (k, o) => ({ 'ledger.bs.sections.assets': 'Assets', 'ledger.bs.sections.liabilities': 'Liabilities', 'ledger.bs.sections.equity': 'Equity', 'ledger.bs.groups.money': 'Money', 'ledger.bs.groups.customerDues': 'Customer dues', 'ledger.bs.groups.stock': 'Stock', 'ledger.bs.groups.supplierDues': 'Supplier dues', 'ledger.bs.differenceZero': 'Difference 0' }[k] ?? (o?.defaultValue ?? k));
  it('the CSV spec balances: Assets = Liabilities + Equity, and rows are plain numbers', () => {
    const spec = balanceSheetSpec(SHEET, { t, lang: 'en' });
    const totals = spec.sections[3].rows;
    const get = (key) => totals.find((r) => r[0] === key)[1];
    expect(get('ledger.bs.totals.assets')).toBe(get('ledger.bs.totals.liabilitiesEquity'));
    expect(get('ledger.bs.difference')).toBe(0);
    const eqRows = spec.sections[2].rows;
    expect(eqRows.at(-1)[2]).toBe(2611850);
    expect(eqRows.some((r) => r[2] === -10000)).toBe(true);
    // a section's total row is the sum of its lines
    for (const s of spec.sections.slice(0, 3)) {
      const sum = s.rows.slice(0, -1).reduce((a, r) => a + r[2], 0);
      expect(sum).toBe(s.rows.at(-1)[2]);
    }
  });

  it('the print rows come by kind and the totals agree', () => {
    const rows = balanceSheetPrintRows(SHEET, { t, lang: 'en', fmt: (v) => String(v) });
    const kinds = new Set(rows.map((r) => r.kind));
    expect([...kinds].sort()).toEqual(['heading', 'line', 'subtotal', 'total']);
    expect(rows.filter((r) => r.kind === 'total').map((r) => r.cells[1])).toEqual(['3021850', '410000', '2611850', '3021850']);
    expect(rows.find((r) => r.cells[0] === 'ledger.bs.equity.drawings')?.cells[1]).toBe('(10000)');
    expect(rows[0]).toEqual({ kind: 'heading', cells: ['Assets', ''] });
  });

  it('groupLines orders by group and sums the subtotal', () => {
    const g = groupLines(SHEET.assets.lines, 'assets');
    expect(g.map((x) => x.key)).toEqual(['money', 'customerDues', 'stock', 'transit']);
    expect(g[0].subtotal).toBe(956850);
  });
});

describe('Urdu', () => {
  it('shows Urdu labels and keeps account names typed by the owner', async () => {
    await act(() => setLanguage('ur'));
    renderAt('/accounts/balance-sheet');
    const sheet = await screen.findByTestId('bs-layout');
    expect(screen.getByRole('heading', { name: 'بیلنس شیٹ' })).toBeInTheDocument();
    expect(within(sheet).getByRole('heading', { name: 'اثاثے' })).toBeInTheDocument();
    expect(within(sheet).getByRole('heading', { name: 'واجبات' })).toBeInTheDocument();
    expect(within(sheet).getByText('ابتدائی سرمایہ')).toBeInTheDocument();
    expect(within(sheet).getByText('مالک کی نکلوائی')).toBeInTheDocument();
    expect(within(sheet).getByText('پچھلے سالوں کا منافع')).toBeInTheDocument();
    expect(within(sheet).getByText('گاہکوں کا ادھار', { selector: 'h3' })).toBeInTheDocument();
    expect(within(sheet).getByText('HBL bank')).toBeInTheDocument();
    expect(screen.getByText('فرق 0')).toBeInTheDocument();
  });

  it('Urdu synthetic line labels', async () => {
    await act(() => setLanguage('ur'));
    getBalanceSheet.mockImplementation(() => ok(HO_VIEW));
    renderAt('/accounts/balance-sheet');
    expect(await screen.findByText('برانچوں سے لینا')).toBeInTheDocument();
  });
});

describe('General ledger reads the URL', () => {
  it('starts with ?branch&from&to', async () => {
    getAccountLines.mockImplementation(() => ok({ started: true, account: CASH, from: '2027-01-01', to: '2027-01-31', opening: 0, closing: 0, rows: [], nextCursor: null }));
    renderAt(`/accounts/ledger/a1?branch=${B1}&from=2027-01-01&to=2027-01-31`);
    await waitFor(() => expect(getAccountLines).toHaveBeenCalledWith('a1', { from: '2027-01-01', to: '2027-01-31', branch: B1 }));
    expect(await screen.findByLabelText('Branch')).toHaveValue(B1);
  });

  it('accepts head, and ignores a junk branch or date', async () => {
    getAccountLines.mockImplementation(() => ok({ started: true, account: CASH, from: '2026-12-01', to: '2027-01-31', opening: 0, closing: 0, rows: [], nextCursor: null }));
    renderAt('/accounts/ledger/a1?branch=head');
    await waitFor(() => expect(getAccountLines).toHaveBeenCalledWith('a1', { branch: 'head' }));
    getAccountLines.mockClear();
  });

  it('junk values fall back to the defaults', async () => {
    getAccountLines.mockImplementation(() => ok({ started: true, account: CASH, from: '2026-12-01', to: '2027-01-31', opening: 0, closing: 0, rows: [], nextCursor: null }));
    renderAt('/accounts/ledger/a1?branch=%24ne&from=yesterday&to=x');
    await waitFor(() => expect(getAccountLines).toHaveBeenCalledWith('a1', { branch: 'all' }));
  });
});

describe('Balance sheet nav and guards', () => {
  it('the nav item is owner only, after the General ledger', () => {
    const section = NAV_SECTIONS.find((s) => s.id === 'accounts');
    const items = section.items.map((i) => i.to);
    expect(items.indexOf('/accounts/balance-sheet')).toBe(items.indexOf('/accounts/ledger') + 1);
    const item = section.items.find((i) => i.to === '/accounts/balance-sheet');
    expect(item.labelKey).toBe('nav.items.balanceSheet');
    const paths = (nav) => nav.flatMap((s) => s.items.map((i) => i.to));
    expect(paths(filterNav({ role: 'admin' }, null))).toContain('/accounts/balance-sheet');
    for (const role of ['manager', 'cashier']) {
      expect(paths(filterNav({ role }, { sales: { view: true } }))).not.toContain('/accounts/balance-sheet');
    }
  });

  const RAW_COLOUR = /\b(gray|slate|neutral|emerald|rose|amber|violet|blue|purple|red|green)-\d|bg-white|text-white|bg-black|bg-gradient|primary-(50|100|500|600|700)\b|brand-(50|100|200|300|400|500|700)\b|#[0-9a-fA-F]{3,6}\b/;
  const PHYSICAL = /\b(text-(left|right)|[mp][lr]-\d|(left|right)-\d)\b/;
  for (const [name, src] of [['BalanceSheetPage.jsx', bs], ['balanceSheetRules.js', bsRules]]) {
    it(`${name}: tokens only, logical alignment, no toast`, () => {
      expect(src.split('\n').filter((l) => RAW_COLOUR.test(l))).toEqual([]);
      expect(src).not.toMatch(PHYSICAL);
      expect(src).not.toMatch(/toast/);
    });
  }
});
