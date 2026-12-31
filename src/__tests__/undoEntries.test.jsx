import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import i18n, { setLanguage } from '../i18n';
import en from '../i18n/en.json';
import CustomerStatement from '../pages/CustomerStatement';
import Customers from '../pages/Customers';
import ProductDrawer from '../pages/stock/ProductDrawer';
import SupplierLedger from '../pages/suppliers/SupplierLedger';
import ExpectedCard from '../pages/dayclose/ExpectedCard';
import TillCard from '../pages/home/TillCard';
import { buildStatement } from '../pages/customers/statement';
import { statementCsv, statementPaper } from '../pages/customers/statementPaper';
import { closeSummaryRows } from '../pages/dayclose/closeShare';
import { lateChangeLabel, notInDrawerOf } from '../pages/dayclose/dayCloseUtils';
import { movementLines } from '../pages/reports/reportData';
import { describeMovement } from '../pages/stock/stockUtils';
import { entrySign } from '../pages/suppliers/supplierUtils';
import { accountLedgerSpec } from '../pages/accounts/ledgerRules';
import { blockedMessage, takenBack } from '../pages/undo/undoRules';
import { getCustomerLedger, reversePayment } from '../services/paymentService';
import { getCustomers } from '../services/customerService';
import { checkStockInReverse, getMovements, getStockBatches, reverseStockIn } from '../services/stockService';
import { getSupplierLedger } from '../services/supplierService';
import { statuses } from '../test/forms';
import { stillNeeded } from '../test/forms';

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('../services/paymentService', () => ({ recordPayment: vi.fn(), getCustomerLedger: vi.fn(), getOutstandingBalance: vi.fn(), reversePayment: vi.fn() }));
vi.mock('../services/customerService', () => ({ getCustomers: vi.fn() }));
vi.mock('../services/stockService', () => ({ getMovements: vi.fn(), getStockBatches: vi.fn(), checkStockInReverse: vi.fn(), reverseStockIn: vi.fn() }));
vi.mock('../services/supplierService', () => ({ getSupplierLedger: vi.fn() }));
vi.mock('../services/branchService', () => ({
  getBranches: vi.fn(() => Promise.resolve({ data: { success: true, data: [{ _id: 'b1', name: 'Saddar', isActive: true }] } })),
  getBranchById: vi.fn(() => Promise.resolve({ data: { data: { name: 'Saddar' } } })),
}));
vi.mock('../services/accountService', () => ({ getAccountProfile: vi.fn(() => Promise.resolve({ data: { data: { organization: { name: 'Ali Traders' } } } })) }));
let role = 'admin';
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role, branchId: 'b1', organizationId: 'o1', firstName: 'Akmal', lastName: 'Khan' }, permissions: { customers: { view: true } } }),
}));

const oid = (n) => String(n).padStart(24, '0');
const ID = oid(900);
const OWNER = { _id: 'u1', firstName: 'Akmal', lastName: 'Khan' };
const SALE = { _id: oid(1), type: 'sale', amount: 60000, createdAt: '2026-12-01T08:00:00Z', branchId: 'b1' };
const PAY = { _id: oid(2), type: 'payment', amount: 50000, createdAt: '2026-12-02T08:00:00Z', branchId: 'b1' };
const UNDO = { _id: oid(3), type: 'payment_reversal', amount: 50000, createdAt: '2026-12-03T08:00:00Z', branchId: 'b1', reversesEntryId: oid(2), createdBy: OWNER, note: 'One zero too many' };
const PAID = { ...PAY, reversedAt: UNDO.createdAt, reversedBy: OWNER, reversalReason: 'One zero too many', reversalEntryId: oid(3) };
const person = (currentBalance) => ({ _id: ID, name: 'Ali Khan', phone: '03001234567', openingBalance: 0, currentBalance, isActive: true, branchId: { _id: 'b1', name: 'Saddar' } });
const ledger = (entries, balance) => ({ data: { success: true, data: { customer: person(balance), entries }, pagination: { total: entries.length, totalPages: 1 } } });
const refuse = (status, code, message = 'refused') => Object.assign(new Error(message), { isAxiosError: true, response: { status, data: { success: false, code, message } } });

