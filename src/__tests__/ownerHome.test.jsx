import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, within, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import OwnerHome from '../pages/home/OwnerHome';
import { monthToDateRanges, incomingTransfers } from '../pages/home/useOwnerHomeData';
import { BranchSelectionContext } from '../navigation/branchSelection';
import { percentChange } from '../pages/home/homeUtils';
import { setLanguage } from '../i18n';
import * as reportService from '../services/reportService';
import * as dayCloseService from '../services/dayCloseService';
import * as saleService from '../services/saleService';
import { reviewQueueSummary } from '../pages/sales/review/reviewUtils';
import { refreshAfterSale } from '../utils/salesChanged';
import { bigDifferenceCloses } from '../pages/dayclose/dayCloseUtils';

let mockUser;
let mockPermissions;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: mockPermissions, permissionsLoading: false }),
}));

const ok = (data) => Promise.resolve({ data: { success: true, data } });

vi.mock('../services/reportService', () => ({
  getHomeBalances: vi.fn(() => ok({ branchId: null, toReceive: { amount: 45000, customers: 12 }, toPay: { amount: 30000, allBranches: true }, stockValue: { amount: 820000 } })),
  getMonthCloseStatus: vi.fn(() =>
    ok({ lastClosed: null, nextToClose: { year: 2026, month: 11, key: '2026-11', label: 'November 2026', canClose: true } })
  ),
  getDashboardSummary: vi.fn(() =>
    ok({
      today: { totalAmount: 12000, cashSales: 9000, creditSales: 3000, saleCount: 4 },
      yesterday: { totalAmount: 10000 },
      thisMonth: { totalAmount: 90000, saleCount: 40 },
      trend7Days: Array.from({ length: 7 }, (_, i) => ({
        date: `2026-11-2${i + 1}`,
        total: 1000 * (i + 1),
        cash: 800 * (i + 1),
        credit: 200 * (i + 1),
      })),
      lowStockItemCount: 3,
      outstandingCreditTotal: 45000,
    })
  ),
  getProfitLoss: vi.fn(() =>
    ok({ totalRevenue: 90000, totalCOGS: 60000, grossProfit: 30000, totalExpenses: 8000, totalSalaries: 12000, netProfit: 10000 })
  ),
  getLowStock: vi.fn(() => ok([{ itemName: 'Urea 50kg', currentQuantity: 0, branchName: 'Multan' }])),
  getBranchComparison: vi.fn(({ startDate, endDate }) =>
    ok({
      branches:
        startDate === endDate
          ? [
              { branchId: 'b1', branchName: 'Lahore', totalRevenue: 12000, saleCount: 4 },
              { branchId: 'b2', branchName: 'Multan', totalRevenue: 0, saleCount: 0 },
            ]
          : [
              { branchId: 'b1', branchName: 'Lahore', totalRevenue: 70000, netProfit: 9000 },
              { branchId: 'b2', branchName: 'Multan', totalRevenue: 20000, netProfit: -2000 },
            ],
    })
  ),
}));
vi.mock('../services/paymentService', () => ({
  getOutstandingBalance: vi.fn(() => ok([{ _id: 'c1', name: 'Tariq Farms', currentBalance: 30000 }])),
}));
vi.mock('../services/branchService', () => ({
  getBranchDirectory: vi.fn(() => Promise.resolve({ data: { data: [] } })),
  getBranches: vi.fn(() =>
    ok([
      { _id: 'b1', name: 'Lahore', isActive: true, createdAt: '2024-01-01' },
      { _id: 'b2', name: 'Multan', isActive: true, createdAt: '2024-02-01' },
    ])
  ),
}));
let mockReview = { data: [], total: 0 };
vi.mock('../services/saleService', () => ({
  getSalesForReview: vi.fn(() =>
    Promise.resolve({ data: { data: mockReview.data, pagination: { total: mockReview.total } } })
  ),
  getSales: vi.fn(() =>
    ok([
      {
        _id: 's1',
        branchId: 'b1',
        paymentType: 'cash',
        totalAmount: 3450,
        createdAt: new Date().toISOString(),
        items: [{ itemName: 'Fungicide 500g' }, { itemName: 'Seed' }],
      },
    ])
  ),
}));

