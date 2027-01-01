import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import BranchPage from '../pages/branches/BranchPage';
import BranchesPage from '../pages/branches/BranchesPage';
import { BranchSelectionContext } from '../navigation/branchSelection';
import { setLanguage } from '../i18n';
import { chooseRowAction } from '../test/rowActions';
import { planUsage, splitTransfers, stockValue } from '../pages/branches/branchUtils';
import { createBranch, deactivateBranch, getCloseCheck, reopenBranch } from '../services/branchService';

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
  getCloseCheck: vi.fn(() => Promise.resolve({ data: { success: true, data: { canClose: true, blockers: [], warnings: [] } } })),
  reopenBranch: vi.fn(),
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

// On the 1st of a month "today" and "this month" are the same day, so the mock below
// could not tell the two requests apart. Pin the date to the middle of a month.
beforeAll(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T10:00:00') }));
afterAll(() => vi.useRealTimers());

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
    // The dialog first asks what is left in the branch; with nothing left, Close is on
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Close branch' })).toBeEnabled());
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close branch' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Lahore still has stock');

    fireEvent.click(within(dialog).getByRole('button', { name: 'Go back' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await chooseRowAction(within(lahore).getByRole('button', { name: 'More actions for Lahore' }), 'Close branch');
    expect(within(await screen.findByRole('dialog')).queryByRole('alert')).not.toBeInTheDocument();
  });
});

const check = (blockers = [], warnings = []) =>
  Promise.resolve({ data: { success: true, data: { canClose: blockers.length === 0, blockers, warnings } } });
const failWith = (status, data) => Promise.reject({ response: { status, data: { success: false, ...data } } });

describe('Close a branch: what is still inside (item 1)', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockUser = { id: 'o1', role: 'admin' };
    await act(() => setLanguage('en'));
  });

  async function openCloseDialog() {
    renderAt('/branches');
    const lahore = (await screen.findByRole('link', { name: 'Lahore' })).closest('li');
    await chooseRowAction(within(lahore).getByRole('button', { name: 'More actions for Lahore' }), 'Close branch');
    return screen.findByRole('dialog', { name: 'Close Lahore?' });
  }

  it('lists every blocker in plain words, with links, and keeps Close off', async () => {
    getCloseCheck.mockImplementationOnce(() =>
      check([
        { code: 'STOCK', count: 3, quantity: 40.5, text: 'x' },
        { code: 'CASH_IN_DRAWER', amount: 1500, text: 'x' },
        { code: 'TRANSFERS_IN_TRANSIT', count: 2, text: 'x' },
        { code: 'PENDING_DAY_CLOSE', count: 1, text: 'x' },
        { code: 'MONEY_ACCOUNTS', count: 1, amount: 900, accounts: [{ id: 'a1', name: 'JazzCash', amount: 900 }], text: 'x' },
      ])
    );
    const dialog = await openCloseDialog();
    const list = await within(dialog).findByTestId('close-blockers');
    expect(within(list).getAllByRole('listitem')).toHaveLength(5);
    expect(list).toHaveTextContent('Stock is still here: 3 products (40.5 items in total)');
    expect(list).toHaveTextContent('There is Rs. 1,500 in the cash drawer');
    expect(list).toHaveTextContent('2 transfers are still on the road');
    expect(list).toHaveTextContent('1 day close is waiting for the owner');
    expect(list).toHaveTextContent('JazzCash: Rs. 900');
    expect(within(list).getByRole('link', { name: 'Open stock' })).toHaveAttribute('href', '/stock');
    expect(within(list).getByRole('link', { name: 'Open transfers' })).toHaveAttribute('href', '/stock/transfers');
    expect(within(dialog).getByRole('button', { name: 'Close branch' })).toBeDisabled();
    expect(deactivateBranch).not.toHaveBeenCalled();
  });

  it('customer dues are only a warning: Close stays on', async () => {
    getCloseCheck.mockImplementationOnce(() => check([], [{ code: 'CUSTOMER_DUES', count: 4, amount: 8000, text: 'x' }]));
    deactivateBranch.mockImplementationOnce(() => Promise.resolve({ data: { success: true } }));
    const dialog = await openCloseDialog();
    const warn = await within(dialog).findByTestId('close-warnings');
    expect(warn).toHaveTextContent('You still have to receive Rs. 8,000 from 4 customers of this branch');
    const close = within(dialog).getByRole('button', { name: 'Close branch' });
    expect(close).toBeEnabled();
    fireEvent.click(close);
    await waitFor(() => expect(deactivateBranch).toHaveBeenCalledWith('b1'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('says so when nothing is left', async () => {
    const dialog = await openCloseDialog();
    expect(await within(dialog).findByText('Nothing is left in this branch. You can close it.')).toBeInTheDocument();
  });

  it('if something changes before the tap, the 409 fills the same list', async () => {
    deactivateBranch.mockImplementationOnce(() =>
      failWith(409, {
        code: 'BUSINESS_RULE',
        reason: 'BRANCH_NOT_EMPTY',
        message: '"Lahore" cannot be closed yet',
        blockers: [{ code: 'CASH_IN_DRAWER', amount: 200, text: 'x' }],
        warnings: [],
      })
    );
    const dialog = await openCloseDialog();
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Close branch' })).toBeEnabled());
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close branch' }));
    const list = await within(dialog).findByTestId('close-blockers');
    expect(list).toHaveTextContent('There is Rs. 200 in the cash drawer');
    expect(within(dialog).getByRole('button', { name: 'Close branch' })).toBeDisabled();
  });

  it('if the check itself fails, the owner can retry, and Close stays off', async () => {
    getCloseCheck.mockImplementationOnce(() => failWith(500, { message: 'x' }));
    const dialog = await openCloseDialog();
    expect(await within(dialog).findByRole('alert')).toHaveTextContent("We couldn't check this branch");
    expect(within(dialog).getByRole('button', { name: 'Close branch' })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: /try again/i }));
    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Close branch' })).toBeEnabled());
  });
});

