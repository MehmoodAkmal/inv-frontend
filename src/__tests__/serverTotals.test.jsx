import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import Customers from '../pages/Customers';
import Expenses from '../pages/Expenses';
import ItemsCatalog from '../pages/ItemsCatalog';
import Payments from '../pages/Payments';
import SalaryPayroll from '../pages/SalaryPayroll';
import Sales from '../pages/Sales';
import CustomerLedgers from '../pages/CustomerLedgers';
import SalesReviewPage from '../pages/sales/review/SalesReviewPage';
import { getCustomers } from '../services/customerService';
import { getExpenses } from '../services/expenseService';
import { getItems } from '../services/itemService';
import { getOutstandingBalance } from '../services/paymentService';
import { getSalaryPayments } from '../services/salaryService';
import { getEmployees } from '../services/employeeService';
import { getSales, getSalesForReview } from '../services/saleService';
import api from '../services/api';
import { loadAllPages } from '../utils/loadAllPages';
import { phoneMatches } from '../utils/phone';
import { useServerList } from '../utils/useServerList';
import { changeValue, findOption } from '../test/select';

// Phase 8 (PERF-P8, P17, P19, P20, P25): totals describe everything that
// matches, searching waits and drops late answers, and long lists load whole.

const USER = { id: 'u1', role: 'admin', branchId: null };
let mockPermissions = null;
let mockUser = USER;
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user: mockUser, permissions: mockPermissions }) }));
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
vi.mock('../components/ui/DashboardLayout', () => ({ default: ({ children }) => <>{children}</> }));
vi.mock('../services/api', () => ({ default: { get: vi.fn() } }));
vi.mock('../services/branchService', () => ({
  getBranches: vi.fn(() => Promise.resolve({ data: { success: true, data: [{ _id: 'b1', name: 'Main', isActive: true }] } })),
}));
vi.mock('../services/categoryService', () => ({
  getCategories: vi.fn(() =>
    Promise.resolve({ data: { success: true, data: [{ _id: 'c1', name: 'seeds', isActive: true }, { _id: 'c2', name: 'spray', isActive: true }] } })
  ),
  createCategories: vi.fn(),
}));
vi.mock('../services/customerService', () => ({ getCustomers: vi.fn(), createCustomer: vi.fn(), updateCustomer: vi.fn() }));
vi.mock('../services/expenseService', () => ({ getExpenses: vi.fn(), createExpense: vi.fn(), updateExpense: vi.fn(), deleteExpense: vi.fn() }));
vi.mock('../services/itemService', () => ({ getItems: vi.fn(), deactivateItem: vi.fn(), createItem: vi.fn(), updateItem: vi.fn(), generateSku: vi.fn() }));
vi.mock('../services/paymentService', () => ({ getOutstandingBalance: vi.fn(), recordPayment: vi.fn(), getCustomerLedger: vi.fn() }));
vi.mock('../services/salaryService', () => ({ getSalaryPayments: vi.fn(), recordSalaryPayment: vi.fn(), reverseSalaryPayment: vi.fn() }));
vi.mock('../services/employeeService', () => ({ getEmployees: vi.fn(), createEmployee: vi.fn(), updateEmployee: vi.fn(), deactivateEmployee: vi.fn() }));
vi.mock('../services/saleService', () => ({
  getSales: vi.fn(), getSaleById: vi.fn(), createSale: vi.fn(), getSaleReturns: vi.fn(), createSaleReturn: vi.fn(),
  getSalesForReview: vi.fn(), reviewSale: vi.fn(),
}));

const ok = (body) => Promise.resolve({ data: { success: true, ...body } });
const show = (ui) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>
  );
const pagesOf = (rows) => ({ page = 1, limit = 20 } = {}) =>
  ok({
    data: rows.slice((page - 1) * limit, page * limit),
    pagination: { total: rows.length, page, limit, totalPages: Math.ceil(rows.length / limit) },
  });
const later = () => {
  let answer;
  const promise = new Promise((r) => { answer = r; });
  return { promise, answer: (body) => act(async () => answer({ data: { success: true, ...body } })) };
};
const box = (name) => screen.getByRole('searchbox', { name });

