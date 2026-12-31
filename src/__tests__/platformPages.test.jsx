import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import AppShell from '../navigation/AppShell';
import RoleRoute from '../components/layout/RoleRoute';
import PlatformHomePage from '../pages/superadmin/PlatformHomePage';
import ClientsPage from '../pages/superadmin/clients/ClientsPage';
import PeoplePage from '../pages/superadmin/people/PeoplePage';
import NewClientsPage from '../pages/superadmin/growth/NewClientsPage';
import BusiestClientsPage from '../pages/superadmin/growth/BusiestClientsPage';
import { formatAverage, trendSummary, sharePct } from '../pages/superadmin/growth/growthUtils';
import DataTable from '../pages/reports/parts/DataTable';
import i18n from '../i18n';
import { readFilters, readPage } from '../pages/superadmin/parts/useClientFilters';
import { cleanParams } from '../pages/superadmin/platformQueries';

vi.mock('recharts', async () => {
  const actual = await vi.importActual('recharts');
  return {
    ...actual,
    ResponsiveContainer: ({ children }) => <div style={{ width: 500, height: 300 }}>{children}</div>,
  };
});

// The account menu rendered open and inline: an open Radix menu makes jsdom very slow
vi.mock('@radix-ui/react-dropdown-menu', () => {
  const Pass = ({ children }) => <>{children}</>;
  return {
    Root: Pass,
    Portal: Pass,
    Group: Pass,
    Trigger: ({ children, 'aria-label': label }) => (
      <button type="button" aria-label={label}>
        {children}
      </button>
    ),
    Content: ({ children }) => <div data-testid="user-menu">{children}</div>,
    Item: ({ children, onSelect }) => (
      <button type="button" onClick={onSelect}>
        {children}
      </button>
    ),
    Separator: () => null,
  };
});

let mockUser;
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: null, permissionsLoading: false, logout: vi.fn() }),
}));

vi.mock('../services/branchService', () => ({
  getBranchDirectory: vi.fn(() => Promise.resolve({ data: { data: [] } })),
  getBranches: vi.fn(() => Promise.resolve({ data: { data: [] } })),
  getBranchById: vi.fn(() => Promise.resolve({ data: { data: null } })),
}));

const STATS = {
  totalOrganizations: 42,
  activeOrganizations: 38,
  suspendedOrganizations: 4,
  newOrganizationsThisMonth: 9,
  totalUsers: 320,
  totalBranches: 85,
  overdueOrganizations: 3,
  dueSoonOrganizations: 5,
  subscriptionCounts: { active: 20, due_soon: 5, grace: 2, expired: 1, no_date: 0, unlimited: 14 },
  typeCounts: { trial: 7, paid: 21, unlimited: 14 },
  trialsEndingSoon: 4,
};

const ORGS = [
  {
    _id: 'aaaaaaaaaaaaaaaaaaaaaaa1',
    name: 'Apex Retailers',
    subscriptionPlan: 'pro',
    isActive: true,
    branchCount: 5,
    userCount: 22,
    createdAt: '2026-01-15T08:30:00.000Z',
    maxBranches: 10,
    subscriptionType: 'paid',
    paidUntil: '2020-01-31T00:00:00.000Z',
    subscription: { type: 'paid', status: 'expired', paidUntil: '2020-01-31' },
  },
  {
    _id: 'aaaaaaaaaaaaaaaaaaaaaaa2',
    name: 'Beacon Superstore',
    subscriptionPlan: 'basic',
    isActive: false,
    branchCount: 2,
    userCount: 8,
    createdAt: '2026-02-10T12:00:00.000Z',
    maxBranches: 3,
    subscriptionType: 'trial',
    paidUntil: '2999-12-31T00:00:00.000Z',
    subscription: { type: 'trial', status: 'active', paidUntil: '2999-12-31' },
  },
];

const ok = (data, extra = {}) => Promise.resolve({ data: { success: true, data, ...extra } });
const page = (rows) => ({ pagination: { total: rows.length, page: 1, limit: 15, totalPages: 1 } });

