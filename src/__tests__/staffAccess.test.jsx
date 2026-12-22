import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { setLanguage } from '../i18n';
import ur from '../i18n/ur.json';
import StaffPermissions from '../pages/StaffPermissions';
import AppUsersStaff from '../pages/AppUsersStaff';
import { AppContent } from '../App';
import { changedOverrideKeys, resolveOverrides, toggleOverride } from '../pages/permissions/overrides';
import {
  getStaff,
  getStaffPermissions,
  resetStaffPermissions,
  updateStaffPermissions,
} from '../services/staffService';
import { chooseRowAction } from '../test/rowActions';

let auth;
vi.mock('../context/AuthContext', () => ({
  useAuth: () => auth,
  AuthProvider: ({ children }) => children,
}));
vi.mock('react-hot-toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
  Toaster: () => null,
}));
vi.mock('../services/staffService', () => ({
  getStaff: vi.fn(),
  createStaff: vi.fn(),
  updateStaff: vi.fn(),
  deactivateStaff: vi.fn(),
  getStaffPermissions: vi.fn(),
  updateStaffPermissions: vi.fn(),
  resetStaffPermissions: vi.fn(),
}));
vi.mock('../services/employeeService', () => ({
  getEmployees: vi.fn(() => Promise.resolve({ data: { success: true, data: [] } })),
  createEmployee: vi.fn(),
  updateEmployee: vi.fn(),
  deactivateEmployee: vi.fn(),
}));
vi.mock('../services/branchService', () => ({
  getBranches: vi.fn(() => Promise.resolve({ data: { success: true, data: [] } })),
}));
// Shell and pages are stubs: these tests only care who gets in
vi.mock('../components/layout/DashboardLayout', async () => {
  const { Outlet } = await import('react-router-dom');
  return { default: () => <Outlet /> };
});
vi.mock('../components/ui', async (original) => ({
  ...(await original()),
  DashboardLayout: ({ children }) => children,
}));
const stub = (name) => ({ default: () => <p>{`page:${name}`}</p> });
vi.mock('../pages/home/OwnerHome', () => stub('home'));
vi.mock('../pages/counter/CounterPage', () => stub('counter'));
vi.mock('../pages/stock/StockPage', () => stub('stock'));
vi.mock('../pages/Sales', () => stub('sales'));
vi.mock('../pages/Customers', () => stub('customers'));
vi.mock('../pages/CustomerLedgers', () => stub('ledgers'));
vi.mock('../pages/CustomerStatement', () => stub('statement'));
vi.mock('../pages/Payments', () => stub('payments'));

const CATALOG = { sales: ['view', 'create'], stock: ['view'] };
const ROLE = { sales: { view: true, create: false }, stock: { view: true } };
const ok = (data) => Promise.resolve({ data: { success: true, data } });
const detail = (overrides) =>
  ok({
    user: { _id: 's1', firstName: 'Ali', lastName: 'Khan', role: 'cashier' },
    roleDefault: ROLE,
    overrides,
    catalog: CATALOG,
  });

beforeEach(async () => {
  vi.clearAllMocks();
  auth = { user: { id: 'u1', role: 'admin' }, permissions: null, permissionsLoading: false };
  getStaffPermissions.mockImplementation(() => detail({ stock: { view: false } }));
  updateStaffPermissions.mockImplementation((id, permissions) => ok({ overrides: permissions }));
  resetStaffPermissions.mockImplementation(() => ok(null));
  await act(() => setLanguage('en'));
});

describe('override building', () => {
  it('keeps only differences and leaves other stored keys alone', () => {
    const stored = { stock: { view: false }, sales: { view: true } };
    const on = toggleOverride(ROLE, stored, 'sales', 'create');
    expect(on).toEqual({ stock: { view: false }, sales: { view: true, create: true } });
    expect(toggleOverride(ROLE, on, 'sales', 'create')).toEqual(stored);
    expect(toggleOverride(ROLE, { stock: { view: false } }, 'stock', 'view')).toEqual({});
  });

  it('resolves and counts changes', () => {
    expect(resolveOverrides(CATALOG, ROLE, { stock: { view: false } })).toEqual({
      sales: { view: true, create: false },
      stock: { view: false },
    });
    expect(changedOverrideKeys(CATALOG, { sales: { view: true } }, {})).toEqual(['sales.view']);
    expect(changedOverrideKeys(CATALOG, {}, {})).toEqual([]);
  });
});

const renderStaff = async () => {
  render(
    <MemoryRouter initialEntries={['/staff/s1/permissions']}>
      <Routes>
        <Route path="/staff/:id/permissions" element={<StaffPermissions />} />
      </Routes>
    </MemoryRouter>
  );
  fireEvent.click(await screen.findByRole('button', { name: /^Sales/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Stock/ }));
};
const boxes = () => screen.getAllByRole('checkbox'); // sales.view, sales.create, stock.view
const bar = () => screen.queryByRole('region', { name: 'Unsaved changes' });

