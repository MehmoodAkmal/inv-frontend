import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHash } from 'node:crypto';
import { render, renderHook, screen, act, fireEvent, waitFor } from '@testing-library/react';
import { setLanguage } from '../i18n';
import { cartReducer, emptyCart } from '../pages/counter/useCart';
import { cartTotals } from '../pages/counter/cartMath';
import { useCheckout, withMoneyAccount } from '../pages/counter/useCheckout';
import { moneyAccountsKey, useCounterMoneyAccounts } from '../pages/counter/useCounterMoneyAccounts';
import { receiptFromCart } from '../pages/counter/receipt';
import CashPayment from '../pages/counter/parts/CashPayment';
import CreditPayment from '../pages/counter/parts/CreditPayment';
import SuccessPanel from '../pages/counter/parts/SuccessPanel';
import { printThermalReceipt } from '../utils/printReceipt';
import { createSale } from '../services/saleService';
import { getPickerAccounts } from '../services/moneyAccountService';

// The offline Counter and its untouchable files: payment chips, the payload,
// the cached account list and the receipt's "Paid by" line.

vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));
let mockOnline = true;
vi.mock('../pages/counter/offline/connectivity', async (importOriginal) => {
  const real = await importOriginal();
  return { ...real, isOnline: () => mockOnline, markReachable: vi.fn() };
});
let keyCount = 0;
vi.mock('../pages/counter/offline/saleQueue', () => ({ newSaleKey: () => `sale-key-${++keyCount}` }));
vi.mock('../services/saleService', () => ({ createSale: vi.fn() }));
vi.mock('../services/moneyAccountService', async (importOriginal) => ({
  ...(await importOriginal()),
  getPickerAccounts: vi.fn(),
}));
vi.mock('../services/customerService', () => ({ createCustomer: vi.fn() }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', role: 'cashier', currency: { code: 'PKR', symbol: 'Rs.' } }, permissions: {} }),
}));

const DRAWER = { _id: 'd1', name: 'Cash drawer (Lahore)', moneyKind: 'cash', isDrawer: true };
const JAZZ = { _id: 'j1', name: 'Shop JazzCash', moneyKind: 'jazzcash', isDrawer: false };
const ITEM = { id: 'i1', name: 'Urea 50kg', unit: 'bag', sellingPrice: 4900, stock: 10 };

const ok = (data) => Promise.resolve({ data: { success: true, data } });

beforeEach(async () => {
  vi.clearAllMocks();
  mockOnline = true;
  keyCount = 0;
  window.localStorage.clear();
  await act(() => setLanguage('en'));
});

describe('Cart payment account', () => {
  it('starts at the drawer; another account means the exact total is paid', () => {
    let cart = cartReducer(emptyCart(), { type: 'add', item: ITEM });
    expect(cart.payment.moneyAccountId).toBeNull();
    cart = cartReducer(cart, { type: 'payment', patch: { given: '5000' } });
    cart = cartReducer(cart, { type: 'payment', patch: { moneyAccountId: 'j1' } });
    expect(cart.payment).toMatchObject({ moneyAccountId: 'j1', given: '' });
    // Typing an amount while JazzCash is chosen changes nothing
    cart = cartReducer(cart, { type: 'payment', patch: { given: '9000' } });
    expect(cart.payment.given).toBe('');
    cart = cartReducer(cart, { type: 'payment', patch: { moneyAccountId: '' } });
    expect(cart.payment.moneyAccountId).toBeNull();
    expect(cartReducer(cart, { type: 'clear' }).payment.moneyAccountId).toBeNull();
  });

  it('adds the account to the sale body only when set and something is paid', () => {
    const body = { branchId: 'b1', amountPaid: 100 };
    expect(withMoneyAccount(body, { moneyAccountId: null })).toBe(body);
    expect(withMoneyAccount(body, { moneyAccountId: 'j1' })).toEqual({ branchId: 'b1', amountPaid: 100, moneyAccountId: 'j1' });
    expect(withMoneyAccount({ amountPaid: 0 }, { moneyAccountId: 'j1' })).toEqual({ amountPaid: 0 });
  });
});

