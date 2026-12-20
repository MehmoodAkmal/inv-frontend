import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import TrialBalancePage from '../pages/accounts/TrialBalancePage';
import GeneralLedgerPage from '../pages/accounts/GeneralLedgerPage';
import { accountName, groupByType, shownCode, sourceLink, trialBalanceSpec } from '../pages/accounts/ledgerRules';
import { buildReportCsv, CSV_BOM } from '../pages/reports/reportExport';
import {
  getAccountLines,
  getLedgerAccounts,
  getLedgerEntry,
  getLedgerStatus,
  getTrialBalance,
} from '../services/ledgerService';

vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: { role: 'admin' }, permissions: {} }) }));

const exportMock = vi.hoisted(() => ({ downloadReportCsv: vi.fn() }));
vi.mock('../pages/reports/reportExport', async (importOriginal) => ({
  ...(await importOriginal()),
  downloadReportCsv: exportMock.downloadReportCsv,
}));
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

const MAIN = 'b'.repeat(24);
const BRANCHES = [{ _id: MAIN, name: 'Main', isActive: true }, { _id: 'c'.repeat(24), name: 'Cantt', isActive: true }];
const ok = (data) => Promise.resolve({ data: { success: true, data } });
const fail = () => Promise.reject(Object.assign(new Error('x'), { isAxiosError: true, response: { status: 503, data: { message: 'Too slow' } } }));

const CASH = { id: 'a1', code: '1010', systemKey: 'cash_with_owner', name: 'Cash with owner', nameUr: 'مالک کے پاس نقد', type: 'asset', group: 'cash' };
const RENT = { id: 'a2', code: '6200', systemKey: 'expense:rent', name: 'Rent', nameUr: null, type: 'expense', group: 'expense' };
const TB = {
  started: true, beforeStart: false, startDate: '2026-12-01', asOf: '2026-12-17', branch: 'all',
  rows: [
    { account: CASH, debit: 1250, credit: 0, normalSide: 'debit', balance: 1250 },
    { account: RENT, debit: 0, credit: 1250, normalSide: 'debit', balance: -1250 },
  ],
  totals: { debit: 1250, credit: 1250 }, hoAccountNet: 0, balanced: true,
};

function renderAt(path) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider value={{ branches: BRANCHES, branchesStatus: 'ready', selectedBranchId: 'all', setSelectedBranchId: vi.fn(), ownBranch: null, reloadBranches: vi.fn() }}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/accounts/trial-balance" element={<TrialBalancePage />} />
            <Route path="/accounts/ledger" element={<GeneralLedgerPage />} />
            <Route path="/accounts/ledger/:accountId" element={<GeneralLedgerPage />} />
            <Route path="/sales" element={<p>Sales page</p>} />
          </Routes>
        </MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  getTrialBalance.mockImplementation(() => ok(TB));
  getLedgerStatus.mockImplementation(() => ok({ started: true }));
  await act(() => setLanguage('en'));
});