beforeEach(async () => {
  vi.clearAllMocks();
  mockUser = USER;
  mockPermissions = null;
  for (const fn of [getCustomers, getExpenses, getItems, getOutstandingBalance, getSalaryPayments, getEmployees, getSales, getSalesForReview, api.get]) {
    fn.mockReset();
    fn.mockImplementation(() => ok({ data: [], pagination: null }));
  }
  await act(() => setLanguage('en'));
});

describe('useServerList', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('waits 300 ms after the last letter, trims, and goes back to page 1 at the same moment', () => {
    const seen = [];
    const { result } = renderHook(() => {
      const list = useServerList([]);
      seen.push([list.search, list.page]);
      return list;
    });
    act(() => result.current.setPage(3));
    for (const text of [' s', ' su', ' sug ']) {
      act(() => result.current.setText(text));
      act(() => vi.advanceTimersByTime(299));
    }
    expect(result.current.search).toBe('');
    act(() => vi.advanceTimersByTime(1));
    expect([result.current.search, result.current.page]).toEqual(['sug', 1]);
    // A space at the end is not a new search
    act(() => result.current.setText('sug  '));
    act(() => vi.advanceTimersByTime(500));
    expect(result.current.search).toBe('sug');
    // Emptying the box does not wait
    act(() => result.current.setText(''));
    act(() => vi.advanceTimersByTime(0));
    expect(result.current.search).toBe('');
  });

  it('a changed filter goes back to page 1, and only the newest request counts, none after leaving', () => {
    const { result, rerender, unmount } = renderHook(({ f }) => useServerList([f]), { initialProps: { f: 'a' } });
    act(() => result.current.setPage(4));
    rerender({ f: 'b' });
    expect(result.current.page).toBe(1);
    const first = result.current.startRequest();
    const second = result.current.startRequest();
    expect([first(), second()]).toEqual([false, true]);
    unmount();
    expect(second()).toBe(false);
  });
});

describe('loadAllPages', () => {
  const rows = (n) => Array.from({ length: n }, (_, i) => ({ _id: `r${i}` }));

  it('loads 201 and 450 rows whole, and asks once when everything fits', async () => {
    for (const [n, calls] of [[0, 1], [200, 1], [201, 2], [450, 3]]) {
      const get = vi.fn(pagesOf(rows(n)));
      expect(await loadAllPages(get)).toHaveLength(n);
      expect(get).toHaveBeenCalledTimes(calls);
    }
  });

  it('starts again when a row was added meanwhile, and never gives a part', async () => {
    let list = rows(201);
    const get = vi.fn((p) => {
      const res = pagesOf(list)(p);
      if (list.length === 201) list = [{ _id: 'new' }, ...list];
      return res;
    });
    expect(await loadAllPages(get)).toHaveLength(202);
    const broken = vi.fn((p) => (p.page === 2 ? Promise.reject(new Error('down')) : pagesOf(rows(300))(p)));
    await expect(loadAllPages(broken)).rejects.toThrow('down');
    let n = 201;
    await expect(loadAllPages((p) => pagesOf(rows((n += 1)))(p))).rejects.toThrow('incomplete');
  });

  it('follows a server that gives smaller pages than asked for, or no pagination', async () => {
    const small = vi.fn(({ page }) => pagesOf(rows(150))({ page, limit: 100 }));
    expect(await loadAllPages(small)).toHaveLength(150);
    expect(await loadAllPages(() => ok({ data: rows(3) }))).toHaveLength(3);
  });
});

