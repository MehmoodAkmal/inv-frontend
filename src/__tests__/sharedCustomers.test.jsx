import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setLanguage } from '../i18n';
import en from '../i18n/en.json';
import ur from '../i18n/ur.json';
import Payments from '../pages/Payments';
import { SaleDetail } from '../pages/Sales';
import AccountSettings from '../pages/AccountSettings';
import { ShareCustomersForm } from '../pages/account/AccountForms';
import CustomerPicker from '../pages/counter/parts/CustomerPicker';
import CreditPayment from '../pages/counter/parts/CreditPayment';
import { applySaleToCatalog } from '../pages/counter/offline/catalogCache';
import { useCheckout } from '../pages/counter/useCheckout';
import { cartReducer, emptyCart } from '../pages/counter/useCart';
import { cartTotals } from '../pages/counter/cartMath';
import { receiptFromSale } from '../pages/counter/receipt';
import ReviewCard from '../pages/sales/review/ReviewCard';
import { canCorrectStock, reasonLines, reviewBlockedBy } from '../pages/sales/review/reviewUtils';
import { getCustomerToCollect, getCustomers, lookupCustomers } from '../services/customerService';
import { getOutstandingBalance, recordPayment } from '../services/paymentService';
import { createSale } from '../services/saleService';
import { getAccountProfile, updateOrganizationSettings } from '../services/accountService';
import { getBranches } from '../services/branchService';
import { changeValue } from '../test/select';

// Phase 11: customers shared between branches (plans/phase-11-contract.md)

