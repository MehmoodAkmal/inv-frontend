import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import TillCard from '../pages/home/TillCard';
import { salesSplit } from '../pages/home/homeUtils';
import Payments from '../pages/Payments';
import { SaleDetail } from '../pages/Sales';
import { leftOnCredit } from '../pages/sales/saleCredit';
import ExpectedCard from '../pages/dayclose/ExpectedCard';
import LateChanges from '../pages/dayclose/LateChanges';
import { moneyOutLines, notInDrawerOf, lateChangeLabel } from '../pages/dayclose/dayCloseUtils';
import { percentOf } from '../pages/customers/paymentRules';
import { movementLines } from '../pages/reports/reportData';
import { sendStockIn } from '../pages/stock/stockin/sendStockIn';
import { useStockInSave } from '../pages/stock/stockin/useStockInSave';
import { getOutstandingBalance } from '../services/paymentService';
import { addStock } from '../services/stockService';

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role: 'admin', branchId: null, currency: { code: 'PKR', symbol: 'Rs.' } }, permissions: null }),
}));
vi.mock('react-hot-toast', () => ({
  default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }),
}));
vi.mock('../services/customerService', () => ({ getCustomers: vi.fn(() => Promise.resolve({ data: { data: [] } })) }));
vi.mock('../services/branchService', () => ({ getBranches: vi.fn(() => Promise.resolve({ data: { data: [] } })) }));
vi.mock('../services/paymentService', () => ({ recordPayment: vi.fn(), getCustomerLedger: vi.fn(), getOutstandingBalance: vi.fn() }));
vi.mock('../services/moneyAccountService', async (importOriginal) => ({
  ...(await importOriginal()),
  getPickerAccounts: vi.fn(() => Promise.resolve({ data: { data: [] } })),
}));
vi.mock('../services/stockService', () => ({ addStock: vi.fn(), getStock: vi.fn() }));

beforeEach(async () => {
  vi.clearAllMocks();
  await act(() => setLanguage('en'));
});

