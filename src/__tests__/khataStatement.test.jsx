import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import i18n, { setLanguage } from '../i18n';
import CustomerStatement from '../pages/CustomerStatement';
import ReturnDialog from '../pages/sales/ReturnDialog';
import CustomerLedgers from '../pages/CustomerLedgers';
import { buildStatement, loadStatement } from '../pages/customers/statement';
import { periodDates } from '../pages/customers/statementPeriod';
import { getCustomerLedger, getOutstandingBalance, recordPayment } from '../services/paymentService';
import { createSaleReturn, getSaleReturns } from '../services/saleService';
import { getCustomers } from '../services/customerService';
import { exportToCsv } from '../utils/exportCsv';
import { karachiDay } from '../utils/dates';

vi.mock('../services/paymentService', () => ({ recordPayment: vi.fn(), getCustomerLedger: vi.fn(), getOutstandingBalance: vi.fn() }));
vi.mock('../services/saleService', () => ({ getSales: vi.fn(() => Promise.resolve({ data: { success: true, data: [] } })), getSaleReturns: vi.fn(), createSaleReturn: vi.fn() }));
vi.mock('../services/customerService', () => ({ getCustomers: vi.fn() }));
vi.mock('../services/branchService', () => ({
  getBranches: vi.fn(() => Promise.resolve({ data: { success: true, data: [] } })),
  getBranchById: vi.fn(() => Promise.resolve({ data: { data: { name: 'Saddar', address: 'Shop 14', phone: '0685871234' } } })),
}));
vi.mock('../services/accountService', () => ({
  getAccountProfile: vi.fn(() => Promise.resolve({ data: { data: { organization: { name: 'Ali Traders' } } } })),
}));
vi.mock('../services/moneyAccountService', async (orig) => ({ ...(await orig()), getPickerAccounts: vi.fn(() => Promise.resolve({ data: { success: true, data: [] } })) }));
vi.mock('../utils/exportCsv', () => ({ exportToCsv: vi.fn() }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role: 'manager', branchId: 'b1', organizationId: 'o1', firstName: 'Usman', lastName: 'Tariq' }, permissions: {} }),
}));

const ID = 'c'.repeat(24);
const oid = (n) => String(n).padStart(24, '0');
const entry = (n, type, amount, createdAt, more = {}) => ({ _id: oid(n), type, amount, createdAt, branchId: 'b1', ...more });
const CUSTOMER = { _id: ID, name: 'Ali Khan', phone: '0300-1234567', branch: 'Saddar', openingBalance: 50, currentBalance: 650, updatedAt: '2026-12-02T08:00:00Z' };
// 31 Oct 23:30 and 1 Nov 00:30 in Pakistan are the same day in UTC
const ENTRIES = [
  entry(1, 'sale', 1000, '2026-10-31T18:30:00Z'),
  entry(2, 'sale', 300, '2026-10-31T19:30:00Z'),
  entry(3, 'payment', 400, '2026-11-10T08:00:00Z', { createdBy: { firstName: 'Bilal', lastName: 'Shah' } }),
  entry(4, 'return', 200, '2026-11-12T08:00:00Z', { referenceSaleId: { _id: oid(77) }, referenceReturnId: oid(88) }),
  entry(5, 'writeoff', 100, '2026-11-13T08:00:00Z'),
  entry(6, 'writeoff_reversal', 100, '2026-11-14T08:00:00Z'),
  entry(7, 'payment', 100, '2026-12-02T08:00:00Z'),
];
const NOV = { startDate: '2026-11-01', endDate: '2026-11-30' };

const answer = (customer, entries, period) =>
  Promise.resolve({ data: { success: true, data: { customer, entries, ...(period ? { period } : {}) }, pagination: { total: entries.length } } });
