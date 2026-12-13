import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import BusinessSummary from '../pages/reports/screens/BusinessSummary';
import ProductSales from '../pages/reports/screens/ProductSales';
import ReportsHome from '../pages/reports/ReportsHome';
import BranchResults from '../pages/reports/screens/BranchResults';
import ChangeText from '../pages/reports/parts/ChangeText';
import { BranchSelectionContext } from '../navigation/branchSelection';
import { setLanguage } from '../i18n';
import * as reportService from '../services/reportService';

let mockUser;
let mockPermissions;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: mockPermissions, permissionsLoading: false }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../services/accountService', () => ({
  getAccountProfile: vi.fn(() => Promise.resolve({ data: { data: { organization: { name: 'Ali Traders' } } } })),
}));

const period = (key, label) => ({ type: 'month', key, label, startDate: `${key}-01`, endDate: `${key}-30` });
const series = [
  { date: '2026-11-01', netSales: 0, costOfGoods: 0, grossProfit: 0, saleCount: 0 },
  { date: '2026-11-02', netSales: 1000, costOfGoods: 700, grossProfit: 300, saleCount: 1 },
];
const OWNER_SUMMARY = {
  netSales: 90000, salesBeforeReturns: 90000, saleCount: 12, averageSale: 7500, unitsSold: 40,
  costOfGoods: 60000, grossProfit: 30000, grossMarginPct: 33.3, expenses: 8000, salaries: 12000,
  netProfit: 10000, netMarginPct: 11.1, cashCollected: 70000,
  cashCollectedDetail: { cashSales: 60000, customerPayments: 10000, cashRefunds: 0 },
  returns: { count: 0, amount: 0, cost: 0, units: 0 }, moneyOwedNow: 45000, seriesUnit: 'day', series,
  bestBranch: { branchId: 'b1', branchName: 'Lahore', netSales: 60000, netProfit: 9000 },
  worstBranch: { branchId: 'b2', branchName: 'Multan', netSales: 30000, netProfit: 1000 },
};
// Expenses + salaries fell (25000 -> 20000), net sales fell (100000 -> 90000)
const OWNER_COMPARE = { ...OWNER_SUMMARY, netSales: 100000, expenses: 10000, salaries: 15000, netProfit: 5000 };
// What a cashier gets: no cost or profit keys at all
const CASHIER_SUMMARY = {
  netSales: 18000, salesBeforeReturns: 18000, saleCount: 1, averageSale: 18000, unitsSold: 4,
  cashSales: 0, creditSales: 18000, discount: 0, cashCollected: 0,
  cashCollectedDetail: { cashSales: 0, customerPayments: 0, cashRefunds: 0 },
  returns: { count: 0, amount: 0, cost: 0, units: 0 }, moneyOwedNow: 88760, seriesUnit: 'day',
  series: series.map(({ date, netSales, saleCount }) => ({ date, netSales, saleCount })),
};
const CASHIER_PRODUCTS = {
  totals: { productCount: 1, unitsSold: 5, netSales: 44000 },
  products: [{ itemId: 'i1', itemName: 'DAP 50kg', sku: 'FERT-001', unit: 'bag', categoryId: 'c1', categoryName: 'Fertilizer', unitsSold: 5, netSales: 44000, returnedUnits: 0, returnsAmount: 0 }],
  topByUnits: [{ itemId: 'i1', itemName: 'DAP 50kg', unit: 'bag', unitsSold: 5, netSales: 44000 }],
  bottomByUnits: [{ itemId: 'i1', itemName: 'DAP 50kg', unit: 'bag', unitsSold: 5, netSales: 44000 }],
  byCategory: [{ categoryId: 'c1', categoryName: 'Fertilizer', productCount: 1, unitsSold: 5, netSales: 44000 }],
};

