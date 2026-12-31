import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, act, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import { BranchSelectionContext } from '../navigation/branchSelection';
import DayClosePage from '../pages/dayclose/DayClosePage';
import PaySupplierDialog from '../pages/suppliers/PaySupplierDialog';
import AttentionList from '../pages/home/AttentionList';
import StockInPage from '../pages/stock/stockin/StockInPage';
import SupplierPage from '../pages/suppliers/SupplierPage';
import { Route, Routes } from 'react-router-dom';
import * as stockService from '../services/stockService';
import * as purchaseService from '../services/purchaseService';
import * as dayCloseService from '../services/dayCloseService';
import * as supplierService from '../services/supplierService';
import toast from 'react-hot-toast';
import { karachiDay } from '../utils/dates';
import { submitWhileOff } from '../test/forms';

let mockUser;
let mockPermissions;

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser, permissions: mockPermissions, permissionsLoading: false }),
}));
// toast() itself is the info toast (saved after today's close)
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));
vi.mock('../services/accountService', () => ({
  getAccountProfile: vi.fn(() => Promise.resolve({ data: { data: { organization: { name: 'Ali Traders' } } } })),
}));

const ok = (data) => Promise.resolve({ data: { success: true, data } });
const today = new Date();
const pad = (n) => String(n).padStart(2, '0');
const TODAY = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;

vi.mock('../services/dayCloseService', () => ({
  getExpectedCash: vi.fn(() =>
    Promise.resolve({
      data: {
        data: {
          expectedCash: 12500,
          breakdown: { cashSales: 13000, cashRefunds: 1000, customerPaymentsCash: 500 },
          detail: { cashSaleCount: 7, creditSalesUpfront: 0, refundCount: 1, customerPaymentCount: 1 },
          expensesIncluded: false,
        },
      },
    })
  ),
  closeDay: vi.fn(() => Promise.resolve({ data: { data: {} } })),
  getDayCloses: vi.fn(),
}));
vi.mock('../services/supplierService', () => ({
  paySupplier: vi.fn(() => Promise.resolve({ data: { data: { entry: {}, currentBalance: 0 } } })),
  getSuppliers: vi.fn(() =>
    Promise.resolve({ data: { data: [{ _id: 's1', name: 'Punjab Seeds', currentBalance: 1000, isActive: true }] } })
  ),
  getSupplier: vi.fn(),
  getSupplierLedger: vi.fn(() => Promise.resolve({ data: { data: [], pagination: { page: 1, pages: 1, total: 0 } } })),
  deactivateSupplier: vi.fn(),
}));
// Like the server: the whole bill in one answer
vi.mock('../services/purchaseService', () => ({
  createPurchase: vi.fn(() => Promise.resolve({ data: { data: { purchase: {}, supplier: null } } })),
}));
vi.mock('../services/stockService', () => ({
  addStock: vi.fn((body) => Promise.resolve({ data: { data: { body } } })),
}));
vi.mock('../services/itemService', () => ({
  getItems: vi.fn(() =>
    Promise.resolve({
      data: {
        data: [
          { _id: 'i1', name: 'Maize Seed', sku: 'S1', costPrice: 850, sellingPrice: 1020 },
          { _id: 'i2', name: 'Cotton Seed', sku: 'S2', costPrice: 1100, sellingPrice: 1320 },
        ],
      },
    })
  ),
}));

const BRANCHES = [
  { _id: 'b1', name: 'Lahore', isActive: true },
  { _id: 'b2', name: 'Multan', isActive: true },
];

function renderWith(ui, { selectedBranchId = 'all', ownBranch = null, path = '/' } = {}) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BranchSelectionContext.Provider value={{ branches: BRANCHES, selectedBranchId, setSelectedBranchId: () => {}, ownBranch }}>
        <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
      </BranchSelectionContext.Provider>
    </QueryClientProvider>
  );
}

const openingBox = () => screen.getByRole('textbox', { name: /Cash at start of day/ });
const leftBox = () => screen.getByRole('textbox', { name: /Leave in drawer for tomorrow/ });
const typeIn = (el, value) => fireEvent.change(el, { target: { value } });

beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  await act(() => setLanguage('en'));
  dayCloseService.getDayCloses.mockImplementation(({ month }) =>
    ok({
      month,
      today: TODAY,
      closes: [],
      unclosedDays:
        month === TODAY.slice(0, 7)
          ? [{ date: '2000-01-02', branchId: 'b1', branchName: 'Lahore', saleCount: 3 }]
          : [{ date: '1999-12-30', branchId: 'b1', branchName: 'Lahore', saleCount: 1 }],
    })
  );
});

