import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import toast from 'react-hot-toast';
import { setLanguage } from '../i18n';
import Sales from '../pages/Sales';
import Payments from '../pages/Payments';
import Expenses from '../pages/Expenses';
import Customers from '../pages/Customers';
import CustomerLedgers from '../pages/CustomerLedgers';
import { DateRangeFilter } from '../pages/filters/FilterParts';
import { dateRangeProblem, rangeIsValid } from '../pages/filters/filterRules';
import { getSales } from '../services/saleService';
import { getCustomerLedger, getOutstandingBalance } from '../services/paymentService';
import { getCustomers } from '../services/customerService';
import { getExpenses } from '../services/expenseService';

// Filter bars use the design-system fields. Same query params as before; a
// "to" date before "from" shows a message under "to" and asks for nothing.

let authUser = { id: 'u1', role: 'admin', branchId: null };
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: authUser, permissions: null }),
}));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../components/ui/DashboardLayout', () => ({ default: ({ children }) => <>{children}</> }));

const BRANCH = 'b'.repeat(24);
const CUSTOMER = 'c'.repeat(24);

vi.mock('../services/saleService', () => ({
  createSale: vi.fn(),
  getSales: vi.fn(),
  getSaleById: vi.fn(),
  getSaleReturns: vi.fn(),
  createSaleReturn: vi.fn(),
}));
vi.mock('../services/branchService', () => ({
  getBranches: vi.fn(() =>
    Promise.resolve({ data: { success: true, data: [{ _id: 'b'.repeat(24), name: 'Main', isActive: true }] } })
  ),
}));
vi.mock('../services/itemService', () => ({ getItems: vi.fn(() => Promise.resolve({ data: { data: [] } })) }));
vi.mock('../services/api', () => ({ default: { get: vi.fn(() => Promise.resolve({ data: { data: [] } })) } }));
vi.mock('../services/paymentService', () => ({
  recordPayment: vi.fn(),
  getCustomerLedger: vi.fn(),
  getOutstandingBalance: vi.fn(),
}));
vi.mock('../services/customerService', () => ({
  getCustomers: vi.fn(),
  createCustomer: vi.fn(),
  updateCustomer: vi.fn(),
  deactivateCustomer: vi.fn(),
}));
vi.mock('../services/expenseService', () => ({
  getExpenses: vi.fn(),
  createExpense: vi.fn(),
  updateExpense: vi.fn(),
  deleteExpense: vi.fn(),
}));

const list = (data = []) => Promise.resolve({ data: { success: true, data, pagination: null } });
const lastParams = (fn) => fn.mock.calls.at(-1)?.[0] ?? {};
const lastCallArg = (fn, i) => fn.mock.calls.at(-1)?.[i];
const renderPage = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>);
const RANGE_MESSAGE = 'The end date cannot be before the start date';

beforeEach(async () => {
  vi.clearAllMocks();
  authUser = { id: 'u1', role: 'admin', branchId: null };
  getSales.mockImplementation(() => list());
  getOutstandingBalance.mockImplementation(() =>
    list([{ _id: CUSTOMER, name: 'Tariq Farms', phone: '0300', currentBalance: 5000 }])
  );
  getCustomerLedger.mockImplementation(() =>
    Promise.resolve({ data: { success: true, data: { customer: { currentBalance: 5000 }, entries: [] }, pagination: null } })
  );
  getCustomers.mockImplementation(() => list([]));
  getExpenses.mockImplementation(() => list([]));
  await act(() => setLanguage('en'));
});

/** Waits until the branch list has filled the select, then picks Main. */
async function pickBranch(name = 'Branch') {
  const select = screen.getByRole('combobox', { name });
  await waitFor(() => expect(within(select).getByRole('option', { name: 'Main' })).toBeInTheDocument());
  fireEvent.change(select, { target: { value: BRANCH } });
}

