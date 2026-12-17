import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import DayClosePage from '../pages/dayclose/DayClosePage';
import CloseRecord from '../pages/dayclose/CloseRecord';
import { closeSummaryRows, closeSummaryText } from '../pages/dayclose/closeShare';
import * as dayCloseService from '../services/dayCloseService';
import { getLedgerStatus } from '../services/ledgerService';
import { getAllMoneyAccounts, getPickerAccounts } from '../services/moneyAccountService';

let mockUser;
let mockPermissions;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: mockPermissions, permissionsLoading: false }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../services/accountService', () => ({
  getAccountProfile: vi.fn(() => Promise.resolve({ data: { data: { organization: { name: 'Ali Traders' } } } })),
}));
vi.mock('../services/dayCloseService', () => ({ getExpectedCash: vi.fn(), closeDay: vi.fn(), getDayCloses: vi.fn() }));
vi.mock('../services/ledgerService', async (importOriginal) => ({ ...(await importOriginal()), getLedgerStatus: vi.fn() }));
vi.mock('../services/moneyAccountService', async (importOriginal) => ({
  ...(await importOriginal()),
  getPickerAccounts: vi.fn(),
  getAllMoneyAccounts: vi.fn(),
}));

const ok = (data) => Promise.resolve({ data: { success: true, data } });
const today = new Date();
const pad = (n) => String(n).padStart(2, '0');
const TODAY = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

const EXPECTED = {
  expectedCash: 12500,
  breakdown: { cashSales: 13000, cashRefunds: 1000, customerPaymentsCash: 500 },
  detail: { cashSaleCount: 7, creditSalesUpfront: 0, refundCount: 1, customerPaymentCount: 1 },
  expensesIncluded: true,
  openingSuggested: null,
  openingFrom: null,
  reasonRequiredAbove: 500,
};
const BRANCHES = [
  { _id: 'b1', name: 'Lahore', isActive: true },
  { _id: 'b2', name: 'Multan', isActive: true },
];
// The server lists "Cash with owner" first for purpose=handover
const HANDOVER = [
  { _id: 'own1', name: 'Cash with owner', moneyKind: 'cash', branchId: null, isDrawer: false },
  { _id: 'hbl1', name: 'HBL Bank', moneyKind: 'bank', branchId: null, isDrawer: false },
];

function renderPage({ ownBranch = null, selectedBranchId = 'b1' } = {}) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider value={{ branches: BRANCHES, selectedBranchId, setSelectedBranchId: () => {}, ownBranch }}>
        <MemoryRouter>
          <DayClosePage />
        </MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}

const asOwner = () => {
  mockUser = { id: 'o1', role: 'admin' };
  mockPermissions = {};
};
const asManager = () => {
  mockUser = { id: 'm1', role: 'manager', branchId: 'b1' };
  mockPermissions = { dayClose: { view: true, close: true } };
};
const typeIn = (el, value) => fireEvent.change(el, { target: { value } });
async function fill({ counted = '14500', left = '1000' } = {}) {
  await screen.findByTestId('expected-cash');
  typeIn(screen.getByRole('textbox', { name: /Cash at start of day/ }), '2000');
  typeIn(screen.getByRole('textbox', { name: 'Cash in the drawer' }), counted);
  typeIn(screen.getByRole('textbox', { name: /Leave in drawer for tomorrow/ }), left);
}
const closeIt = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Close the day' }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Yes, close the day' }));
};

beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  await act(() => setLanguage('en'));
  asOwner();
  dayCloseService.getExpectedCash.mockImplementation(() => ok(EXPECTED));
  dayCloseService.closeDay.mockImplementation((body) => ok({ id: 'x1', branchId: 'b1', date: body.date, expectedCash: 0, countedCash: body.countedCash, difference: 0, closedAt: new Date().toISOString() }));
  dayCloseService.getDayCloses.mockImplementation(({ month }) => ok({ month, today: TODAY, closes: [], unclosedDays: [] }));
  getLedgerStatus.mockImplementation(() => ok({ started: true, startedAt: '2026-12-01T00:00:00Z', startDate: '2026-12-01', openingPending: false }));
  getPickerAccounts.mockImplementation(() => ok(HANDOVER));
  getAllMoneyAccounts.mockImplementation(() => ok([{ _id: 'hbl1', name: 'HBL Bank', moneyKind: 'bank', branchId: null, isActive: true }]));
});