describe('Expenses', () => {
  const summary = { totalAmount: 402000, count: 201, byCategory: [{ category: 'rent', amount: 400000, count: 200 }, { category: 'misc', amount: 2000, count: 1 }] };
  const rows = Array.from({ length: 20 }, (_, i) => ({ _id: `e${i}`, category: 'misc', amount: 1, date: '2026-12-05' }));

  it('201 expenses: cards, chart data and the line above the table use the server totals', async () => {
    getExpenses.mockImplementation((p) =>
      ok({ data: rows.slice(0, p.limit), summary: p.limit === 1 && p.startDate.endsWith('-11-01') ? { ...summary, totalAmount: 201000 } : summary, pagination: { total: 201, page: 1, limit: p.limit, totalPages: 11 } })
    );
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T23:30:00+05:00'));
    show(<Expenses />);
    vi.useRealTimers();
    await waitFor(() => expect(screen.getByTestId('expenses-total')).toHaveTextContent(/201 expenses, total .*402,000/));
    expect(await screen.findByText('+100.0%', { selector: '.text-2xl bdi' })).toBeInTheDocument();
    expect(getExpenses).toHaveBeenCalledWith({ startDate: '2026-12-01', endDate: '2026-12-31', page: 1, limit: 1 });
    expect(getExpenses).toHaveBeenCalledWith({ startDate: '2026-11-01', endDate: '2026-11-30', page: 1, limit: 1 });
    expect(screen.getByText('99.5%')).toBeInTheDocument(); // rent, although this page has none
    expect(screen.getByText('All expenses')).toBeInTheDocument();
  });

  it('an older server without totals: months are added up from every page, the page total is not claimed', async () => {
    const all = Array.from({ length: 250 }, (_, i) => ({ _id: `e${i}`, category: 'misc', amount: 10, date: '2026-12-05' }));
    getExpenses.mockImplementation((p) => pagesOf(all)(p));
    show(<Expenses />);
    await waitFor(() => expect(screen.getByTestId('expenses-total')).toHaveTextContent(/^250 expenses$/));
    expect((await screen.findAllByText(/2,500/)).length).toBeGreaterThan(0);
    expect(screen.getByText('This page only')).toBeInTheDocument();
  });

  it('a month that did not load shows a dash, not zero', async () => {
    getExpenses.mockImplementation((p) => (p.limit === 1 ? Promise.reject(new Error('down')) : ok({ data: [], summary: { totalAmount: 0, count: 0, byCategory: [] } })));
    show(<Expenses />);
    await waitFor(() => expect(screen.getAllByText('—').length).toBeGreaterThanOrEqual(3));
    expect(screen.queryByText('0.0%')).toBeNull();
  });
});

describe('Customers', () => {
  const rows = [
    { _id: '1', name: 'Ali', phone: '0300', currentBalance: 500, openingBalance: 0, isActive: true },
    { _id: '2', name: 'Bilal', phone: '0311', currentBalance: -50, openingBalance: 0, isActive: true },
  ];

  it('the cards use the totals of everyone who matches', async () => {
    getCustomers.mockImplementation(() =>
      ok({ data: rows, summary: { totalBalance: 1234567, withBalanceCount: 210, activeCount: 290, count: 300 }, pagination: { total: 300, page: 1, limit: 20, totalPages: 15 } })
    );
    show(<Customers />);
    const cards = await screen.findByTestId('customer-totals');
    expect(cards).toHaveTextContent('300');
    expect(cards).toHaveTextContent('210');
    expect(cards).toHaveTextContent('1,234,567');
    expect(cards).not.toHaveTextContent('This page only');
    expect(screen.getByPlaceholderText('Customer name or phone…')).toBeInTheDocument();
  });

  it('an older server: the old sums, marked as this page only when there are more pages', async () => {
    getCustomers.mockImplementation(() => ok({ data: rows, pagination: { total: 300, page: 1, limit: 20, totalPages: 15 } }));
    show(<Customers />);
    const cards = await screen.findByTestId('customer-totals');
    expect(cards).toHaveTextContent('300');
    expect(cards).toHaveTextContent('500');
    expect(within(cards).getAllByText('This page only')).toHaveLength(2);
  });

  it('sends one request for a typed word and ignores a late answer', async () => {
    show(<Customers />);
    await waitFor(() => expect(getCustomers).toHaveBeenCalledTimes(1));
    const [slow, fast] = [later(), later()];
    getCustomers.mockImplementationOnce(() => slow.promise).mockImplementationOnce(() => fast.promise);
    for (const v of ['A', 'Al', ' Ali ']) changeValue(box('Search'), v);
    await waitFor(() => expect(getCustomers).toHaveBeenLastCalledWith({ page: 1, limit: 20, search: 'Ali' }));
    expect(getCustomers).toHaveBeenCalledTimes(2);
    changeValue(box('Search'), 'Bil');
    await waitFor(() => expect(getCustomers).toHaveBeenLastCalledWith({ page: 1, limit: 20, search: 'Bil' }));
    await fast.answer({ data: [rows[1]] });
    await slow.answer({ data: [rows[0]] });
    expect(screen.getByText('Bilal')).toBeInTheDocument();
    expect(screen.queryByText('Ali')).toBeNull();
  });
});