describe('Reopen a closed branch', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockUser = { id: 'o1', role: 'admin' };
    await act(() => setLanguage('en'));
  });

  it('a closed card has a Reopen button that reopens it and says so', async () => {
    reopenBranch.mockImplementationOnce(() => Promise.resolve({ data: { success: true, data: {} } }));
    renderAt('/branches');
    const card = (await screen.findByText('Old Godown')).closest('li');
    fireEvent.click(within(card).getByRole('button', { name: 'Reopen' }));
    await waitFor(() => expect(reopenBranch).toHaveBeenCalledWith('b3'));
    // open cards do not have it
    const lahore = (await screen.findByRole('link', { name: 'Lahore' })).closest('li');
    expect(within(lahore).queryByRole('button', { name: 'Reopen' })).not.toBeInTheDocument();
  });

  it('shows why it cannot be reopened (plan full, same name) inline, not in a toast', async () => {
    reopenBranch.mockImplementationOnce(() => failWith(400, { message: 'Branch limit reached. Your plan allows 2 branch(es).' }));
    renderAt('/branches');
    const card = (await screen.findByText('Old Godown')).closest('li');
    fireEvent.click(within(card).getByRole('button', { name: 'Reopen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Branch limit reached');
  });
});

describe('Duplicate branch name (item 15)', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    mockUser = { id: 'o1', role: 'admin' };
    await act(() => setLanguage('en'));
  });

  async function addBranch(name, reason) {
    createBranch.mockImplementationOnce(() =>
      failWith(409, { code: 'DUPLICATE', reason, message: 'exists', errors: { name: 'exists' } })
    );
    renderAt('/branches');
    await screen.findByRole('link', { name: 'Lahore' });
    // plan is full in this fixture: use the edit drawer of a branch instead
    const lahore = screen.getByRole('link', { name: 'Lahore' }).closest('li');
    await chooseRowAction(within(lahore).getByRole('button', { name: 'More actions for Lahore' }), 'Edit branch');
    const drawer = await screen.findByRole('dialog');
    const input = within(drawer).getByLabelText(/Branch name/);
    fireEvent.change(input, { target: { value: name } });
    return drawer;
  }

  it('a taken name is shown under the name field', async () => {
    const { updateBranch } = await import('../services/branchService');
    updateBranch.mockImplementationOnce(() =>
      failWith(409, { code: 'DUPLICATE', reason: 'exists', message: 'exists', errors: { name: 'exists' } })
    );
    const drawer = await addBranch('Multan', 'exists');
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save changes' }));
    const input = within(drawer).getByLabelText(/Branch name/);
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
    expect(within(drawer).getByText('You already have a branch with this name. Use a different name.')).toBeInTheDocument();
  });

  it('a closed branch with that name says to reopen it', async () => {
    const { updateBranch } = await import('../services/branchService');
    updateBranch.mockImplementationOnce(() =>
      failWith(409, { code: 'DUPLICATE', reason: 'exists_inactive', message: 'exists', errors: { name: 'exists' } })
    );
    const drawer = await addBranch('Old Godown', 'exists_inactive');
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save changes' }));
    expect(await within(drawer).findByText(/A closed branch has this name\. Reopen it/)).toBeInTheDocument();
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