describe('Close the day: "Cash handed to"', () => {
  it('the owner, with the ledger started and cash handed over, picks the account; it is sent when not the default', async () => {
    renderPage();
    await fill();
    const select = await screen.findByRole('combobox', { name: /Cash handed to/ });
    expect(getPickerAccounts).toHaveBeenCalledWith('b1', { purpose: 'handover' });
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Cash with owner', 'HBL Bank']);
    expect(select).toHaveValue('');
    fireEvent.change(select, { target: { value: 'hbl1' } });
    await closeIt();
    await waitFor(() => expect(dayCloseService.closeDay).toHaveBeenCalled());
    expect(dayCloseService.closeDay.mock.calls[0][0]).toMatchObject({ branchId: 'b1', countedCash: 14500, leftInDrawer: 1000, handedToAccountId: 'hbl1' });
  });

  it('the default (Cash with owner) sends nothing', async () => {
    renderPage();
    await fill();
    await screen.findByRole('combobox', { name: /Cash handed to/ });
    await closeIt();
    await waitFor(() => expect(dayCloseService.closeDay).toHaveBeenCalled());
    expect(dayCloseService.closeDay.mock.calls[0][0]).not.toHaveProperty('handedToAccountId');
  });

  it('is hidden when nothing is handed over (everything stays in the drawer)', async () => {
    renderPage();
    await fill({ counted: '14500', left: '14500' });
    await waitFor(() => expect(getLedgerStatus).toHaveBeenCalled());
    expect(screen.getByTestId('handover')).toHaveTextContent('Rs. 0');
    expect(screen.queryByTestId('handed-to')).not.toBeInTheDocument();
    expect(getPickerAccounts).not.toHaveBeenCalled();
  });

  it('is hidden before the ledger has started', async () => {
    getLedgerStatus.mockImplementation(() => ok({ started: false, startedAt: null, startDate: null, openingPending: false }));
    renderPage();
    await fill();
    await waitFor(() => expect(getLedgerStatus).toHaveBeenCalled());
    expect(screen.queryByTestId('handed-to')).not.toBeInTheDocument();
    expect(getPickerAccounts).not.toHaveBeenCalled();
    await closeIt();
    await waitFor(() => expect(dayCloseService.closeDay).toHaveBeenCalled());
    expect(dayCloseService.closeDay.mock.calls[0][0]).not.toHaveProperty('handedToAccountId');
  });

  it('a manager never sees it (and never asks for the ledger status)', async () => {
    asManager();
    renderPage({ ownBranch: { id: 'b1', name: 'Lahore' } });
    await fill();
    expect(screen.queryByTestId('handed-to')).not.toBeInTheDocument();
    expect(getLedgerStatus).not.toHaveBeenCalled();
    expect(getPickerAccounts).not.toHaveBeenCalled();
  });
});

describe('A saved close shows where the cash went', () => {
  const close = {
    id: 'x1', branchId: 'b1', date: '2026-12-16', expectedCash: 14500, countedCash: 14500, difference: 0,
    openingCash: 2000, leftInDrawer: 1000, handedOver: 13500, handedToAccountId: 'hbl1', status: 'approved', closedAt: '2026-12-16T18:00:00Z',
  };
  const renderRecord = (c) =>
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <CloseRecord close={c} dayLabel="Wed 16 Dec" branchName="Lahore" isOwner />
        </MemoryRouter>
      </QueryClientProvider>
    );

  it('in the record, only when set', async () => {
    renderRecord(close);
    expect(await screen.findByTestId('record-handed-to')).toHaveTextContent('Cash handed to: HBL Bank');
  });

  it('not when it is the default (nothing set)', async () => {
    renderRecord({ ...close, handedToAccountId: null });
    await screen.findByTestId('record-drawer');
    expect(screen.queryByTestId('record-handed-to')).not.toBeInTheDocument();
    expect(getAllMoneyAccounts).not.toHaveBeenCalled();
  });

  it('in the print and WhatsApp text, only when set', () => {
    const t = (k) => ({ 'dayClose.handedTo.record': 'Cash handed to' })[k] ?? k;
    const money = (v) => `Rs. ${v}`;
    const withName = closeSummaryRows(close, { t, money, handedToName: 'HBL Bank' });
    expect(withName.find((r) => r.key === 'handedTo')).toMatchObject({ label: 'Cash handed to', value: 'HBL Bank' });
    expect(closeSummaryText(withName)).toContain('Cash handed to: HBL Bank');
    expect(closeSummaryRows({ ...close, handedToAccountId: null }, { t, money, handedToName: 'HBL Bank' }).some((r) => r.key === 'handedTo')).toBe(false);
  });
});