vi.mock('../services/organizationService', () => ({
  getPlatformStats: vi.fn(),
  getAdminOrganizations: vi.fn(),
  getOrganizationDetail: vi.fn(),
  toggleOrganizationStatus: vi.fn(),
  updateOrganizationPlan: vi.fn(),
  getSignupTrend: vi.fn(),
  getMostActiveOrgs: vi.fn(),
  getAllUsers: vi.fn(),
  createClient: vi.fn(),
  resetOwnerPassword: vi.fn(),
  renewOrganization: vi.fn(),
}));

import * as orgService from '../services/organizationService';
import { getBranches, getBranchDirectory } from '../services/branchService';

function LocationProbe() {
  const loc = useLocation();
  return <output data-testid="location">{`${loc.pathname}${loc.search}`}</output>;
}

function renderPage(path, routePath, element) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={routePath} element={element} />
          <Route path="*" element={<p>Elsewhere</p>} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const location = () => screen.getByTestId('location').textContent;

beforeEach(async () => {
  vi.clearAllMocks();
  mockUser = { id: 'sa1', firstName: 'Super', email: 'team@dukaan.pk', role: 'superAdmin' };
  orgService.getPlatformStats.mockImplementation(() => ok(STATS));
  orgService.getAdminOrganizations.mockImplementation(() => ok(ORGS, page(ORGS)));
  orgService.getOrganizationDetail.mockImplementation((id) =>
    ok({ ...ORGS.find((o) => o._id === id), users: [] })
  );
  orgService.toggleOrganizationStatus.mockImplementation((id) => ok({ _id: id, isActive: false }));
  orgService.getSignupTrend.mockImplementation(() =>
    ok([
      { date: '2026-12-10', count: 2 },
      { date: '2026-12-11', count: 0 },
      { date: '2026-12-12', count: 4 },
    ])
  );
  orgService.getMostActiveOrgs.mockImplementation(() =>
    ok([
      { organizationId: 'o1', organizationName: 'Apex Retailers', saleCount: 1450, totalRevenue: 98000 },
      { organizationId: 'o2', organizationName: 'Cascade Supplies', saleCount: 550, totalProfit: 45000 },
    ])
  );
  orgService.getAllUsers.mockImplementation(() =>
    ok(
      [
        {
          _id: 'u1',
          firstName: 'Ayesha',
          lastName: 'Malik',
          email: 'ayesha@apex.pk',
          role: 'admin',
          isActive: true,
          organizationName: 'Apex Retailers',
          createdAt: '2026-01-15T08:30:00.000Z',
        },
      ],
      { pagination: { total: 1, page: 1, limit: 20, totalPages: 1 } }
    )
  );
  await act(() => setLanguage('en'));
});

afterAll(async () => {
  await act(() => setLanguage('en'));
});

describe('Super Admin shell', () => {
  const renderShell = (path = '/superadmin') =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={[path]}>
          <AppShell>
            <p>Page</p>
          </AppShell>
        </MemoryRouter>
      </QueryClientProvider>
    );

  it('shows the team menu (Home, Clients, Growth, Account) and no shop pages', () => {
    renderShell('/superadmin/organizations');
    const nav = screen.getByRole('navigation', { name: 'Main menu' });
    expect(within(nav).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/superadmin');
    expect(within(nav).getByRole('button', { name: 'Clients' })).toHaveAttribute('aria-expanded', 'true');
    expect(within(nav).getByRole('link', { name: 'People' })).toHaveAttribute('href', '/superadmin/users');
    expect(within(nav).getByRole('link', { name: 'My account' })).toHaveAttribute('href', '/account-settings');

    fireEvent.click(within(nav).getByRole('button', { name: 'Growth' }));
    expect(within(nav).getByRole('link', { name: 'New clients' })).toHaveAttribute(
      'href',
      '/superadmin/signup-trends'
    );
    expect(within(nav).getByRole('link', { name: 'Busiest clients' })).toHaveAttribute(
      'href',
      '/superadmin/activity'
    );

    for (const shop of ['Sell', 'Stock', 'Money', 'Reports', 'Settings']) {
      expect(within(nav).queryByRole('button', { name: shop })).not.toBeInTheDocument();
    }
    expect(within(nav).queryByRole('link', { name: 'Counter (POS)' })).not.toBeInTheDocument();
    // The Super Admin does not sell: no top-bar "New sale"
    expect(screen.queryByTestId('topbar-new-sale')).not.toBeInTheDocument();
  });

  it('has no branch picker, shows the team label and loads no branches', () => {
    renderShell();
    expect(screen.queryByRole('combobox', { name: 'Choose branch' })).not.toBeInTheDocument();
    expect(screen.getByTestId('platform-label')).toHaveTextContent('Smart Counter team');
    expect(getBranches).not.toHaveBeenCalled();
    expect(getBranchDirectory).not.toHaveBeenCalled();
  });

  it('has no "Use old design" for the Super Admin', () => {
    renderShell();
    const menu = screen.getByTestId('user-menu');
    expect(menu).toHaveTextContent('Account settings');
    expect(menu).not.toHaveTextContent('Use old design');
  });

  it('shows the menu in Urdu', async () => {
    renderShell('/superadmin/signup-trends');
    await act(() => setLanguage('ur'));
    const nav = screen.getByRole('navigation', { name: 'مرکزی مینو' });
    expect(within(nav).getByRole('link', { name: 'ہوم' })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'کلائنٹس' })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'ترقی' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'نئے کلائنٹس' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'سب سے مصروف کلائنٹس' })).toBeInTheDocument();
    expect(within(nav).getByRole('link', { name: 'میرا اکاؤنٹ' })).toBeInTheDocument();
    expect(screen.getByTestId('platform-label')).toHaveTextContent('سمارٹ کاؤنٹر ٹیم');
  });
});