/** The server; `knows` = it sends a period. */
const serve = ({ customer = CUSTOMER, knows = true, closing } = {}) => (_, { startDate, endDate }) => {
  if (!startDate || !knows) return answer(customer, ENTRIES);
  const inside = ENTRIES.filter((e) => karachiDay(e.createdAt) >= startDate && karachiDay(e.createdAt) <= endDate);
  const whole = buildStatement(customer, ENTRIES).rows;
  const at = (rows) => rows.at(-1)?.balanceAfter ?? customer.openingBalance;
  return answer(customer, inside, {
    startDate, endDate,
    openingBalance: at(whole.filter((r) => karachiDay(r.createdAt) < startDate)),
    closingBalance: closing ?? at(whole.filter((r) => karachiDay(r.createdAt) <= endDate)),
  });
};

let win;
const paper = () => win.document.write.mock.calls.at(-1)[0];
beforeEach(async () => {
  vi.clearAllMocks();
  window.localStorage.clear();
  getCustomerLedger.mockImplementation(serve());
  getSaleReturns.mockResolvedValue({ data: { data: [{ _id: oid(88), totalRefund: 250, creditApplied: 200, cashRefund: 50, items: [{ itemName: 'Urea <50>', quantity: 1, refundAmount: 250 }] }] } });
  win = { document: { open: vi.fn(), write: vi.fn(), close: vi.fn() }, focus: vi.fn(), print: vi.fn(), close: vi.fn() };
  vi.spyOn(window, 'open').mockReturnValue(win);
  await act(() => setLanguage('en'));
});
afterEach(() => window.open.mockRestore());

const show = (ui, path = `/customers/${ID}/ledger`) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/customers/:id/ledger" element={ui} />
          <Route path="/customer-ledgers" element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
const open = async () => {
  show(<CustomerStatement />);
  await waitFor(() => expect(document.querySelector('tbody')).not.toBeNull());
};
const summary = () => screen.getByTestId('statement-period');
const lines = () => [...document.querySelectorAll('tbody tr')].map((r) => r.textContent);
const chooseNovember = async () => {
  fireEvent.click(screen.getByLabelText('Choose dates'));
  fireEvent.change(await screen.findByLabelText('From'), { target: { value: NOV.startDate } });
  fireEvent.change(screen.getByLabelText('To'), { target: { value: NOV.endDate } });
};

describe('periodDates', () => {
  it('gives Pakistan months, also over a new year and a leap February', () => {
    expect(periodDates('all')).toBeNull();
    expect(periodDates('thisMonth', null, '2026-12-24')).toEqual({ startDate: '2026-12-01', endDate: '2026-12-24' });
    expect(periodDates('lastMonth', null, '2027-01-31')).toEqual({ startDate: '2026-12-01', endDate: '2026-12-31' });
    expect(periodDates('lastMonth', null, '2028-03-05')).toEqual({ startDate: '2028-02-01', endDate: '2028-02-29' });
  });
});