describe('Counter checkout with a money account', () => {
  function setup(cart, { enqueue = vi.fn(() => Promise.resolve()) } = {}) {
    const deps = {
      user: { id: 'u1', organizationId: 'o1' },
      branchId: 'b1',
      branchName: 'Lahore',
      dispatch: vi.fn(),
      customers: [],
      applySale: vi.fn(() => Promise.resolve()),
      enqueue,
      refresh: vi.fn(),
      moneyAccounts: [DRAWER, JAZZ],
    };
    const hook = renderHook(() => useCheckout({ ...deps, cart, totals: cartTotals(cart.lines, cart.discount) }));
    return { ...hook, deps };
  }
  const cartWith = (patch) =>
    cartReducer(cartReducer(emptyCart(), { type: 'add', item: ITEM }), { type: 'payment', patch });

  it('drawer: no moneyAccountId in the body, no "Paid by"', async () => {
    createSale.mockImplementation(() => ok({ _id: 's1' }));
    const { result } = setup(cartWith({ given: '' }));
    await act(() => result.current.takePayment());
    expect(createSale.mock.calls[0][0]).not.toHaveProperty('moneyAccountId');
    expect(result.current.done.receipt.paidBy).toBeUndefined();
  });

  it('JazzCash online: sent with the sale, and the receipt says Paid by', async () => {
    createSale.mockImplementation(() => ok({ _id: 's1' }));
    const { result } = setup(cartWith({ moneyAccountId: 'j1' }));
    await act(() => result.current.takePayment());
    expect(createSale.mock.calls[0][0]).toMatchObject({ amountPaid: 4900, moneyAccountId: 'j1' });
    expect(result.current.done.receipt).toMatchObject({ paidBy: 'Shop JazzCash', tenderedCash: 4900, changeDue: 0 });
  });

  it('JazzCash offline: the queued body keeps the account as it is', async () => {
    mockOnline = false;
    const enqueue = vi.fn(() => Promise.resolve());
    const { result } = setup(cartWith({ moneyAccountId: 'j1' }), { enqueue });
    await act(() => result.current.takePayment());
    expect(createSale).not.toHaveBeenCalled();
    expect(enqueue.mock.calls[0][0].payload).toMatchObject({ moneyAccountId: 'j1' });
    expect(enqueue.mock.calls[0][0].receipt.paidBy).toBe('Shop JazzCash');
  });

  it('credit with nothing paid now: no account is sent', async () => {
    createSale.mockImplementation(() => ok({ _id: 's1' }));
    const cart = cartWith({ type: 'credit', customerId: 'c1', paidNow: '', moneyAccountId: 'j1' });
    const { result } = setup(cart);
    await act(() => result.current.takePayment());
    expect(createSale.mock.calls[0][0]).not.toHaveProperty('moneyAccountId');
  });
});

