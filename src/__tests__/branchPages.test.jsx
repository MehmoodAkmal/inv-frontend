import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import BranchPage from '../pages/branches/BranchPage';
import BranchesPage from '../pages/branches/BranchesPage';
import { BranchSelectionContext } from '../navigation/branchSelection';
import { setLanguage } from '../i18n';
import { chooseRowAction } from '../test/rowActions';
import { planUsage, splitTransfers, stockValue } from '../pages/branches/branchUtils';
import { deactivateBranch } from '../services/branchService';

let mockUser;
let mockPermissions;
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: mockPermissions, permissionsLoading: false }),
}));

const ok = (data, extra = {}) => Promise.resolve({ data: { success: true, data, ...extra } });
const BRANCHES = [
  { _id: 'b1', name: 'Lahore', address: 'Main Market', isActive: true, createdAt: '2024-01-01' },
  { _id: 'b2', name: 'Multan', address: '', isActive: true, createdAt: '2024-02-01' },
  { _id: 'b3', name: 'Old Godown', isActive: false, createdAt: '2024-03-01' },
];

vi.mock('../services/branchService', () => ({
  getBranchById: vi.fn((id) => {
    const b = [
      { _id: 'b1', name: 'Lahore', address: 'Main Market', isActive: true, createdAt: '2024-01-01' },
      { _id: 'b2', name: 'Multan', isActive: true, createdAt: '2024-02-01' },
    ].find((x) => x._id === id);
    return b ? Promise.resolve({ data: { data: b } }) : Promise.reject({ response: { status: 404 } });
  }),
  getBranches: vi.fn(() =>
    Promise.resolve({
      data: {
        data: [
          { _id: 'b1', name: 'Lahore', address: 'Main Market', isActive: true, createdAt: '2024-01-01' },
          { _id: 'b2', name: 'Multan', address: '', isActive: true, createdAt: '2024-02-01' },
          { _id: 'b3', name: 'Old Godown', isActive: false, createdAt: '2024-03-01' },
        ],
      },
    })
  ),
  createBranch: vi.fn(),
  updateBranch: vi.fn(),
  deactivateBranch: vi.fn(),
}));
vi.mock('../services/accountService', () => ({
  getAccountProfile: vi.fn(() => ok({ organization: { maxBranches: 2 } })),
}));
vi.mock('../services/reportService', () => ({
  getDashboardSummary: vi.fn(() =>
    ok({ today: { totalAmount: 12000, cashSales: 9000, creditSales: 3000, saleCount: 4 }, yesterday: { totalAmount: 10000 } })
  ),
  getProfitLoss: vi.fn(({ startDate }) =>
    ok(
      startDate.endsWith('-01') && new Date(startDate).getMonth() === new Date().getMonth()
        ? { totalRevenue: 90000, totalCOGS: 60000, grossProfit: 30000, totalExpenses: 5000, totalSalaries: 5000, netProfit: 20000 }
        : { totalRevenue: 80000, totalCOGS: 55000, grossProfit: 25000, totalExpenses: 5000, totalSalaries: 5000, netProfit: 15000 }
    )
  ),
  getLowStock: vi.fn((params = {}) =>
    ok(
      params.branchId
        ? ['A', 'B', 'C', 'D', 'E', 'F'].map((n, i) => ({ itemId: `i${i}`, itemName: `Item ${n}`, currentQuantity: 6 - i, reorderLevel: 10 }))
        : [{ branchId: 'b1' }, { branchId: 'b1' }, { branchId: 'b2' }]
    )
  ),
  getBranchComparison: vi.fn(({ startDate, endDate }) =>
    ok({
      branches: [
        { branchId: 'b1', totalRevenue: startDate === endDate ? 12000 : 90000 },
        { branchId: 'b2', totalRevenue: startDate === endDate ? 0 : 20000 },
      ],
    })
  ),
}));
vi.mock('../services/stockService', () => ({
  getStock: vi.fn(() =>
    ok([
      { quantity: 10, itemId: { costPrice: 100 } },
      { quantity: 2, itemId: { costPrice: 2500 } },
    ])
  ),
}));
vi.mock('../services/staffService', () => ({
  getStaff: vi.fn(() =>
    ok([
      { _id: 'u1', firstName: 'Bilal', lastName: 'Ahmed', email: 'bilal@x.test', role: 'cashier', isActive: true, branchId: { _id: 'b1' } },
      { _id: 'u2', firstName: 'Gone', lastName: 'Person', email: 'g@x.test', role: 'cashier', isActive: false, branchId: { _id: 'b1' } },
    ])
  ),
}));
vi.mock('../services/saleService', () => ({
  getSales: vi.fn(() =>
    ok([{ _id: 's1', branchId: 'b1', paymentType: 'cash', totalAmount: 3450, createdAt: new Date().toISOString(), items: [{ itemName: 'Urea' }] }])
  ),
}));
vi.mock('../services/transferService', () => ({
  getTransfers: vi.fn(() =>
    ok([
      { _id: 't1', transferNumber: 'TRF-1', fromBranchId: { _id: 'b2', name: 'Multan' }, toBranchId: { _id: 'b1', name: 'Lahore' }, items: [{}, {}] },
      { _id: 't2', transferNumber: 'TRF-2', fromBranchId: { _id: 'b1', name: 'Lahore' }, toBranchId: { _id: 'b2', name: 'Multan' }, items: [{}] },
    ])
  ),
}));

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function renderAt(path, { setSelectedBranchId = vi.fn(), ownBranch = null } = {}) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider
        value={{ branches: BRANCHES, selectedBranchId: 'all', setSelectedBranchId, ownBranch, reloadBranches: vi.fn() }}
      >
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/branches" element={<BranchesPage />} />
            <Route path="/branches/:id" element={<BranchPage />} />
          </Routes>
          <Where />
        </MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
  return { setSelectedBranchId };
}