describe('statement of a period', () => {
  it('starts from the opening balance of the period and has its totals', async () => {
    const { customer, entries, period } = await loadStatement(ID, () => true, NOV);
    expect(getCustomerLedger).toHaveBeenCalledWith(ID, { ...NOV, page: 1, limit: 200 });
    const s = buildStatement(customer, entries, period);
    expect(s).toMatchObject({ opening: 1050, closing: 750, matches: true });
    expect(Object.fromEntries(s.totals.map((x) => [x.type, x.amount]))).toEqual({ sale: 300, payment: 400, return: 200, writeoff: 100, writeoff_reversal: 100 });
  });

  it('is the same from an older server that sends no period', async () => {
    const fresh = await loadStatement(ID, () => true, NOV);
    getCustomerLedger.mockImplementation(serve({ knows: false }));
    const old = await loadStatement(ID, () => true, NOV);
    expect(old.entries.map((e) => e._id)).toEqual(fresh.entries.map((e) => e._id));
    expect(old.period).toEqual(fresh.period);
  });

  it('starts again when a late sale changes the opening balance between two pages', async () => {
    const many = Array.from({ length: 250 }, (_, i) => entry(100 + i, 'sale', 1, '2026-11-05T08:00:00Z'));
    let openingBalance = 10;
    getCustomerLedger.mockImplementation((_, { page, limit }) => {
      const res = { data: { success: true, data: { customer: CUSTOMER, entries: many.slice((page - 1) * limit, page * limit), period: { ...NOV, openingBalance, closingBalance: openingBalance + 250 } }, pagination: { total: 250 } } };
      openingBalance = 20;
      return Promise.resolve(res);
    });
    const { period } = await loadStatement(ID, () => true, NOV);
    expect(period.openingBalance).toBe(20);
    expect(getCustomerLedger).toHaveBeenCalledTimes(4);
  });

  it('a period with the last change in it must also end at the balance of the customer', () => {
    const period = { startDate: '2026-12-01', endDate: '2026-12-31', openingBalance: 750, closingBalance: 650 };
    expect(buildStatement(CUSTOMER, [ENTRIES[6]], period).matches).toBe(true);
    expect(buildStatement({ ...CUSTOMER, currentBalance: 600 }, [ENTRIES[6]], period)).toMatchObject({ matches: false, shouldBe: 600 });
  });
});

describe('Customer statement page: periods', () => {
  it('shows everything first, then November with opening, entries and closing', async () => {
    await open();
    expect(getCustomerLedger).toHaveBeenLastCalledWith(ID, { page: 1, limit: 200 });
    expect(summary()).toHaveTextContent('All entries up to');
    expect(lines()).toHaveLength(9);

    await chooseNovember();
    await waitFor(() => expect(summary()).toHaveTextContent('1 Nov 2026 to 30 Nov 2026'));
    expect(lines()).toHaveLength(7);
    expect(lines()[0]).toMatch(/1 Nov 2026.*Opening balance.*1,050\.00/);
    expect(lines()[6]).toMatch(/30 Nov 2026.*Closing balance.*750\.00/);
    expect(summary()).toHaveTextContent(/Total sales on credit\+Rs\. 300\.00Total payments−Rs\. 400\.00Total goods returned−Rs\. 200\.00/);
  });

  it('puts the period on the paper and in the file, oldest first whatever the screen shows', async () => {
    await open();
    await chooseNovember();
    await waitFor(() => expect(summary()).toHaveTextContent('30 Nov 2026'));
    fireEvent.click(screen.getByText(/Oldest First/));
    expect(lines()[0]).toContain('Closing balance');

    fireEvent.click(screen.getByRole('button', { name: 'Print Statement' }));
    const doc = new DOMParser().parseFromString(paper(), 'text/html');
    expect(doc.body.textContent).toContain('1 Nov 2026 to 30 Nov 2026');
    const rows = [...doc.querySelectorAll('tbody tr')].map((r) => r.textContent);
    expect(rows[0]).toMatch(/Opening balance.*1,050\.00/);
    expect(rows.at(-1)).toMatch(/Closing balance.*750\.00/);

    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    const [name, table] = exportToCsv.mock.calls[0];
    expect(name).toBe('statement-Ali_Khan-2026-11-01-to-2026-11-30.csv');
    expect(table.rows[0]).toEqual(['2026-11-01', 'Opening balance', '', '', 1050, '1 Nov 2026 to 30 Nov 2026']);
    expect(table.rows.at(-1).slice(0, 5)).toEqual(['2026-11-30', 'Closing balance', '', '', 750]);
  });

  it('does not print, export or send a period that does not add up', async () => {
    getCustomerLedger.mockImplementation(serve({ closing: 700 }));
    await open();
    await chooseNovember();
    expect(await screen.findByRole('alert')).toHaveTextContent(/750\.00.*700\.00.*cannot print/);
    expect(screen.getByRole('button', { name: 'Print Statement' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Send balance' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Slip for/ })).toBeNull();
  });

  it('asks nothing and shows no old entries while the dates are wrong or missing', async () => {
    await open();
    await chooseNovember();
    await waitFor(() => expect(lines()).toHaveLength(7));
    const asked = getCustomerLedger.mock.calls.length;
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '' } });
    expect(await screen.findByText('Choose both dates to see the statement.')).toBeInTheDocument();
    expect(document.querySelector('tbody')).toBeNull();
    expect(screen.getByRole('button', { name: 'Print Statement' })).toBeDisabled();
    expect(getCustomerLedger).toHaveBeenCalledTimes(asked);
  });
});