vi.mock('../services/transferService', () => ({
  getTransfers: vi.fn(() =>
    ok([
      { _id: 't1', transferNumber: 'TRF-1', fromBranchId: { _id: 'b1', name: 'Lahore' }, toBranchId: { _id: 'b2', name: 'Multan' } },
    ])
  ),
}));
vi.mock('../services/adjustmentService', () => ({
  getAdjustments: vi.fn(() => Promise.resolve({ data: { data: [], pagination: { total: 2 } } })),
}));
vi.mock('../services/setupService', () => ({
  getSetupStatus: vi.fn(() => ok({ complete: true, steps: [] })),
}));
let mockPendingCloses = [];
vi.mock('../services/dayCloseService', () => ({
  getDayCloses: vi.fn(({ month }) => Promise.resolve({ data: { data: { month, closes: [], unclosedDays: [] } } })),
  getPendingCloses: vi.fn(() => Promise.resolve({ data: { data: { closes: mockPendingCloses } } })),
}));
vi.mock('../services/stockCountService', () => ({
  getStockCounts: vi.fn(() => Promise.resolve({ data: { data: [], pagination: { total: 1 } } })),
}));

const TWO_BRANCHES = [
  { _id: 'b1', name: 'Lahore', isActive: true },
  { _id: 'b2', name: 'Multan', isActive: true },
];

const renderHome = (
  selectedBranchId = 'all',
  { branches = TWO_BRANCHES, branchesStatus = 'ready', client = new QueryClient({ defaultOptions: { queries: { retry: false } } }) } = {}
) =>
  render(
    <QueryClientProvider client={client}>
      <BranchSelectionContext.Provider
        value={{ branches, branchesStatus, selectedBranchId, setSelectedBranchId: () => {}, ownBranch: null }}
      >
        <MemoryRouter>
          <OwnerHome />
        </MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );

describe('OwnerHome', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await act(() => setLanguage('en'));
  });

  it('shows today, the to-do list, every branch, the month and recent sales to the owner', async () => {
    mockUser = { id: 'u1', firstName: 'Ali', role: 'admin' };
    mockPermissions = null;
    renderHome();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ali');
    const till = await screen.findByRole('region', { name: "Today's till" });
    expect(await within(till).findByText(/12,000/)).toBeInTheDocument();
    expect(within(till).getByText('20% vs yesterday')).toBeInTheDocument();

    expect(await screen.findByText('3 items are running low')).toBeInTheDocument();
    // The money to receive has its own card now, and is not repeated in the to-do list
    expect(await screen.findByRole('link', { name: /^To receive from customers/ })).toHaveTextContent('Rs. 45,000');
    expect(screen.queryByText(/You have .* to receive from customers/)).not.toBeInTheDocument();
    expect(await screen.findByText('1 branch has no sale yet today')).toBeInTheDocument();
    // A finished month the owner can close
    expect(await screen.findByText('Close November 2026')).toBeInTheDocument();

    const branches = screen.getByRole('region', { name: 'Branches today' });
    expect(await within(branches).findByText('Lahore')).toBeInTheDocument();
    expect(within(branches).getByText('Multan')).toBeInTheDocument();

    expect(await screen.findByText('Fungicide 500g')).toBeInTheDocument();
    // One "New sale" on the page: it is among the quick buttons, under the greeting and above the till
    const actions = screen.getByRole('navigation', { name: 'Quick actions' });
    expect(within(actions).getByRole('link', { name: 'New sale' })).toHaveAttribute('href', '/pos');
    expect(screen.getAllByRole('link', { name: 'New sale' })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 }).compareDocumentPosition(actions)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(actions.compareDocumentPosition(till)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it('hides owner-only parts and profit figures from a manager without those rights', async () => {
    mockUser = { id: 'u2', firstName: 'Bilal', role: 'manager', branchId: 'b1' };
    mockPermissions = { reports: { dashboard: true, profitLoss: false, lowStock: true }, sales: { view: true, create: true } };
    renderHome();

    expect(await screen.findByRole('region', { name: "Today's till" })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Branches today' })).not.toBeInTheDocument();
    expect(await screen.findByText("You don't have access to profit figures.")).toBeInTheDocument();
    expect(reportService.getBranchComparison).not.toHaveBeenCalled();
    expect(reportService.getProfitLoss).not.toHaveBeenCalled();
    expect(reportService.getMonthCloseStatus).not.toHaveBeenCalled();
    expect(screen.queryByText('Close November 2026')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Stock in' })).not.toBeInTheDocument();
  });
});

describe('OwnerHome and the top-bar branch choice', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await act(() => setLanguage('en'));
  });

  it('asks every query for the chosen branch and hides the branches strip', async () => {
    mockUser = { id: 'u1', firstName: 'Ali', role: 'admin' };
    mockPermissions = null;
    renderHome('b1');

    expect(await screen.findByRole('region', { name: "Today's till" })).toBeInTheDocument();
    expect(reportService.getDashboardSummary).toHaveBeenCalledWith({ branchId: 'b1' });
    expect(reportService.getLowStock).toHaveBeenCalledWith({ branchId: 'b1' });
    expect(reportService.getProfitLoss).toHaveBeenCalledWith(expect.objectContaining({ branchId: 'b1' }));
    expect(screen.queryByRole('region', { name: 'Branches today' })).not.toBeInTheDocument();
    // Lahore sends, it does not receive: nothing to book in for b1
    expect(screen.queryByText(/waiting to be received/)).not.toBeInTheDocument();
  });

  it('asks for all branches when none is chosen and lists stock work waiting for the owner', async () => {
    mockUser = { id: 'u1', firstName: 'Ali', role: 'admin' };
    mockPermissions = null;
    renderHome('all');

    expect(await screen.findByText('1 transfer waiting to be received')).toBeInTheDocument();
    expect(await screen.findByText('2 stock corrections need your OK')).toBeInTheDocument();
    expect(await screen.findByText('1 stock count needs your OK')).toBeInTheDocument();
    expect(reportService.getDashboardSummary).toHaveBeenCalledWith({});
    expect(screen.getAllByRole('link', { name: 'Review' }).map((a) => a.getAttribute('href'))).toEqual([
      '/stock/adjustments?status=pending',
      '/stock/counts?status=submitted',
    ]);
  });

  it('hides "Branches today" for a shop with one open branch and never asks for the comparison', async () => {
    mockUser = { id: 'u1', firstName: 'Ali', role: 'admin' };
    mockPermissions = null;
    renderHome('all', {
      branches: [
        { _id: 'b1', name: 'Lahore', isActive: true },
        { _id: 'b2', name: 'Multan', isActive: false },
      ],
    });

    expect(await screen.findByText('3 items are running low')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Branches today' })).not.toBeInTheDocument();
    expect(screen.queryByText(/has no sale yet today/)).not.toBeInTheDocument();
    expect(reportService.getBranchComparison).not.toHaveBeenCalled();
  });

  it('shows the branches strip for a shop with two open branches', async () => {
    mockUser = { id: 'u1', firstName: 'Ali', role: 'admin' };
    mockPermissions = null;
    renderHome('all');

    const strip = await screen.findByRole('region', { name: 'Branches today' });
    expect(await within(strip).findByText('Lahore')).toBeInTheDocument();
    expect(reportService.getBranchComparison).toHaveBeenCalled();
  });

  it('shows no branches strip (not even its skeleton) while branches load', async () => {
    mockUser = { id: 'u1', firstName: 'Ali', role: 'admin' };
    mockPermissions = null;
    renderHome('all', { branches: [], branchesStatus: 'loading' });

    expect(await screen.findByText('3 items are running low')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Branches today' })).not.toBeInTheDocument();
    expect(reportService.getBranchComparison).not.toHaveBeenCalled();
  });

  it('counts only transfers coming into the given branch', () => {
    const list = [
      { toBranchId: { _id: 'b2' } },
      { toBranchId: 'b1' },
      { toBranchId: { _id: 'b2' } },
    ];
    expect(incomingTransfers(list, 'b2').count).toBe(2);
    expect(incomingTransfers(list, 'all').count).toBe(3);
  });
});

describe('OwnerHome after a sale', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await act(() => setLanguage('en'));
    mockUser = { id: 'u1', firstName: 'Ali', role: 'admin' };
    mockPermissions = null;
  });

  // Same 5-minute default as App.jsx, with today's numbers already cached.
  const cachedClient = () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 5 * 60 * 1000 } } });
    client.setQueryData(['home', 'summary', 'all'], {
      today: { totalAmount: 500, cashSales: 500, creditSales: 0, saleCount: 1 },
      yesterday: { totalAmount: 0 },
      thisMonth: { totalAmount: 500, saleCount: 1 },
      trend7Days: [],
      lowStockItemCount: 0,
      outstandingCreditTotal: 0,
    });
    return client;
  };

  it('uses fresh cached numbers when nothing was sold', async () => {
    renderHome('all', { client: cachedClient() });
    const till = await screen.findByRole('region', { name: "Today's till" });
    expect((await within(till).findAllByText(/Rs\. 500/)).length).toBeGreaterThan(0);
    expect(reportService.getDashboardSummary).not.toHaveBeenCalled();
  });

  it('fetches today again after a sale, instead of showing the cached numbers', async () => {
    const client = cachedClient();
    refreshAfterSale(client);
    renderHome('all', { client });
    const till = await screen.findByRole('region', { name: "Today's till" });
    expect(await within(till).findByText(/12,000/)).toBeInTheDocument();
    expect(reportService.getDashboardSummary).toHaveBeenCalledTimes(1);
  });
});