let user;
let permissions;
const updateUser = () => {};
vi.mock('../context/AuthContext', () => ({ useAuth: () => ({ user, permissions, updateUser }) }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('../services/customerService', () => ({ getCustomers: vi.fn(), lookupCustomers: vi.fn(), getCustomerToCollect: vi.fn(), createCustomer: vi.fn() }));
vi.mock('../services/paymentService', () => ({ recordPayment: vi.fn(), getOutstandingBalance: vi.fn() }));
vi.mock('../services/branchService', () => ({ getBranches: vi.fn() }));
vi.mock('../services/saleService', () => ({ createSale: vi.fn(), getSales: vi.fn(), getSaleById: vi.fn() }));
vi.mock('../services/accountService', () => ({ getAccountProfile: vi.fn(), updateOrganizationSettings: vi.fn(), updateAccountProfile: vi.fn(), changePassword: vi.fn() }));
vi.mock('../navigation/branchSelection', async (importOriginal) => ({ ...(await importOriginal()), useBranchCount: () => ({ isMultiBranch: multi }) }));
let multi = true;
let online = true;
vi.mock('../pages/counter/offline/connectivity', async (importOriginal) => ({ ...(await importOriginal()), isOnline: () => online, markReachable: vi.fn() }));

const LAHORE = 'a'.repeat(24);
const MULTAN = 'b'.repeat(24);
const ok = (data, extra = {}) => Promise.resolve({ data: { success: true, data, ...extra } });
const fail = (status, data = {}) =>
  Promise.reject(Object.assign(new Error('x'), { isAxiosError: true, response: { status, data: { success: false, ...data } } }));
const notShared = () =>
  fail(403, { code: 'CUSTOMERS_NOT_SHARED', message: 'Server words', errors: { customerId: 'Server words' } });

const OMAR = { _id: 'c2', name: 'Omar', phoneLast3: '321', branch: { _id: MULTAN, name: 'Multan' }, ownBranch: false, isActive: true };
const ALI = { _id: 'c1', name: 'Ali Khan', phone: '03001234567', phoneLast3: '567', branch: { _id: LAHORE, name: 'Lahore' }, ownBranch: true, isActive: true, currentBalance: 500 };
const TABLE_ROW = { _id: 'c1', name: 'Ali Khan', phone: '03001234567', currentBalance: 500, isActive: true, branchId: { _id: LAHORE, name: 'Lahore' } };

beforeEach(async () => {
  vi.resetAllMocks();
  user = { id: 'u1', role: 'cashier', branchId: LAHORE, currency: { code: 'PKR', symbol: 'Rs.' } };
  permissions = { payments: { record: true, viewLedger: true } };
  multi = true;
  online = true;
  getBranches.mockImplementation(() => ok([{ _id: LAHORE, name: 'Lahore', isActive: true }, { _id: MULTAN, name: 'Multan', isActive: true }]));
  getOutstandingBalance.mockImplementation(() => ok([TABLE_ROW]));
  lookupCustomers.mockImplementation(() => ok([OMAR]));
  getCustomerToCollect.mockImplementation(() => ok({ ...OMAR, currentBalance: 900, balanceAt: '2026-12-24T10:15:00.000Z' }));
  recordPayment.mockImplementation(() => ok({ entry: {}, currentBalance: 0 }));
  await act(() => setLanguage('en'));
});

const dialog = () => within(screen.getByRole('dialog'));
async function openForm() {
  render(<MemoryRouter><Payments /></MemoryRouter>);
  await screen.findByText('Ali Khan');
  fireEvent.click(screen.getByRole('button', { name: 'Record payment' }));
  return dialog();
}
const search = (d, text) => fireEvent.change(d.getByLabelText('Customer', { exact: false, selector: 'input' }), { target: { value: text } });
const pickOmar = async (d) => {
  search(d, 'Omar');
  fireEvent.click(await d.findByRole('button', { name: /Omar/ }));
};
const submit = (d) => fireEvent.click(d.getByRole('button', { name: 'Record payment' }));

describe('Record payment from any customer of the shop', () => {
  it('loads no customer list when the page or the form opens', async () => {
    await openForm();
    expect(getCustomers).not.toHaveBeenCalled();
    expect(lookupCustomers).not.toHaveBeenCalled();
  });

  it('finds another branch\'s customer, shows no balance in the list, then the balance and its time before the amount', async () => {
    let arrive;
    getCustomerToCollect.mockImplementation(() => new Promise((r) => (arrive = r)));
    const d = await openForm();
    expect(d.getByLabelText(/^Amount/)).toBeDisabled();
    search(d, 'Om');
    const row = await d.findByRole('button', { name: /Omar/ });
    expect(row).toHaveTextContent('…321');
    expect(row).toHaveTextContent('Multan');
    expect(row).toHaveTextContent('Other branch');
    expect(row).not.toHaveTextContent('Rs');
    expect(getCustomerToCollect).not.toHaveBeenCalled(); // each look is logged: only the one picked
    fireEvent.click(row);
    expect(getCustomerToCollect).toHaveBeenCalledWith('c2');
    expect(d.getByText('Checking the balance…')).toBeInTheDocument();
    expect(d.getByLabelText(/^Amount/)).toBeDisabled();
    await act(async () => arrive({ data: { data: { ...OMAR, currentBalance: 900, balanceAt: '2026-12-24T10:15:00.000Z' } } }));
    expect(d.getByTestId('collect-balance')).toHaveTextContent('900');
    expect(d.getByText('Balance at 24 Dec 2026, 15:15')).toBeInTheDocument();
    changeValue(d.getByLabelText(/^Amount/), '400');
    submit(d);
    // The cash belongs to the branch that collects
    await waitFor(() => expect(recordPayment).toHaveBeenCalledWith(expect.objectContaining({ branchId: LAHORE, customerId: 'c2', amount: 400 }), expect.any(String)));
  });

  it('asks 300 ms after the last letter, needs 2 letters or 4 digits, and drops a late answer', async () => {
    const d = await openForm();
    vi.useFakeTimers();
    try {
      const wait = (ms) => act(() => vi.advanceTimersByTimeAsync(ms));
      search(d, 'O');
      await wait(400);
      search(d, '123');
      await wait(400);
      expect(lookupCustomers).not.toHaveBeenCalled();
      expect(d.getByText(/Type at least 2 letters/)).toBeInTheDocument();
      let late;
      lookupCustomers.mockImplementationOnce(() => new Promise((r) => (late = r)));
      search(d, 'Om');
      await wait(299);
      expect(lookupCustomers).not.toHaveBeenCalled();
      await wait(1);
      expect(lookupCustomers).toHaveBeenCalledWith('Om');
      lookupCustomers.mockImplementationOnce(() => ok([ALI]));
      search(d, 'Ali');
      await wait(300);
      expect(d.getByRole('button', { name: /Ali Khan/ })).toBeInTheDocument();
      await act(async () => late({ data: { data: [OMAR] } }));
      expect(d.queryByRole('button', { name: /Omar/ })).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('says when nobody is found, and offers to try again when the search fails', async () => {
    lookupCustomers.mockImplementationOnce(() => fail(500));
    const d = await openForm();
    search(d, 'Zed');
    expect(await d.findByRole('alert')).toHaveTextContent('Could not search the customers.');
    lookupCustomers.mockImplementation(() => ok([]));
    fireEvent.click(d.getByRole('button', { name: 'Try again' }));
    expect(await d.findByText('No customer found.')).toBeInTheDocument();
    expect(getCustomers).not.toHaveBeenCalled();
  });

  it('without the balance no amount can be typed; "Try again" reads it', async () => {
    getCustomerToCollect.mockImplementationOnce(() => fail(500));
    const d = await openForm();
    await pickOmar(d);
    expect(await d.findByRole('alert')).toHaveTextContent('Could not check the balance.');
    expect(d.getByLabelText(/^Amount/)).toBeDisabled();
    fireEvent.click(d.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(d.getByLabelText(/^Amount/)).toBeEnabled());
  });

  it('a customer who owes nothing can\'t be paid for', async () => {
    getCustomerToCollect.mockImplementation(() => ok({ ...OMAR, currentBalance: 0 }));
    const d = await openForm();
    await pickOmar(d);
    expect(await d.findByText('Nothing to receive from this customer.')).toBeInTheDocument();
    expect(d.getByRole('button', { name: 'Record payment' })).toBeDisabled();
  });

  it('an overpayment without the balance in it is told in plain words, and the balance is read again', async () => {
    recordPayment.mockImplementationOnce(() => fail(400, { code: 'BUSINESS_RULE', message: 'M', errors: { amount: 'This payment is more than the customer owes. Check the balance and try again.' } }));
    const d = await openForm();
    await pickOmar(d);
    await waitFor(() => expect(d.getByLabelText(/^Amount/)).toBeEnabled());
    getCustomerToCollect.mockImplementation(() => ok({ ...OMAR, currentBalance: 300 }));
    changeValue(d.getByLabelText(/^Amount/), '800');
    submit(d);
    await waitFor(() => expect(d.getByTestId('collect-balance')).toHaveTextContent('300'));
    expect(d.getByLabelText(/^Amount/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('sharing switched off meanwhile: staff read why, in Urdu too', async () => {
    recordPayment.mockImplementation(notShared);
    await act(() => setLanguage('ur'));
    render(<MemoryRouter><Payments /></MemoryRouter>);
    await screen.findByText('Ali Khan');
    fireEvent.click(screen.getByRole('button', { name: ur.paymentsPage.record }));
    const d = dialog();
    fireEvent.change(d.getByLabelText(new RegExp(ur.paymentsPage.form.customer), { selector: 'input' }), { target: { value: 'Omar' } });
    fireEvent.click(await d.findByRole('button', { name: /Omar/ }));
    const amount = d.getByLabelText(new RegExp(`^${ur.paymentsPage.form.amount}`));
    await waitFor(() => expect(amount).toBeEnabled());
    changeValue(amount, '10');
    fireEvent.click(d.getByRole('button', { name: ur.paymentsPage.form.record }));
    expect(await d.findByText(ur.validation.customersNotShared)).toBeInTheDocument();
    expect(d.queryByText('Server words')).not.toBeInTheDocument();
  });

  it('the owner\'s payment starts in the customer\'s own branch, and a refusal names it', async () => {
    user = { id: 'o1', role: 'admin', branchId: null };
    lookupCustomers.mockImplementation(() => ok([{ ...OMAR, ownBranch: true, phone: '03217654321', currentBalance: 900 }]));
    const d = await openForm();
    await pickOmar(d);
    expect(d.getByLabelText(/^Branch/)).toHaveValue(MULTAN);
    changeValue(d.getByLabelText(/^Branch/), LAHORE);
    changeValue(d.getByLabelText(/^Amount/), '100');
    recordPayment.mockImplementationOnce(notShared);
    submit(d);
    expect(await d.findByText(/Choose Multan, the customer's own branch/)).toBeInTheDocument();
    changeValue(d.getByLabelText(/^Branch/), MULTAN);
    submit(d);
    await waitFor(() => expect(recordPayment).toHaveBeenLastCalledWith(expect.objectContaining({ branchId: MULTAN }), expect.any(String)));
  });

  it('an older server: the list is loaded once and searched on the device', async () => {
    lookupCustomers.mockImplementation(() => fail(404, { code: 'NOT_FOUND' }));
    getCustomerToCollect.mockImplementation(() => fail(404, { code: 'NOT_FOUND' }));
    getCustomers.mockImplementation(() => ok([TABLE_ROW, { ...TABLE_ROW, _id: 'c9', name: 'Zain', currentBalance: 0 }]));
    const d = await openForm();
    search(d, 'Zain');
    expect(await d.findByText('No customer found.')).toBeInTheDocument(); // owes nothing, as before
    search(d, '0300 123');
    fireEvent.click(await d.findByRole('button', { name: /Ali Khan/ }));
    expect(d.getByTestId('collect-balance')).toHaveTextContent('500');
    changeValue(d.getByLabelText(/^Amount/), '500');
    submit(d);
    await waitFor(() => expect(recordPayment).toHaveBeenCalled());
    expect(getCustomers).toHaveBeenCalledTimes(1);
    expect(getCustomers).toHaveBeenCalledWith({ includeInactive: true });
    expect(lookupCustomers).toHaveBeenCalledTimes(1);
  });

  it('without the right to record payments there is no button', async () => {
    permissions = { payments: { record: false, viewLedger: true } };
    render(<MemoryRouter><Payments /></MemoryRouter>);
    await screen.findByText('Ali Khan');
    expect(screen.queryByRole('button', { name: 'Record payment' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pay' })).not.toBeInTheDocument();
  });
});

const HIDDEN = { _id: 'c2', id: 'c2', name: 'Omar', phoneLast3: '321', otherBranch: true, balanceHidden: true };
const OWN = { id: 'c1', name: 'Ali Khan', phone: '03001234567', balance: 0 };

describe('Counter: a customer of another branch', () => {
  const picker = (value = null, onChange = vi.fn()) => {
    render(<CustomerPicker customers={[OWN, HIDDEN]} value={value} onChange={onChange} canAdd={false} online branchId="b1" onAdded={vi.fn()} />);
    return onChange;
  };

  it('shows the name, the last 3 digits and "balance hidden", never an amount', () => {
    const onChange = picker();
    const row = screen.getByRole('button', { name: /Omar/ });
    expect(row).toHaveTextContent('…321');
    expect(row).toHaveTextContent('Other branch, balance hidden');
    expect(row).not.toHaveTextContent('Rs');
    expect(screen.getByRole('button', { name: /Ali Khan/ })).toHaveTextContent('Rs. 0.00');
    fireEvent.click(row);
    expect(onChange).toHaveBeenCalledWith('c2');
  });

  it('is found by name, a whole phone number or its last 3 digits, not by other digits', () => {
    picker();
    const box = screen.getByLabelText('Customer');
    const found = (text) => {
      fireEvent.change(box, { target: { value: text } });
      return Boolean(screen.queryByRole('button', { name: /Omar/ }));
    };
    expect(found('oma')).toBe(true);
    expect(found('0321-7654321')).toBe(true);
    expect(found('321')).toBe(true);
    expect(found('0321')).toBe(false);
    expect(found('03001234567')).toBe(false);
  });

  it('chosen: no "owes", no "New balance", also after a credit sale on this device', async () => {
    const { customers } = applySaleToCatalog({ items: {}, customers: { c2: HIDDEN } }, { customerId: 'c2', owed: 700 });
    render(
      <CreditPayment total={100} payment={{ type: 'credit', paidNow: '', customerId: 'c2' }} onPayment={vi.fn()} customers={Object.values(customers)} online branchId="b1" />
    );
    expect(screen.getByText(/Other branch, balance hidden/)).toBeInTheDocument();
    expect(screen.queryByText(/to receive/)).not.toBeInTheDocument();
    expect(screen.queryByText(/New balance/)).not.toBeInTheDocument();
    expect(screen.queryByText(/700/)).not.toBeInTheDocument();
  });

  it('has its Urdu text', async () => {
    await act(() => setLanguage('ur'));
    picker('c2');
    expect(screen.getByText(new RegExp(ur.counter.customer.balanceHidden))).toBeInTheDocument();
  });

  const creditCart = () => {
    const cart = cartReducer(emptyCart(), { type: 'add', item: { id: 'i1', name: 'Urea', unit: 'bag', sellingPrice: 100, stock: 5 } });
    return cartReducer(cart, { type: 'payment', patch: { type: 'credit', customerId: 'c2' } });
  };
  const checkout = (extra = {}) => {
    const cart = creditCart();
    const deps = { user, branchId: 'b1', branchName: 'Lahore', dispatch: vi.fn(), customers: [HIDDEN], applySale: vi.fn(() => Promise.resolve()), enqueue: vi.fn(() => Promise.resolve()), refresh: vi.fn(), ...extra };
    const hook = renderHook((p) => useCheckout({ ...deps, ...p, cart, totals: cartTotals(cart.lines, cart.discount) }));
    return { ...hook, deps };
  };

  it('a credit sale goes through online', async () => {
    createSale.mockImplementation(() => ok({ _id: 's1' }));
    const { result } = checkout();
    await act(() => result.current.takePayment());
    expect(createSale).toHaveBeenCalledWith(expect.objectContaining({ paymentType: 'credit', customerId: 'c2' }), expect.any(String), expect.anything());
    expect(result.current.done).toMatchObject({ queued: false, receipt: { customerName: 'Omar' } });
  });

  it('a credit sale is kept offline', async () => {
    online = false;
    const { result, deps } = checkout();
    await act(() => result.current.takePayment());
    expect(createSale).not.toHaveBeenCalled();
    expect(deps.enqueue).toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ customerId: 'c2' }) }));
    expect(result.current.done.queued).toBe(true);
  });

  it('CUSTOMERS_NOT_SHARED: plain words, the cart stays, and the gone customer must be chosen again', async () => {
    createSale.mockImplementation(notShared);
    const { result, rerender, deps } = checkout();
    await act(() => result.current.takePayment());
    expect(result.current.checkoutError).toBe(en.counter.errors.notShared);
    expect(deps.dispatch).not.toHaveBeenCalled();
    expect(deps.enqueue).not.toHaveBeenCalled();
    expect(deps.refresh).toHaveBeenCalled();
    // The refresh took the customer out of the catalog
    rerender({ customers: [], customerGone: true });
    expect(result.current.problem).toBe('needCustomer');
    expect(result.current.checkoutError).toBe(en.counter.errors.notShared);
  });
});

describe('Sales with a customer of another branch', () => {
  const customerId = { _id: 'c2', name: 'Omar', phoneLast3: '321', otherBranch: true };
  const sale = { _id: 's1', createdAt: '2026-12-24T10:00:00.000Z', paymentType: 'credit', customerId, items: [], subtotal: 100, totalAmount: 100, amountPaid: 0, leftOnCreditAtSale: 100, discount: 0 };

  it('the sale shows the short phone and no ledger link staff can\'t open', () => {
    const { unmount } = render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><SaleDetail sale={sale} onClose={vi.fn()} onReturn={vi.fn()} /></QueryClientProvider></MemoryRouter>);
    expect(screen.getByText('Omar')).toBeInTheDocument();
    expect(screen.getByTestId('other-branch-customer')).toHaveTextContent('Other branch · …321');
    expect(screen.queryByRole('link', { name: en.salesPage.customerLedger })).not.toBeInTheDocument();
    unmount();
    render(<MemoryRouter><QueryClientProvider client={new QueryClient()}><SaleDetail sale={{ ...sale, customerId: { _id: 'c1', name: 'Ali' } }} onClose={vi.fn()} onReturn={vi.fn()} /></QueryClientProvider></MemoryRouter>);
    expect(screen.getByRole('link', { name: en.salesPage.customerLedger })).toBeInTheDocument();
    expect(screen.queryByTestId('other-branch-customer')).not.toBeInTheDocument();
  });

  it('the receipt has the name', () => {
    expect(receiptFromSale(sale, 'Lahore').customerName).toBe('Omar');
  });

  it.each([['en', en], ['ur', ur]])('the review card names the reason (%s), and only the owner decides', async (lang, words) => {
    await act(() => setLanguage(lang));
    const waiting = { ...sale, reviewStatus: 'pending', reviewReasons: ['other_branch_customer'] };
    render(<ul><ReviewCard sale={waiting} onDecide={vi.fn()} blockedBy={reviewBlockedBy(waiting, { id: 'm1', role: 'manager' })} /></ul>);
    expect(screen.getByTestId('review-other_branch_customer')).toHaveTextContent(words.salesReview.reasons.other_branch_customer);
    expect(screen.getByTestId('review-blocked')).toHaveTextContent(words.salesReview.blocked.ownerOnly);
    expect(screen.getByTestId('other-branch-customer')).toHaveTextContent('…321');
    expect(reasonLines(waiting)).toEqual(['other_branch_customer']);
    expect(canCorrectStock(waiting)).toBe(false);
    expect(reviewBlockedBy(waiting, { id: 'o1', role: 'admin' })).toBeNull();
  });
});

describe('"Branches share customers"', () => {
  const profile = (shareCustomers) => ok({ user: {}, organization: { name: 'Ali Traders', ...(shareCustomers === undefined ? {} : { shareCustomers }) } });
  const openSettings = async (share) => {
    user = { id: 'o1', role: 'admin', organizationId: 'org1' };
    getAccountProfile.mockImplementation(() => profile(share));
    render(<MemoryRouter initialEntries={['/account?tab=organization']}><AccountSettings /></MemoryRouter>);
    await screen.findByDisplayValue('Ali Traders');
  };
  const theSwitch = () => screen.queryByRole('switch', { name: 'Branches share customers' });

  it.each([
    ['more than one branch, on', true, true, true],
    ['one branch, on', true, false, false],
    ['one branch, switched off', false, false, true],
    ['an older server', undefined, true, false],
  ])('%s', async (_name, share, many, shown) => {
    multi = many;
    await openSettings(share);
    if (!shown) expect(theSwitch()).not.toBeInTheDocument();
    else expect(theSwitch().checked).toBe(share);
  });

  it('staff never see it', async () => {
    getAccountProfile.mockImplementation(() => profile(true));
    render(<MemoryRouter initialEntries={['/account?tab=organization']}><AccountSettings /></MemoryRouter>);
    await waitFor(() => expect(screen.queryByText(en.accountPage.loading)).not.toBeInTheDocument());
    expect(theSwitch()).not.toBeInTheDocument();
  });

  it('explains both states and saves with the business name', async () => {
    updateOrganizationSettings.mockResolvedValue({ data: { success: true } });
    await openSettings(true);
    expect(screen.getByText(/every branch can sell on credit/)).toBeInTheDocument();
    expect(screen.getByText(/each branch can sell on credit only/)).toBeInTheDocument();
    fireEvent.click(theSwitch());
    fireEvent.click(screen.getByRole('button', { name: 'Save customer sharing' }));
    await waitFor(() => expect(updateOrganizationSettings).toHaveBeenCalledWith({ name: 'Ali Traders', shareCustomers: false }));
  });

  it('shows a refusal in the form', async () => {
    render(<ShareCustomersForm initialValue orgName="X" onSave={() => fail(400, { message: 'No' })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save customer sharing' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No');
  });
});