describe('useCounterMoneyAccounts', () => {
  it('fetches online and keeps the list for offline use', async () => {
    getPickerAccounts.mockImplementation(() => ok([{ ...DRAWER, branchId: 'b1' }, { ...JAZZ, branchId: 'b1' }]));
    const { result } = renderHook(() => useCounterMoneyAccounts({ organizationId: 'o1', branchId: 'b1', online: true }));
    await waitFor(() => expect(result.current.accounts).toHaveLength(2));
    expect(getPickerAccounts).toHaveBeenCalledWith('b1', expect.objectContaining({ purpose: 'counter' }));
    expect(moneyAccountsKey('o1', 'b1')).toBe('dp.moneyAccounts.v2.o1:b1');
    const saved = JSON.parse(window.localStorage.getItem('dp.moneyAccounts.v2.o1:b1'));
    expect(saved.map((a) => a.name)).toEqual(['Cash drawer (Lahore)', 'Shop JazzCash']);
  });

  it('offline: uses the saved list without asking the server', () => {
    window.localStorage.setItem('dp.moneyAccounts.v2.o1:b1', JSON.stringify([DRAWER, JAZZ]));
    const { result } = renderHook(() => useCounterMoneyAccounts({ organizationId: 'o1', branchId: 'b1', online: false }));
    expect(result.current.accounts.map((a) => a._id)).toEqual(['d1', 'j1']);
    expect(getPickerAccounts).not.toHaveBeenCalled();
  });

  it('never reuses an old saved list (it may hold "Cash with owner"); a fresh one replaces and cleans it', async () => {
    const OWNER_CASH = { _id: 'c1', name: 'Cash with owner', moneyKind: 'cash', isDrawer: false };
    window.localStorage.setItem('dp.moneyAccounts.o1:b1', JSON.stringify([DRAWER, OWNER_CASH]));
    // Offline: the old list is not used, only Cash (no chips)
    const offline = renderHook(() => useCounterMoneyAccounts({ organizationId: 'o1', branchId: 'b1', online: false }));
    expect(offline.result.current.accounts).toEqual([]);
    offline.unmount();
    // Online: the server's counter list (no Cash with owner) is saved under the new key; the old one is removed
    getPickerAccounts.mockImplementation(() => ok([{ ...DRAWER, branchId: 'b1' }, { ...JAZZ, branchId: 'b1' }]));
    const online = renderHook(() => useCounterMoneyAccounts({ organizationId: 'o1', branchId: 'b1', online: true }));
    await waitFor(() => expect(online.result.current.accounts.map((a) => a._id)).toEqual(['d1', 'j1']));
    expect(window.localStorage.getItem('dp.moneyAccounts.o1:b1')).toBeNull();
  });

  it('offline with nothing saved: Cash only (no accounts, so no chips)', () => {
    const { result } = renderHook(() => useCounterMoneyAccounts({ organizationId: 'o1', branchId: 'b1', online: false }));
    expect(result.current.accounts).toEqual([]);
  });

  it('a failed fetch keeps the saved list; each branch has its own list', async () => {
    window.localStorage.setItem('dp.moneyAccounts.v2.o1:b1', JSON.stringify([DRAWER, JAZZ]));
    getPickerAccounts.mockImplementation(() => Promise.reject(new Error('Network Error')));
    const { result, rerender } = renderHook((p) => useCounterMoneyAccounts(p), {
      initialProps: { organizationId: 'o1', branchId: 'b1', online: true },
    });
    await waitFor(() => expect(getPickerAccounts).toHaveBeenCalled());
    expect(result.current.accounts).toHaveLength(2);
    rerender({ organizationId: 'o1', branchId: 'b2', online: false });
    expect(result.current.accounts).toEqual([]);
  });
});

describe('Counter payment chips', () => {
  it('cash: no chips with only the drawer', () => {
    render(<CashPayment total={100} given="" onGiven={() => {}} accounts={[DRAWER]} moneyAccountId={null} onAccount={() => {}} />);
    expect(screen.queryByTestId('counter-money-accounts')).toBeNull();
    expect(screen.getByLabelText('Amount given')).toBeInTheDocument();
  });

  it('cash: chips with JazzCash; choosing it hides the amount given and the change', () => {
    const onAccount = vi.fn();
    const { rerender } = render(
      <CashPayment total={100} given="" onGiven={() => {}} accounts={[DRAWER, JAZZ]} moneyAccountId={null} onAccount={onAccount} />
    );
    fireEvent.click(screen.getByLabelText('Shop JazzCash'));
    expect(onAccount).toHaveBeenCalledWith('j1');
    rerender(<CashPayment total={100} given="" onGiven={() => {}} accounts={[DRAWER, JAZZ]} moneyAccountId="j1" onAccount={onAccount} />);
    expect(screen.queryByLabelText('Amount given')).toBeNull();
    expect(screen.queryByTestId('change-to-give')).toBeNull();
    fireEvent.click(screen.getByLabelText('Cash (drawer)'));
    expect(onAccount).toHaveBeenLastCalledWith(null);
  });

  it('credit: chips only when something is paid now', () => {
    const props = { total: 1000, onPayment: vi.fn(), customers: [], canAddCustomer: false, online: true, branchId: 'b1', accounts: [DRAWER, JAZZ] };
    const { rerender } = render(<CreditPayment {...props} payment={{ type: 'credit', paidNow: '', customerId: null, moneyAccountId: null }} />);
    expect(screen.queryByTestId('counter-money-accounts')).toBeNull();
    rerender(<CreditPayment {...props} payment={{ type: 'credit', paidNow: '200', customerId: null, moneyAccountId: null }} />);
    fireEvent.click(screen.getByLabelText('Shop JazzCash'));
    expect(props.onPayment).toHaveBeenCalledWith({ moneyAccountId: 'j1' });
  });
});