describe('Staff access rights page', () => {
  it('marks custom boxes and saves only the differences', async () => {
    await renderStaff();
    expect(getStaffPermissions).toHaveBeenCalledWith('s1');
    expect(screen.getByRole('heading', { name: 'Access rights: Ali Khan' })).toBeInTheDocument();
    const [view, create, stock] = boxes();
    expect(view).toBeChecked();
    expect(stock).not.toBeChecked();
    expect(view).toHaveAccessibleDescription('Shop setting');
    expect(stock).toHaveAccessibleDescription('Custom');

    fireEvent.click(create);
    expect(create).toHaveAccessibleDescription('Custom');
    fireEvent.click(create);
    expect(bar()).toBeNull();
    fireEvent.click(create);
    fireEvent.click(within(bar()).getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(updateStaffPermissions).toHaveBeenCalledWith('s1', {
        stock: { view: false },
        sales: { create: true },
      })
    );
    await waitFor(() => expect(bar()).toBeNull());
  });

  it('a failed save stays on screen with the problem inline', async () => {
    updateStaffPermissions.mockImplementation(() => Promise.reject(new Error('boom')));
    await renderStaff();
    fireEvent.click(boxes()[1]);
    fireEvent.click(within(bar()).getByRole('button', { name: 'Save changes' }));
    expect(await within(bar()).findByRole('alert')).toBeInTheDocument();
    expect(boxes()[1]).toBeChecked();
  });

  it('reset asks first, then follows the shop setting', async () => {
    await renderStaff();
    fireEvent.click(screen.getByRole('button', { name: 'Reset to shop setting' }));
    expect(resetStaffPermissions).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(resetStaffPermissions).toHaveBeenCalledWith('s1'));
    await waitFor(() => expect(boxes()[2]).toBeChecked());
    expect(boxes()[2]).toHaveAccessibleDescription('Shop setting');
    expect(screen.getByRole('button', { name: 'Reset to shop setting' })).toBeDisabled();
  });

  it('reads in Urdu', async () => {
    await act(() => setLanguage('ur'));
    render(
      <MemoryRouter>
        <StaffPermissions />
      </MemoryRouter>
    );
    expect(await screen.findByText(ur.staffAccess.delayNote)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ur.staffAccess.reset })).toBeInTheDocument();
  });
});

describe('Staff list', () => {
  function Where() {
    return <p data-testid="where">{useLocation().pathname}</p>;
  }

  it('shows the Custom access badge and opens the access rights page', async () => {
    getStaff.mockImplementation(() =>
      ok([
        { _id: 's1', firstName: 'Ali', lastName: 'Khan', role: 'cashier', isActive: true, hasCustomPermissions: true },
        { _id: 's2', firstName: 'Sara', lastName: 'Noor', role: 'manager', isActive: true, hasCustomPermissions: false },
      ])
    );
    render(
      <MemoryRouter>
        <AppUsersStaff />
        <Where />
      </MemoryRouter>
    );
    await screen.findAllByText('Ali Khan');
    expect(screen.getAllByText('Custom access')).toHaveLength(1);
    await chooseRowAction(/more actions for ali khan/i, 'Access rights');
    expect(screen.getByTestId('where')).toHaveTextContent('/staff/s1/permissions');
  });
});

describe('page guards', () => {
  const open = (path, permissions, role = 'cashier') => {
    auth = { user: { id: 'u2', role }, permissions, permissionsLoading: false, isAuthenticated: true };
    return render(
      <MemoryRouter initialEntries={[path]}>
        <AppContent />
      </MemoryRouter>
    );
  };

  it.each([
    ['/stock', 'stock', 'view', 'stock'],
    ['/sales', 'sales', 'view', 'sales'],
    ['/customers', 'customers', 'view', 'customers'],
    ['/customer-ledgers', 'payments', 'viewLedger', 'ledgers'],
    ['/customers/c1/ledger', 'payments', 'viewLedger', 'statement'],
    ['/payments', 'payments', 'viewLedger', 'payments'],
  ])('%s needs %s.%s', async (path, module, action, page) => {
    const allowed = open(path, { [module]: { [action]: true } });
    expect(await screen.findByText(`page:${page}`)).toBeInTheDocument();
    allowed.unmount();
    open(path, {});
    expect(await screen.findByText('page:counter')).toBeInTheDocument();
  });

  it('the Counter stays open with no permissions (offline reload)', async () => {
    open('/pos', {});
    expect(await screen.findByText('page:counter')).toBeInTheDocument();
  });
});