describe('OwnerHome: day closes waiting for the OK', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await act(() => setLanguage('en'));
    mockPendingCloses = [
      { id: 'd1', branchId: 'b2', branchName: 'Multan', date: '2026-12-03', status: 'pending' },
      { id: 'd2', branchId: 'b1', branchName: 'Lahore', date: '2026-12-04', status: 'pending' },
    ];
  });

  it('shows the owner how many are waiting and links to the oldest', async () => {
    mockUser = { id: 'u1', firstName: 'Ali', role: 'admin' };
    mockPermissions = null;
    renderHome('b1');

    expect(await screen.findByText('2 day closes waiting for your OK')).toBeInTheDocument();
    expect(screen.getByText('Oldest: Multan · Thu 3 Dec')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Check' })).toHaveAttribute('href', '/day-close?branch=b2&date=2026-12-03');
    // Every branch, whatever the top-bar choice
    expect(dayCloseService.getPendingCloses).toHaveBeenCalledWith();
  });

  it('never asks for them, or shows the row, for a manager', async () => {
    mockUser = { id: 'u2', firstName: 'Bilal', role: 'manager', branchId: 'b1' };
    mockPermissions = { reports: { dashboard: true, lowStock: true }, dayClose: { view: true, close: true } };
    renderHome();

    expect(await screen.findByText('3 items are running low')).toBeInTheDocument();
    expect(dayCloseService.getPendingCloses).not.toHaveBeenCalled();
    expect(screen.queryByText(/waiting for your OK/)).not.toBeInTheDocument();
  });

  it('does not list a pending day as "not closed"', async () => {
    mockUser = { id: 'u1', firstName: 'Ali', role: 'admin' };
    mockPermissions = null;
    mockPendingCloses = [];
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const yesterday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1);
    const y = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;
    const before = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 2);
    const b = `${before.getFullYear()}-${pad(before.getMonth() + 1)}-${pad(before.getDate())}`;
    dayCloseService.getDayCloses.mockImplementation(({ month }) =>
      Promise.resolve({
        data: {
          data: {
            month,
            closes: [{ id: 'p', branchId: 'b1', date: y, status: 'pending' }],
            unclosedDays: [
              { branchId: 'b1', date: y, saleCount: 2, status: 'pending' },
              { branchId: 'b1', date: b, saleCount: 1 },
            ],
          },
        },
      })
    );
    renderHome('all');

    expect(await screen.findByText('3 items are running low')).toBeInTheDocument();
    // Only the really unclosed day is counted, not the one waiting for the OK
    expect(await screen.findByText('1 day with sales not closed')).toBeInTheDocument();
  });
});

