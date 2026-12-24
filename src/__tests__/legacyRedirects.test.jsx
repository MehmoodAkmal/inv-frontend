import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Suspense, useEffect } from 'react';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter, Outlet, useLocation } from 'react-router-dom';
import { setLanguage } from '../i18n';
import { AppContent } from '../App';
import { LEGACY_REDIRECTS } from '../navigation/legacyRedirects';

let mockUser;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    isAuthenticated: Boolean(mockUser),
    permissions: {},
    permissionsLoading: false,
    logout: vi.fn(),
  }),
}));

// The shell and the pages themselves are tested elsewhere; here only the routes matter.
vi.mock('../components/layout/DashboardLayout', () => ({ default: () => <Outlet /> }));
vi.mock('../pages/home/OwnerHome', () => ({ default: () => <p>Page: owner home</p> }));
vi.mock('../pages/stock/StockPage', () => ({ default: () => <p>Page: stock</p> }));
vi.mock('../pages/stock/stockin/StockInPage', () => ({ default: () => <p>Page: stock in</p> }));
vi.mock('../pages/ItemsCatalog', () => ({ default: () => <p>Page: items</p> }));
vi.mock('../pages/counter/CounterPage', () => ({ default: () => <p>Page: counter</p> }));
vi.mock('../pages/counter/TodaySalesPage', () => ({ default: () => <p>Page: today sales</p> }));
vi.mock('../pages/counter/StockLookupPage', () => ({ default: () => <p>Page: counter stock</p> }));
vi.mock('../pages/reports/screens/BranchResults', () => ({ default: () => <p>Page: branch results</p> }));
vi.mock('../pages/reports/screens/BusinessSummary', () => ({ default: () => <p>Page: business summary</p> }));
vi.mock('../pages/reports/screens/ProfitLoss', () => ({ default: () => <p>Page: profit and loss</p> }));
vi.mock('../pages/reports/ReportsHome', () => ({ default: () => <p>Page: reports home</p> }));
vi.mock('../pages/AppUsersStaff', () => ({ default: () => <p>Page: staff</p> }));
vi.mock('../pages/SalaryPayroll', () => ({ default: () => <p>Page: salary</p> }));
vi.mock('../pages/AccountSettings', () => ({ default: () => <p>Page: account settings</p> }));
vi.mock('../pages/branches/BranchesPage', () => ({ default: () => <p>Page: branches</p> }));
vi.mock('../pages/superadmin/PlatformHomePage', () => ({ default: () => <p>Page: platform home</p> }));

let location;
function LocationProbe() {
  const current = useLocation();
  useEffect(() => {
    location = current;
  });
  return null;
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Suspense fallback={<p>Loading</p>}>
        <AppContent />
      </Suspense>
      <LocationProbe />
    </MemoryRouter>
  );
}

beforeEach(async () => {
  mockUser = { id: 'u1', role: 'admin', organizationId: 'o1' };
  location = null;
  await act(() => setLanguage('en'));
});

describe('Old addresses', () => {
  it('lists every old address the old design used', () => {
    const from = LEGACY_REDIRECTS.map((r) => r.from);
    for (const path of [
      '/stock-inventory',
      '/cashier-pos',
      '/pos/history',
      '/pos/lookup',
      '/purchase-entry',
      '/branch-comparison',
      '/admin/reports',
      '/executive-reports',
      '/profit-loss',
    ]) {
      expect(from).toContain(path);
    }
    expect(new Set(from).size).toBe(from.length);
  });

  it.each(LEGACY_REDIRECTS)('$from opens $to', async ({ from, to }) => {
    renderAt(from);
    await screen.findByText(/^Page: /);
    expect(location.pathname).toBe(to);
  });

  it('sends a signed-out person to sign in', async () => {
    mockUser = null;
    renderAt('/purchase-entry');
    await screen.findByRole('heading', { level: 1 });
    expect(location.pathname).toBe('/login');
  });
});

describe('Home and Counter routes', () => {
  it('opens Owner Home for owners and managers', async () => {
    renderAt('/dashboard');
    expect(await screen.findByText('Page: owner home')).toBeInTheDocument();

    mockUser = { id: 'u2', role: 'manager', organizationId: 'o1', branchId: 'b1' };
    renderAt('/dashboard');
    expect(await screen.findAllByText('Page: owner home')).toHaveLength(2);
  });

  it('sends a cashier who opens /dashboard to the Counter', async () => {
    mockUser = { id: 'u3', role: 'cashier', organizationId: 'o1', branchId: 'b1' };
    renderAt('/dashboard');
    expect(await screen.findByText('Page: counter')).toBeInTheDocument();
    expect(location.pathname).toBe('/pos');
  });

  it('sends the Super Admin who opens /dashboard to /superadmin', async () => {
    mockUser = { id: 'sa', role: 'superAdmin' };
    renderAt('/dashboard');
    expect(await screen.findByText('Page: platform home')).toBeInTheDocument();
    expect(location.pathname).toBe('/superadmin');
  });

  it('always opens the new pages for /pos, /pos/sales, /stock, /branches and /reports', async () => {
    const cases = [
      ['/pos', 'Page: counter'],
      ['/pos/sales', 'Page: today sales'],
      ['/stock', 'Page: stock'],
      ['/branches', 'Page: branches'],
      ['/reports', 'Page: reports home'],
    ];
    for (const [path, text] of cases) {
      const view = renderAt(path);
      expect(await screen.findByText(text)).toBeInTheDocument();
      view.unmount();
    }
  });
});