let reportResponses;
vi.mock('../services/reportService', () => ({
  getPeriodReport: vi.fn((name) => Promise.resolve({ data: reportResponses[name] })),
  getMonthCloseStatus: vi.fn(() =>
    Promise.resolve({
      data: {
        data: {
          lastClosed: { key: '2026-10', label: 'October 2026' },
          nextToClose: { year: 2026, month: 11, key: '2026-11', label: 'November 2026', canClose: true, reason: null },
        },
      },
    })
  ),
  closeMonth: vi.fn(() => Promise.resolve({ data: { data: { key: '2026-11' } } })),
}));

function Where() {
  const loc = useLocation();
  return <output data-testid="where">{loc.pathname + loc.search}</output>;
}

const BRANCHES = [
  { _id: 'b1', name: 'Lahore', isActive: true, createdAt: '2024-01-01' },
  { _id: 'b2', name: 'Multan', isActive: true, createdAt: '2024-02-01' },
];

function renderAt(
  path,
  element,
  { selected = 'all', ownBranch = null, setSelectedBranchId = vi.fn(), branches = BRANCHES, branchesStatus = 'ready' } = {}
) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider
        value={{ branches, branchesStatus, selectedBranchId: selected, setSelectedBranchId, ownBranch }}
      >
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="*" element={<>{element}<Where /></>} />
          </Routes>
        </MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
  return { setSelectedBranchId };
}

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
  reportResponses = {
    'business-summary': {
      period: period('2026-11', 'November 2026'),
      compareTo: period('2026-10', 'October 2026'),
      source: 'live',
      data: OWNER_SUMMARY,
      compare: OWNER_COMPARE,
    },
  };
});