describe('Receipt "Paid by"', () => {
  const base = {
    key: 'k', lines: [{ itemId: 'i1', name: 'Urea', unit: 'bag', price: 100, qty: 1 }],
    totals: { subtotal: 100, discount: 0, total: 100 }, payment: { type: 'cash' },
    cash: { given: 100, change: 0 }, credit: { paid: 0, owed: 0 }, customer: null, branchName: 'Lahore', soldAt: '2026-12-16T10:00:00Z',
  };

  it('is added only for a non-drawer account', () => {
    expect(receiptFromCart(base)).not.toHaveProperty('paidBy');
    expect(receiptFromCart({ ...base, paidBy: 'Shop JazzCash' }).paidBy).toBe('Shop JazzCash');
  });

  it('prints "Paid by" instead of cash given, and shows it after the sale', () => {
    const win = { document: { open: vi.fn(), write: vi.fn(), close: vi.fn() }, focus: vi.fn(), print: vi.fn(), close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(win);
    printThermalReceipt({ sale: receiptFromCart({ ...base, paidBy: 'Shop <JazzCash>' }), currencySymbol: 'Rs.' });
    const html = win.document.write.mock.calls[0][0];
    expect(html).toContain('Paid by');
    expect(html).toContain('Shop &lt;JazzCash&gt;');
    expect(html).not.toContain('Cash Given');

    printThermalReceipt({ sale: receiptFromCart(base), currencySymbol: 'Rs.' });
    expect(win.document.write.mock.calls[1][0]).not.toContain('Paid by');

    render(<SuccessPanel done={{ queued: false, receipt: receiptFromCart({ ...base, paidBy: 'Shop JazzCash' }) }} onPrint={() => {}} onNewSale={() => {}} />);
    expect(screen.getByTestId('done-paid-by')).toHaveTextContent('Paid by Shop JazzCash');
    expect(screen.queryByTestId('done-change')).toBeNull();
  });
});

describe('Untouchable Counter files (byte-hash guard)', () => {
  // offline/* (IndexedDB queue, sync) and cartMath.js must not change for
  // money accounts: the account rides along in the payload instead.
  const files = import.meta.glob(['../pages/counter/offline/*', '../pages/counter/cartMath.js'], {
    query: '?raw',
    import: 'default',
    eager: true,
  });
  const EXPECTED = {
    '../pages/counter/cartMath.js': 'c65fab02d1732c3c03edca9cb1878520ebfde3613d948436bcdeefa07e2cbdfe',
    '../pages/counter/offline/SaleSyncProvider.jsx': 'e2dc97dea23932eebc2633cef850d52a328fb862a8a297b9602995a6e68f7e59',
    '../pages/counter/offline/catalogCache.js': '3677d3a53c8118c77d2e24634752a21b8060104c4e8306370948f07f8cdeaff3',
    '../pages/counter/offline/connectivity.js': '385e69f18e4b4ff2b3ab00aa50195dbf929d9a9c974a7818558ccd076e00e6c9',
    '../pages/counter/offline/db.js': 'f363be92503c007200d56a7b0a7f09a3b8e3f617179a3d1cd9a589d0aed19d37',
    '../pages/counter/offline/saleQueue.js': 'efbb62826268f2f2e0dda089cdae329c05c884b9a7d6cd703d4f28c53593ce4b',
    '../pages/counter/offline/saleSyncContext.js': '177318ab1de8ead48fef250169de57820a19192571a691a631b569ac411b9994',
    '../pages/counter/offline/syncWorker.js': '28d08021d73b5d5e7f2522cd077fbc37995eda242d2d2c1ea19a4fa5a2c66cdc',
    '../pages/counter/offline/useCounterCatalog.js': '78825025598bf3942d1fad0fb65486f6d7c6018edf7b6622157b663775ed5540',
  };

  it('has exactly the same files as before', () => {
    expect(Object.keys(files).sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  it.each(Object.keys(EXPECTED))('%s is byte-for-byte unchanged', (path) => {
    expect(createHash('sha256').update(files[path], 'utf8').digest('hex')).toBe(EXPECTED[path]);
  });
});
