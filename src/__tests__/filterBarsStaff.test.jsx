import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import toast from 'react-hot-toast';
import { setLanguage } from '../i18n';
import SalaryPayroll from '../pages/SalaryPayroll';
import AppUsersStaff from '../pages/AppUsersStaff';
import AppUsers from '../pages/AppUsers';
import MyTeam from '../pages/MyTeam';
import Categories from '../pages/Categories';
import CashierStockLookup from '../pages/CashierStockLookup';
import { getSalaryPayments } from '../services/salaryService';
import { getEmployees } from '../services/employeeService';
import { getStaff } from '../services/staffService';
import { getCategories } from '../services/categoryService';
import { getStock } from '../services/stockService';

// Filter bars on the staff, payroll, categories and cashier stock pages use
// the design-system fields and keep filtering the same way.

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role: 'admin', branchId: null }, permissions: null, permissionsLoading: false }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../components/ui/DashboardLayout', () => ({ default: ({ children }) => <>{children}</> }));
vi.mock('../utils/exportCsv', () => ({ exportToCsv: vi.fn() }));

const MAIN = 'b'.repeat(24);
const SADDAR = 'c'.repeat(24);

vi.mock('../services/salaryService', () => ({ recordSalaryPayment: vi.fn(), getSalaryPayments: vi.fn() }));
vi.mock('../services/employeeService', () => ({
  getEmployees: vi.fn(),
  createEmployee: vi.fn(),
  updateEmployee: vi.fn(),
  deactivateEmployee: vi.fn(),
}));
vi.mock('../services/staffService', () => ({
  getStaff: vi.fn(),
  createStaff: vi.fn(),
  updateStaff: vi.fn(),
  deactivateStaff: vi.fn(),
}));
vi.mock('../services/branchService', () => ({
  getBranches: vi.fn(() =>
    Promise.resolve({
      data: {
        success: true,
        data: [
          { _id: 'b'.repeat(24), name: 'Main', isActive: true },
          { _id: 'c'.repeat(24), name: 'Saddar', isActive: true },
        ],
      },
    })
  ),
}));
vi.mock('../services/categoryService', () => ({
  getCategories: vi.fn(),
  createCategory: vi.fn(),
  updateCategory: vi.fn(),
  deactivateCategory: vi.fn(),
}));
vi.mock('../services/stockService', () => ({ getStock: vi.fn() }));

const ok = (data = []) => Promise.resolve({ data: { success: true, data } });
const renderPage = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);

const STAFF = [
  { _id: 's1', firstName: 'Ali', lastName: 'Khan', email: 'ali@shop.pk', role: 'cashier', isActive: true, branchId: { _id: MAIN, name: 'Main' } },
  { _id: 's2', firstName: 'Sara', lastName: 'Butt', email: 'sara@shop.pk', role: 'manager', isActive: false, branchId: { _id: SADDAR, name: 'Saddar' } },
];
const EMPLOYEES = [
  { _id: 'e1', name: 'Bilal', designation: 'Helper', phone: '0300', monthlySalary: 30000, isActive: true, branchId: { _id: MAIN, name: 'Main' } },
  { _id: 'e2', name: 'Kamran', designation: 'Guard', phone: '0311', monthlySalary: 25000, isActive: false, branchId: { _id: SADDAR, name: 'Saddar' } },
];

beforeEach(async () => {
  vi.clearAllMocks();
  getStaff.mockImplementation(() => ok(STAFF));
  getEmployees.mockImplementation(() => ok(EMPLOYEES));
  getSalaryPayments.mockImplementation(() => ok([]));
  getCategories.mockImplementation(() => ok([{ _id: 'k1', name: 'seeds', isActive: true }]));
  getStock.mockImplementation(() =>
    ok([
      { _id: 'st1', quantity: 40, itemId: { _id: 'i1', name: 'Urea 50kg', sku: 'UR', reorderLevel: 5 } },
      { _id: 'st2', quantity: 0, itemId: { _id: 'i2', name: 'DAP 50kg', sku: 'DAP', reorderLevel: 5 } },
    ])
  );
  await act(() => setLanguage('en'));
});

async function choose(name, value, optionName) {
  const select = screen.getAllByRole('combobox', { name })[0];
  if (optionName) await waitFor(() => expect(within(select).getByRole('option', { name: optionName })).toBeInTheDocument());
  fireEvent.change(select, { target: { value } });
}