describe('OwnerHome: sales to review, worded by reason', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await act(() => setLanguage('en'));
    mockUser = { id: 'u1', firstName: 'Ali', role: 'admin' };
    mockPermissions = null;
    mockPendingCloses = [];
  });
  afterEach(() => {
    mockReview = { data: [], total: 0 };
  });

  const shortSale = { _id: 's1', offline: true, reviewReasons: ['short_stock'] };
  const lateSale = { _id: 's2', offline: false, afterDayClose: true, reviewReasons: ['day_closed'] };

  it('an online sale after the day was closed gets the late wording, not the stock one', async () => {
    mockReview = { data: [lateSale], total: 1 };
    renderHome('all');
    expect(await screen.findByText('1 sale came in after the day was closed')).toBeInTheDocument();
    expect(screen.getByText("Check them against that day's cash count, then accept")).toBeInTheDocument();
    expect(screen.queryByText(/more than was in stock/)).not.toBeInTheDocument();
    expect(screen.queryByText(/offline/i)).not.toBeInTheDocument();
    expect(saleService.getSalesForReview).toHaveBeenCalledWith({ status: 'pending', limit: 20 });
  });

  it('mixed reasons get the neutral line with both counts', async () => {
    mockReview = { data: [shortSale, lateSale], total: 2 };
    renderHome('all');
    expect(await screen.findByText('2 sales need your review')).toBeInTheDocument();
    expect(screen.getByText('1 more than in stock · 1 after the day was closed')).toBeInTheDocument();
  });

  it('old sales without reasons keep the offline short-stock wording', async () => {
    mockReview = { data: [{ _id: 'old', items: [{ itemName: 'Seed', quantity: 2, shortQuantity: 1 }] }], total: 1 };
    renderHome('all');
    expect(await screen.findByText('1 offline sale sold more than was in stock')).toBeInTheDocument();
    expect(screen.getByText('Check the shelf, then correct the stock or accept')).toBeInTheDocument();
  });

  it('says "offline" only when the short-stock sales were offline', async () => {
    mockReview = { data: [{ ...shortSale, offline: false }], total: 1 };
    renderHome('all');
    expect(await screen.findByText('1 sale sold more than was in stock')).toBeInTheDocument();
  });

  // One reason alone: only two have their own title, every other one says what it is
  it.each([
    ['short_stock', '1 sale sold more than was in stock', 'Check the shelf, then correct the stock or accept'],
    ['day_closed', '1 sale came in after the day was closed', "Check them against that day's cash count, then accept"],
    ['price_changed', '1 sale needs your review', '1 at a changed price'],
    ['price_low', '1 sale needs your review', '1 below the lowest price'],
    ['below_cost', '1 sale needs your review', '1 below cost'],
    ['discount_high', '1 sale needs your review', '1 with too much discount'],
    ['late_sync', '1 sale needs your review', '1 sent more than 7 days late'],
    ['other_branch', '1 sale needs your review', '1 sold in another branch'],
    ['other_branch_customer', '1 sale needs your review', "1 on credit to another branch's customer"],
    ['branch_closed', '1 sale needs your review', '1 in a closed branch'],
    ['sold_before_count', '1 sale needs your review', '1 sold before a stock count'],
    ['brand_new_reason', '1 sale needs your review', '1 for another reason'],
  ])('%s alone', async (reason, title, detail) => {
    mockReview = { data: [{ _id: 's9', offline: false, reviewReasons: [reason] }], total: 1 };
    renderHome('all');
    const row = (await screen.findByText(title)).closest('li');
    expect(within(row).getByText(detail)).toBeInTheDocument();
    if (reason !== 'short_stock') expect(row).not.toHaveTextContent('more than was in stock');
  });

  it('one sale with two reasons counts in both, and three reasons are named before "+N"', async () => {
    mockReview = {
      data: [
        { _id: 'a', offline: true, reviewReasons: ['short_stock', 'price_changed'] },
        { _id: 'b', offline: true, reviewReasons: ['below_cost', 'discount_high', 'x1', 'x2'] },
        { _id: 'c', offline: true, reviewReasons: ['price_changed'] },
      ],
      total: 3,
    };
    renderHome('all');
    const row = (await screen.findByText('3 sales need your review')).closest('li');
    const detail = within(row).getByText(/at a changed price/);
    expect(detail.textContent.replace(/[\u2066\u2069]/g, '')).toBe('1 more than in stock · 2 at a changed price · 1 below cost · +2');
    // Long: two lines instead of being cut
    expect(detail).toHaveClass('line-clamp-2');
  });

  it('names the reasons in Urdu', async () => {
    await act(() => setLanguage('ur'));
    mockReview = { data: [shortSale, { _id: 'p', reviewReasons: ['price_changed'] }], total: 2 };
    renderHome('all');
    expect(await screen.findByText('1 اسٹاک سے زیادہ · 1 بدلی ہوئی قیمت پر')).toBeInTheDocument();
    await act(() => setLanguage('en'));
  });

  it('uses the neutral line when only part of the list was loaded', async () => {
    mockReview = { data: [shortSale], total: 30 };
    renderHome('all');
    expect(await screen.findByText('30 sales need your review')).toBeInTheDocument();
    expect(screen.getByText('Check each one, then decide')).toBeInTheDocument();
  });

  it('summary helper counts each reason', () => {
    expect(reviewQueueSummary([shortSale, lateSale, { reviewReasons: ['short_stock', 'day_closed'], offline: true }], 3)).toEqual({
      total: 3,
      exact: true,
      stock: 2,
      late: 2,
      other: 0,
      reasons: { short_stock: 2, day_closed: 2 },
      stockAllOffline: true,
    });
    // A changed price is not "sold more than in stock"
    expect(reviewQueueSummary([{ reviewReasons: ['price_changed'] }], 1)).toMatchObject({ stock: 0, other: 1, reasons: { price_changed: 1 } });
    expect(reviewQueueSummary([], 0)).toEqual({ total: 0, exact: true, stock: 0, late: 0, other: 0, reasons: {}, stockAllOffline: true });
    expect(reviewQueueSummary([shortSale], 5).exact).toBe(false);
  });
});