describe('Owner shell is unchanged', () => {
  it('still shows the branch picker to owners, and no "Use old design"', async () => {
    mockUser = { id: 'u1', firstName: 'Akmal', role: 'admin', organizationId: 'o1' };
    getBranches.mockResolvedValueOnce({
      data: {
        data: [
          { _id: 'b1', name: 'Lahore', isActive: true },
          { _id: 'b2', name: 'Multan', isActive: true },
        ],
      },
    });
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <AppShell>
          <p>Page</p>
        </AppShell>
      </MemoryRouter>
    );
    expect(await screen.findByRole('combobox', { name: 'Choose branch' })).toBeInTheDocument();
    expect(screen.queryByTestId('platform-label')).not.toBeInTheDocument();
    expect(screen.getByTestId('user-menu')).toHaveTextContent('Account settings');
    expect(screen.getByTestId('user-menu')).not.toHaveTextContent('Use old design');
  });
});

describe('Home', () => {
  it('shows the numbers from /admin/stats, with links to filtered client lists', async () => {
    renderPage('/superadmin', '/superadmin', <PlatformHomePage />);
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('card-clients')).toHaveTextContent('42'));
    expect(screen.getByTestId('card-clients')).toHaveTextContent('38 active');
    expect(screen.getByTestId('card-expired')).toHaveTextContent('1');
    expect(screen.getByTestId('card-expired')).toHaveAttribute(
      'href',
      '/superadmin/organizations?subscription=expired'
    );
    expect(screen.getByTestId('card-grace')).toHaveTextContent('2');
    expect(screen.getByTestId('card-grace')).toHaveAttribute('href', '/superadmin/organizations?subscription=grace');
    expect(screen.getByTestId('card-due-soon')).toHaveTextContent('5');
    expect(screen.getByTestId('card-due-soon')).toHaveAttribute(
      'href',
      '/superadmin/organizations?subscription=due_soon'
    );
    expect(screen.getByTestId('card-trials-ending')).toHaveTextContent('4');
    expect(screen.getByTestId('card-trials-ending')).toHaveAttribute(
      'href',
      '/superadmin/organizations?subscription=due_soon&type=trial'
    );
    // Clients by type, each linking to the filtered list
    const types = screen.getByTestId('type-breakdown');
    expect(within(types).getByRole('link', { name: /Trial\s*7/ })).toHaveAttribute(
      'href',
      '/superadmin/organizations?type=trial'
    );
    expect(within(types).getByRole('link', { name: /Paid\s*21/ })).toHaveAttribute(
      'href',
      '/superadmin/organizations?type=paid'
    );
    expect(within(types).getByRole('link', { name: /Unlimited\s*14/ })).toHaveAttribute(
      'href',
      '/superadmin/organizations?type=unlimited'
    );
    expect(screen.getByTestId('card-suspended')).toHaveAttribute(
      'href',
      '/superadmin/organizations?status=suspended'
    );
    expect(screen.getByTestId('card-new')).toHaveTextContent('9');
    expect(screen.getByTestId('card-branches')).toHaveTextContent('85');
    expect(screen.getByTestId('card-branches')).toHaveTextContent('320 people');

    // Needs attention: the first clients whose plan has ended
    await waitFor(() =>
      expect(orgService.getAdminOrganizations).toHaveBeenCalledWith({ subscription: 'expired', limit: 5 })
    );
    expect(await screen.findByTestId('attention-list')).toHaveTextContent('Apex Retailers');
    expect(orgService.getSignupTrend).toHaveBeenCalledWith({ days: 30 });
    // Busiest clients are not loaded on Home
    expect(orgService.getMostActiveOrgs).not.toHaveBeenCalled();
  });

  it('shows a dash when the server does not send the subscription counts yet', async () => {
    const { subscriptionCounts, typeCounts, trialsEndingSoon, ...older } = STATS;
    expect(subscriptionCounts && typeCounts && trialsEndingSoon).toBeTruthy();
    orgService.getPlatformStats.mockImplementation(() => ok(older));
    renderPage('/superadmin', '/superadmin', <PlatformHomePage />);
    await waitFor(() => expect(screen.getByTestId('card-clients')).toHaveTextContent('42'));
    expect(screen.getByTestId('card-expired')).toHaveTextContent('—');
    expect(screen.getByTestId('card-grace')).toHaveTextContent('—');
    expect(screen.getByTestId('card-due-soon')).toHaveTextContent('—');
    expect(screen.getByTestId('card-trials-ending')).toHaveTextContent('—');
    expect(screen.queryByTestId('type-breakdown')).not.toBeInTheDocument();
  });

  it("says so when no client's plan has ended", async () => {
    orgService.getAdminOrganizations.mockImplementation(() => ok([], page([])));
    renderPage('/superadmin', '/superadmin', <PlatformHomePage />);
    expect(await screen.findByText('No client’s plan has ended.')).toBeInTheDocument();
  });
});