describe('Close the day', () => {
  it('shows what the drawer should hold and the live difference as the cash is counted', async () => {
    mockUser = { id: 'c1', role: 'cashier', branchId: 'b1' };
    mockPermissions = { dayClose: { view: true, close: true } };
    renderWith(<DayClosePage />, { ownBranch: { id: 'b1', name: 'Lahore' } });

    expect(await screen.findByTestId('expected-cash')).toHaveTextContent('12,500');
    expect(screen.getByText('Cash sales')).toBeInTheDocument();
    expect(screen.getByText('Cash given back')).toBeInTheDocument();
    expect(screen.getByText('Customer payments')).toBeInTheDocument();
    expect(screen.getByTestId('expenses-note')).toHaveTextContent('Expenses paid from the drawer are not included yet');
    // Staff: their own branch, not a picker; no history link for a cashier
    expect(screen.getByTestId('dayclose-branch')).toHaveTextContent('Lahore');
    expect(screen.queryByRole('link', { name: 'Day close history' })).not.toBeInTheDocument();
    expect(dayCloseService.getExpectedCash).toHaveBeenCalledWith({ branchId: 'b1', date: TODAY });

    // First close: no suggestion, the opening starts empty
    expect(openingBox()).toHaveValue('');
    typeIn(openingBox(), '0');
    expect(screen.getByTestId('should-hold')).toHaveTextContent('Rs. 12,500');
    const cash = screen.getByRole('textbox', { name: 'Cash in the drawer' });
    fireEvent.change(cash, { target: { value: '12300' } });
    expect(screen.getByTestId('cash-difference')).toHaveTextContent('Rs. 200 short');
    expect(screen.getByTestId('cash-difference')).toHaveClass('text-danger');
    fireEvent.change(cash, { target: { value: '12550' } });
    expect(screen.getByTestId('cash-difference')).toHaveTextContent('Rs. 50 extra');
    expect(screen.getByTestId('cash-difference')).toHaveClass('text-warning');
    fireEvent.change(cash, { target: { value: '12500' } });
    expect(screen.getByTestId('cash-difference')).toHaveTextContent('Exactly right');
    expect(screen.getByTestId('cash-difference')).toHaveClass('text-success');
  });

  it('fills the count from the note counter', async () => {
    mockUser = { id: 'c1', role: 'cashier', branchId: 'b1' };
    mockPermissions = { dayClose: { view: true, close: true } };
    renderWith(<DayClosePage />, { ownBranch: { id: 'b1', name: 'Lahore' } });
    await screen.findByTestId('expected-cash');
    typeIn(openingBox(), '0');

    fireEvent.click(screen.getByRole('button', { name: 'Count by note' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'How many Rs. 5,000 notes' }), { target: { value: '2' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'How many Rs. 1,000 notes' }), { target: { value: '2' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'How many Rs. 500 notes' }), { target: { value: '1' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Coins and anything else' }), { target: { value: '15' } });
    expect(screen.getByTestId('note-total')).toHaveTextContent('Rs. 12,515');
    expect(screen.getByRole('textbox', { name: 'Cash in the drawer' })).toHaveValue('12515');
    expect(screen.getByTestId('cash-difference')).toHaveTextContent('Rs. 15 extra');
  });

  it('lists past days not closed yet (newest first) and opens one with "Close"', async () => {
    mockUser = { id: 'c1', role: 'cashier', branchId: 'b1' };
    mockPermissions = { dayClose: { view: true, close: true } };
    renderWith(<DayClosePage />, { ownBranch: { id: 'b1', name: 'Lahore' } });

    const list = await screen.findByTestId('unclosed-days');
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('2 Jan');
    expect(rows[0]).toHaveTextContent('3 sales');
    expect(rows[1]).toHaveTextContent('30 Dec');

    fireEvent.click(within(rows[0]).getByRole('button', { name: /Close/ }));
    await waitFor(() => expect(dayCloseService.getExpectedCash).toHaveBeenCalledWith({ branchId: 'b1', date: '2000-01-02' }));
  });

  it('saves the count after confirming', async () => {
    mockUser = { id: 'c1', role: 'cashier', branchId: 'b1' };
    mockPermissions = { dayClose: { view: true, close: true } };
    const saved = [];
    dayCloseService.closeDay.mockImplementationOnce((body) => {
      const record = { id: 'x1', branchId: 'b1', date: body.date, expectedCash: 12500, countedCash: 12300, difference: -200, note: 'Paid tea', closedAt: new Date().toISOString() };
      saved.push(record);
      return ok(record);
    });
    dayCloseService.getDayCloses.mockImplementation(({ month }) => ok({ month, today: TODAY, closes: [...saved], unclosedDays: [] }));
    renderWith(<DayClosePage />, { ownBranch: { id: 'b1', name: 'Lahore' } });
    await screen.findByTestId('expected-cash');

    typeIn(openingBox(), '0');
    fireEvent.change(screen.getByRole('textbox', { name: 'Cash in the drawer' }), { target: { value: '12300' } });
    typeIn(leftBox(), '0');
    fireEvent.change(screen.getByRole('textbox', { name: 'Note (optional)' }), { target: { value: 'Paid tea' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close the day' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('That is Rs. 200 short.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Yes, close the day' }));

    await waitFor(() =>
      expect(dayCloseService.closeDay).toHaveBeenCalledWith({
        branchId: 'b1',
        date: TODAY,
        countedCash: 12300,
        openingCash: 0,
        leftInDrawer: 0,
        note: 'Paid tea',
      })
    );
    expect(await screen.findByTestId('close-record')).toHaveTextContent('Saved — the day is closed');
  });

  it('shows a server refusal under the cash field, not in a toast', async () => {
    mockUser = { id: 'c1', role: 'cashier', branchId: 'b1' };
    mockPermissions = { dayClose: { view: true, close: true } };
    dayCloseService.closeDay.mockImplementationOnce(() =>
      Promise.reject({
        response: {
          status: 400,
          data: { message: '"countedCash" must be a number', code: 'VALIDATION_ERROR', errors: { countedCash: 'Counted cash must be a number' } },
        },
      })
    );
    renderWith(<DayClosePage />, { ownBranch: { id: 'b1', name: 'Lahore' } });
    await screen.findByTestId('expected-cash');

    fireEvent.click(screen.getByRole('button', { name: 'Close the day' }));
    expect(await screen.findByText('Enter the cash you counted.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const cash = screen.getByRole('textbox', { name: 'Cash in the drawer' });
    typeIn(openingBox(), '0');
    fireEvent.change(cash, { target: { value: '12300' } });
    typeIn(leftBox(), '0');
    fireEvent.click(screen.getByRole('button', { name: 'Close the day' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Yes, close the day' }));

    expect(await screen.findByText('Counted cash must be a number')).toBeInTheDocument();
    expect(cash).toHaveAttribute('aria-invalid', 'true');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('shows a refusal without a field above the button', async () => {
    mockUser = { id: 'c1', role: 'cashier', branchId: 'b1' };
    mockPermissions = { dayClose: { view: true, close: true } };
    dayCloseService.closeDay.mockImplementationOnce(() =>
      Promise.reject({ response: { status: 400, data: { message: 'Branch not found' } } })
    );
    renderWith(<DayClosePage />, { ownBranch: { id: 'b1', name: 'Lahore' } });
    await screen.findByTestId('expected-cash');
    typeIn(openingBox(), '0');
    fireEvent.change(screen.getByRole('textbox', { name: 'Cash in the drawer' }), { target: { value: '12300' } });
    typeIn(leftBox(), '0');
    fireEvent.click(screen.getByRole('button', { name: 'Close the day' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Yes, close the day' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Branch not found'));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('shows an already-closed day read-only', async () => {
    mockUser = { id: 'o1', role: 'admin' };
    mockPermissions = null;
    dayCloseService.getDayCloses.mockImplementation(({ month }) =>
      ok({
        month,
        today: TODAY,
        closes: [{ id: 'c9', branchId: 'b2', date: TODAY, expectedCash: 900, countedCash: 950, difference: 50, closedBy: { name: 'Ali Khan' }, closedAt: new Date().toISOString() }],
        unclosedDays: [],
      })
    );
    renderWith(<DayClosePage />, { selectedBranchId: 'b2' });
    const record = await screen.findByTestId('close-record');
    expect(record).toHaveTextContent('This day is closed');
    expect(record).toHaveTextContent('Rs. 50 extra');
    expect(record).toHaveTextContent('Closed by Ali Khan');
    expect(screen.queryByRole('textbox', { name: 'Cash in the drawer' })).not.toBeInTheDocument();
    expect(dayCloseService.getExpectedCash).not.toHaveBeenCalled();
    // Owner sees the history link
    expect(screen.getByRole('link', { name: 'Day close history' })).toBeInTheDocument();
  });
});

describe('Close the day: money paid out', () => {
  const NEW_EXPECTED = {
    expectedCash: 7500,
    breakdown: {
      cashSales: 13000,
      cashRefunds: 1000,
      customerPaymentsCash: 500,
      expensesPaid: 1200,
      supplierPayments: 3000,
      salaryPayments: 800,
    },
    detail: {
      cashSaleCount: 7,
      creditSalesUpfront: 0,
      refundCount: 1,
      customerPaymentCount: 1,
      expenseCount: 2,
      supplierPaymentCount: 1,
      salaryPaymentCount: 1,
    },
    expensesIncluded: true,
  };

  const asCashier = () => {
    mockUser = { id: 'c1', role: 'cashier', branchId: 'b1' };
    mockPermissions = { dayClose: { view: true, close: true } };
  };

  it('takes off expenses, supplier and salary payments, each on its own line with a count', async () => {
    asCashier();
    dayCloseService.getExpectedCash.mockImplementationOnce(() => ok(NEW_EXPECTED));
    renderWith(<DayClosePage />, { ownBranch: { id: 'b1', name: 'Lahore' } });

    expect(await screen.findByTestId('expected-cash')).toHaveTextContent('7,500');
    const lines = screen.getByTestId('expected-cash').parentElement;
    expect(within(lines).getByText('Expenses paid')).toBeInTheDocument();
    expect(within(lines).getByText('2 expenses')).toBeInTheDocument();
    expect(within(lines).getByText('Paid to suppliers')).toBeInTheDocument();
    expect(within(lines).getByText('1 payment, including stock-in paid now')).toBeInTheDocument();
    expect(within(lines).getByText('Salary paid')).toBeInTheDocument();
    expect(within(lines).getByText('1 salary payment')).toBeInTheDocument();
    expect(lines).toHaveTextContent('1,200');
    expect(lines).toHaveTextContent('3,000');
    expect(lines).toHaveTextContent('800');
    // The figures include expenses now, so the old warning is gone
    expect(screen.queryByTestId('expenses-note')).not.toBeInTheDocument();
    expect(screen.queryByTestId('expected-negative')).not.toBeInTheDocument();

    // The difference is worked out from the net figure (+ opening)
    typeIn(openingBox(), '0');
    fireEvent.change(screen.getByRole('textbox', { name: 'Cash in the drawer' }), { target: { value: '7500' } });
    expect(screen.getByTestId('cash-difference')).toHaveTextContent('Exactly right');
  });

  it('says so plainly when more was paid out than came in', async () => {
    asCashier();
    dayCloseService.getExpectedCash.mockImplementationOnce(() =>
      ok({ ...NEW_EXPECTED, expectedCash: -2000, breakdown: { ...NEW_EXPECTED.breakdown, supplierPayments: 12500 } })
    );
    renderWith(<DayClosePage />, { ownBranch: { id: 'b1', name: 'Lahore' } });

    expect(await screen.findByTestId('expected-cash')).toHaveTextContent('2,000');
    expect(screen.getByTestId('expected-cash')).toHaveClass('text-danger');
    expect(screen.getByTestId('expected-negative')).toHaveTextContent('More was paid out than came in');
  });

  it('shows the Urdu money-out lines and message', async () => {
    asCashier();
    await act(() => setLanguage('ur'));
    dayCloseService.getExpectedCash.mockImplementationOnce(() => ok({ ...NEW_EXPECTED, expectedCash: -10 }));
    renderWith(<DayClosePage />, { ownBranch: { id: 'b1', name: 'Lahore' } });

    await screen.findByTestId('expected-cash');
    expect(screen.getByText('ادا کیے گئے اخراجات')).toBeInTheDocument();
    expect(screen.getByText('سپلائرز کو ادائیگی')).toBeInTheDocument();
    expect(screen.getByText('ادا کی گئی تنخواہ')).toBeInTheDocument();
    expect(screen.getByTestId('expected-negative')).toHaveTextContent('جتنی رقم آئی اس سے زیادہ ادا کی گئی');
  });

  const closedWith = (close) =>
    dayCloseService.getDayCloses.mockImplementation(({ month }) =>
      ok({ month, today: TODAY, closes: [close], unclosedDays: [] })
    );
  const baseClose = {
    id: 'c9',
    branchId: 'b2',
    date: TODAY,
    countedCash: 950,
    closedBy: { name: 'Ali Khan' },
    closedAt: new Date().toISOString(),
  };

  it('shows an old saved close as before: no money-out lines, with the expenses note', async () => {
    mockUser = { id: 'o1', role: 'admin' };
    mockPermissions = null;
    closedWith({
      ...baseClose,
      expectedCash: 900,
      difference: 50,
      breakdown: { cashSales: 900, cashRefunds: 0, customerPaymentsCash: 0 },
      detail: { cashSaleCount: 3, refundCount: 0, customerPaymentCount: 0 },
    });
    renderWith(<DayClosePage />, { selectedBranchId: 'b2' });

    const record = await screen.findByTestId('close-record');
    expect(record).toHaveTextContent('Cash sales');
    expect(within(record).queryByText('Expenses paid')).not.toBeInTheDocument();
    expect(within(record).queryByText('Paid to suppliers')).not.toBeInTheDocument();
    expect(within(record).queryByText('Salary paid')).not.toBeInTheDocument();
    expect(within(record).getByTestId('expenses-note')).toBeInTheDocument();
  });

  it('shows the money-out lines on a saved close that has them', async () => {
    mockUser = { id: 'o1', role: 'admin' };
    mockPermissions = null;
    closedWith({ ...baseClose, ...NEW_EXPECTED, countedCash: 7400, difference: -100 });
    renderWith(<DayClosePage />, { selectedBranchId: 'b2' });

    const record = await screen.findByTestId('close-record');
    expect(within(record).getByText('Expenses paid')).toBeInTheDocument();
    expect(within(record).getByText('2 expenses')).toBeInTheDocument();
    expect(within(record).getByText('Paid to suppliers')).toBeInTheDocument();
    expect(within(record).getByText('Salary paid')).toBeInTheDocument();
    expect(record).toHaveTextContent('Rs. 100 short');
    expect(within(record).queryByTestId('expenses-note')).not.toBeInTheDocument();
  });
});

describe('Pay supplier', () => {
  const supplier = { _id: 's1', name: 'Punjab Seeds', currentBalance: 5000, isActive: true };

  it('refuses more than owed unless "Pay in advance" is ticked, then pays with an Idempotency-Key', async () => {
    mockUser = { id: 'm1', role: 'manager', branchId: 'b1' };
    mockPermissions = { suppliers: { view: true, pay: true } };
    renderWith(<PaySupplierDialog supplier={supplier} open onOpenChange={() => {}} />, { ownBranch: { id: 'b1', name: 'Lahore' } });

    const amount = screen.getByRole('textbox', { name: /Amount/ });
    expect(amount).toHaveValue('5000');
    fireEvent.change(amount, { target: { value: '6000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save payment' }));
    expect(await screen.findByText(/That is more than you have to pay \(Rs\. 5,000\)/)).toBeInTheDocument();
    expect(supplierService.paySupplier).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('checkbox', { name: /Pay in advance/ }));
    expect(screen.getByTestId('pay-after')).toHaveTextContent('Rs. 1,000 ahead');
    fireEvent.click(screen.getByRole('button', { name: 'Save payment' }));
    await waitFor(() => expect(supplierService.paySupplier).toHaveBeenCalledTimes(1));
    const [id, body, key] = supplierService.paySupplier.mock.calls[0];
    expect(id).toBe('s1');
    // Staff: the server uses their own branch, so no branchId is sent
    expect(body).toEqual({ amount: 6000, allowAdvance: true });
    expect(typeof key).toBe('string');
    expect(key.length).toBeGreaterThan(8);
  });

  it('shows the server’s overpayment rule under the amount and keeps the key for a retry', async () => {
    mockUser = { id: 'm1', role: 'manager', branchId: 'b1' };
    mockPermissions = { suppliers: { view: true, pay: true } };
    supplierService.paySupplier.mockImplementationOnce(() =>
      Promise.reject({
        response: {
          status: 400,
          data: { message: 'Payment is more than the balance', code: 'BUSINESS_RULE', errors: { amount: 'Payment is more than the balance' } },
        },
      })
    );
    renderWith(<PaySupplierDialog supplier={supplier} open onOpenChange={() => {}} />, { ownBranch: { id: 'b1', name: 'Lahore' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save payment' }));

    // The server's overpayment rule gets a simpler, translated line
    expect(await screen.findByText(/The balance changed: this is now more than you have to pay/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Amount/ })).toHaveAttribute('aria-invalid', 'true');
    expect(toast.error).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Save payment' }));
    await waitFor(() => expect(supplierService.paySupplier).toHaveBeenCalledTimes(2));
    expect(supplierService.paySupplier.mock.calls[1][2]).toBe(supplierService.paySupplier.mock.calls[0][2]);
    expect(toast.success).toHaveBeenCalled();
  });

  it('shows no internet inside the dialog, and a changed amount keeps the same key', async () => {
    mockUser = { id: 'm1', role: 'manager', branchId: 'b1' };
    mockPermissions = { suppliers: { view: true, pay: true } };
    supplierService.paySupplier.mockImplementationOnce(() =>
      Promise.reject({ isAxiosError: true, code: 'ERR_NETWORK', request: {} })
    );
    renderWith(<PaySupplierDialog supplier={supplier} open onOpenChange={() => {}} />, { ownBranch: { id: 'b1', name: 'Lahore' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save payment' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/internet/i);
    expect(toast.error).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole('textbox', { name: /Amount/ }), { target: { value: '4000' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save payment' }));
    await waitFor(() => expect(supplierService.paySupplier).toHaveBeenCalledTimes(2));
    expect(supplierService.paySupplier.mock.calls[1][2]).toBe(supplierService.paySupplier.mock.calls[0][2]);
  });

  it('makes the owner choose the paying branch', async () => {
    mockUser = { id: 'o1', role: 'admin' };
    mockPermissions = null;
    renderWith(<PaySupplierDialog supplier={supplier} open onOpenChange={() => {}} />);
    fireEvent.change(screen.getByRole('textbox', { name: /Amount/ }), { target: { value: '1000' } });
    submitWhileOff(screen.getByRole('button', { name: 'Save payment' }), 'Paid from branch');
    expect(await screen.findByText('Choose the branch that paid.')).toBeInTheDocument();
    expect(supplierService.paySupplier).not.toHaveBeenCalled();
  });
});

describe('Owner Home: days not closed', () => {
  it('lists days with sales not closed and links to close the newest one', () => {
    mockUser = { id: 'o1', role: 'admin' };
    renderWith(
      <AttentionList
        isOwner
        unclosedDays={[
          { date: '2026-12-03', branchId: 'b2', branchName: 'Multan', saleCount: 2 },
          { date: '2026-12-01', branchId: 'b1', branchName: 'Lahore', saleCount: 1 },
        ]}
      />
    );
    expect(screen.getByText('2 days with sales not closed')).toBeInTheDocument();
    expect(screen.getByText(/Multan · Thu 3 Dec, Lahore · Tue 1 Dec/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Close' })).toHaveAttribute('href', '/day-close?branch=b2&date=2026-12-03');
  });
});

const TODAY_PK = karachiDay();
/** An older server: POST /purchases is not there, so the lines go one by one. */
const noBills = () =>
  purchaseService.createPurchase.mockImplementationOnce(() =>
    Promise.reject({ response: { status: 404, data: { message: 'Route not found', code: 'NOT_FOUND' } } })
  );

describe('Stock in with a supplier', () => {
  it('saves the whole bill in one request, with what was paid now', async () => {
    mockUser = { id: 'm1', role: 'manager', branchId: 'b1' };
    mockPermissions = { stock: { addPurchase: true }, suppliers: { view: true, create: true } };
    renderWith(<StockInPage />, { ownBranch: { id: 'b1', name: 'Lahore' }, path: '/stock/in?supplier=s1' });

    expect(await screen.findByTestId('chosen-supplier')).toHaveTextContent('Punjab Seeds');
    const search = await screen.findByRole('searchbox', { name: 'Find a product to add' });
    fireEvent.change(search, { target: { value: 'maize' } });
    fireEvent.click(screen.getByRole('button', { name: /Maize Seed/ }));
    fireEvent.change(search, { target: { value: 'cotton' } });
    fireEvent.click(screen.getByRole('button', { name: /Cotton Seed/ }));

    const qty = screen.getAllByRole('textbox', { name: /Quantity/ });
    fireEvent.change(qty[0], { target: { value: '2' } });
    fireEvent.change(qty[1], { target: { value: '5' } });
    // cost prices are prefilled from the products
    expect(screen.getAllByRole('textbox', { name: /Cost price/ }).map((i) => i.value)).toEqual(['850', '1100']);
    expect(screen.getByTestId('stockin-total')).toHaveTextContent('Rs. 7,200');

    fireEvent.change(screen.getByRole('textbox', { name: /Paid now/ }), { target: { value: '3000' } });
    expect(screen.getByTestId('stockin-added')).toHaveTextContent('Rs. 4,200 will be added to the money you have to pay Punjab Seeds.');

    fireEvent.click(screen.getByRole('button', { name: 'Save stock in' }));
    expect(await screen.findByTestId('stockin-done')).toHaveTextContent('Rs. 4,200');
    expect(purchaseService.createPurchase.mock.calls.map(([b]) => b)).toEqual([
      {
        branchId: 'b1', supplierId: 's1', paidAmount: 3000, billDate: TODAY_PK,
        lines: [{ itemId: 'i1', quantity: 2, costPrice: 850 }, { itemId: 'i2', quantity: 5, costPrice: 1100 }],
      },
    ]);
    expect(stockService.addStock).not.toHaveBeenCalled();
  });

  it('sends the optional bill number and note, trimmed', async () => {
    mockUser = { id: 'm1', role: 'manager', branchId: 'b1' };
    mockPermissions = { stock: { addPurchase: true }, suppliers: { view: false } };
    renderWith(<StockInPage />, { ownBranch: { id: 'b1', name: 'Lahore' }, path: '/stock/in' });

    const search = await screen.findByRole('searchbox', { name: 'Find a product to add' });
    fireEvent.change(search, { target: { value: 'maize' } });
    fireEvent.click(screen.getByRole('button', { name: /Maize Seed/ }));
    fireEvent.change(search, { target: { value: 'cotton' } });
    fireEvent.click(screen.getByRole('button', { name: /Cotton Seed/ }));
    const qty = screen.getAllByRole('textbox', { name: /Quantity/ });
    fireEvent.change(qty[0], { target: { value: '2' } });
    fireEvent.change(qty[1], { target: { value: '5' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Bill number' }), { target: { value: ' 778 ' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), { target: { value: ' two boxes ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save stock in' }));

    await screen.findByTestId('stockin-done');
    expect(purchaseService.createPurchase.mock.calls.map(([b]) => b)).toEqual([expect.objectContaining({ billNumber: '778', note: 'two boxes' })]);
  });

  it('warns when the cost is above the selling price, but still saves', async () => {
    mockUser = { id: 'm1', role: 'manager', branchId: 'b1' };
    // Items: Edit lets a manager set a new selling price from Stock in
    mockPermissions = { stock: { addPurchase: true }, items: { edit: true }, suppliers: { view: false } };
    renderWith(<StockInPage />, { ownBranch: { id: 'b1', name: 'Lahore' }, path: '/stock/in' });

    const search = await screen.findByRole('searchbox', { name: 'Find a product to add' });
    fireEvent.change(search, { target: { value: 'maize' } });
    fireEvent.click(screen.getByRole('button', { name: /Maize Seed/ }));
    fireEvent.change(screen.getByRole('textbox', { name: /Quantity/ }), { target: { value: '2' } });
    expect(screen.queryByTestId('below-cost-warning')).not.toBeInTheDocument();

    // The supplier raised the cost above today's selling price (1020)
    fireEvent.change(screen.getByRole('textbox', { name: /Cost price/ }), { target: { value: '1100' } });
    expect(screen.getByTestId('below-cost-warning')).toHaveTextContent('lower than the cost price');
    // A new selling price above the cost clears it
    fireEvent.change(screen.getByRole('textbox', { name: /New selling price/ }), { target: { value: '1200' } });
    expect(screen.queryByTestId('below-cost-warning')).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: /New selling price/ }), { target: { value: '' } });
    expect(screen.getByTestId('below-cost-warning')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Save stock in' }));
    await screen.findByTestId('stockin-done');
    expect(purchaseService.createPurchase.mock.calls.map(([b]) => b.lines)).toEqual([[{ itemId: 'i1', quantity: 2, costPrice: 1100 }]]);
  });

  it('on an older server, stops at a failed line and keeps the rest with what is still to pay', async () => {
    noBills();
    mockUser = { id: 'm1', role: 'manager', branchId: 'b1' };
    mockPermissions = { stock: { addPurchase: true }, suppliers: { view: true } };
    stockService.addStock
      .mockImplementationOnce(() => Promise.resolve({ data: { data: {} } }))
      .mockImplementationOnce(() => Promise.reject({ response: { data: { message: 'Item not found' } } }));
    renderWith(<StockInPage />, { ownBranch: { id: 'b1', name: 'Lahore' }, path: '/stock/in?supplier=s1' });

    const search = await screen.findByRole('searchbox', { name: 'Find a product to add' });
    await screen.findByTestId('chosen-supplier');
    fireEvent.change(search, { target: { value: 'maize' } });
    fireEvent.click(screen.getByRole('button', { name: /Maize Seed/ }));
    fireEvent.change(search, { target: { value: 'cotton' } });
    fireEvent.click(screen.getByRole('button', { name: /Cotton Seed/ }));
    const qty = screen.getAllByRole('textbox', { name: /Quantity/ });
    fireEvent.change(qty[0], { target: { value: '2' } });
    fireEvent.change(qty[1], { target: { value: '5' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Paid now/ }), { target: { value: '3000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save stock in' }));

    await waitFor(() => expect(screen.getAllByTestId('stockin-line')).toHaveLength(1));
    expect(screen.getByTestId('stockin-line')).toHaveTextContent('Cotton Seed');
    // 1700 was paid with the saved line; 1300 is left for the cotton line
    expect(screen.getByRole('textbox', { name: /Paid now/ })).toHaveValue('1300');
    // Told inside the form, above Save, not in a toast
    expect(screen.getByRole('alert')).toHaveTextContent('1 saved, 1 not saved: Item not found');
    expect(toast.error).not.toHaveBeenCalled();
  });

  const rejectWith = (status, data) => () =>
    Promise.reject(Object.assign(new Error('x'), { isAxiosError: true, response: { status, data } }));

  async function addTwoLines() {
    const search = await screen.findByRole('searchbox', { name: 'Find a product to add' });
    await screen.findByTestId('chosen-supplier');
    fireEvent.change(search, { target: { value: 'maize' } });
    fireEvent.click(screen.getByRole('button', { name: /Maize Seed/ }));
    fireEvent.change(search, { target: { value: 'cotton' } });
    fireEvent.click(screen.getByRole('button', { name: /Cotton Seed/ }));
    const qty = screen.getAllByRole('textbox', { name: /Quantity/ });
    fireEvent.change(qty[0], { target: { value: '2' } });
    fireEvent.change(qty[1], { target: { value: '5' } });
  }

  it("shows the server's paidAmount refusal under Paid now, not in a toast", async () => {
    mockUser = { id: 'm1', role: 'manager', branchId: 'b1' };
    mockPermissions = { stock: { addPurchase: true }, suppliers: { view: true } };
    purchaseService.createPurchase.mockImplementationOnce(
      rejectWith(400, {
        success: false,
        code: 'BUSINESS_RULE',
        message: 'paidAmount cannot be more than the stock value (1700)',
        errors: { paidAmount: 'paidAmount cannot be more than the stock value (1700)' },
      })
    );
    renderWith(<StockInPage />, { ownBranch: { id: 'b1', name: 'Lahore' }, path: '/stock/in?supplier=s1' });
    await addTwoLines();
    fireEvent.change(screen.getByRole('textbox', { name: /Paid now/ }), { target: { value: '3000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save stock in' }));

    const paid = screen.getByRole('textbox', { name: /Paid now/ });
    await waitFor(() => expect(paid).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByText('paidAmount cannot be more than the stock value (1700)')).toBeInTheDocument();
    expect(paid).toHaveFocus();
    expect(toast.error).not.toHaveBeenCalled();
    // Changing the amount clears the old message
    fireEvent.change(paid, { target: { value: '1000' } });
    expect(screen.queryByText('paidAmount cannot be more than the stock value (1700)')).not.toBeInTheDocument();
  });

  it('on an older server, puts a line error on the line that failed and sends only once on a double tap', async () => {
    noBills();
    mockUser = { id: 'm1', role: 'manager', branchId: 'b1' };
    mockPermissions = { stock: { addPurchase: true }, suppliers: { view: true } };
    let release;
    stockService.addStock
      .mockImplementationOnce(() => new Promise((r) => { release = () => r({ data: { data: {} } }); }))
      .mockImplementationOnce(
        rejectWith(400, {
          success: false,
          code: 'VALIDATION_ERROR',
          message: '"costPrice" must be greater than or equal to 0',
          errors: { costPrice: '"costPrice" must be greater than or equal to 0' },
        })
      );
    renderWith(<StockInPage />, { ownBranch: { id: 'b1', name: 'Lahore' }, path: '/stock/in?supplier=s1' });
    await addTwoLines();
    const save = screen.getByRole('button', { name: 'Save stock in' });
    fireEvent.click(save);
    fireEvent.click(save);
    await waitFor(() => expect(stockService.addStock).toHaveBeenCalledTimes(1));
    release();

    await waitFor(() => expect(screen.getAllByTestId('stockin-line')).toHaveLength(1));
    const line = screen.getByTestId('stockin-line');
    expect(line).toHaveTextContent('Cotton Seed');
    expect(within(line).getByText('"costPrice" must be greater than or equal to 0')).toBeInTheDocument();
    expect(stockService.addStock).toHaveBeenCalledTimes(2);
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe('Supplier page: deactivate', () => {
  it('shows a failed deactivate inside the confirm dialog, not in a toast', async () => {
    mockUser = { id: 'o1', role: 'admin' };
    mockPermissions = null;
    supplierService.getSupplier.mockImplementation(() =>
      ok({ _id: 's1', name: 'Punjab Seeds', phone: '', address: '', currentBalance: 1000, isActive: true })
    );
    supplierService.deactivateSupplier.mockImplementationOnce(() =>
      Promise.reject({ response: { status: 400, data: { message: 'Pay what you owe first' } } })
    );
    renderWith(
      <Routes>
        <Route path="/suppliers/:id" element={<SupplierPage />} />
      </Routes>,
      { path: '/suppliers/s1' }
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Deactivate' }));
    const dialog = await screen.findByRole('dialog', { name: 'Deactivate Punjab Seeds?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Deactivate' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Pay what you owe first');
    expect(toast.error).not.toHaveBeenCalled();
  });
});

describe("Saved after today's close", () => {
  const LATE = "Saved after today's close — the owner will see it on the close";
  const lateToastShown = () => toast.mock.calls.some(([msg]) => msg === LATE);
  const supplier = { _id: 's1', name: 'Punjab Seeds', currentBalance: 5000, isActive: true };

  async function paySupplierNow() {
    mockUser = { id: 'm1', role: 'manager', branchId: 'b1' };
    mockPermissions = { suppliers: { view: true, pay: true } };
    renderWith(<PaySupplierDialog supplier={supplier} open onOpenChange={() => {}} />, { ownBranch: { id: 'b1', name: 'Lahore' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save payment' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
  }

  it('supplier payment: shows the info toast when the entry has afterDayClose', async () => {
    supplierService.paySupplier.mockImplementationOnce(() =>
      Promise.resolve({ data: { data: { entry: { _id: 'e1', afterDayClose: true }, currentBalance: 0 } } })
    );
    await paySupplierNow();
    expect(lateToastShown()).toBe(true);
  });

  it('supplier payment: shows nothing extra without the flag', async () => {
    await paySupplierNow();
    expect(lateToastShown()).toBe(false);
  });

  async function stockInWithPaid() {
    mockUser = { id: 'm1', role: 'manager', branchId: 'b1' };
    mockPermissions = { stock: { addPurchase: true }, suppliers: { view: true, create: true } };
    renderWith(<StockInPage />, { ownBranch: { id: 'b1', name: 'Lahore' }, path: '/stock/in?supplier=s1' });
    expect(await screen.findByTestId('chosen-supplier')).toHaveTextContent('Punjab Seeds');
    const search = await screen.findByRole('searchbox', { name: 'Find a product to add' });
    fireEvent.change(search, { target: { value: 'maize' } });
    fireEvent.click(screen.getByRole('button', { name: /Maize Seed/ }));
    fireEvent.change(screen.getByRole('textbox', { name: /Quantity/ }), { target: { value: '2' } });
    fireEvent.change(screen.getByRole('textbox', { name: /Paid now/ }), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save stock in' }));
    expect(await screen.findByTestId('stockin-done')).toBeInTheDocument();
  }

  it('stock in: shows the info toast when the supplier part has afterDayClose', async () => {
    purchaseService.createPurchase.mockImplementationOnce(() =>
      Promise.resolve({
        data: { data: { purchase: {}, supplier: { id: 's1', name: 'Punjab Seeds', currentBalance: 700, afterDayClose: true } } },
      })
    );
    await stockInWithPaid();
    expect(lateToastShown()).toBe(true);
  });

  it('stock in: shows nothing extra when the response has no flag (older server)', async () => {
    await stockInWithPaid();
    expect(lateToastShown()).toBe(false);
  });
});