describe('Owner Home "Today\'s till" (item 4)', () => {
  const summary = {
    today: {
      totalAmount: 12000,
      cashSales: 9000,
      creditSales: 3000,
      saleCount: 4,
      drawerNow: { amount: 9250, branchesKnown: 1, branchesTotal: 1, openDays: 0, unknown: [] },
      till: { salesToday: 12000, cashInDrawerNow: 7250, otherAccounts: 2000, owedFromToday: 1000, cashSalesInDrawer: 9000, customerPaymentsCash: 0 },
    },
  };

  it('shows Sales today and Cash in drawer now as two different numbers', () => {
    render(<TillCard summary={summary} loading={false} />);
    const card = screen.getByRole('region', { name: "Today's till" });
    expect(within(card).getByText('Sales today')).toBeInTheDocument();
    expect(within(card).getByText('Cash in drawer now')).toBeInTheDocument();
    // What is really in the drawer (from the last count), not what came in and went out today
    expect(within(card).getByTestId('till-drawer')).toHaveTextContent('Rs. 9,250');
    expect(within(card).queryByText(/7,250/)).not.toBeInTheDocument();
    expect(within(card).getByText(/Rs\. 12,000/)).toBeInTheDocument();
    expect(within(card).getByTestId('till-other')).toHaveTextContent('Rs. 2,000');
    expect(within(card).getByTestId('till-owed')).toHaveTextContent('Rs. 1,000');
  });

  it('the split bar is about how the sales were paid, never called the till', () => {
    render(<TillCard summary={summary} loading={false} />);
    const bar = screen.getByRole('img', { name: /Today's sales/ });
    expect(bar).toHaveAccessibleName("Today's sales: cash in drawer 75%, other accounts 17%, on credit 8%");
    expect(screen.getByText("How today's sales were paid")).toBeInTheDocument();
  });

  it('hides the other-accounts line when nothing went there, and survives an older server', () => {
    const { rerender } = render(
      <TillCard summary={{ today: { totalAmount: 500, saleCount: 1, till: { salesToday: 500, cashInDrawerNow: 500, otherAccounts: 0, owedFromToday: 0, cashSalesInDrawer: 500 } } }} loading={false} />
    );
    expect(screen.queryByTestId('till-other')).not.toBeInTheDocument();
    rerender(<TillCard summary={{ today: { totalAmount: 800, creditSales: 300, saleCount: 2 } }} loading={false} />);
    expect(screen.queryByText('Cash in drawer now')).not.toBeInTheDocument();
    expect(screen.getByText(/Rs\. 800/)).toBeInTheDocument();
  });

  it('shares add up to 100', () => {
    expect(salesSplit({ drawer: 1, other: 1, credit: 1 }).reduce((a, b) => a + b, 0)).toBe(100);
    expect(salesSplit({ drawer: 0, other: 0, credit: 0 })).toEqual([0, 0, 0]);
  });
});

describe('Payments page (items 10 and 27)', () => {
  const rows = [
    { _id: 'c1', name: 'Ali Khan', phone: '0300', currentBalance: 6000, percentOfTotal: 75 },
    { _id: 'c2', name: 'Bilal', phone: '', currentBalance: 2000, percentOfTotal: 25 },
  ];
  const renderPayments = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/payments']}>
          <Routes>
            <Route path="/payments" element={<Payments />} />
            <Route path="/customers/:id/ledger" element={<p>Ledger page of the customer</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

  beforeEach(() => {
    getOutstandingBalance.mockImplementation(() =>
      Promise.resolve({
        data: {
          success: true,
          data: rows,
          pagination: { total: 2, totalPages: 1, page: 1 },
          summary: { totalOutstanding: 8000, customerCount: 2, totalCollectedThisMonth: 100 },
        },
      })
    );
  });

  it('shows the total outstanding from the summary and the row percentages from the server', async () => {
    renderPayments();
    await screen.findByText('Ali Khan');
    expect(screen.getByText('Rs. 8,000.00')).toBeInTheDocument();
    expect(screen.getByText('75%')).toBeInTheDocument();
    expect(screen.getByText('25%')).toBeInTheDocument();
  });

  it('the Ledger button opens that customer\'s ledger page', async () => {
    renderPayments();
    await screen.findByText('Ali Khan');
    fireEvent.click(screen.getAllByRole('button', { name: 'Ledger' })[0]);
    expect(await screen.findByText('Ledger page of the customer')).toBeInTheDocument();
  });

  it('percentOf falls back to its own maths for an older server', () => {
    expect(percentOf({ currentBalance: 250 }, 1000)).toBe(25);
    expect(percentOf({ currentBalance: 250 }, 0)).toBe(0);
    expect(percentOf({ currentBalance: 250, percentOfTotal: 40 }, 1000)).toBe(40);
  });
});

describe('Sales list "Left on credit at sale" (item 14)', () => {
  const sale = {
    _id: 's1',
    createdAt: '2026-12-21T20:00:00Z',
    paymentType: 'credit',
    totalAmount: 1000,
    amountPaid: 200,
    balanceDue: 800,
    leftOnCreditAtSale: 800,
    customerId: { _id: 'c1', name: 'Ali Khan' },
    items: [],
  };

  it('the detail says "Left on credit at sale", links to the customer ledger and has no "Balance due"', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <SaleDetail sale={sale} onClose={() => {}} onReturn={() => {}} />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(screen.getByText('Left on credit at sale')).toBeInTheDocument();
    expect(screen.queryByText(/Balance due/i)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Customer ledger' })).toHaveAttribute('href', '/customers/c1/ledger');
    expect(screen.getByText('22 Dec 2026, 01:00')).toBeInTheDocument();
  });

  it('uses leftOnCreditAtSale, and balanceDue only for an older server', () => {
    expect(leftOnCredit({ leftOnCreditAtSale: 0, balanceDue: 500 })).toBe(0);
    expect(leftOnCredit({ balanceDue: 500 })).toBe(500);
  });
});

describe('Close the day for a cashier (item 38)', () => {
  const folded = {
    expectedCash: 4300,
    expensesIncluded: true,
    breakdown: { cashSales: 5000, cashRefunds: 0, customerPaymentsCash: 0, expensesPaid: 200, otherPaidOut: 500 },
    detail: { cashSaleCount: 3, expenseCount: 1, otherPaidOutCount: 2 },
  };
  const full = {
    ...folded,
    breakdown: { cashSales: 5000, cashRefunds: 0, customerPaymentsCash: 0, expensesPaid: 200, supplierPayments: 300, salaryPayments: 200 },
    detail: { cashSaleCount: 3, expenseCount: 1, supplierPaymentCount: 1, salaryPaymentCount: 1 },
  };

  it('draws one "Other payments from the drawer" row with its count, and no supplier or salary rows', () => {
    render(<ExpectedCard data={folded} />);
    expect(screen.getByText('Other payments from the drawer')).toBeInTheDocument();
    expect(screen.getByText('2 payments')).toBeInTheDocument();
    expect(screen.queryByText('Paid to suppliers')).not.toBeInTheDocument();
    expect(screen.queryByText('Salary paid')).not.toBeInTheDocument();
    expect(screen.getByTestId('expected-cash')).toHaveTextContent('Rs. 4,300');
  });

  it('owners and managers keep the two split rows and no folded row', () => {
    render(<ExpectedCard data={full} />);
    expect(screen.getByText('Paid to suppliers')).toBeInTheDocument();
    expect(screen.getByText('Salary paid')).toBeInTheDocument();
    expect(screen.queryByText('Other payments from the drawer')).not.toBeInTheDocument();
    expect(moneyOutLines(full).map((l) => l.key)).toEqual(['expensesPaid', 'supplierPayments', 'salaryPayments']);
    expect(moneyOutLines(folded).map((l) => l.key)).toEqual(['expensesPaid', 'otherPaidOut']);
  });

  it('the "not in drawer" part for other payments is listed', () => {
    const data = { ...folded, breakdown: { ...folded.breakdown, notInDrawer: { sales: 1000, otherPaidOut: 300 } }, detail: { ...folded.detail, notInDrawerCount: 2 } };
    expect(notInDrawerOf(data).parts.map((p) => p.key)).toEqual(['sales', 'otherPaidOut']);
    expect(notInDrawerOf(data).net).toBe(700);
  });

  it('a late change of kind other_paid_out has its own plain label', () => {
    const item = { kind: 'other_paid_out', action: 'create', amount: 300, cashEffect: -300, before: null, after: null };
    expect(lateChangeLabel((k, v) => (v ? `${k}|${v.kind}|${v.action}` : k), item)).toContain('other_paid_out');
    render(<LateChanges close={{ lateChanges: { count: 1, cashEffect: -300, items: [item] } }} />);
    expect(screen.getByText('Other payment added')).toBeInTheDocument();
  });
});

describe('Stock report "Opening stock" line (item 37)', () => {
  const m = { purchased: { units: 10, value: 100 }, openingStock: { units: 50, value: 400 }, sold: { units: 5 } };
  it('adds an Opening stock line after Bought in when there is some', () => {
    const keys = movementLines(m, null).map((l) => l.key);
    expect(keys.slice(0, 3)).toEqual(['purchased', 'openingStock', 'sold']);
    const line = movementLines(m, null)[1];
    expect(line.get(m)).toBe(50);
    expect(line.value(m)).toBe(400);
  });
  it('leaves it out when neither period has any (and for older servers)', () => {
    expect(movementLines({ purchased: { units: 1 }, openingStock: { units: 0, value: 0 } }, null).map((l) => l.key)).not.toContain('openingStock');
    expect(movementLines({ purchased: { units: 1 } }, null).map((l) => l.key)).not.toContain('openingStock');
  });
});

describe('Stock in retry with one key per line (item 36)', () => {
  const timeout = () => Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' });
  const saved = { data: { data: { batch: { _id: 'b1' }, stock: 5 } } };

  it('retries ONCE after a network failure with the SAME key and succeeds', async () => {
    addStock.mockRejectedValueOnce(timeout()).mockResolvedValueOnce(saved);
    const out = await sendStockIn({ itemId: 'i1', branchId: 'b', quantity: 5 }, { send: addStock, delayMs: 0 });
    expect(out.batch._id).toBe('b1');
    expect(addStock).toHaveBeenCalledTimes(2);
    const [k1, k2] = addStock.mock.calls.map((c) => c[1].idempotencyKey);
    expect(k1).toBeTruthy();
    expect(k1).toBe(k2);
  });

  it('a replayed 200 counts as success', async () => {
    addStock.mockResolvedValueOnce({ status: 200, data: { replayed: true, data: { replayed: true, batch: { _id: 'b1' } } } });
    const out = await sendStockIn({ itemId: 'i1' }, { send: addStock, delayMs: 0 });
    expect(out.replayed).toBe(true);
  });

  it('retries a 503 but never a real refusal (400, 403, 409)', async () => {
    addStock.mockRejectedValueOnce({ response: { status: 503 } }).mockResolvedValueOnce(saved);
    await sendStockIn({}, { send: addStock, delayMs: 0 });
    expect(addStock).toHaveBeenCalledTimes(2);
    addStock.mockClear();
    addStock.mockRejectedValue({ response: { status: 400, data: { message: 'no' } } });
    await expect(sendStockIn({}, { send: addStock, delayMs: 0 })).rejects.toMatchObject({ response: { status: 400 } });
    expect(addStock).toHaveBeenCalledTimes(1);
  });

  it('shows the error only after the retry also fails, and each line gets its own key', async () => {
    addStock.mockReset();
    addStock.mockRejectedValue(timeout());
    await expect(sendStockIn({}, { send: addStock, delayMs: 0 })).rejects.toThrow('timeout');
    expect(addStock).toHaveBeenCalledTimes(2);

    addStock.mockReset();
    addStock.mockResolvedValue(saved);
    await sendStockIn({}, { send: addStock, delayMs: 0 });
    await sendStockIn({}, { send: addStock, delayMs: 0 });
    expect(addStock.mock.calls[0][1].idempotencyKey).not.toBe(addStock.mock.calls[1][1].idempotencyKey);
  });

  it('the stock-in save hook saves two lines with two different keys', async () => {
    addStock.mockReset();
    addStock.mockResolvedValue(saved);
    const probe = { api: null };
    function Probe() {
      probe.api = useStockInSave();
      return null;
    }
    render(
      <QueryClientProvider client={new QueryClient()}>
        <Probe />
      </QueryClientProvider>
    );
    const res = await act(() => probe.api.run([{ itemId: 'a' }, { itemId: 'b' }]));
    expect(res).toMatchObject({ savedCount: 2, error: null });
    const keys = addStock.mock.calls.map((c) => c[1].idempotencyKey);
    expect(new Set(keys).size).toBe(2);
  });
});