describe('Clients', () => {
  const renderClients = (path = '/superadmin/organizations') =>
    renderPage(path, '/superadmin/organizations', <ClientsPage />);

  it('lists clients with plan, type, subscription and status, and no on/off switch', async () => {
    renderClients();
    expect(await screen.findAllByText('Apex Retailers')).not.toHaveLength(0);
    expect(orgService.getAdminOrganizations).toHaveBeenCalledWith({ page: 1, limit: 15 });
    expect(screen.getAllByText('Paid until').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Ended', { selector: '[data-testid="subscription-badge"]' }).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Trial', { selector: '[data-testid="type-badge"]' }).length).toBeGreaterThan(0);
    expect(document.body).not.toHaveTextContent(/subscriptionStatus|Billing Cycle/);
    expect(screen.getAllByText('Suspended').length).toBeGreaterThan(0);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('fills the filters from the URL and sends them to the server', async () => {
    renderClients('/superadmin/organizations?subscription=grace&type=trial&status=suspended&plan=pro&page=2');
    await waitFor(() =>
      expect(orgService.getAdminOrganizations).toHaveBeenCalledWith({
        subscription: 'grace',
        type: 'trial',
        status: 'suspended',
        plan: 'pro',
        page: 2,
        limit: 15,
      })
    );
    expect(screen.getByRole('combobox', { name: 'Subscription' })).toHaveTextContent('In grace days');
    expect(screen.getByRole('combobox', { name: 'Type' })).toHaveTextContent('Trial');
    expect(screen.getByRole('button', { name: 'Suspended' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('combobox', { name: 'Plan' })).toHaveTextContent('Pro');
  });

  it('ignores filter values it does not know', async () => {
    renderClients('/superadmin/organizations?subscription=nonsense&type=gold&page=-4');
    await waitFor(() =>
      expect(orgService.getAdminOrganizations).toHaveBeenCalledWith({ page: 1, limit: 15 })
    );
    expect(screen.getAllByRole('button', { name: 'All' })[0]).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('combobox', { name: 'Subscription' })).toHaveTextContent('All subscriptions');
  });

  it('shows all clients for an old ?billing= link', async () => {
    renderClients('/superadmin/organizations?billing=overdue');
    await waitFor(() =>
      expect(orgService.getAdminOrganizations).toHaveBeenCalledWith({ page: 1, limit: 15 })
    );
    expect(orgService.getAdminOrganizations).not.toHaveBeenCalledWith(expect.objectContaining({ billing: expect.anything() }));
    expect(screen.getByRole('combobox', { name: 'Subscription' })).toHaveTextContent('All subscriptions');
  });

  it('changes filters through the chips and search, back to page 1', async () => {
    renderClients('/superadmin/organizations?page=3');
    await screen.findAllByText('Apex Retailers');
    fireEvent.click(screen.getByRole('button', { name: 'Suspended' }));
    await waitFor(() =>
      expect(orgService.getAdminOrganizations).toHaveBeenLastCalledWith({
        status: 'suspended',
        page: 1,
        limit: 15,
      })
    );
    expect(location()).toBe('/superadmin/organizations?status=suspended');

    fireEvent.change(screen.getByRole('searchbox', { name: 'Search clients by name' }), {
      target: { value: 'Apex' },
    });
    await waitFor(() =>
      expect(orgService.getAdminOrganizations).toHaveBeenLastCalledWith({
        status: 'suspended',
        search: 'Apex',
        page: 1,
        limit: 15,
      })
    );
    expect(location()).toContain('search=Apex');
  });

  it('offers "Clear filters" when nothing matches', async () => {
    orgService.getAdminOrganizations.mockImplementation(() => ok([], page([])));
    renderClients('/superadmin/organizations?status=suspended');
    fireEvent.click(await screen.findByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(location()).toBe('/superadmin/organizations'));
  });

  it('offers to add the first client when there are none', async () => {
    orgService.getAdminOrganizations.mockImplementation(() => ok([], page([])));
    renderClients();
    expect(await screen.findByText('No clients yet')).toBeInTheDocument();
  });

  it('shows an error with Try again', async () => {
    orgService.getAdminOrganizations.mockImplementationOnce(() => Promise.reject(new Error('down')));
    renderClients();
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findAllByText('Apex Retailers')).not.toHaveLength(0);
  });

  it('asks before suspending a client, then suspends it', async () => {
    renderClients();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Open Apex Retailers' }))[0]);
    const detail = await screen.findByRole('dialog', { name: 'Apex Retailers' });
    expect(within(detail).getByRole('link', { name: 'See people' })).toHaveAttribute(
      'href',
      '/superadmin/users?organizationId=aaaaaaaaaaaaaaaaaaaaaaa1'
    );
    fireEvent.click(within(detail).getByRole('button', { name: 'Suspend' }));
    const confirm = await screen.findByRole('dialog', { name: 'Suspend Apex Retailers?' });
    expect(orgService.toggleOrganizationStatus).not.toHaveBeenCalled();
    fireEvent.click(within(confirm).getByRole('button', { name: 'Suspend' }));
    await waitFor(() =>
      expect(orgService.toggleOrganizationStatus).toHaveBeenCalledWith('aaaaaaaaaaaaaaaaaaaaaaa1')
    );
    // The lists refresh after the change
    await waitFor(() => expect(orgService.getAdminOrganizations.mock.calls.length).toBeGreaterThan(1));
  });

  it('shows a failed suspend inside the confirm dialog', async () => {
    orgService.toggleOrganizationStatus.mockImplementationOnce(() =>
      Promise.reject({ response: { status: 400, data: { message: 'Could not change this client' } } })
    );
    renderClients();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Open Apex Retailers' }))[0]);
    const detail = await screen.findByRole('dialog', { name: 'Apex Retailers' });
    fireEvent.click(within(detail).getByRole('button', { name: 'Suspend' }));
    const confirm = await screen.findByRole('dialog', { name: 'Suspend Apex Retailers?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Suspend' }));
    expect(await within(confirm).findByRole('alert')).toHaveTextContent('Could not change this client');
  });

  it('keeps the show-once password open while the list refreshes', async () => {
    orgService.createClient.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          organization: { _id: 'o9', name: 'Ali Traders' },
          owner: { id: 'u9', name: 'Ali Khan', email: 'ali@shop.pk' },
          temporaryPassword: 'Tmp-4821',
        },
      },
    });
    renderClients();
    await screen.findAllByText('Apex Retailers');
    const calls = orgService.getAdminOrganizations.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: /New client/ }));
    const fill = (label, value) =>
      fireEvent.change(screen.getByLabelText(new RegExp(`^${label}\\*?$`)), { target: { value } });
    fill('Business name', 'Ali Traders');
    fill("Owner's first name", 'Ali');
    fill("Owner's last name", 'Khan');
    fill("Owner's email", 'ali@shop.pk');
    fireEvent.click(screen.getByRole('button', { name: 'Create client' }));

    expect(await screen.findByRole('dialog', { name: 'Client created' })).toBeInTheDocument();
    await waitFor(() => expect(orgService.getAdminOrganizations.mock.calls.length).toBeGreaterThan(calls));
    expect(screen.getByTestId('login-password')).toHaveTextContent('Tmp-4821');
  });
});