describe('home helpers', () => {
  it('compares the month with the same days of last month, clamped to its length', () => {
    const r = monthToDateRanges(new Date(2027, 2, 31)); // 31 March 2027
    expect(r.month).toEqual({ startDate: '2027-03-01', endDate: '2027-03-31' });
    expect(r.prevMonth).toEqual({ startDate: '2027-02-01', endDate: '2027-02-28' });
  });

  it('percentChange returns null without a base to compare with', () => {
    expect(percentChange(120, 100)).toBe(20);
    expect(percentChange(50, 0)).toBeNull();
  });
});

describe('bigDifferenceCloses', () => {
  const c = (id, difference, date = '2026-12-03', status = 'pending') => ({ id, difference, date, status });

  it('keeps only differences over Rs 500, either way (exactly 500 is not big)', () => {
    const ids = bigDifferenceCloses([c('a', -500), c('b', 500), c('c', -501), c('d', 501), c('e', 0), c('f', -500.01)]).map(
      (x) => x.id
    );
    expect(ids.sort()).toEqual(['c', 'd', 'f']);
  });

  it('puts the biggest difference first, then the oldest day', () => {
    const ids = bigDifferenceCloses([
      c('small', -600, '2026-12-01'),
      c('newer', 2000, '2026-12-05'),
      c('older', -2000, '2026-12-02'),
    ]).map((x) => x.id);
    expect(ids).toEqual(['older', 'newer', 'small']);
  });

  it('skips closes already decided, and copes with nothing', () => {
    expect(bigDifferenceCloses([c('x', -900, '2026-12-01', 'approved')])).toEqual([]);
    expect(bigDifferenceCloses(undefined)).toEqual([]);
  });
});