describe('Products', () => {
  const item = (id, name, extra) => ({ _id: id, name, unit: 'kg', costPrice: 80, sellingPrice: 100, categoryId: { _id: 'c1', name: 'seeds' }, isActive: true, ...extra });
  const summary = { count: 3000, allCategoriesCount: 3400, byCategory: [{ categoryId: 'c1', count: 3000 }, { categoryId: 'c2', count: 400 }], avgMargin: 12.5 };

  it('cards and category buttons use the server totals; server results are never filtered again', async () => {
    getItems.mockImplementation(() => ok({ data: [item('i1', 'Dettol (250ml)')], summary, pagination: { total: 3000, page: 1, limit: 20, totalPages: 150 } }));
    show(<ItemsCatalog />);
    const cards = await screen.findByTestId('catalog-totals');
    expect(cards).toHaveTextContent('3,000');
    expect(cards).toHaveTextContent('+12.5%');
    expect(screen.getByRole('button', { name: /^All Items/ })).toHaveTextContent('3,400');
    expect(await screen.findByRole('button', { name: /^Spray/ })).toHaveTextContent('400');
    // The server found it by something the page does not know
    changeValue(box('Search products'), 'detol ');
    await waitFor(() => expect(getItems).toHaveBeenLastCalledWith({ includeInactive: false, page: 1, limit: 20, search: 'detol' }));
    expect(await screen.findByText('Dettol (250ml)')).toBeInTheDocument();
    expect(screen.getByText('These totals are only for your search and filters.')).toBeInTheDocument();
  });

  it('without cost rights there is no margin card', async () => {
    mockUser = { id: 'u2', role: 'manager', branchId: 'b1' };
    mockPermissions = { items: { view: true } };
    const { avgMargin: _hidden, ...noCost } = summary;
    getItems.mockImplementation(() => ok({ data: [item('i1', 'Urea', { costPrice: undefined })], summary: noCost, pagination: { total: 3000, page: 1, limit: 20, totalPages: 150 } }));
    show(<ItemsCatalog />);
    expect(await screen.findByTestId('catalog-totals')).not.toHaveTextContent('Margin');
  });

  it('an older server: counts per category are hidden when only one page is known', async () => {
    getItems.mockImplementation(() => ok({ data: [item('i1', 'Urea')], pagination: { total: 3000, page: 1, limit: 20, totalPages: 150 } }));
    show(<ItemsCatalog />);
    const cards = await screen.findByTestId('catalog-totals');
    expect(cards).toHaveTextContent('3,000');
    expect(cards).toHaveTextContent('This page only');
    expect((await screen.findByRole('button', { name: /^Seeds/ })).textContent).toBe('Seeds');
  });
});