describe('Branch page', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await act(() => setLanguage('en'));
  });

  it('shows the owner today, the month, stock, staff, latest sales and transfers, and picks the branch in the top bar', async () => {
    mockUser = { id: 'o1', role: 'admin' };
    mockPermissions = null;
    const { setSelectedBranchId } = renderAt('/branches/b1');

    expect(await screen.findByRole('heading', { name: 'Lahore' })).toBeInTheDocument();
    expect(screen.getByText('Main Market')).toBeInTheDocument();
    expect(setSelectedBranchId).toHaveBeenCalledWith('b1');

    expect(await screen.findByText('Rs. 12,000')).toBeInTheDocument(); // today
    expect(await screen.findByText('Rs. 20,000')).toBeInTheDocument(); // month net profit
    expect(await screen.findByText('Rs. 6,000')).toBeInTheDocument(); // stock value 10×100 + 2×2500

    // five lowest items only, lowest first
    expect(await screen.findByText('Running low (6)')).toBeInTheDocument();
    expect(screen.getByText('Item F')).toBeInTheDocument();
    expect(screen.queryByText('Item A')).not.toBeInTheDocument();

    expect(await screen.findByText('Bilal Ahmed')).toBeInTheDocument();
    expect(screen.queryByText('Gone Person')).not.toBeInTheDocument();
    expect(await screen.findByText('From Multan')).toBeInTheDocument();
    expect(screen.getByText('To Multan')).toBeInTheDocument();
    expect(await screen.findByText('Urea')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: "Open this branch's report" })).toHaveAttribute('href', '/reports/profit-loss?branch=b1');
    expect(screen.getByRole('link', { name: 'See all stock' })).toHaveAttribute('href', '/stock');
  });

  it('sends a manager to their own branch and hides the staff list', async () => {
    mockUser = { id: 'm1', role: 'manager', branchId: 'b2' };
    mockPermissions = { reports: { dashboard: true, profitLoss: true, lowStock: true }, stock: { view: true }, sales: { view: true }, transfers: { view: true } };
    renderAt('/branches/b1', { ownBranch: { id: 'b2', name: 'Multan' } });

    expect(await screen.findByRole('heading', { name: 'Multan' })).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent('/branches/b2');
    expect(screen.queryByText('Staff on this branch')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Open another branch' })).not.toBeInTheDocument();
  });

  it('explains when a branch cannot be opened', async () => {
    mockUser = { id: 'o1', role: 'admin' };
    renderAt('/branches/nope');
    expect(await screen.findByText("We couldn't open this branch")).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Branches' })).toHaveAttribute('href', '/branches');
  });
});

describe('Branches list', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await act(() => setLanguage('en'));
  });

  it('shows a card per open branch with its numbers, the closed ones apart, and the plan limit', async () => {
    mockUser = { id: 'o1', role: 'admin' };
    renderAt('/branches');
    expect(await screen.findByText('2 of 2 branches used')).toBeInTheDocument();
    expect(screen.getByText('You have used all branches on your plan')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add branch' })).toBeDisabled();

    const lahore = (await screen.findByRole('link', { name: 'Lahore' })).closest('li');
    expect(within(lahore).getByText('Rs. 12,000')).toBeInTheDocument();
    expect(within(lahore).getByText('Rs. 90,000')).toBeInTheDocument();
    expect(await within(lahore).findByText('2 items')).toBeInTheDocument();
    expect(within(lahore).getByText('1 person')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Closed branches' })).toBeInTheDocument();
    expect(screen.getByText('Old Godown').closest('li')).toHaveTextContent('Closed');
  });

  it('shows a failed close inside the confirm dialog, and a fresh dialog starts clean', async () => {
    mockUser = { id: 'o1', role: 'admin' };
    deactivateBranch.mockImplementationOnce(() =>
      Promise.reject({ response: { status: 400, data: { message: 'Lahore still has stock' } } })
    );
    renderAt('/branches');
    const lahore = (await screen.findByRole('link', { name: 'Lahore' })).closest('li');
    await chooseRowAction(within(lahore).getByRole('button', { name: 'More actions for Lahore' }), 'Close branch');
    const dialog = await screen.findByRole('dialog', { name: 'Close Lahore?' });
    // Focus moves into the confirm dialog, not back to ⋮
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close branch' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Lahore still has stock');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Go back' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await chooseRowAction(within(lahore).getByRole('button', { name: 'More actions for Lahore' }), 'Close branch');
    expect(within(await screen.findByRole('dialog')).queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('branch helpers', () => {
  it('works out plan use, stock value and transfer direction', () => {
    expect(planUsage(BRANCHES, 3)).toEqual({ used: 2, max: 3, full: false });
    expect(planUsage(BRANCHES, 2).full).toBe(true);
    expect(stockValue([{ quantity: 3, itemId: { costPrice: 10 } }, { quantity: 1, itemId: null }])).toBe(30);
    const s = splitTransfers([{ fromBranchId: 'b1', toBranchId: { _id: 'b2' } }], 'b2');
    expect([s.incoming.length, s.outgoing.length]).toEqual([1, 0]);
  });
});