describe('OwnerHome: big difference on a day close', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await act(() => setLanguage('en'));
    mockUser = { id: 'u1', firstName: 'Ali', role: 'admin' };
    mockPermissions = null;
    dayCloseService.getDayCloses.mockImplementation(({ month }) =>
      Promise.resolve({ data: { data: { month, closes: [], unclosedDays: [] } } })
    );
  });
  afterEach(() => {
    mockPendingCloses = [];
  });

  const close = (id, branchId, branchName, date, difference, closedBy = { name: 'Bilal' }) => ({
    id,
    branchId,
    branchName,
    date,
    difference,
    closedBy,
    status: 'pending',
  });

  it('shows one danger row for the big one and counts only the rest as waiting', async () => {
    mockPendingCloses = [
      close('d1', 'b2', 'Multan', '2026-12-03', -1500),
      close('d2', 'b1', 'Lahore', '2026-12-04', 100),
    ];
    renderHome('all');

    expect(await screen.findByText('Rs. 1,500 short at Multan on Thu 3 Dec')).toBeInTheDocument();
    expect(screen.getByText('Waiting for your OK · closed by Bilal')).toBeInTheDocument();
    // The big one is not counted twice: the generic row has only the other close
    expect(screen.getByText('1 day close waiting for your OK')).toBeInTheDocument();
    expect(screen.getByText('Oldest: Lahore · Fri 4 Dec')).toBeInTheDocument();
    const links = screen.getAllByRole('link', { name: 'Check' }).map((a) => a.getAttribute('href'));
    expect(links).toEqual(['/day-close?branch=b2&date=2026-12-03', '/day-close?branch=b1&date=2026-12-04']);
  });

  it('drops the generic row when every waiting close is big, and keeps a 3rd big one in the count', async () => {
    mockPendingCloses = [
      close('d1', 'b2', 'Multan', '2026-12-03', -900),
      close('d2', 'b1', 'Lahore', '2026-12-04', 3000, null),
    ];
    const { unmount } = renderHome('all');
    expect(await screen.findByText('Rs. 3,000 extra at Lahore on Fri 4 Dec')).toBeInTheDocument();
    expect(screen.getByText('Rs. 900 short at Multan on Thu 3 Dec')).toBeInTheDocument();
    expect(screen.getByText('Waiting for your OK')).toBeInTheDocument();
    expect(screen.queryByText(/day closes? waiting for your OK/)).not.toBeInTheDocument();
    unmount();

    mockPendingCloses = [...mockPendingCloses, close('d3', 'b1', 'Lahore', '2026-12-05', -600)];
    renderHome('all');
    expect(await screen.findByText('Rs. 3,000 extra at Lahore on Fri 4 Dec')).toBeInTheDocument();
    expect(screen.queryByText(/Rs\. 600 short/)).not.toBeInTheDocument();
    expect(screen.getByText('1 day close waiting for your OK')).toBeInTheDocument();
  });

  it('leaves out the branch name in a one-branch shop', async () => {
    mockPendingCloses = [close('d1', 'b1', 'Lahore', '2026-12-03', -700)];
    renderHome('all', { branches: [{ _id: 'b1', name: 'Lahore', isActive: true }] });
    expect(await screen.findByText('Rs. 700 short on Thu 3 Dec')).toBeInTheDocument();
  });

  it('reads in Urdu', async () => {
    await act(() => setLanguage('ur'));
    mockPendingCloses = [close('d1', 'b2', 'Multan', '2026-12-03', -1500)];
    renderHome('all');
    expect(await screen.findByText(/Multan میں Rs\. 1,500 کم/)).toBeInTheDocument();
    await act(() => setLanguage('en'));
  });

  it('is never shown to a manager', async () => {
    mockUser = { id: 'u2', firstName: 'Bilal', role: 'manager', branchId: 'b1' };
    mockPermissions = { reports: { dashboard: true, lowStock: true }, dayClose: { view: true, close: true } };
    mockPendingCloses = [close('d1', 'b1', 'Lahore', '2026-12-03', -1500)];
    renderHome();
    expect(await screen.findByText('3 items are running low')).toBeInTheDocument();
    expect(screen.queryByText(/short at/)).not.toBeInTheDocument();
  });
});