describe('New clients', () => {
  it('shows the period numbers, only days with new clients, and refetches for 90 days', async () => {
    renderPage('/superadmin/signup-trends', '/superadmin/signup-trends', <NewClientsPage />);
    await waitFor(() => expect(orgService.getSignupTrend).toHaveBeenCalledWith({ days: 30 }));
    expect(await screen.findByText('In this period')).toBeInTheDocument();
    const table = await screen.findAllByRole('table', { name: 'Days with new clients' });
    // 2 days with clients + header; the zero day is left out
    expect(within(table[0]).getAllByRole('row')).toHaveLength(3);

    fireEvent.click(screen.getByRole('button', { name: 'Last 90 days' }));
    await waitFor(() => expect(orgService.getSignupTrend).toHaveBeenCalledWith({ days: 90 }));
    expect(location()).toBe('/superadmin/signup-trends?days=90');
  });
});

describe('Busiest clients', () => {
  it('ranks clients by sales count, with the privacy note and no amounts', async () => {
    renderPage('/superadmin/activity', '/superadmin/activity', <BusiestClientsPage />);
    await waitFor(() =>
      expect(orgService.getMostActiveOrgs).toHaveBeenCalledWith({ limit: 10, days: 30 })
    );
    expect((await screen.findAllByText('Cascade Supplies')).length).toBeGreaterThan(0);
    expect(screen.getByTestId('privacy-note')).toHaveTextContent(
      'Sales amounts stay private to each client.'
    );
    expect(screen.getAllByText('1,450').length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/98,?000|45,?000|Rs/);

    fireEvent.click(screen.getByRole('button', { name: 'Last 7 days' }));
    await waitFor(() =>
      expect(orgService.getMostActiveOrgs).toHaveBeenCalledWith({ limit: 10, days: 7 })
    );
  });

  it('says so when there were no sales', async () => {
    orgService.getMostActiveOrgs.mockImplementation(() => ok([]));
    renderPage('/superadmin/activity', '/superadmin/activity', <BusiestClientsPage />);
    expect(await screen.findByText('No sales in this period')).toBeInTheDocument();
    expect(screen.getByTestId('privacy-note')).toBeInTheDocument();
  });
});