describe('Report frame and the URL', () => {
  it('reads period, compare and branch from the link, asks the API for them and moves the top bar', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
    const { setSelectedBranchId } = renderAt(
      '/reports/business-summary?period=quarter&date=2026-11-20&compare=lastYear&branch=b2',
      <BusinessSummary />
    );
    await waitFor(() =>
      expect(reportService.getPeriodReport).toHaveBeenCalledWith('business-summary', {
        period: 'quarter',
        date: '2026-10-01',
        compare: 'lastYear',
        branchId: 'b2',
      })
    );
    expect(setSelectedBranchId).toHaveBeenCalledWith('b2');
  });

  it('fills a bare URL with the default state (this month, previous period, top-bar branch)', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    renderAt('/reports/business-summary', <BusinessSummary />, { selected: 'b1' });
    await waitFor(() => expect(screen.getByTestId('where').textContent).toMatch(/period=month&date=\d{4}-\d{2}-01&compare=previous&branch=b1/));
    expect(reportService.getPeriodReport).toHaveBeenCalledWith('business-summary', expect.objectContaining({ period: 'month', branchId: 'b1' }));
  });

  it('shows the closed-month badge from the response source', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    reportResponses['business-summary'].source = 'closed';
    renderAt('/reports/business-summary?period=month&date=2026-11-01&compare=previous&branch=all', <BusinessSummary />);
    expect(await screen.findByText('Closed month — figures are final')).toBeInTheDocument();
  });

  it('shows a failed load inside the report with "Try again", not in a toast', async () => {
    const user = userEvent.setup();
    mockUser = { id: 'u1', role: 'admin' };
    reportService.getPeriodReport.mockImplementationOnce(() =>
      Promise.reject({ response: { status: 500, data: { message: 'Report server is busy' } } })
    );
    renderAt('/reports/business-summary?period=month&date=2026-11-01&compare=previous&branch=all', <BusinessSummary />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Report server is busy');
    expect(toast.error).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(reportService.getPeriodReport).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('a failed load without a server message uses the general line', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    reportService.getPeriodReport.mockImplementationOnce(() => Promise.reject({ isAxiosError: true, request: {} }));
    renderAt('/reports/business-summary?period=month&date=2026-11-01&compare=previous&branch=all', <BusinessSummary />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('Change colouring', () => {
  it('shows a fall in a cost line in green and a fall in sales in red', async () => {
    mockUser = { id: 'u1', role: 'admin' };
    renderAt('/reports/business-summary?period=month&date=2026-11-01&compare=previous&branch=all', <BusinessSummary />);
    const costs = (await screen.findByText('Expenses and salaries')).closest('section');
    await within(costs).findByText('Rs. 20,000');
    expect(within(costs).getByText('20.0%').closest('[data-tone]')).toHaveAttribute('data-tone', 'good');
    expect(within(costs).getByText('20.0%').closest('[data-tone]')).toHaveClass('text-success');

    const sales = screen.getByText('Net sales', { selector: 'p' }).closest('section');
    expect(within(sales).getByText('10.0%').closest('[data-tone]')).toHaveClass('text-danger');
    expect(within(sales).getByText('vs October 2026')).toBeInTheDocument();
  });

  it('ChangeText: goodWhenUp=false turns a rise red', () => {
    render(<ChangeText pct={15} goodWhenUp={false} />);
    expect(screen.getByText('15.0%').closest('[data-tone]')).toHaveClass('text-danger');
  });
});

describe('Cashier view (no reports.profitLoss)', () => {
  beforeEach(() => {
    mockUser = { id: 'c1', role: 'cashier', branchId: 'b1' };
    mockPermissions = { reports: { dashboard: true, profitLoss: false, lowStock: false } };
  });

  it('business summary shows sales and cash but no profit parts, and never "undefined"', async () => {
    reportResponses['business-summary'] = { ...reportResponses['business-summary'], data: CASHIER_SUMMARY, compare: { ...CASHIER_SUMMARY, netSales: 9000 } };
    renderAt('/reports/business-summary', <BusinessSummary />, { ownBranch: { id: 'b1', name: 'Lahore' } });
    expect(await screen.findByText('Rs. 18,000')).toBeInTheDocument();
    expect(screen.getByText('Cash collected')).toBeInTheDocument();
    for (const hidden of ['Gross profit', 'Net profit', 'Expenses and salaries', 'Best branch']) {
      expect(screen.queryByText(hidden)).not.toBeInTheDocument();
    }
    expect(document.body.textContent).not.toMatch(/undefined|NaN/);
    // Staff: no branch sent (the server uses their own) and no branch in the URL
    expect(reportService.getPeriodReport).toHaveBeenCalledWith('business-summary', expect.not.objectContaining({ branchId: expect.anything() }));
    expect(screen.getByTestId('where').textContent).not.toContain('branch=');
    expect(screen.getByTestId('branch-label')).toHaveTextContent('Lahore');
  });

  it('product sales hides profit rankings and columns', async () => {
    reportResponses['product-sales'] = { period: period('2026-11', 'November 2026'), compareTo: null, data: CASHIER_PRODUCTS, compare: null };
    renderAt('/reports/products', <ProductSales />, { ownBranch: { id: 'b1', name: 'Lahore' } });
    expect(await screen.findByRole('tab', { name: 'Top 10 by units' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Top 10 by profit' })).not.toBeInTheDocument();
    expect(screen.queryByText('Gross profit')).not.toBeInTheDocument();
    expect(screen.queryByText('Margin')).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/undefined|NaN/);
  });

  it('reports home lists only what the cashier may open and no month-close banner', async () => {
    mockPermissions = { reports: { dashboard: true }, payments: { viewLedger: true } };
    renderAt('/reports', <ReportsHome />);
    const links = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(links).toEqual(['/reports/business-summary', '/reports/products', '/reports/customer-dues']);
    expect(reportService.getMonthCloseStatus).not.toHaveBeenCalled();
  });
});

describe('Month close', () => {
  beforeEach(() => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
  });

  it('asks before closing, then closes the month and says so', async () => {
    const user = userEvent.setup();
    renderAt('/reports', <ReportsHome />);
    const button = await screen.findByRole('button', { name: 'Close November 2026' });
    expect(screen.getByText("Closing a month saves its numbers so they won't change.")).toBeInTheDocument();
    expect(screen.getByText('Last closed: October 2026')).toBeInTheDocument();

    await user.click(button);
    const dialog = await screen.findByRole('dialog', { name: 'Close November 2026?' });
    expect(within(dialog).getByText(/Its numbers are saved and won't change/)).toBeInTheDocument();
    expect(reportService.closeMonth).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Close the month' }));
    await waitFor(() => expect(reportService.closeMonth).toHaveBeenCalledWith({ year: 2026, month: 11 }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('November 2026 is closed'));
    // Status is fetched again after closing
    await waitFor(() => expect(reportService.getMonthCloseStatus).toHaveBeenCalledTimes(2));
  });

  it('going back does not close anything', async () => {
    const user = userEvent.setup();
    renderAt('/reports', <ReportsHome />);
    await user.click(await screen.findByRole('button', { name: 'Close November 2026' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Go back' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(reportService.closeMonth).not.toHaveBeenCalled();
  });

  it('shows the server message when closing fails', async () => {
    const user = userEvent.setup();
    reportService.closeMonth.mockImplementationOnce(() =>
      Promise.reject({ response: { data: { message: 'Close October 2026 first' } } })
    );
    renderAt('/reports', <ReportsHome />);
    await user.click(await screen.findByRole('button', { name: 'Close November 2026' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Close the month' }));
    // Inside the dialog, above its buttons, not in a toast; the dialog stays open
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Close October 2026 first');
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // Going back and opening again starts clean
    await user.click(within(dialog).getByRole('button', { name: 'Go back' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Close November 2026' }));
    expect(within(await screen.findByRole('dialog')).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows no banner when no month can be closed', async () => {
    reportService.getMonthCloseStatus.mockImplementationOnce(() =>
      Promise.resolve({ data: { data: { lastClosed: null, nextToClose: { year: 2026, month: 12, canClose: false, reason: 'Month has not ended' } } } })
    );
    renderAt('/reports', <ReportsHome />);
    await waitFor(() => expect(reportService.getMonthCloseStatus).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: /Close / })).not.toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(7);
  });
});

describe('Branch results for a shop with one open branch', () => {
  const ONE_BRANCH = [BRANCHES[0], { ...BRANCHES[1], isActive: false }];
  const reportLinks = () => screen.getAllByRole('link').map((a) => a.getAttribute('href'));

  beforeEach(() => {
    mockUser = { id: 'u1', role: 'admin' };
    mockPermissions = null;
  });

  it('reports home has no Branch results card with one branch', async () => {
    renderAt('/reports', <ReportsHome />, { branches: ONE_BRANCH });
    await screen.findByRole('link', { name: /Business summary/ });
    expect(reportLinks()).not.toContain('/reports/branches');
    expect(reportLinks()).toContain('/reports/profit-loss');
  });

  it('reports home has the Branch results card with two branches', async () => {
    renderAt('/reports', <ReportsHome />);
    await screen.findByRole('link', { name: /Business summary/ });
    expect(reportLinks()).toContain('/reports/branches');
  });

  it('opening /reports/branches directly shows the needs-2-branches card and loads no comparison', async () => {
    renderAt('/reports/branches', <BranchResults />, { branches: ONE_BRANCH });
    expect(await screen.findByText('Branch results need at least 2 branches')).toBeInTheDocument();
    expect(reportService.getPeriodReport).not.toHaveBeenCalled();
  });

  it('while branches load: no card and no comparison request yet', () => {
    renderAt('/reports/branches', <BranchResults />, { branches: [], branchesStatus: 'loading' });
    expect(screen.queryByText('Branch results need at least 2 branches')).not.toBeInTheDocument();
    expect(reportService.getPeriodReport).not.toHaveBeenCalled();
  });
});