describe('Payroll filters', () => {
  it('sends the month and branch as before', async () => {
    renderPage(<SalaryPayroll />);
    await waitFor(() => expect(getSalaryPayments).toHaveBeenCalled());
    fireEvent.change(screen.getByLabelText(/^Payroll month/), { target: { value: '2026-11' } });
    await waitFor(() => expect(getSalaryPayments).toHaveBeenLastCalledWith({ month: '2026-11', limit: 200 }));
    await choose('Branch', MAIN, 'Main');
    await waitFor(() => expect(getSalaryPayments).toHaveBeenLastCalledWith({ month: '2026-11', limit: 200, branchId: MAIN }));
    expect(getEmployees).toHaveBeenLastCalledWith({ includeInactive: 'true', branchId: MAIN });
    expect(screen.getByRole('combobox', { name: 'Status' })).toHaveValue('all');
    expect(screen.getByRole('searchbox', { name: 'Search employee' })).toBeInTheDocument();
  });
});

describe('Staff page filters (/staff)', () => {
  it('search, role and status filter the list on the device', async () => {
    renderPage(<AppUsersStaff />);
    expect(await screen.findAllByText(/Sara/)).not.toHaveLength(0);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'ali@' } });
    await waitFor(() => expect(screen.queryAllByText(/Sara/)).toHaveLength(0));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: '' } });
    await choose('Role', 'manager');
    await waitFor(() => expect(screen.queryAllByText('ali@shop.pk')).toHaveLength(0));
    expect(screen.getAllByText(/Sara/).length).toBeGreaterThan(0);
    await choose('Status', 'active');
    await waitFor(() => expect(screen.queryAllByText(/sara@shop.pk/)).toHaveLength(0));
  });
});

describe('App users filters (/app-users)', () => {
  it('branch and status filter the list on the device', async () => {
    renderPage(<AppUsers />);
    expect(await screen.findAllByText(/sara@shop.pk/)).not.toHaveLength(0);
    await choose('Branch', MAIN, 'Main');
    await waitFor(() => expect(screen.queryAllByText(/sara@shop.pk/)).toHaveLength(0));
    expect(screen.getAllByText(/ali@shop.pk/).length).toBeGreaterThan(0);
    await choose('Status', 'inactive');
    await waitFor(() => expect(screen.queryAllByText(/ali@shop.pk/)).toHaveLength(0));
  });
});

describe('My team filters (/my-team)', () => {
  it('search and status filter the list on the device', async () => {
    renderPage(<MyTeam />);
    expect(await screen.findAllByText('Kamran')).not.toHaveLength(0);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'guard' } });
    await waitFor(() => expect(screen.queryAllByText('Bilal')).toHaveLength(0));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: '' } });
    await choose('Status', 'active');
    await waitFor(() => expect(screen.queryAllByText('Kamran')).toHaveLength(0));
    expect(screen.getAllByText('Bilal').length).toBeGreaterThan(0);
  });
});

describe('Categories: show inactive', () => {
  it('asks again with includeInactive', async () => {
    renderPage(<Categories />);
    await waitFor(() => expect(getCategories).toHaveBeenCalledWith({ includeInactive: false }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show inactive' }));
    await waitFor(() => expect(getCategories).toHaveBeenLastCalledWith({ includeInactive: true }));
  });
});

describe('Cashier stock lookup', () => {
  it('search and stock level filter on the device', async () => {
    renderPage(<CashierStockLookup />);
    expect(await screen.findByText('DAP 50kg')).toBeInTheDocument();
    fireEvent.change(screen.getByRole('combobox', { name: 'Stock level' }), { target: { value: 'out_of_stock' } });
    await waitFor(() => expect(screen.queryByText('Urea 50kg')).not.toBeInTheDocument());
    fireEvent.change(screen.getByRole('combobox', { name: 'Stock level' }), { target: { value: '' } });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search products' }), { target: { value: 'urea' } });
    await waitFor(() => expect(screen.queryByText('DAP 50kg')).not.toBeInTheDocument());
    expect(screen.getByText('Urea 50kg')).toBeInTheDocument();
  });

  it('a failed load shows inline with "Try again", not in a toast', async () => {
    getStock.mockImplementationOnce(() => Promise.reject(new Error('down')));
    renderPage(<CashierStockLookup />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the branch stock');
    expect(toast.error).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Urea 50kg')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