const show = (ui, path = '/') =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/customers/:id/ledger" element={ui} />
          <Route path="*" element={ui} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );

beforeEach(async () => {
  vi.clearAllMocks();
  role = 'admin';
  window.localStorage.clear();
  getCustomerLedger.mockResolvedValue(ledger([SALE, PAY], 10000));
  await act(() => setLanguage('en'));
});

const openStatement = async () => {
  show(<CustomerStatement />, `/customers/${ID}/ledger`);
  await waitFor(() => expect(document.querySelector('tbody')).not.toBeNull());
};
const undoButton = () => screen.findByRole('button', { name: /^Undo the payment of/ });
const giveReason = (text = 'One zero too many') => fireEvent.change(screen.getByLabelText(/^Why are you undoing it/), { target: { value: text } });
const confirmPayment = () => fireEvent.click(screen.getByRole('button', { name: 'Undo this payment' }));

describe('Undo a customer payment', () => {
  it('says what will happen, needs a reason, sends once with a key, then shows both rows and a slip', async () => {
    reversePayment.mockResolvedValue({ data: { success: true, data: { reversal: { ...UNDO, createdBy: 'u1' }, payment: { ...PAID, reversedBy: 'u1' }, currentBalance: 60000 } } });
    await openStatement();
    fireEvent.click(await undoButton());
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Ali Khan');
    expect(dialog).toHaveTextContent(/50,000.*goes back out today, from the same drawer or account/);
    expect(dialog).toHaveTextContent(/Ali Khan will owe this .*50,000.* again/);
    expect(dialog).toHaveTextContent('The old entry stays in the list');
    expect(screen.getByRole('button', { name: 'Undo this payment' })).toBeDisabled();
    expect(stillNeeded(dialog)).toMatch(/^Still needed: Why are you undoing it/);

    giveReason('ab');
    confirmPayment();
    expect(await screen.findByText('Write why, at least 3 letters.')).toBeInTheDocument();
    expect(reversePayment).not.toHaveBeenCalled();

    getCustomerLedger.mockResolvedValue(ledger([SALE, PAID, UNDO], 60000));
    giveReason(' One zero too many ');
    confirmPayment();
    confirmPayment();
    expect((await screen.findByTestId('share-text')).textContent).toMatch(/Payment undone[\s\S]*Undone by: Akmal Khan[\s\S]*Added back to what you have to pay: Rs\. 50,000/);
    expect(reversePayment).toHaveBeenCalledTimes(1);
    expect(reversePayment).toHaveBeenCalledWith(PAY._id, { reason: 'One zero too many' }, expect.any(String));
    await waitFor(() => expect(screen.getByTestId('undone-mark')).toHaveTextContent(/Undone by Akmal Khan, 3 Dec 2026.*Reason: One zero too many/));
    expect(screen.queryByRole('button', { name: /^Undo the payment of/, hidden: true })).toBeNull();
    expect(screen.getByTestId('statement-period')).toHaveTextContent(/Total payments undone\+Rs\. 50,000/);
    expect(screen.queryByText(/does not add up/)).toBeNull();
  });

  it('keeps one key after a lost answer, and an earlier try that worked counts as done', async () => {
    reversePayment
      .mockRejectedValueOnce(Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK', request: {} }))
      .mockRejectedValueOnce(refuse(409, 'IDEMPOTENCY_KEY_REUSED'));
    await openStatement();
    fireEvent.click(await undoButton());
    giveReason();
    confirmPayment();
    await screen.findByRole('alert');
    giveReason('Another reason');
    confirmPayment();
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('This payment was already undone'));
    expect(reversePayment.mock.calls[1][2]).toBe(reversePayment.mock.calls[0][2]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.each([
    [400, 'PAID_AT_SALE', 'refused', /Use a sale return instead/],
    [400, 'BRANCH_CLOSED', 'refused', /branch that is now closed/],
    [404, 'NOT_FOUND', 'Route not found', /Undo is not available yet/],
    [404, 'NOT_FOUND', 'Payment not found', /This entry was not found/],
  ])('explains a refusal: %s %s %s', async (status, code, message, words) => {
    reversePayment.mockRejectedValue(refuse(status, code, message));
    await openStatement();
    fireEvent.click(await undoButton());
    giveReason();
    confirmPayment();
    expect(await screen.findByRole('alert')).toHaveTextContent(words);
  });

  it('already undone on another phone: says so and reads the statement again', async () => {
    reversePayment.mockRejectedValue(refuse(409, 'ALREADY_REVERSED'));
    await openStatement();
    const asked = getCustomerLedger.mock.calls.length;
    fireEvent.click(await undoButton());
    giveReason();
    confirmPayment();
    await waitFor(() => expect(getCustomerLedger.mock.calls.length).toBeGreaterThan(asked));
    expect(toast.success).toHaveBeenCalledWith('This payment was already undone');
  });

  it('money paid at the sale: explains at once, with nothing to confirm', async () => {
    getCustomerLedger.mockResolvedValue(ledger([SALE, { ...PAY, atSale: true }], 10000));
    await openStatement();
    fireEvent.click(await undoButton());
    expect(await screen.findByRole('dialog')).toHaveTextContent('Use a sale return instead');
    expect(screen.queryByRole('button', { name: 'Undo this payment' })).toBeNull();
  });

  it('is not there for a manager', async () => {
    role = 'manager';
    await openStatement();
    expect(await screen.findByRole('button', { name: /^Slip for/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Undo the payment/ })).toBeNull();
  });

  it('the slip of an undone payment says so', async () => {
    getCustomerLedger.mockResolvedValue(ledger([SALE, PAID, UNDO], 60000));
    await openStatement();
    fireEvent.click((await screen.findAllByRole('button', { name: /^Slip for/ }))[0]);
    expect((await screen.findByTestId('share-text')).textContent).toMatch(/This payment was undone on 3 Dec 2026/);
  });

  it('works inside the customer drawer', async () => {
    getCustomers.mockResolvedValue({ data: { success: true, data: [person(10000)], pagination: { total: 1, totalPages: 1 } } });
    reversePayment.mockResolvedValue({ data: { success: true, data: { reversal: UNDO, payment: PAID, currentBalance: 60000 } } });
    show(<Customers />, '/customers');
    fireEvent.click((await screen.findAllByText('Ali Khan'))[0]);
    fireEvent.click(await undoButton());
    giveReason();
    getCustomerLedger.mockResolvedValue(ledger([UNDO, PAID, SALE], 60000));
    confirmPayment();
    expect((await screen.findByTestId('share-text')).textContent).toContain('Payment undone');
    expect(await screen.findByTestId('undone-mark')).toHaveTextContent('Undone by Akmal Khan');
  });
});

describe('Statement with an undone payment', () => {
  const statement = buildStatement(person(60000), [UNDO, PAID, SALE]);
  const about = { statement, customer: person(60000), period: null, readAt: new Date(), t: i18n.t, fmtCurr: String, lang: 'en' };
  it('adds the amount back in the running balance and the totals', () => {
    expect(statement.rows.map((r) => r.balanceAfter)).toEqual([60000, 10000, 60000]);
    expect(statement).toMatchObject({ closing: 60000, matches: true });
    expect(statement.totals).toContainEqual({ type: 'payment_reversal', amount: 50000 });
  });
  it('marks the payment from the undo entry alone', () => {
    expect(buildStatement(person(60000), [SALE, PAY, UNDO]).rows[1].undone).toMatchObject({ by: 'Akmal Khan', reason: 'One zero too many' });
  });
  it('says it on paper and in the file', () => {
    const paper = JSON.stringify(statementPaper(about).rows);
    const file = JSON.stringify(statementCsv(about).rows);
    for (const text of [paper, file]) {
      expect(text).toContain('Payment (undone)');
      expect(text).toMatch(/Undone by Akmal Khan.*One zero too many/);
      expect(text).toContain('Total payments undone');
    }
  });
});

const LOT = oid(50);
const CHECK = { batchId: LOT, itemName: 'Urea', unit: 'piece', received: 50, left: 40, sold: 10, takenBack: 0, costPrice: 100, value: 4000, supplier: { _id: 's1', name: 'Punjab Seeds' }, supplierBalance: 1000, paidAtStockIn: 4000, canReverse: true, why: null };
const checkAnswer = (more) => checkStockInReverse.mockResolvedValue({ data: { data: { ...CHECK, ...more } } });
const MOVES = [{ _id: 'm1', type: 'purchase', quantity: 50, previousQuantity: 0, newQuantity: 50, batchId: LOT, createdAt: '2026-12-02T08:00:00Z' }];
const drawer = (canUndo = true) =>
  show(<ProductDrawer row={{ id: 'i1', name: 'Urea', byBranch: { b1: 40 }, reorderLevel: 5 }} columns={[{ id: 'b1', name: 'Saddar' }]} branchId="b1" canSeeCost canViewTransfers={false} canUndo={canUndo} onOpenChange={() => {}} />);

describe('Undo a stock in', () => {
  beforeEach(() => {
    checkAnswer();
    getStockBatches.mockResolvedValue({ data: { data: [{ _id: LOT, batchNumber: 'LOT-1', initialQuantity: 50, remainingQuantity: 40, costPrice: 100, createdAt: '2026-12-02T08:00:00Z' }] } });
    getMovements.mockResolvedValue({ data: { data: MOVES } });
  });
  const openFromLot = async () => {
    drawer();
    fireEvent.click(await screen.findByRole('button', { name: /^Undo stock in: LOT-1/ }));
    return screen.findByTestId('undo-stock-facts');
  };
  const confirm = () => fireEvent.click(screen.getByRole('button', { name: 'Take this stock back' }));

  it('shows the facts and the outcome, lets the owner take back less, and sends it with a key', async () => {
    reverseStockIn.mockResolvedValue({ data: { data: { reversal: { _id: 'r1', quantity: 5, value: 500 } } } });
    const facts = await openFromLot();
    expect(facts).toHaveTextContent(/Came in50 piece.*Sold, moved or corrected10 piece.*Left now40 piece.*Cost eachRs\. 100.*Punjab Seeds.*Rs\. 4,000/);
    expect(screen.getByTestId('undo-stock-outcome')).toHaveTextContent(/you have paid Punjab Seeds .*3,000.* in advance/);
    expect(screen.getByText(/No money moves\. What you paid Punjab Seeds/)).toBeInTheDocument();
    expect(screen.getByText(/prices do not go back/)).toBeInTheDocument();

    const quantity = screen.getByLabelText(/^How much to take back/);
    giveReason();
    fireEvent.change(quantity, { target: { value: '41' } });
    confirm();
    expect(await screen.findByText('Only 40 is left.')).toBeInTheDocument();
    expect(reverseStockIn).not.toHaveBeenCalled();
    fireEvent.change(quantity, { target: { value: '5' } });
    expect(screen.getByTestId('undo-stock-outcome')).toHaveTextContent(/you owe Punjab Seeds .*500/);
    confirm();
    await waitFor(() => expect(reverseStockIn).toHaveBeenCalledWith(LOT, { quantity: 5, reason: 'One zero too many' }, expect.any(String)));
    await waitFor(() => expect(screen.queryByTestId('undo-stock-facts')).toBeNull());
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it('warns before the button when some already left: a stock count may have corrected it', async () => {
    await openFromLot();
    const warning = screen.getByTestId('undo-stock-warning');
    expect(warning).toHaveTextContent(/10 piece.* of this stock in already left/);
    expect(warning).toHaveTextContent('If a stock count has already corrected this product, do not undo. Check the shelf first.');
    const button = screen.getByRole('button', { name: 'Take this stock back' });
    expect(warning.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await act(() => setLanguage('ur'));
    expect(screen.getByTestId('undo-stock-warning')).toHaveTextContent('پہلے شیلف دیکھ لیں');
  });

  it('has no such warning when nothing left the lot', async () => {
    checkAnswer({ sold: 0, left: 50 });
    await openFromLot();
    expect(screen.queryByTestId('undo-stock-warning')).toBeNull();
  });

  it('without a supplier: no money moves, record a money move if it came back', async () => {
    checkAnswer({ supplier: null, supplierBalance: null, takenBack: 3 });
    expect(await openFromLot()).toHaveTextContent('Taken back before3 piece');
    expect(screen.getByText(/If the money really came back to you, record it as a money move/)).toBeInTheDocument();
  });

  it.each([
    ['NOTHING_LEFT', /Nothing of this stock in is left/],
    ['ALREADY_REVERSED', /already taken back/],
    ['NOT_A_STOCK_IN', /Use a stock correction instead/],
    ['SOME_NEW_CODE', /cannot be undone/],
  ])('says why it cannot be undone: %s', async (why, words) => {
    checkAnswer({ canReverse: false, why });
    await openFromLot();
    expect(screen.getByRole('status')).toHaveTextContent(words);
    expect(document.body).not.toHaveTextContent('SOME_NEW_CODE');
    expect(screen.queryByRole('button', { name: 'Take this stock back' })).toBeNull();
  });

  it('sold out while the form was open: explains and checks again', async () => {
    reverseStockIn.mockRejectedValue(refuse(409, 'NOTHING_LEFT'));
    await openFromLot();
    giveReason();
    checkAnswer({ canReverse: false, left: 0, why: 'NOTHING_LEFT' });
    confirm();
    await waitFor(() => expect(statuses()[0]).toHaveTextContent('Nothing of this stock in is left'));
  });

  it('an older server: not available yet', async () => {
    checkStockInReverse.mockRejectedValue(refuse(404, 'NOT_FOUND', 'Route not found'));
    drawer();
    fireEvent.click(await screen.findByRole('button', { name: /^Undo stock in: LOT-1/ }));
    expect(await screen.findByText(/Undo is not available yet/)).toBeInTheDocument();
  });

  it('the history names the undo and marks the stock in; only the owner has buttons', async () => {
    getMovements.mockResolvedValue({ data: { data: [{ _id: 'm2', type: 'purchase_reversal', quantity: 50, previousQuantity: 50, newQuantity: 0, batchId: LOT, createdAt: '2026-12-03T08:00:00Z' }, ...MOVES] } });
    drawer(false);
    expect(await screen.findByText('Stock in undone')).toBeInTheDocument();
    expect(screen.getByText('−50')).toBeInTheDocument();
    expect(screen.getByText('Undone')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Undo stock in/ })).toBeNull();
  });

  it('is on the supplier statement, with the undo as money we no longer owe', async () => {
    const row = (id, type, amount, more) => ({ _id: id, type, amount, balanceAfter: 0, createdAt: '2026-12-02T08:00:00Z', refType: 'StockBatch', refId: LOT, ...more });
    getSupplierLedger.mockResolvedValue({ data: { data: { entries: [row('e4', 'mystery_type', 1), row('e3', 'purchase_reversal', 500), row('e2', 'payment', 4000), row('e1', 'purchase', 5000)] } } });
    show(<SupplierLedger supplierId="s1" branches={[]} canUndo />);
    const list = await screen.findByTestId('supplier-ledger');
    expect(list).toHaveTextContent(/Other entry.*Stock in undone.*−Rs\. 500.*Payment.*Stock bought.*Part undone/);
    expect(list).not.toHaveTextContent('mystery_type');
    fireEvent.click(within(list).getByRole('button', { name: /^Undo stock in/ }));
    expect(await screen.findByTestId('undo-stock-facts')).toBeInTheDocument();
    expect(checkStockInReverse).toHaveBeenCalledWith(LOT);
  });
});

describe('The new types everywhere else', () => {
  const close = { expectedCash: 500, countedCash: 500, difference: 0, breakdown: { cashSales: 1000, expensesPaid: 0, paymentsUndone: 500, notInDrawer: { paymentsUndone: 200 } }, detail: { paymentsUndoneCount: 1 } };
  it('day close: its own line on screen, in the message, and outside the drawer', () => {
    render(<ExpectedCard data={close} />);
    expect(screen.getByText('1 customer payment undone, taken back out')).toBeInTheDocument();
    const rows = closeSummaryRows(close, { t: i18n.t, money: String });
    expect(rows).toContainEqual(expect.objectContaining({ label: 'Payments undone', value: '500' }));
    expect(notInDrawerOf(close)).toMatchObject({ net: -200 });
  });
  it('day close without one: no line', () => {
    render(<ExpectedCard data={{ ...close, breakdown: { expensesPaid: 0, paymentsUndone: 0 } }} />);
    expect(screen.queryByText('Payments undone')).toBeNull();
  });
  it("today's till, late changes, stock report, movements and suppliers", () => {
    render(<TillCard summary={{ today: { till: { cashInDrawerNow: 1, paymentsUndone: 500 } } }} />);
    expect(screen.getByTestId('till-payments-undone')).toHaveTextContent('−Rs. 500');
    expect(lateChangeLabel(i18n.t, { kind: 'payment_reversal', action: 'create' })).toBe('Customer payment undone');
    const line = movementLines({ purchaseUndone: { units: 4, value: 400 } }).find((l) => l.key === 'purchaseUndone');
    expect(line.get({ purchaseUndone: { units: 4 } })).toBe(4);
    expect(en.reports.stock.moves.purchaseUndone).toBe('Stock in undone');
    expect(movementLines({}).some((l) => l.key === 'purchaseUndone')).toBe(false);
    expect(describeMovement({ type: 'new_type', previousQuantity: 5, newQuantity: 3 })).toMatchObject({ key: 'stock.moves.other', direction: 'out' });
    expect(entrySign('purchase_reversal')).toBe(-1);
  });
  it('books: names, and never a raw type', () => {
    const view = { rows: ['payment_reversal', 'purchase_reversal', 'brand_new'].map((sourceType) => ({ sourceType, date: '2026-12-01' })) };
    const text = JSON.stringify(accountLedgerSpec(view, { t: i18n.t, lang: 'en' }).sections[0].rows);
    expect(text).toMatch(/Customer payment undone.*Stock in undone.*Other entry/);
    expect(text).not.toContain('brand_new');
  });
  it('small rules', () => {
    const by = { keyOf: (r) => r.lot, sizeOf: (r) => r.q };
    const row = { type: 'purchase', lot: 'a', q: 5 };
    const back = (q) => ({ type: 'purchase_reversal', lot: 'a', q });
    expect([takenBack(row, [row], by), takenBack(row, [back(2)], by), takenBack(row, [back(2), back(3)], by)]).toEqual([null, 'part', 'all']);
    expect(blockedMessage({ left: 0, why: null }).key).toBe('undo.errors.NOTHING_LEFT');
  });
  it('is in Urdu in the Urdu app', async () => {
    await act(() => setLanguage('ur'));
    await openStatement();
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^.*${i18n.t('undo.action')}`) }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(i18n.t('undo.payment.stays'));
  });
});