describe('Slips', () => {
  const slipText = async () => (await screen.findByTestId('share-text')).textContent;

  it('reprints a payment from its row as a copy, with the balance now and its time', async () => {
    await open();
    fireEvent.click(screen.getAllByRole('button', { name: /^Slip for Rs\. 400\.00/ })[0]);
    const text = await slipText();
    for (const part of ['*Ali Traders*', 'Saddar', 'Shop 14', '0685871234', 'Payment received', 'COPY', 'Ali Khan', 'Received by: Bilal Shah', 'Amount received: Rs. 400.00', 'Total left to pay: Rs. 650.00', 'As of ']) {
      expect(text).toContain(part);
    }
    expect(screen.getByRole('link', { name: 'Open WhatsApp' }).href).toMatch(/^https:\/\/wa\.me\/923001234567\?text=/);
    fireEvent.click(screen.getByLabelText('58 mm'));
    fireEvent.click(screen.getByRole('button', { name: 'Print slip' }));
    expect(paper()).toContain('max-width: 48mm');
    expect(paper()).toContain('Rs. 650.00');
  });

  it('reprints a return with its products', async () => {
    await open();
    const slipButton = () => screen.getByRole('button', { name: /^Slip for Rs\. 200\.00/ });
    fireEvent.click(slipButton());
    const text = await slipText();
    expect(getSaleReturns).toHaveBeenCalledWith(oid(77));
    expect(text).toContain('Urea <50> × 1: Rs. 250.00');
    expect(text).toContain('Taken off what you have to pay: Rs. 200.00');
    expect(text).toContain('Cash given back: Rs. 50.00');
    fireEvent.click(screen.getByRole('button', { name: 'Print slip' }));
    expect(paper()).toContain('Urea &lt;50&gt;');
  });

  it('a return whose products cannot be read still has its amount', async () => {
    getSaleReturns.mockRejectedValue(new Error('no right'));
    await open();
    fireEvent.click(screen.getByRole('button', { name: /^Slip for Rs\. 200\.00/ }));
    expect(await slipText()).toContain('Total returned: Rs. 200.00');
  });

  it('is offered in the return dialog after saving, which stays open until Done', async () => {
    createSaleReturn.mockResolvedValue({
      data: { data: { _id: oid(88), createdAt: '2026-12-24T10:23:00Z', branchId: 'b1', totalRefund: 100, creditApplied: 100, cashRefund: 0, items: [{ itemName: 'Urea', quantity: 1, refundAmount: 100 }], customerBalanceNow: 550, customerBalanceAt: '2026-12-24T10:23:00Z' } },
    });
    const sale = { _id: oid(77), paymentType: 'credit', branchId: 'b1', customerId: { _id: ID, name: 'Ali Khan', phone: '03001234567' }, items: [{ _id: 'l1', itemId: 'i1', itemName: 'Urea', quantity: 2, sellingPrice: 100, lineTotal: 200 }], subtotal: 200, totalAmount: 200, amountPaid: 0 };
    const onOpenChange = vi.fn();
    const onDone = vi.fn();
    show(<ReturnDialog sale={sale} open onOpenChange={onOpenChange} onDone={onDone} />);
    fireEvent.change(screen.getByLabelText(/^Quantity to return/), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Return items' }));
    const text = await slipText();
    expect(text).toContain('Urea × 1: Rs. 100.00');
    expect(text).toContain('Total left to pay: Rs. 550.00');
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it.each([
    ['with the time', { customerBalanceAt: '2026-12-24T10:23:00Z' }, true],
    ['without the time (older server)', {}, false],
  ])('is offered after a payment is saved, %s', async (_, more, hasBalance) => {
    recordPayment.mockResolvedValue({ data: { success: true, data: { entry: entry(9, 'payment', 150, '2026-12-24T10:23:00Z'), currentBalance: 500, ...more } } });
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Record Payment' }));
    const form = within(document.querySelector('form'));
    const amount = form.getByLabelText(/^Payment Amount/);
    fireEvent.change(amount, { target: { value: '150' } });
    fireEvent.click(form.getByRole('button', { name: 'Record Payment' }));
    const text = await slipText();
    expect(text).toContain('Amount received: Rs. 150.00');
    expect(text).toContain('Received by: Usman Tariq');
    expect(text).not.toContain('COPY');
    expect(text.includes('Total left to pay: Rs. 500.00')).toBe(hasBalance);
    expect(text.includes('As of 24 Dec 2026, 15:23')).toBe(hasBalance);
  });
});

describe('Balance message', () => {
  const people = [
    { _id: 'x1', name: 'Ali Khan', phone: '0300 1234567', currentBalance: 650, branchId: { _id: 'b1', name: 'Saddar' }, createdAt: '2026-12-01T08:00:00Z' },
    { _id: 'x2', name: 'Bilal', phone: '', currentBalance: 90, branchId: { _id: 'b1', name: 'Saddar' }, createdAt: '2026-12-01T08:00:00Z' },
    { _id: 'x3', name: 'Clear', phone: '03007654321', currentBalance: 0, branchId: { _id: 'b1', name: 'Saddar' }, createdAt: '2026-12-01T08:00:00Z' },
  ];
  beforeEach(() => {
    getCustomers.mockResolvedValue({ data: { success: true, data: people } });
    getOutstandingBalance.mockResolvedValue({ data: { success: true, data: [], summary: { totalOutstanding: 740 } } });
  });

  it('is shown first, goes to the number of that customer, and is only about them', async () => {
    show(<CustomerLedgers />, '/customer-ledgers');
    fireEvent.click(await screen.findByRole('button', { name: 'Send balance to Ali Khan' }));
    const text = (await screen.findByTestId('share-text')).textContent;
    expect(text).toMatch(/^Assalam-o-Alaikum Ali Khan,\nYour balance at Ali Traders is Rs\. 650\.00 \(as of \d+ \w+ \d{4}, \d\d:\d\d\)\./);
    expect(text).not.toMatch(/Bilal|Clear|740/);
    const link = screen.getByRole('link', { name: 'Open WhatsApp' });
    expect(link.href).toBe(`https://wa.me/923001234567?text=${encodeURIComponent(text)}`);
  });

  it('opens the chat picker without a number, and is not offered at zero', async () => {
    show(<CustomerLedgers />, '/customer-ledgers');
    fireEvent.click(await screen.findByRole('button', { name: 'Send balance to Bilal' }));
    expect(await screen.findByText(/No mobile number is saved/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open WhatsApp' }).href).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(screen.queryByRole('button', { name: 'Send balance to Clear', hidden: true })).toBeNull();
  });

  it('is in Urdu in the Urdu app, from the statement too', async () => {
    await act(() => setLanguage('ur'));
    await open();
    fireEvent.click(screen.getByRole('button', { name: i18n.t('slips.balance.action') }));
    const text = (await screen.findByTestId('share-text')).textContent;
    expect(text).toContain('السلام علیکم Ali Khan');
    expect(text).toContain('Ali Traders پر آپ کا بقایا \u2066Rs. 650.00\u2069');
  });
});