describe('Trial balance page', () => {
  it('shows rows, totals and Balanced, with a link to the account ledger', async () => {
    renderAt('/accounts/trial-balance');
    const row = await screen.findByTestId('tb-row-cash_with_owner');
    expect(within(row).getByText('1010')).toBeInTheDocument();
    expect(within(row).getByText('Rs. 1,250.00')).toBeInTheDocument();
    expect(within(row).getByRole('link')).toHaveAttribute('href', '/accounts/ledger/a1');
    expect(within(screen.getByTestId('tb-totals')).getAllByText('Rs. 1,250.00')).toHaveLength(2);
    expect(screen.getByText('Balanced')).toBeInTheDocument();
    expect(screen.getByTestId('ho-check')).toHaveTextContent('OK');
    expect(screen.getByText(/cumulative from go-live/)).toBeInTheDocument();
    expect(getTrialBalance).toHaveBeenCalledWith(expect.objectContaining({ branch: 'all' }));
  });

  it('shows the difference when the books do not balance', async () => {
    getTrialBalance.mockImplementation(() => ok({ ...TB, totals: { debit: 1250, credit: 1245.5 }, balanced: false, hoAccountNet: 3 }));
    renderAt('/accounts/trial-balance');
    expect(await screen.findByText(/Difference/)).toHaveTextContent('Rs. 4.50');
    expect(screen.getByTestId('ho-check')).toHaveTextContent('do not net to zero');
  });

  it('sends the chosen branch and date to the API', async () => {
    renderAt('/accounts/trial-balance');
    await screen.findByTestId('tb-totals');
    fireEvent.change(screen.getByLabelText('Branch'), { target: { value: 'head' } });
    await waitFor(() => expect(getTrialBalance).toHaveBeenLastCalledWith(expect.objectContaining({ branch: 'head' })));
    fireEvent.change(screen.getByLabelText('Branch'), { target: { value: MAIN } });
    await waitFor(() => expect(getTrialBalance).toHaveBeenLastCalledWith(expect.objectContaining({ branch: MAIN })));
    fireEvent.change(screen.getByLabelText('As of'), { target: { value: '2026-12-10' } });
    await waitFor(() => expect(getTrialBalance).toHaveBeenLastCalledWith({ asOf: '2026-12-10', branch: MAIN }));
    // a branch view has no head office check
    expect(screen.queryByTestId('ho-check')).not.toBeInTheDocument();
  });

  it('says the ledger has not started, without a Start button', async () => {
    getTrialBalance.mockImplementation(() => ok({ started: false }));
    renderAt('/accounts/trial-balance');
    expect(await screen.findByText('Ledger has not started yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /start/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /start/i })).not.toBeInTheDocument();
  });

  it('says when the date is before the start', async () => {
    getTrialBalance.mockImplementation(() => ok({ started: true, beforeStart: true, startDate: '2026-12-01', asOf: '2026-11-01' }));
    renderAt('/accounts/trial-balance');
    expect(await screen.findByText(/Ledger starts on 1 Dec 2026/)).toBeInTheDocument();
    expect(screen.getByText(/existing reports for earlier dates/)).toBeInTheDocument();
  });

  it('shows a load error inline and retries', async () => {
    getTrialBalance.mockImplementationOnce(fail);
    renderAt('/accounts/trial-balance');
    expect(await screen.findByRole('alert')).toHaveTextContent('Too slow');
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByTestId('tb-totals')).toBeInTheDocument();
  });

  it('downloads a CSV and prints', async () => {
    renderAt('/accounts/trial-balance');
    await screen.findByTestId('tb-totals');
    fireEvent.click(screen.getByRole('button', { name: 'Excel (CSV)' }));
    const [filename, spec] = exportMock.downloadReportCsv.mock.calls[0];
    expect(filename).toBe('trial-balance_2026-12-17_all-branches.csv');
    expect(spec.sections[0].rows).toEqual([
      ['1010', 'Cash with owner', 1250, ''],
      ['6200', 'Rent', '', 1250],
      ['Total', '', 1250, 1250],
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(printMock.printLedger).toHaveBeenCalledWith(expect.objectContaining({ lang: 'en', footRows: [['Total', '', 'Rs. 1,250.00', 'Rs. 1,250.00']] }));
  });

  it('builds CSV text with a BOM-ready body and plain numbers', () => {
    const csv = buildReportCsv(trialBalanceSpec(TB, { t: (k) => k, lang: 'en' }), { title: 'Trial balance', branchLabel: 'All', generatedAt: 'now' });
    expect(CSV_BOM + csv).toMatch(/^﻿/);
    expect(csv).toContain('"1010","Cash with owner","1250",""');
  });

  it('shows Urdu names, with the nameUr or our own translation', async () => {
    await act(() => setLanguage('ur'));
    renderAt('/accounts/trial-balance');
    const cash = await screen.findByTestId('tb-row-cash_with_owner');
    expect(within(cash).getByText('مالک کے پاس نقد')).toBeInTheDocument();
    // Rent has no nameUr from the server: the translation fills in
    expect(within(screen.getByTestId('tb-row-expense:rent')).getByText('کرایہ')).toBeInTheDocument();
    expect(screen.getByText('ڈیبٹ')).toBeInTheDocument();
    expect(screen.getByText('کریڈٹ')).toBeInTheDocument();
    expect(screen.getByText('برابر ہے')).toBeInTheDocument();
  });
});

const DRAWER_ACCT = { id: 'd1', code: 'DRAWER-6b1c55686ce93f5eacbb54b9', systemKey: 'drawer:6b1c', name: 'Cash drawer (Main)', nameUr: null, type: 'asset', group: 'cash' };

describe('Trial balance money account rows', () => {
  it('shows only the name for a drawer, no internal code', async () => {
    getTrialBalance.mockImplementation(() => ok({ ...TB, rows: [{ account: DRAWER_ACCT, debit: 500, credit: 0 }, ...TB.rows] }));
    renderAt('/accounts/trial-balance');
    const r = await screen.findByTestId('tb-row-drawer:6b1c');
    expect(within(r).getByText('Cash drawer (Main)')).toBeInTheDocument();
    expect(r.textContent).not.toMatch(/DRAWER-/);
    expect(within(r).getByRole('link')).toHaveAttribute('href', '/accounts/ledger/d1');
  });
});

describe('ledger rules', () => {
  it('shownCode keeps only short preset codes', () => {
    expect(shownCode({ code: '1200' })).toBe('1200');
    expect(shownCode({ code: '620' })).toBe('620');
    expect(shownCode({ code: 'DRAWER-6b1c55686ce93f5eacbb54b9' })).toBe('');
    expect(shownCode({ code: 'JAZZCASH-1' })).toBe('');
    expect(shownCode({ code: '123456' })).toBe('');
    expect(shownCode(null)).toBe('');
  });
  const t = (k, o) => (o?.defaultValue ?? k);
  it('falls back to the stored name for an owner account in Urdu', () => {
    expect(accountName({ name: 'Meezan Bank', systemKey: 'drawer:1', nameUr: null }, t, 'ur')).toBe('Meezan Bank');
    expect(accountName({ name: 'Rent', nameUr: 'کرایہ' }, t, 'en')).toBe('Rent');
  });
  it('groups by type in book order and maps source links', () => {
    expect(groupByType([RENT, CASH]).map((g) => g.type)).toEqual(['asset', 'expense']);
    expect(sourceLink('sale')).toBe('/sales');
    expect(sourceLink('opening')).toBeNull();
  });
});

const ACCT = { id: 'a1', code: '1010', systemKey: 'cash_with_owner', name: 'Cash with owner', nameUr: null, type: 'asset', group: 'cash', branchId: null };
const row = (n, extra = {}) => ({ entryId: `e${n}`, date: '2026-12-05T08:00:00.000Z', memo: `Memo ${n}`, sourceType: 'sale', sourceId: 's', branchId: MAIN, debit: 100, credit: 0, runningBalance: 1000 + n * 100, ...extra });
const PAGE1 = { started: true, account: ACCT, normalSide: 'debit', from: '2026-12-01', to: '2026-12-17', branch: 'all', opening: 900, rows: [row(1), row(2, { sourceType: 'opening', memo: '' })], closing: 1500, nextCursor: 'cur1' };
const PAGE2 = { ...PAGE1, opening: undefined, rows: [row(3)], nextCursor: null };

describe('General ledger', () => {
  it('lists accounts grouped by type', async () => {
    getLedgerAccounts.mockImplementation(() => ok([
      { id: 'a1', code: '1010', systemKey: 'cash_with_owner', name: 'Cash with owner', nameUr: null, type: 'asset', isActive: true },
      { id: 'a9', code: '1011', systemKey: 'drawer:x', name: 'Cash drawer (Main)', type: 'asset', isMoney: true, branchName: 'Main', isActive: true },
      { id: 'a2', code: '6200', systemKey: 'expense:rent', name: 'Rent', type: 'expense', isActive: false },
    ]));
    renderAt('/accounts/ledger');
    const assets = (await screen.findByRole('heading', { name: 'Assets' })).closest('section');
    expect(within(assets).getAllByRole('link')).toHaveLength(2);
    expect(within(assets).getByRole('link', { name: /Cash with owner/ })).toHaveAttribute('href', '/accounts/ledger/a1');
    expect(screen.getByRole('heading', { name: 'Expenses' })).toBeInTheDocument();
    expect(screen.getByText('Off')).toBeInTheDocument();
  });

  it('says not started on the picker', async () => {
    getLedgerStatus.mockImplementation(() => ok({ started: false }));
    getLedgerAccounts.mockImplementation(() => ok([]));
    renderAt('/accounts/ledger');
    expect(await screen.findByText('Ledger has not started yet')).toBeInTheDocument();
  });

  it('shows opening, rows and closing, and pages with the cursor and same filters', async () => {
    getAccountLines.mockImplementation((id, params) => ok(params.after ? PAGE2 : PAGE1));
    renderAt('/accounts/ledger/a1');
    expect(await screen.findByTestId('gl-row-e1')).toBeInTheDocument();
    expect(within(screen.getByTestId('gl-opening')).getByText('Rs. 900.00')).toBeInTheDocument();
    expect(within(screen.getByTestId('gl-closing')).getByText('Rs. 1,500.00')).toBeInTheDocument();
    expect(within(screen.getByTestId('gl-row-e1')).getByRole('link', { name: 'Sale' })).toHaveAttribute('href', '/sales');
    // no link for an opening entry: label only
    expect(within(screen.getByTestId('gl-row-e2')).queryByRole('link')).not.toBeInTheDocument();
    expect(getAccountLines).toHaveBeenCalledWith('a1', { branch: 'all' });
    fireEvent.change(screen.getByLabelText('Branch'), { target: { value: MAIN } });
    await waitFor(() => expect(getAccountLines).toHaveBeenLastCalledWith('a1', { branch: MAIN }));
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    await waitFor(() =>
      expect(getAccountLines).toHaveBeenLastCalledWith('a1', { branch: MAIN, from: '2026-12-01', to: '2026-12-17', after: 'cur1' })
    );
    expect(await screen.findByTestId('gl-row-e3')).toBeInTheDocument();
    expect(screen.getByTestId('gl-row-e1')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('starts again from page 1 when a filter changes', async () => {
    getAccountLines.mockImplementation((id, params) => ok(params.after ? PAGE2 : PAGE1));
    renderAt('/accounts/ledger/a1');
    fireEvent.click(await screen.findByRole('button', { name: 'Load more' }));
    await screen.findByTestId('gl-row-e3');
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-03' } });
    await waitFor(() => expect(getAccountLines).toHaveBeenLastCalledWith('a1', { from: '2026-12-03', branch: 'all' }));
    await waitFor(() => expect(screen.queryByTestId('gl-row-e3')).not.toBeInTheDocument());
    expect(await screen.findByRole('button', { name: 'Load more' })).toBeInTheDocument();
  });

  it('opens an entry with every line and its branch', async () => {
    getAccountLines.mockImplementation(() => ok({ ...PAGE1, nextCursor: null }));
    getLedgerEntry.mockImplementation(() => ok({
      id: 'e1', date: '2026-12-05T08:00:00.000Z', memo: 'Memo 1', sourceType: 'sale', sourceId: 's', reversalOf: null, reversedBy: null,
      lines: [
        { account: ACCT, branchId: MAIN, branchName: 'Main', debit: 100, credit: 0 },
        { account: { ...RENT, id: 'a3', code: '4100', name: 'Sales', systemKey: 'sales' }, branchId: null, branchName: null, debit: 0, credit: 100 },
      ],
      totals: { debit: 100, credit: 100 },
    }));
    renderAt('/accounts/ledger/a1');
    fireEvent.click(await screen.findByRole('button', { name: 'Memo 1' }));
    const dlg = await screen.findByRole('dialog');
    expect(getLedgerEntry).toHaveBeenCalledWith('e1');
    expect(await within(dlg).findByText('Sales')).toBeInTheDocument();
    expect(within(dlg).getByText('Main')).toBeInTheDocument();
    expect(within(dlg).getByText('Head office')).toBeInTheDocument();
  });

  it('shows an error inline and exports the loaded lines', async () => {
    getAccountLines.mockImplementationOnce(fail);
    renderAt('/accounts/ledger/a1');
    expect(await screen.findByRole('alert')).toHaveTextContent('Too slow');
    getAccountLines.mockImplementation(() => ok({ ...PAGE1, nextCursor: null }));
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    await screen.findByTestId('gl-closing');
    fireEvent.click(screen.getByRole('button', { name: 'Excel (CSV)' }));
    const [filename, spec] = exportMock.downloadReportCsv.mock.calls[0];
    expect(filename).toBe('ledger_1010_2026-12-01_2026-12-17.csv');
    expect(spec.sections[0].rows[0][1]).toBe('Opening balance');
    expect(spec.sections[0].rows.at(-1)).toEqual(['', 'Closing balance', '', '', '', 1500]);
  });

  it('says not started on an account', async () => {
    getAccountLines.mockImplementation(() => ok({ started: false }));
    renderAt('/accounts/ledger/a1');
    expect(await screen.findByText('Ledger has not started yet')).toBeInTheDocument();
  });
});