describe('date range rule', () => {
  it('only complains when both dates are set and "to" is before "from"', () => {
    expect(dateRangeProblem('2026-12-10', '2026-12-01')).toBe('validation.dateRange');
    expect(dateRangeProblem('2026-12-01', '2026-12-01')).toBeUndefined();
    expect(dateRangeProblem('', '2026-12-01')).toBeUndefined();
    expect(rangeIsValid('2026-12-01', '2026-12-10')).toBe(true);
    expect(rangeIsValid('2026-12-10', '2026-12-01')).toBe(false);
  });

  it('shows the message under "to", in Urdu too', async () => {
    const { rerender } = render(<DateRangeFilter from="2026-12-10" to="2026-12-01" onFromChange={() => {}} onToChange={() => {}} />);
    const to = screen.getByLabelText('To');
    expect(to).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText(RANGE_MESSAGE)).toBeInTheDocument();
    await act(() => setLanguage('ur'));
    rerender(<DateRangeFilter from="2026-12-10" to="2026-12-01" onFromChange={() => {}} onToChange={() => {}} />);
    expect(screen.getByLabelText('تک')).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('Sales filters', () => {
  it('sends branch, type and dates as before', async () => {
    renderPage(<Sales />);
    await waitFor(() => expect(getSales).toHaveBeenCalled());
    await pickBranch();
    await waitFor(() => expect(lastParams(getSales)).toMatchObject({ branchId: BRANCH }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Type' }), { target: { value: 'credit' } });
    await waitFor(() => expect(lastParams(getSales)).toMatchObject({ branchId: BRANCH, paymentType: 'credit' }));
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-10' } });
    await waitFor(() =>
      expect(lastParams(getSales)).toEqual({
        page: 1,
        limit: 20,
        branchId: BRANCH,
        paymentType: 'credit',
        startDate: '2026-12-01',
        endDate: '2026-12-10',
      })
    );
  });

  it('a "to" date before "from" shows the message and asks for nothing', async () => {
    renderPage(<Sales />);
    await waitFor(() => expect(getSales).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-10' } });
    await waitFor(() => expect(getSales).toHaveBeenCalledTimes(2));
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-01' } });
    expect(await screen.findByText(RANGE_MESSAGE)).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 30));
    expect(getSales).toHaveBeenCalledTimes(2);
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Payments filters', () => {
  it('sends the typed search and the branch as before', async () => {
    renderPage(<Payments />);
    await screen.findByText('Tariq Farms');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search customer' }), { target: { value: ' Tariq ' } });
    await waitFor(() => expect(lastParams(getOutstandingBalance)).toEqual({ page: 1, limit: 20, search: 'Tariq' }));
    await pickBranch();
    await waitFor(() =>
      expect(lastParams(getOutstandingBalance)).toEqual({ page: 1, limit: 20, search: 'Tariq', branchId: BRANCH })
    );
  });

  it('ledger dates: sent as before, and a wrong range asks for nothing', async () => {
    renderPage(<Payments />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ledger' }));
    await waitFor(() => expect(getCustomerLedger).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-05' } });
    await waitFor(() =>
      expect(lastCallArg(getCustomerLedger, 1)).toEqual({ page: 1, limit: 20, startDate: '2026-12-01', endDate: '2026-12-05' })
    );
    const calls = getCustomerLedger.mock.calls.length;
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-11-20' } });
    expect(await screen.findByText(RANGE_MESSAGE)).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 30));
    expect(getCustomerLedger).toHaveBeenCalledTimes(calls);
  });
});

describe('Expenses filters', () => {
  it('sends branch, category and dates as before; a wrong range asks for nothing', async () => {
    renderPage(<Expenses />);
    await waitFor(() => expect(getExpenses).toHaveBeenCalled());
    await pickBranch();
    fireEvent.change(screen.getByRole('combobox', { name: 'Category' }), { target: { value: 'rent' } });
    await waitFor(() =>
      expect(getExpenses).toHaveBeenLastCalledWith({ page: 1, limit: 20, branchId: BRANCH, category: 'rent' })
    );
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-10' } });
    await waitFor(() =>
      expect(getExpenses).toHaveBeenLastCalledWith({
        page: 1,
        limit: 20,
        branchId: BRANCH,
        category: 'rent',
        startDate: '2026-12-01',
        endDate: '2026-12-10',
      })
    );
    const calls = getExpenses.mock.calls.length;
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-20' } });
    expect(await screen.findByText(RANGE_MESSAGE)).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 30));
    expect(getExpenses.mock.calls.slice(calls).some(([p]) => p?.startDate === '2026-12-20')).toBe(false);
  });
});

describe('Customers filters', () => {
  it('sends search, branch and "show inactive" as before', async () => {
    renderPage(<Customers />);
    await waitFor(() => expect(getCustomers).toHaveBeenCalled());
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'Ali' } });
    await waitFor(() => expect(lastParams(getCustomers)).toMatchObject({ search: 'Ali' }));
    await pickBranch();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show inactive' }));
    await waitFor(() =>
      expect(lastParams(getCustomers)).toMatchObject({ search: 'Ali', branchId: BRANCH, includeInactive: true })
    );
  });
});

describe('Money owed to me (customer ledgers)', () => {
  it('a failed load shows inline with "Try again", not in a toast', async () => {
    getCustomers.mockImplementationOnce(() => Promise.reject(new Error('down')));
    getOutstandingBalance.mockImplementation(() => list([]));
    renderPage(<CustomerLedgers />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load your customers');
    expect(toast.error).not.toHaveBeenCalled();
    getCustomers.mockImplementation(() => list([{ _id: CUSTOMER, name: 'Tariq Farms', currentBalance: 100 }]));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Tariq Farms')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('the branch filter asks again for that branch; search filters on the device', async () => {
    getOutstandingBalance.mockImplementation(() => list([]));
    getCustomers.mockImplementation(() =>
      list([
        { _id: '1', name: 'Tariq Farms', phone: '0300', currentBalance: 100, branchId: BRANCH },
        { _id: '2', name: 'Bilal Traders', phone: '0311', currentBalance: 50, branchId: BRANCH },
      ])
    );
    renderPage(<CustomerLedgers />);
    expect(await screen.findByText('Bilal Traders')).toBeInTheDocument();
    await pickBranch();
    await waitFor(() => expect(getCustomers).toHaveBeenLastCalledWith({ branchId: BRANCH }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search customer' }), { target: { value: 'tariq' } });
    await waitFor(() => expect(screen.queryByText('Bilal Traders')).not.toBeInTheDocument());
    expect(screen.getByText('Tariq Farms')).toBeInTheDocument();
  });
});
