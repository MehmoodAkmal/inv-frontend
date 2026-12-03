import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import OwnerHome from '../pages/home/OwnerHome';
import { monthToDateRanges } from '../pages/home/useOwnerHomeData';
import { percentChange } from '../pages/home/homeUtils';
import { setLanguage } from '../i18n';
import * as reportService from '../services/reportService';

let mockUser;
let mockPermissions;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: mockPermissions, permissionsLoading: false }),
}));

const ok = (data) => Promise.resolve({ data: { success: true, data } });

vi.mock('../services/reportService', () => ({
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
  getBranches: vi.fn(() =>
    ok([
      { _id: 'b1', name: 'Lahore', isActive: true, createdAt: '2024-01-01' },
      { _id: 'b2', name: 'Multan', isActive: true, createdAt: '2024-02-01' },
    ])
  ),
}));
vi.mock('../services/saleService', () => ({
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

const renderHome = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <OwnerHome />
      </MemoryRouter>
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
    expect(screen.getByText(/Customers owe you/)).toBeInTheDocument();
    expect(await screen.findByText('1 branch has no sale yet today')).toBeInTheDocument();

    const branches = screen.getByRole('region', { name: 'Branches today' });
    expect(await within(branches).findByText('Lahore')).toBeInTheDocument();
    expect(within(branches).getByText('Multan')).toBeInTheDocument();

    expect(await screen.findByText('Fungicide 500g')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'New sale' })).toHaveAttribute('href', '/pos');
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
    expect(screen.queryByRole('link', { name: 'Stock in' })).not.toBeInTheDocument();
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