describe('People', () => {
  it('filters by role and shows one client from ?organizationId=', async () => {
    renderPage(
      '/superadmin/users?organizationId=aaaaaaaaaaaaaaaaaaaaaaa1',
      '/superadmin/users',
      <PeoplePage />
    );
    await waitFor(() =>
      expect(orgService.getAllUsers).toHaveBeenCalledWith({
        organizationId: 'aaaaaaaaaaaaaaaaaaaaaaa1',
        page: 1,
        limit: 20,
      })
    );
    expect((await screen.findAllByText('ayesha@apex.pk')).length).toBeGreaterThan(0);
    expect(screen.getByTestId('one-client-note')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Managers' }));
    await waitFor(() =>
      expect(orgService.getAllUsers).toHaveBeenLastCalledWith({
        organizationId: 'aaaaaaaaaaaaaaaaaaaaaaa1',
        role: 'manager',
        page: 1,
        limit: 20,
      })
    );

    fireEvent.click(screen.getByRole('button', { name: 'Show everyone' }));
    await waitFor(() =>
      expect(orgService.getAllUsers).toHaveBeenLastCalledWith({ role: 'manager', page: 1, limit: 20 })
    );
  });
});

describe('Super Admin routes are for the team only', () => {
  it.each([
    ['admin', '/dashboard'],
    ['manager', '/dashboard'],
    ['cashier', '/pos'],
  ])('sends %s away from /superadmin', (role, home) => {
    mockUser = { id: 'x', role };
    renderPage(
      '/superadmin/organizations',
      '/superadmin/*',
      <Routes>
        <Route element={<RoleRoute allowedRoles={['superAdmin']} />}>
          <Route path="organizations" element={<p>Clients page</p>} />
        </Route>
      </Routes>
    );
    expect(location()).toBe(home);
    expect(screen.queryByText('Clients page')).not.toBeInTheDocument();
  });
});

describe('Super Admin helpers', () => {
  it('reads filters and pages safely from the URL', () => {
    const params = new URLSearchParams('status=active&billing=bad&organizationId=%20x%20');
    expect(
      readFilters(params, {
        status: ['all', 'active'],
        billing: ['all', 'overdue'],
        organizationId: 'text',
      })
    ).toEqual({ status: 'active', billing: 'all', organizationId: 'x' });
    expect(readPage('3')).toBe(3);
    expect(readPage('0')).toBe(1);
    expect(readPage('2.5')).toBe(1);
    expect(readPage(null)).toBe(1);
  });

  it('sends only real filters to the server', () => {
    expect(cleanParams({ search: '', status: 'all', plan: 'pro', page: 1, x: null })).toEqual({
      plan: 'pro',
      page: 1,
    });
  });

  it('sums the trend and finds the busiest day', () => {
    const s = trendSummary([
      { date: '2026-12-01', count: 1 },
      { date: '2026-12-02', count: 0 },
      { date: '2026-12-03', count: 5 },
    ]);
    expect(s.total).toBe(6);
    expect(s.busiest).toEqual({ date: '2026-12-03', count: 5 });
    expect(s.average).toBe(2);
    expect(s.activeDays.map((d) => d.date)).toEqual(['2026-12-03', '2026-12-01']);
    expect(trendSummary([]).busiest).toBeNull();
    expect(sharePct(1, 4)).toBe(25);
    expect(sharePct(1, 0)).toBe(0);
  });

  it('shows the average per day with one decimal, never 0 for a few clients', () => {
    const t = i18n.t.bind(i18n);
    expect(formatAverage(0, t)).toBe('0.0');
    expect(formatAverage(1 / 30, t)).toBe('Less than 0.1');
    expect(formatAverage(3 / 30, t)).toBe('0.1');
    expect(formatAverage(2, t)).toBe('2.0');
    expect(i18n.t('platform.newClients.cards.lessThanTenth', { lng: 'ur' })).toBe('0.1 سے کم');
  });
});

describe('Tables and cards stay inside the page', () => {
  it('keeps the table scroll box positioned, so hidden labels cannot widen the page', () => {
    render(
      <MemoryRouter>
        <DataTable
          label="Clients"
          columns={[
            { key: 'name', label: 'Client', render: (r) => r.name },
            { key: 'open', label: <span className="sr-only">Open</span>, render: () => 'Open' },
          ]}
          rows={[{ id: 1, name: 'Apex' }]}
          rowKey={(r) => r.id}
        />
      </MemoryRouter>
    );
    const scrollBox = screen.getByRole('table', { name: 'Clients' }).parentElement;
    expect(scrollBox).toHaveClass('overflow-x-auto', 'relative');
  });

  it('shows the Home cards two per row on phones', async () => {
    renderPage('/superadmin', '/superadmin', <PlatformHomePage />);
    const grid = (await screen.findByTestId('card-clients')).parentElement;
    expect(grid).toHaveClass('grid-cols-2', 'lg:grid-cols-4');
  });
});