describe('OwnerHome: today not closed (after 9pm)', () => {
  const STATUS = [
    { branchId: 'b1', branchName: 'Lahore', saleCount: 4, status: 'open', closeId: null, difference: null, rejectReason: null },
    { branchId: 'b2', branchName: 'Multan', saleCount: 2, status: 'rejected', closeId: 'c2', difference: -900, rejectReason: 'Recount' },
  ];
  let todayStatus;
  // 21:30 or 20:30 in Pakistan (UTC+5)
  const at = (utc) => vi.setSystemTime(new Date(`2026-12-13T${utc}:00Z`));

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    at('16:30');
    await act(() => setLanguage('en'));
    mockUser = { id: 'u1', firstName: 'Ali', role: 'admin' };
    mockPermissions = null;
    mockPendingCloses = [];
    todayStatus = STATUS;
    dayCloseService.getDayCloses.mockImplementation(({ month }) =>
      Promise.resolve({
        data: {
          data: {
            month,
            today: '2026-12-13',
            closes: [],
            // A past day, so the tests can tell the day-close data is in
            unclosedDays: month === '2026-12' ? [{ branchId: 'b1', branchName: 'Lahore', date: '2026-12-12', saleCount: 1 }] : [],
            ...(todayStatus === undefined ? {} : { todayStatus: month === '2026-12' ? todayStatus : [] }),
          },
        },
      })
    );
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const nudge = () => screen.queryByText(/closed today|Today isn't closed yet/);

  it('says nothing before 9pm', async () => {
    at('15:59');
    renderHome('all');
    expect(await screen.findByText('1 day with sales not closed')).toBeInTheDocument();
    expect(nudge()).not.toBeInTheDocument();
  });

  it('after 9pm lists the branches that sold but did not close, sent back included', async () => {
    renderHome('all');
    expect(await screen.findByText("2 branches haven't closed today")).toBeInTheDocument();
    expect(screen.getByText('Lahore, Multan')).toBeInTheDocument();
    const row = screen.getByText("2 branches haven't closed today").closest('li');
    expect(within(row).getByRole('link', { name: 'Close' })).toHaveAttribute('href', '/day-close');
    // One request per month, as before
    expect(dayCloseService.getDayCloses.mock.calls.every(([p]) => Object.keys(p).join() === 'month')).toBe(true);
  });

  it('links straight to the branch when only one is left', async () => {
    todayStatus = [STATUS[0], { ...STATUS[1], status: 'approved' }];
    renderHome('all');
    expect(await screen.findByText("1 branch hasn't closed today")).toBeInTheDocument();
    const row = screen.getByText("1 branch hasn't closed today").closest('li');
    expect(within(row).getByText('Lahore')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'Close' })).toHaveAttribute('href', '/day-close?branch=b1');
  });

  it('says "Today isn\'t closed yet" in a one-branch shop', async () => {
    todayStatus = [STATUS[0]];
    renderHome('all', { branches: [{ _id: 'b1', name: 'Lahore', isActive: true }] });
    expect(await screen.findByText("Today isn't closed yet")).toBeInTheDocument();
    expect(screen.getByText('Count the cash in the drawer before you go home')).toBeInTheDocument();
    expect(screen.queryByText(/branch hasn't closed/)).not.toBeInTheDocument();
  });

  it('counts a close waiting for the OK as closed', async () => {
    todayStatus = [{ ...STATUS[0], status: 'pending', closeId: 'c1' }];
    renderHome('all');
    expect(await screen.findByText('1 day with sales not closed')).toBeInTheDocument();
    expect(nudge()).not.toBeInTheDocument();
  });

  it('does not nag a branch with no sales today', async () => {
    todayStatus = [{ ...STATUS[0], saleCount: 0 }];
    renderHome('all');
    expect(await screen.findByText('1 day with sales not closed')).toBeInTheDocument();
    expect(nudge()).not.toBeInTheDocument();
  });

  it('shows a manager their own branch', async () => {
    mockUser = { id: 'u2', firstName: 'Bilal', role: 'manager', branchId: 'b1' };
    mockPermissions = { reports: { dashboard: true, lowStock: true }, dayClose: { view: true, close: true } };
    todayStatus = [STATUS[0]];
    renderHome('all');
    expect(await screen.findByText("Today isn't closed yet")).toBeInTheDocument();
    expect(screen.queryByText(/branch(es)? haven't closed/)).not.toBeInTheDocument();
    const row = screen.getByText("Today isn't closed yet").closest('li');
    expect(within(row).getByRole('link', { name: 'Close' })).toHaveAttribute('href', '/day-close?branch=b1');
  });

  it('shows nothing with an older server that sends no todayStatus', async () => {
    todayStatus = undefined;
    renderHome('all');
    expect(await screen.findByText('1 day with sales not closed')).toBeInTheDocument();
    expect(nudge()).not.toBeInTheDocument();
  });

  it('reads in Urdu', async () => {
    await act(() => setLanguage('ur'));
    renderHome('all');
    expect(await screen.findByText('2 برانچوں نے آج کا دن بند نہیں کیا')).toBeInTheDocument();
    await act(() => setLanguage('en'));
  });
});