describe('Payments and customer ledgers search', () => {
  it('Payments drops a late answer', async () => {
    show(<Payments />);
    await waitFor(() => expect(getOutstandingBalance).toHaveBeenCalledTimes(1));
    const [slow, fast] = [later(), later()];
    getOutstandingBalance.mockImplementationOnce(() => slow.promise).mockImplementationOnce(() => fast.promise);
    const owes = (name) => ({ data: [{ _id: name, name, currentBalance: 10 }], pagination: null });
    changeValue(box('Search customer'), '+92 300');
    await waitFor(() => expect(getOutstandingBalance).toHaveBeenLastCalledWith({ page: 1, limit: 20, search: '+92 300' }));
    changeValue(box('Search customer'), '0311');
    await waitFor(() => expect(getOutstandingBalance).toHaveBeenLastCalledWith({ page: 1, limit: 20, search: '0311' }));
    await fast.answer(owes('Bilal'));
    await slow.answer(owes('Ali'));
    expect(screen.getByText('Bilal')).toBeInTheDocument();
    expect(screen.queryByText('Ali')).toBeNull();
  });

  it('customer ledgers find a phone in any style', async () => {
    getCustomers.mockImplementation(() => ok({ data: [{ _id: '1', name: 'Tariq', phone: '03001234567', currentBalance: 1 }, { _id: '2', name: 'Bilal', phone: '03111234567', currentBalance: 1 }] }));
    show(<CustomerLedgers />);
    await screen.findByText('Bilal');
    changeValue(box('Search customer'), ' +92 300-123 ');
    await waitFor(() => expect(screen.queryByText('Bilal')).toBeNull());
    expect(screen.getByText('Tariq')).toBeInTheDocument();
  });

  it('phone search matches like the server', () => {
    expect(['0300 123', '+92300', '92 300', '4567', '0092-300'].every((q) => phoneMatches('0300-1234567', q))).toBe(true);
    expect(phoneMatches('+92 300 1234567', '0300')).toBe(true);
    expect(['0311', 'ali', '', '-', '+92 123'].some((q) => phoneMatches('0300-1234567', q))).toBe(false);
  });
});

describe('Salary', () => {
  const people = Array.from({ length: 201 }, (_, i) => ({ _id: `p${i}`, name: `Person ${i}`, isActive: true, monthlySalary: 1000 }));
  const paid = people.map((p) => ({ _id: `pay-${p._id}`, employeeId: { _id: p._id }, amount: 1000, status: 'paid' }));

  it('employee 201 is paid, not pending', async () => {
    getEmployees.mockImplementation(() => ok({ data: people }));
    getSalaryPayments.mockImplementation((p) => pagesOf(paid)(p));
    show(<SalaryPayroll />);
    expect(await screen.findByText('201 of 201', { exact: false }, { timeout: 5000 })).toBeInTheDocument();
    expect(getSalaryPayments).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Pending', { selector: 'span' })).toBeNull();
  }, 20_000);

  it('when a page fails nobody is called unpaid', async () => {
    getEmployees.mockImplementation(() => ok({ data: people.slice(0, 3) }));
    getSalaryPayments.mockImplementation((p) => (p.page === 2 ? Promise.reject(new Error('down')) : pagesOf(paid)(p)));
    show(<SalaryPayroll />);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText('Person 0')).toBeNull();
    expect(screen.getAllByText('—').length).toBeGreaterThan(3);
  });
});

describe('Sales page', () => {
  it('asks for products and customers only when the manual form opens', async () => {
    const products = later();
    show(<Sales />);
    await waitFor(() => expect(getSales).toHaveBeenCalled());
    expect(getItems).not.toHaveBeenCalled();
    expect(api.get).not.toHaveBeenCalled();
    getItems.mockImplementation(() => products.promise);
    fireEvent.click(screen.getByRole('button', { name: /Manual Form/ }));
    expect(await screen.findByText('Loading your products…')).toBeInTheDocument();
    expect(getItems).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledWith('/customers');
    await products.answer({ data: [{ _id: 'i1', name: 'Sugar', sellingPrice: 1, isActive: true }] });
    expect(screen.queryByText('Loading your products…')).toBeNull();
    await findOption(within(screen.getByRole('dialog')).getByLabelText(/^Item/), 'Sugar');
  });
});

describe('Sales to review', () => {
  it('has pages when more than 100 wait', async () => {
    const sales = Array.from({ length: 101 }, (_, i) => ({ _id: `s${i}`, items: [], totalAmount: i, createdAt: '2026-12-05T10:00:00Z', reviewReasons: [], reviewStatus: 'pending' }));
    getSalesForReview.mockImplementation((p) => pagesOf(sales)(p));
    show(<SalesReviewPage />);
    await screen.findByTestId('review-list');
    fireEvent.click(screen.getByRole('button', { name: /Next/i }));
    await waitFor(() => expect(getSalesForReview).toHaveBeenLastCalledWith({ status: 'pending', limit: 100, page: 2 }));
    await waitFor(() => expect(screen.getByTestId('review-list').children).toHaveLength(1));
  });
});
