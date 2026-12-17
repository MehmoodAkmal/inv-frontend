import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import StockInPage from '../pages/stock/stockin/StockInPage';
import { getLedgerStatus } from '../services/ledgerService';
import { getPickerAccounts } from '../services/moneyAccountService';

let mockUser;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: {}, permissionsLoading: false }),
}));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('../services/ledgerService', async (importOriginal) => ({ ...(await importOriginal()), getLedgerStatus: vi.fn() }));
vi.mock('../services/moneyAccountService', async (importOriginal) => ({ ...(await importOriginal()), getPickerAccounts: vi.fn() }));
vi.mock('../services/stockService', () => ({ addStock: vi.fn(() => Promise.resolve({ data: { data: {} } })) }));
vi.mock('../services/supplierService', () => ({
  getSuppliers: vi.fn(() => Promise.resolve({ data: { data: [{ _id: 's1', name: 'Punjab Seeds', currentBalance: 1000, isActive: true }] } })),
}));
vi.mock('../services/itemService', () => ({
  getItems: vi.fn(() => Promise.resolve({ data: { data: [{ _id: 'i1', name: 'Maize Seed', sku: 'S1', costPrice: 850, sellingPrice: 1020 }] } })),
}));

const ok = (data) => Promise.resolve({ data: { success: true, data } });
const BRANCHES = [{ _id: 'b1', name: 'Lahore', isActive: true }, { _id: 'b2', name: 'Multan', isActive: true }];
const DRAWER = { _id: 'd1', name: 'Cash drawer', moneyKind: 'cash', isDrawer: true };
const JAZZ = { _id: 'j1', name: 'Shop JazzCash', moneyKind: 'jazzcash', isDrawer: false };

function renderPage(path = '/stock/in') {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider value={{ branches: BRANCHES, selectedBranchId: 'b1', setSelectedBranchId: () => {}, ownBranch: null }}>
        <MemoryRouter initialEntries={[path]}>
          <StockInPage />
        </MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}

const started = (value) => getLedgerStatus.mockImplementation(() => ok({ started: value, startedAt: null, startDate: null, openingPending: false }));

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
  mockUser = { id: 'o1', role: 'admin' };
  getPickerAccounts.mockImplementation(() => ok([DRAWER, JAZZ]));
  started(true);
});

describe('Stock in after go-live, with no supplier', () => {
  it('relabels the drawer chip "Not paid from shop money" and explains it', async () => {
    renderPage();
    expect(await screen.findByLabelText('Not paid from shop money')).toBeChecked();
    expect(screen.queryByLabelText('Cash (drawer)')).not.toBeInTheDocument();
    expect(screen.getByTestId('owner-money-hint')).toHaveTextContent('booked as your own money put into the business');
  });

  it('the hint goes away when a bank or wallet is chosen', async () => {
    renderPage();
    fireEvent.click(await screen.findByLabelText('Shop JazzCash'));
    expect(screen.queryByTestId('owner-money-hint')).not.toBeInTheDocument();
  });
});

describe('Stock in elsewhere: nothing changes', () => {
  it('before go-live: the usual "Cash (drawer)" chip and no hint', async () => {
    started(false);
    renderPage();
    expect(await screen.findByLabelText('Cash (drawer)')).toBeChecked();
    await waitFor(() => expect(getLedgerStatus).toHaveBeenCalled());
    expect(screen.queryByLabelText('Not paid from shop money')).not.toBeInTheDocument();
    expect(screen.queryByTestId('owner-money-hint')).not.toBeInTheDocument();
  });

  it('with a supplier and something paid now, even after go-live: "Cash (drawer)"', async () => {
    renderPage('/stock/in?supplier=s1');
    await screen.findByTestId('chosen-supplier');
    fireEvent.change(screen.getByRole('textbox', { name: /Paid now/ }), { target: { value: '500' } });
    expect(await screen.findByLabelText('Cash (drawer)')).toBeChecked();
    expect(screen.queryByTestId('owner-money-hint')).not.toBeInTheDocument();
  });
});
